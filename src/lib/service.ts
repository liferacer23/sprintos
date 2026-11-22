import { Prisma, IssueStatus } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { db } from './db';
import { hashToken, requireEditor, requireAdmin, type Actor } from './auth';
import { HttpError } from './http';
import type { Action } from './validation';
import { seedDemo } from './seed';
import { burndown, cycleTime, validTransition, type FlowSnapshot } from './analytics';
export const issueInclude = {
  team: { select: { key: true, name: true } },
  assignee: { select: { id: true, user: { select: { name: true } } } },
  project: { select: { id: true, name: true, color: true } },
  _count: { select: { comments: true, attachments: true, subtasks: true } },
} as const;
type Row = Prisma.IssueGetPayload<{ include: typeof issueInclude }>;
export const issueDto = (r: Row) => ({
  ...r,
  key: `${r.team.key}-${r.number}`,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  startedAt: r.startedAt?.toISOString() || null,
  completedAt: r.completedAt?.toISOString() || null,
  dueDate: r.dueDate?.toISOString().slice(0, 10) || null,
});
export type IssueRow = ReturnType<typeof issueDto>;
const snap = (r: { status: string; points: number; sprintId: string | null }): FlowSnapshot => ({
  status: r.status,
  points: r.points,
  sprintId: r.sprintId,
});
async function activity(
  tx: Prisma.TransactionClient,
  actor: Actor,
  action: string,
  detail: string,
  issueId?: string,
  before?: FlowSnapshot | null,
  after?: FlowSnapshot | null,
) {
  await tx.activity.create({
    data: {
      workspaceId: actor.workspaceId,
      actorId: actor.memberId,
      action,
      detail,
      issueId,
      metadata:
        before !== undefined || after !== undefined
          ? { before: before ? { ...before } : null, after: after ? { ...after } : null }
          : Prisma.JsonNull,
    },
  });
}
export async function getData(actor: Actor) {
  const workspaceId = actor.workspaceId;
  const [
    teams,
    members,
    projects,
    sprints,
    labels,
    milestones,
    issues,
    notifications,
    activities,
    github,
    workspaces,
    groups,
    completed,
    invitations,
  ] = await db.$transaction(
    [
      db.team.findMany({
        where: { workspaceId },
        include: { members: true },
        orderBy: { name: 'asc' },
      }),
      db.membership.findMany({
        where: { workspaceId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      db.project.findMany({ where: { workspaceId }, orderBy: { createdAt: 'asc' } }),
      db.sprint.findMany({ where: { workspaceId }, orderBy: { startDate: 'desc' }, take: 100 }),
      db.label.findMany({ where: { workspaceId }, orderBy: { name: 'asc' } }),
      db.milestone.findMany({ where: { workspaceId }, orderBy: { dueDate: 'asc' } }),
      db.issue.findMany({
        where: { workspaceId },
        include: issueInclude,
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        take: 501,
      }),
      db.notification.findMany({
        where: { workspaceId, memberId: actor.memberId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      db.activity.findMany({
        where: { workspaceId, createdAt: { gte: new Date(Date.now() - 100 * 86400000) } },
        orderBy: { createdAt: 'desc' },
        take: 10000,
        include: { actor: { select: { user: { select: { name: true } } } } },
      }),
      db.gitHubConnection.findUnique({
        where: { workspaceId },
        select: { login: true, repository: true, updatedAt: true },
      }),
      db.membership.findMany({
        where: {
          userId: actor.userId,
          workspace: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        },
        include: { workspace: { select: { id: true, name: true, demo: true } } },
      }),
      db.issue.groupBy({
        by: ['status', 'projectId', 'teamId'],
        where: { workspaceId },
        _count: { id: true },
        _sum: { points: true },
        orderBy: { teamId: 'asc' },
      }),
      db.issue.findMany({
        where: {
          workspaceId,
          status: 'DONE',
          completedAt: { gte: new Date(Date.now() - 90 * 86400000) },
        },
        select: { startedAt: true, completedAt: true },
      }),
      db.invitation.findMany({
        where: { workspaceId },
        select: { id: true, email: true, role: true, expiresAt: true, acceptedAt: true },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  activities.reverse();
  const active = sprints.find((s) => s.status === 'ACTIVE');
  const events = activities.flatMap((e) => {
    const meta = e.metadata as { before?: FlowSnapshot | null; after?: FlowSnapshot | null } | null;
    return meta && (meta.before || meta.after)
      ? [{ at: e.createdAt, before: meta.before ?? null, after: meta.after ?? null }]
      : [];
  });
  const count = (g: { _count?: true | { id?: number } }) => {
    if (typeof g._count !== 'object' || typeof g._count.id !== 'number')
      throw new Error('Invalid grouped issue count');
    return g._count.id;
  };
  const totals = groups.reduce(
    (a, g) => ({ ...a, [g.status]: (a[g.status] || 0) + count(g) }),
    {} as Record<string, number>,
  );
  return {
    workspace: { id: workspaceId, name: actor.workspace.name, demo: actor.demo },
    integrations: {
      githubConfigured: Boolean(
        process.env.GITHUB_CLIENT_ID &&
        process.env.GITHUB_CLIENT_SECRET &&
        /^[a-f0-9]{64}$/i.test(process.env.INTEGRATION_KEY || ''),
      ),
    },
    actor: {
      memberId: actor.memberId,
      name: actor.user.name,
      email: actor.user.email,
      role: actor.role,
    },
    teams,
    members,
    labels,
    issues: issues.slice(0, 500).map(issueDto),
    truncated: issues.length > 500,
    projects: projects.map((p) => ({
      ...p,
      startDate: p.startDate.toISOString().slice(0, 10),
      targetDate: p.targetDate.toISOString().slice(0, 10),
      total: groups.filter((g) => g.projectId === p.id).reduce((s, g) => s + count(g), 0),
      done: groups
        .filter((g) => g.projectId === p.id && g.status === 'DONE')
        .reduce((s, g) => s + count(g), 0),
    })),
    sprints: sprints.map((s) => ({
      ...s,
      startDate: s.startDate.toISOString().slice(0, 10),
      endDate: s.endDate.toISOString().slice(0, 10),
      startedAt: s.startedAt?.toISOString() || null,
      completedAt: s.completedAt?.toISOString() || null,
    })),
    milestones: milestones.map((m) => ({
      ...m,
      dueDate: m.dueDate.toISOString().slice(0, 10),
      total: issues.filter((i) => i.milestoneId === m.id).length,
      done: issues.filter((i) => i.milestoneId === m.id && i.status === 'DONE').length,
    })),
    notifications: notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
    activities: activities
      .slice(-35)
      .reverse()
      .map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
    github: github ? { ...github, updatedAt: github.updatedAt.toISOString() } : null,
    workspaces: workspaces.map((m) => ({ ...m.workspace, role: m.role })),
    invitations: invitations.map((i) => ({
      ...i,
      expiresAt: i.expiresAt.toISOString(),
      acceptedAt: i.acceptedAt?.toISOString() || null,
    })),
    analytics: {
      totals,
      cycle: cycleTime(completed),
      velocity: sprints
        .filter((s) => s.status === 'COMPLETED')
        .reverse()
        .map((s) => ({ name: s.name, planned: s.plannedPoints, completed: s.completedPoints })),
      burndown: active ? burndown(active, events) : [],
      activeSprintId: active?.id || null,
    },
  };
}
export type WorkspaceData = Awaited<ReturnType<typeof getData>>;
export async function getIssue(actor: Actor, id: string) {
  const r = await db.issue.findFirst({
    where: { id, workspaceId: actor.workspaceId },
    include: issueInclude,
  });
  if (!r) throw new HttpError(404, 'Issue not found.');
  const [comments, attachments, subtasks, events, pullRequests] = await db.$transaction([
    db.comment.findMany({
      where: { issueId: id, workspaceId: actor.workspaceId },
      include: { author: { select: { user: { select: { name: true } } } } },
      orderBy: { createdAt: 'asc' },
      take: 100,
    }),
    db.attachment.findMany({
      where: { issueId: id, workspaceId: actor.workspaceId },
      select: { id: true, name: true, size: true, contentType: true, createdAt: true },
    }),
    db.issue.findMany({
      where: { parentId: id, workspaceId: actor.workspaceId },
      include: issueInclude,
      orderBy: { number: 'asc' },
    }),
    db.activity.findMany({
      where: { issueId: id, workspaceId: actor.workspaceId },
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: { actor: { select: { user: { select: { name: true } } } } },
    }),
    db.pullRequest.findMany({
      where: { issueId: id, workspaceId: actor.workspaceId },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);
  return {
    issue: issueDto(r),
    comments: comments.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    attachments: attachments.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
    subtasks: subtasks.map(issueDto),
    events: events.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    pullRequests,
  };
}
export type IssueDetails = Awaited<ReturnType<typeof getIssue>>;
export async function listIssues(actor: Actor, params: URLSearchParams) {
  const where: Prisma.IssueWhereInput = { workspaceId: actor.workspaceId };
  const search = (params.get('search') || '').slice(0, 100);
  const state = params.get('status');
  const project = params.get('project');
  const assignee = params.get('assignee');
  const team = params.get('team');
  const cursor = params.get('cursor');
  if (search) {
    const key = search.match(/^([A-Z]{2,6})-(\d+)$/i);
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      ...(key ? [{ team: { key: key[1].toUpperCase() }, number: Number(key[2]) }] : []),
    ];
  }
  if (state) {
    if (!Object.values(IssueStatus).includes(state as IssueStatus))
      throw new HttpError(400, 'Invalid issue state.');
    where.status = state as IssueStatus;
  }
  if (project) where.projectId = project;
  if (assignee) where.assigneeId = assignee;
  if (team) where.teamId = team;
  if (cursor) {
    const marker = await db.issue.findFirst({
      where: { workspaceId: actor.workspaceId, id: cursor },
    });
    if (!marker) throw new HttpError(400, 'Invalid issue cursor.');
    where.AND = [
      {
        OR: [
          { createdAt: { lt: marker.createdAt } },
          { createdAt: marker.createdAt, id: { lt: marker.id } },
        ],
      },
    ];
  }
  const rows = await db.issue.findMany({
    where,
    include: issueInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 41,
  });
  return {
    rows: rows.slice(0, 40).map(issueDto),
    nextCursor: rows.length > 40 ? rows[39].id : null,
  };
}
export type IssuePage = Awaited<ReturnType<typeof listIssues>>;
async function team(tx: Prisma.TransactionClient, workspaceId: string, id: string) {
  const t = await tx.team.findFirst({ where: { id, workspaceId } });
  if (!t) throw new HttpError(404, 'Team not found.');
  return t;
}
async function ownedIssue(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const r = await tx.issue.findFirst({ where: { id, workspaceId: actor.workspaceId } });
  if (!r) throw new HttpError(404, 'Issue not found.');
  return r;
}
async function references(
  tx: Prisma.TransactionClient,
  actor: Actor,
  teamId: string,
  input: {
    assigneeId: string | null;
    projectId: string | null;
    sprintId: string | null;
    milestoneId: string | null;
    labels: string[];
  },
) {
  await team(tx, actor.workspaceId, teamId);
  if (input.assigneeId) {
    const assignee = await tx.teamMember.findFirst({
      where: {
        teamId,
        membershipId: input.assigneeId,
        membership: { workspaceId: actor.workspaceId, role: { not: 'VIEWER' } },
      },
    });
    if (!assignee) throw new HttpError(400, 'Assignee must be an editor in the selected team.');
  }
  if (
    input.projectId &&
    !(await tx.project.findFirst({
      where: { id: input.projectId, workspaceId: actor.workspaceId, teamId },
    }))
  )
    throw new HttpError(400, 'Choose a project in the selected team.');
  if (
    input.sprintId &&
    !(await tx.sprint.findFirst({
      where: {
        id: input.sprintId,
        workspaceId: actor.workspaceId,
        teamId,
        status: { in: ['PLANNED', 'ACTIVE'] },
      },
    }))
  )
    throw new HttpError(400, 'Choose a planned or active sprint in the selected team.');
  if (
    input.milestoneId &&
    !(await tx.milestone.findFirst({
      where: {
        id: input.milestoneId,
        workspaceId: actor.workspaceId,
        projectId: input.projectId || 'none',
      },
    }))
  )
    throw new HttpError(400, 'Choose a milestone in the selected project.');
  if (input.labels.length) {
    const count = await tx.label.count({
      where: { workspaceId: actor.workspaceId, name: { in: [...new Set(input.labels)] } },
    });
    if (count !== new Set(input.labels).size)
      throw new HttpError(400, 'A selected label is not in this workspace.');
  }
}
export interface Result {
  message: string;
  id?: string;
  membershipId?: string;
  inviteToken?: string;
}
export async function mutate(actor: Actor, input: Action): Promise<Result> {
  if (input.action === 'demo.reset') {
    requireAdmin(actor);
    if (!actor.demo) throw new HttpError(403, 'Private workspaces cannot use demo reset.');
    await seedDemo(actor.workspaceId, true);
    return { message: 'Your isolated demo was restored.' };
  }
  if (
    !['workspace.switch', 'workspace.create', 'invitation.accept', 'notification.read'].includes(
      input.action,
    )
  )
    requireEditor(actor);
  return db.$transaction(
    async (tx) => {
      const workspaceId = actor.workspaceId;
      switch (input.action) {
        case 'issue.create': {
          await references(tx, actor, input.teamId, input);
          if (input.parentId) {
            const parent = await ownedIssue(tx, actor, input.parentId);
            if (parent.parentId || parent.teamId !== input.teamId)
              throw new HttpError(
                400,
                'Subtasks must belong to a top-level issue in the same team.',
              );
          }
          const t = await tx.team.update({
            where: { id: input.teamId },
            data: { counter: { increment: 1 } },
          });
          const { action: _action, dueDate, ...fields } = input;
          const r = await tx.issue.create({
            data: {
              ...fields,
              workspaceId,
              creatorId: actor.memberId,
              number: t.counter,
              position: t.counter,
              dueDate: dueDate ? new Date(dueDate) : null,
              startedAt: input.status === 'IN_PROGRESS' ? new Date() : null,
              completedAt: input.status === 'DONE' ? new Date() : null,
            },
          });
          await activity(
            tx,
            actor,
            'issue.created',
            `Created ${t.key}-${r.number}`,
            r.id,
            null,
            snap(r),
          );
          if (r.assigneeId && r.assigneeId !== actor.memberId)
            await tx.notification.create({
              data: {
                workspaceId,
                memberId: r.assigneeId,
                issueId: r.id,
                title: `Assigned ${t.key}-${r.number}`,
                text: r.title,
              },
            });
          return { message: 'Issue created.', id: r.id };
        }
        case 'issue.update': {
          const old = await ownedIssue(tx, actor, input.id);
          await references(tx, actor, old.teamId, input);
          if (old.sprintId && old.sprintId === input.sprintId) {
            const sprint = await tx.sprint.findUnique({ where: { id: old.sprintId } });
            if (sprint?.status === 'COMPLETED')
              throw new HttpError(
                400,
                'Move this issue out of the completed sprint before editing.',
              );
          }
          if (!validTransition(old.status, input.status))
            throw new HttpError(400, 'Reopen a cancelled issue before completing it.');
          const { action: _action, id: _id, version, ...fields } = input;
          const updated = await tx.issue.updateMany({
            where: { id: old.id, workspaceId, version },
            data: {
              ...fields,
              dueDate: fields.dueDate ? new Date(fields.dueDate) : null,
              version: { increment: 1 },
              startedAt: old.startedAt || (input.status === 'IN_PROGRESS' ? new Date() : null),
              completedAt: input.status === 'DONE' ? old.completedAt || new Date() : null,
            },
          });
          if (!updated.count)
            throw new HttpError(
              409,
              'This issue changed elsewhere. Reload the details and try again.',
            );
          const after = await tx.issue.findUniqueOrThrow({ where: { id: old.id } });
          await activity(
            tx,
            actor,
            'issue.updated',
            'Updated issue details',
            old.id,
            snap(old),
            snap(after),
          );
          if (input.assigneeId && input.assigneeId !== old.assigneeId)
            await tx.notification.create({
              data: {
                workspaceId,
                memberId: input.assigneeId,
                issueId: old.id,
                title: 'A new issue is assigned to you',
                text: input.title,
              },
            });
          return { message: 'Issue updated.', id: old.id };
        }
        case 'issue.move': {
          const old = await ownedIssue(tx, actor, input.id);
          if (!validTransition(old.status, input.status))
            throw new HttpError(400, 'Reopen a cancelled issue before completing it.');
          if (old.sprintId) {
            const s = await tx.sprint.findUnique({ where: { id: old.sprintId } });
            if (s?.status === 'COMPLETED')
              throw new HttpError(
                400,
                'Completed sprint records are locked. Move the issue out of the sprint first.',
              );
          }
          const last = await tx.issue.aggregate({
            where: { workspaceId, status: input.status },
            _max: { position: true },
          });
          const updated = await tx.issue.updateMany({
            where: { id: old.id, workspaceId, version: input.version },
            data: {
              status: input.status,
              position: (last._max.position || 0) + 1,
              version: { increment: 1 },
              startedAt: old.startedAt || (input.status === 'IN_PROGRESS' ? new Date() : null),
              completedAt: input.status === 'DONE' ? old.completedAt || new Date() : null,
            },
          });
          if (!updated.count)
            throw new HttpError(
              409,
              'This issue changed elsewhere. Reload the board and try again.',
            );
          await activity(
            tx,
            actor,
            'issue.status',
            `Moved ${old.status} → ${input.status}`,
            old.id,
            snap(old),
            { ...snap(old), status: input.status },
          );
          return { message: 'Issue moved.' };
        }
        case 'issue.delete': {
          const old = await ownedIssue(tx, actor, input.id);
          if (!['OWNER', 'ADMIN'].includes(actor.role) && old.creatorId !== actor.memberId)
            throw new HttpError(403, 'Only the issue creator or an admin can delete it.');
          const children = await tx.issue.findMany({ where: { workspaceId, parentId: old.id } });
          await tx.issue.delete({ where: { id: old.id } });
          for (const removed of [old, ...children])
            await activity(
              tx,
              actor,
              'issue.deleted',
              `Deleted issue ${removed.number}`,
              undefined,
              snap(removed),
              null,
            );
          return { message: 'Issue and its subtasks deleted.' };
        }
        case 'comment.create': {
          const issue = await ownedIssue(tx, actor, input.issueId);
          await tx.comment.create({
            data: { workspaceId, issueId: issue.id, authorId: actor.memberId, body: input.body },
          });
          await activity(tx, actor, 'comment.created', 'Added a comment', issue.id);
          const recipient = issue.assigneeId || issue.creatorId;
          if (recipient && recipient !== actor.memberId)
            await tx.notification.create({
              data: {
                workspaceId,
                memberId: recipient,
                issueId: issue.id,
                title: 'A new comment on your issue',
                text: input.body.slice(0, 150),
              },
            });
          return { message: 'Comment added.' };
        }
        case 'team.create': {
          requireAdmin(actor);
          const t = await tx.team.create({
            data: {
              workspaceId,
              name: input.name,
              key: input.key,
              members: { create: { membershipId: actor.memberId } },
            },
          });
          await activity(tx, actor, 'team.created', `Created ${input.name}`);
          return { message: 'Team created.', id: t.id };
        }
        case 'team.member': {
          requireAdmin(actor);
          await team(tx, workspaceId, input.teamId);
          const member = await tx.membership.findFirst({
            where: { workspaceId, id: input.memberId },
          });
          if (!member) throw new HttpError(404, 'Member not found.');
          await tx.teamMember.upsert({
            where: { teamId_membershipId: { teamId: input.teamId, membershipId: member.id } },
            create: { teamId: input.teamId, membershipId: member.id, capacity: input.capacity },
            update: { capacity: input.capacity },
          });
          await activity(tx, actor, 'team.capacity', 'Updated team membership and cycle capacity.');
          return { message: 'Team capacity saved.' };
        }
        case 'project.create': {
          requireAdmin(actor);
          await team(tx, workspaceId, input.teamId);
          if (input.targetDate < input.startDate)
            throw new HttpError(400, 'Target date must be on or after the start.');
          const { action: _action, ...fields } = input;
          const p = await tx.project.create({
            data: {
              ...fields,
              workspaceId,
              startDate: new Date(input.startDate),
              targetDate: new Date(input.targetDate),
            },
          });
          await activity(tx, actor, 'project.created', `Created ${p.name}`);
          return { message: 'Project created.', id: p.id };
        }
        case 'project.update': {
          requireAdmin(actor);
          const p = await tx.project.findFirst({ where: { id: input.id, workspaceId } });
          if (!p) throw new HttpError(404, 'Project not found.');
          if (input.targetDate < input.startDate)
            throw new HttpError(400, 'Target date must be on or after the start.');
          const { action: _action, id: _id, ...fields } = input;
          await tx.project.update({
            where: { id: p.id },
            data: {
              ...fields,
              startDate: new Date(input.startDate),
              targetDate: new Date(input.targetDate),
            },
          });
          await activity(tx, actor, 'project.updated', `Updated ${input.name}`);
          return { message: 'Project updated.' };
        }
        case 'milestone.create': {
          requireAdmin(actor);
          if (!(await tx.project.findFirst({ where: { id: input.projectId, workspaceId } })))
            throw new HttpError(404, 'Project not found.');
          const m = await tx.milestone.create({
            data: {
              workspaceId,
              projectId: input.projectId,
              name: input.name,
              dueDate: new Date(input.dueDate),
            },
          });
          await activity(tx, actor, 'milestone.created', `Created ${m.name}`);
          return { message: 'Milestone created.', id: m.id };
        }
        case 'sprint.create': {
          requireAdmin(actor);
          await team(tx, workspaceId, input.teamId);
          const duration = (+new Date(input.endDate) - +new Date(input.startDate)) / 86400000;
          if (duration < 1 || duration > 90)
            throw new HttpError(400, 'Cycles must run for 1–90 days.');
          const s = await tx.sprint.create({
            data: {
              workspaceId,
              teamId: input.teamId,
              name: input.name,
              goal: input.goal,
              startDate: new Date(input.startDate),
              endDate: new Date(input.endDate),
            },
          });
          await activity(tx, actor, 'sprint.created', `Planned ${s.name}`);
          return { message: 'Cycle planned.', id: s.id };
        }
        case 'sprint.start': {
          requireAdmin(actor);
          const s = await tx.sprint.findFirst({
            where: { id: input.id, workspaceId, status: 'PLANNED' },
          });
          if (!s) throw new HttpError(404, 'Planned cycle not found.');
          const today = new Date().toISOString().slice(0, 10);
          if (
            s.startDate.toISOString().slice(0, 10) > today ||
            s.endDate.toISOString().slice(0, 10) < today
          )
            throw new HttpError(400, 'A cycle can only start within its planned date range.');
          if (await tx.sprint.count({ where: { teamId: s.teamId, status: 'ACTIVE' } }))
            throw new HttpError(409, 'This team already has an active cycle. Complete it first.');
          const rows = await tx.issue.findMany({ where: { workspaceId, sprintId: s.id } });
          const planned = rows
            .filter((i) => i.status !== 'CANCELLED')
            .reduce((sum, i) => sum + i.points, 0);
          const remaining = rows
            .filter((i) => !['DONE', 'CANCELLED'].includes(i.status))
            .reduce((sum, i) => sum + i.points, 0);
          await tx.sprint.update({
            where: { id: s.id },
            data: {
              status: 'ACTIVE',
              startedAt: new Date(),
              plannedPoints: planned,
              initialRemaining: remaining,
            },
          });
          await activity(tx, actor, 'sprint.started', `Started ${s.name}`);
          return { message: 'Cycle started.' };
        }
        case 'sprint.complete': {
          requireAdmin(actor);
          const s = await tx.sprint.findFirst({
            where: { id: input.id, workspaceId, status: 'ACTIVE' },
          });
          if (!s) throw new HttpError(404, 'Active cycle not found.');
          const done = await tx.issue.aggregate({
            where: { workspaceId, sprintId: s.id, status: 'DONE' },
            _sum: { points: true },
          });
          await tx.issue.updateMany({
            where: { workspaceId, sprintId: s.id, status: { notIn: ['DONE', 'CANCELLED'] } },
            data: { sprintId: null, status: 'BACKLOG', version: { increment: 1 } },
          });
          await tx.issue.updateMany({
            where: { workspaceId, sprintId: s.id, status: 'CANCELLED' },
            data: { sprintId: null, version: { increment: 1 } },
          });
          await tx.sprint.update({
            where: { id: s.id },
            data: {
              status: 'COMPLETED',
              completedAt: new Date(),
              completedPoints: done._sum.points || 0,
            },
          });
          await activity(
            tx,
            actor,
            'sprint.completed',
            `Completed ${s.name}; unfinished work returned to backlog.`,
          );
          return { message: 'Cycle completed. Unfinished issues are back in the backlog.' };
        }
        case 'label.create': {
          requireAdmin(actor);
          const l = await tx.label.create({
            data: { workspaceId, name: input.name, color: input.color },
          });
          await activity(tx, actor, 'label.created', `Created ${l.name}`);
          return { message: 'Label created.', id: l.id };
        }
        case 'notification.read': {
          const changed = await tx.notification.updateMany({
            where: { id: input.id, workspaceId, memberId: actor.memberId },
            data: { read: true },
          });
          if (!changed.count) throw new HttpError(404, 'Notification not found.');
          return { message: 'Notification marked as read.' };
        }
        case 'workspace.update': {
          requireAdmin(actor);
          await tx.workspace.update({ where: { id: workspaceId }, data: { name: input.name } });
          await activity(tx, actor, 'workspace.updated', 'Updated workspace preferences.');
          return { message: 'Workspace updated.' };
        }
        case 'workspace.create': {
          if (actor.demo)
            throw new HttpError(
              403,
              'Create a private account before creating a persistent workspace.',
            );
          const w = await tx.workspace.create({
            data: {
              name: input.name,
              members: { create: { userId: actor.userId, role: 'OWNER' } },
            },
            include: { members: true },
          });
          return { message: 'Workspace created.', membershipId: w.members[0].id };
        }
        case 'workspace.switch': {
          const m = await tx.membership.findUnique({
            where: { workspaceId_userId: { workspaceId: input.id, userId: actor.userId } },
            include: { workspace: true },
          });
          if (!m || (m.workspace.expiresAt && m.workspace.expiresAt < new Date()))
            throw new HttpError(404, 'Workspace not found.');
          return { message: 'Workspace switched.', membershipId: m.id };
        }
        case 'invitation.create': {
          requireAdmin(actor);
          if (actor.demo)
            throw new HttpError(
              403,
              'Invitations are available in private workspaces. The demo stays isolated.',
            );
          if (input.role === 'ADMIN' && actor.role !== 'OWNER')
            throw new HttpError(403, 'Only the owner can invite another admin.');
          if (await tx.membership.count({ where: { workspaceId, user: { email: input.email } } }))
            throw new HttpError(409, 'This person is already a workspace member.');
          const token = randomBytes(32).toString('hex');
          await tx.invitation.create({
            data: {
              workspaceId,
              email: input.email,
              role: input.role,
              tokenHash: hashToken(token),
              expiresAt: new Date(Date.now() + 7 * 86400000),
            },
          });
          await activity(
            tx,
            actor,
            'invitation.created',
            'Created an email-bound, seven-day invitation. No email was sent.',
          );
          return {
            message: 'Invitation created. Share the link with the intended person.',
            inviteToken: token,
          };
        }
        case 'invitation.accept': {
          if (actor.demo)
            throw new HttpError(403, 'Sign in with a private account to accept an invitation.');
          const invitation = await tx.invitation.findUnique({
            where: { tokenHash: hashToken(input.token) },
          });
          if (!invitation || invitation.expiresAt < new Date() || invitation.acceptedAt)
            throw new HttpError(404, 'This invitation is invalid or expired.');
          if (invitation.email !== actor.user.email)
            throw new HttpError(
              403,
              'Sign in with the email address this invitation was created for.',
            );
          const m = await tx.membership.upsert({
            where: {
              workspaceId_userId: { workspaceId: invitation.workspaceId, userId: actor.userId },
            },
            create: {
              workspaceId: invitation.workspaceId,
              userId: actor.userId,
              role: invitation.role,
            },
            update: {},
          });
          await tx.invitation.update({
            where: { id: invitation.id },
            data: { acceptedAt: new Date() },
          });
          return { message: 'Invitation accepted.', membershipId: m.id };
        }
        case 'member.role': {
          if (actor.role !== 'OWNER')
            throw new HttpError(403, 'Only the owner can change workspace roles.');
          const m = await tx.membership.findFirst({ where: { workspaceId, id: input.id } });
          if (!m || m.role === 'OWNER')
            throw new HttpError(400, 'The workspace owner role cannot be changed here.');
          if (
            input.role === 'VIEWER' &&
            (await tx.issue.count({
              where: { workspaceId, assigneeId: m.id, status: { notIn: ['DONE', 'CANCELLED'] } },
            }))
          )
            throw new HttpError(
              409,
              'Reassign this member’s active issues before switching to read-only access.',
            );
          await tx.membership.update({ where: { id: m.id }, data: { role: input.role } });
          await activity(tx, actor, 'member.role', 'Updated a workspace role.');
          return { message: 'Role updated.' };
        }
        case 'github.repository': {
          requireAdmin(actor);
          if (actor.demo)
            throw new HttpError(
              403,
              'Connect GitHub from a private workspace. Demo pull requests are synthetic.',
            );
          if (!(await tx.gitHubConnection.findUnique({ where: { workspaceId } })))
            throw new HttpError(409, 'Connect your GitHub account first.');
          await tx.gitHubConnection.update({
            where: { workspaceId },
            data: { repository: input.repository },
          });
          await activity(
            tx,
            actor,
            'github.repository',
            'Selected a GitHub repository for webhook matching.',
          );
          return { message: 'Repository selected.' };
        }
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 },
  );
}
export async function execute(actor: Actor, input: Action) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await mutate(actor, input);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034' && attempt < 2)
        continue;
      throw e;
    }
  }
  throw new HttpError(409, 'A concurrent update happened. Please try again.');
}
