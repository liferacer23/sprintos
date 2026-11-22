import { randomBytes } from 'node:crypto';
import { Prisma, IssueStatus } from '@prisma/client';
import { db } from './db';
const day = (offset: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + offset));
};
const titles = [
  'Preserve filters across workspace navigation',
  'Add cursor pagination to the activity API',
  'Design empty states for new projects',
  'Improve webhook delivery diagnostics',
  'Implement session rotation after password changes',
  'Add keyboard shortcuts to issue creation',
  'Optimize project summary queries',
  'Document the public API rate limits',
  'Simplify the workspace onboarding flow',
  'Build a reusable date-range control',
  'Handle timezone boundaries in daily reports',
  'Add a retry policy for import jobs',
  'Polish the mobile navigation experience',
  'Surface stale integration credentials',
  'Improve search ranking for issue keys',
  'Audit cross-workspace authorization boundaries',
  'Build the first-run setup checklist',
  'Support bulk assignment in the issue list',
  'Add structured logging to route handlers',
  'Review focus states across dialog components',
  'Create a reusable file attachment viewer',
  'Add notification preference controls',
  'Write integration tests for role boundaries',
  'Improve error copy for failed API requests',
  'Refactor the command menu into a shared primitive',
  'Add optimistic updates to board transitions',
  'Implement transactional issue version checks',
  'Add milestone progress to project views',
  'Reduce layout shifts in loading states',
  'Make chart data available to screen readers',
  'Implement signed GitHub webhook processing',
  'Add cache controls to authenticated responses',
  'Test attachment limits and content types',
  'Tune database indexes for backlog filtering',
  'Add project health summaries',
  'Improve sprint rollover behavior',
  'Publish the engineering setup guide',
  'Normalize labels across project templates',
  'Add API examples to the developer guide',
  'Handle duplicate webhook deliveries',
  'Review responsive table interactions',
  'Create the release readiness checklist',
  'Implement a durable notifications inbox',
  'Add workspace-scoped audit history',
  'Test sprint capacity calculations',
  'Reduce unnecessary navigation requests',
  'Improve assignment notifications',
  'Validate imported issue descriptions',
];
async function seedAttempt(workspaceId: string, reset: boolean) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId} FOR UPDATE`;
      let members = await tx.membership.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'asc' },
      });
      if (!reset && members.length && (await tx.issue.count({ where: { workspaceId } }))) {
        return (members.find((m) => m.role === 'OWNER') || members[0]).id;
      }
      if (reset) {
        await tx.issue.deleteMany({ where: { workspaceId } });
        await tx.pullRequest.deleteMany({ where: { workspaceId } });
        await tx.project.deleteMany({ where: { workspaceId } });
        await tx.sprint.deleteMany({ where: { workspaceId } });
        await tx.team.deleteMany({ where: { workspaceId } });
        await tx.label.deleteMany({ where: { workspaceId } });
        await tx.activity.deleteMany({ where: { workspaceId } });
        await tx.notification.deleteMany({ where: { workspaceId } });
      }
      if (members.length < 4) {
        for (const [i, name] of [
          'Alex Morgan',
          'Sam Rivera',
          'Jordan Lee',
          'Taylor Chen',
        ].entries()) {
          if (i < members.length) continue;
          const user = await tx.user.create({
            data: {
              email: `demo-${randomBytes(12).toString('hex')}@example.invalid`,
              name,
              passwordHash: randomBytes(64).toString('hex'),
              demo: true,
            },
          });
          await tx.membership.create({
            data: {
              workspaceId,
              userId: user.id,
              role: i === 0 ? 'OWNER' : i === 3 ? 'VIEWER' : 'MEMBER',
            },
          });
        }
        members = await tx.membership.findMany({
          where: { workspaceId },
          orderBy: { createdAt: 'asc' },
        });
      }
      const owner = members.find((m) => m.role === 'OWNER') || members[0];
      const editors = members.filter((m) => m.role !== 'VIEWER');
      const product = await tx.team.create({
        data: { workspaceId, name: 'Product Engineering', key: 'ENG' },
      });
      const platform = await tx.team.create({
        data: { workspaceId, name: 'Platform', key: 'PLT' },
      });
      await tx.teamMember.createMany({
        data: [
          ...members.map((m) => ({
            teamId: product.id,
            membershipId: m.id,
            capacity: m.role === 'VIEWER' ? 0 : 20,
          })),
          ...editors
            .slice(0, 2)
            .map((m) => ({ teamId: platform.id, membershipId: m.id, capacity: 15 })),
        ],
      });
      const projects = await Promise.all(
        [
          {
            name: 'Customer portal',
            description: 'A faster, more thoughtful experience for every customer.',
            color: '#6c83c9',
            teamId: product.id,
            start: -40,
            end: 28,
          },
          {
            name: 'Public API v2',
            description: 'Clear contracts, predictable behavior and useful developer tools.',
            color: '#be945b',
            teamId: platform.id,
            start: -25,
            end: 40,
          },
          {
            name: 'Design system',
            description: 'The foundations for a consistent product experience.',
            color: '#8f77b3',
            teamId: product.id,
            start: -30,
            end: 18,
          },
        ].map((p) =>
          tx.project.create({
            data: {
              workspaceId,
              teamId: p.teamId,
              name: p.name,
              description: p.description,
              color: p.color,
              startDate: day(p.start),
              targetDate: day(p.end),
            },
          }),
        ),
      );
      const milestones = await Promise.all(
        projects.map((p) =>
          tx.milestone.create({
            data: {
              workspaceId,
              projectId: p.id,
              name: p.name === 'Customer portal' ? 'Private beta' : 'Foundation release',
              dueDate: day(14),
            },
          }),
        ),
      );
      const oldA = await tx.sprint.create({
        data: {
          workspaceId,
          teamId: product.id,
          name: 'Cycle 21',
          goal: 'Make the foundations reliable.',
          status: 'COMPLETED',
          startDate: day(-34),
          endDate: day(-20),
          startedAt: day(-34),
          completedAt: day(-20),
        },
      });
      const oldB = await tx.sprint.create({
        data: {
          workspaceId,
          teamId: product.id,
          name: 'Cycle 22',
          goal: 'Ship the first end-to-end experience.',
          status: 'COMPLETED',
          startDate: day(-20),
          endDate: day(-6),
          startedAt: day(-20),
          completedAt: day(-6),
        },
      });
      const active = await tx.sprint.create({
        data: {
          workspaceId,
          teamId: product.id,
          name: 'Cycle 23',
          goal: 'Bring clarity to the customer experience.',
          status: 'ACTIVE',
          startDate: day(-6),
          endDate: day(8),
          startedAt: day(-6),
        },
      });
      await tx.sprint.create({
        data: {
          workspaceId,
          teamId: product.id,
          name: 'Cycle 24',
          goal: 'A little faster, a lot more resilient.',
          startDate: day(8),
          endDate: day(22),
        },
      });
      await tx.label.createMany({
        data: [
          { workspaceId, name: 'feature', color: '#6c83c9' },
          { workspaceId, name: 'bug', color: '#bf7478' },
          { workspaceId, name: 'improvement', color: '#b59866' },
          { workspaceId, name: 'design', color: '#987db6' },
          { workspaceId, name: 'infrastructure', color: '#6b9a8d' },
        ],
      });
      let activePoints = 0;
      let oldAPoints = 0;
      let oldBPoints = 0;
      for (let i = 0; i < titles.length; i++) {
        const project = projects[i % projects.length];
        const team = project.teamId === platform.id ? platform : product;
        const seq = await tx.team.update({
          where: { id: team.id },
          data: { counter: { increment: 1 } },
        });
        const status: IssueStatus =
          i < 8
            ? 'BACKLOG'
            : i < 16
              ? 'TODO'
              : i < 25
                ? 'IN_PROGRESS'
                : i < 31
                  ? 'IN_REVIEW'
                  : 'DONE';
        const points = [1, 2, 3, 5, 8][i % 5];
        const isProduct = team.id === product.id;
        const sprintId = isProduct
          ? i < 8
            ? null
            : i < 40
              ? active.id
              : i < 44
                ? oldA.id
                : oldB.id
          : null;
        if (sprintId === active.id) activePoints += points;
        if (sprintId === oldA.id) oldAPoints += points;
        if (sprintId === oldB.id) oldBPoints += points;
        const finished =
          status === 'DONE'
            ? day(sprintId === oldA.id ? -22 : sprintId === oldB.id ? -8 : -(i % 5))
            : null;
        const assignee =
          team.id === platform.id
            ? editors[i % Math.min(2, editors.length)]
            : editors[i % editors.length];
        const issue = await tx.issue.create({
          data: {
            workspaceId,
            teamId: team.id,
            number: seq.counter,
            title: titles[i],
            description: `### Context\n${titles[i]} is part of the ${project.name} initiative.\n\n### Acceptance criteria\n- The primary flow works with persistent data.\n- Permissions and error states are covered.\n- The change is tested and documented.`,
            status,
            priority: [3, 2, 3, 4, 1][i % 5],
            points,
            position: i,
            labels: [['feature', 'improvement', 'bug', 'design', 'infrastructure'][i % 5]],
            assigneeId: assignee.id,
            creatorId: owner.id,
            projectId: project.id,
            sprintId,
            milestoneId: milestones[i % 3].id,
            createdAt: day(-36 + (i % 10)),
            startedAt: ['IN_PROGRESS', 'IN_REVIEW', 'DONE'].includes(status)
              ? day(finished ? Math.round((+finished - +day(0)) / 86400000) - 3 : -3)
              : null,
            completedAt: finished,
          },
        });
        await tx.activity.create({
          data: {
            workspaceId,
            issueId: issue.id,
            actorId: owner.id,
            action: 'issue.created',
            detail: `Created ${team.key}-${seq.counter}`,
            metadata: { before: null, after: { status: 'TODO', points, sprintId } },
            createdAt: day(-36 + (i % 10)),
          },
        });
        if (finished && sprintId === active.id)
          await tx.activity.create({
            data: {
              workspaceId,
              issueId: issue.id,
              actorId: assignee.id,
              action: 'issue.status',
              detail: 'Moved to Done',
              metadata: {
                before: { status: 'IN_REVIEW', points, sprintId },
                after: { status: 'DONE', points, sprintId },
              },
              createdAt: finished,
            },
          });
        if (i === 18) {
          await tx.comment.create({
            data: {
              workspaceId,
              issueId: issue.id,
              authorId: editors[1].id,
              body: 'The API contract is ready for review. I’ve added the edge cases to the acceptance criteria.',
              createdAt: day(-1),
            },
          });
          await tx.notification.create({
            data: {
              workspaceId,
              memberId: owner.id,
              issueId: issue.id,
              title: 'Sam mentioned a review',
              text: 'The API contract is ready for a closer look.',
            },
          });
        }
        if (i === 25)
          await tx.pullRequest.create({
            data: {
              workspaceId,
              issueId: issue.id,
              number: 114,
              repository: 'example/customer-portal',
              title: 'Improve the customer workspace experience',
              state: 'OPEN',
              source: 'DEMO',
            },
          });
      }
      await tx.sprint.update({
        where: { id: active.id },
        data: { plannedPoints: activePoints, initialRemaining: activePoints },
      });
      await tx.sprint.update({
        where: { id: oldA.id },
        data: {
          plannedPoints: oldAPoints + 8,
          initialRemaining: oldAPoints + 8,
          completedPoints: oldAPoints,
        },
      });
      await tx.sprint.update({
        where: { id: oldB.id },
        data: {
          plannedPoints: oldBPoints + 5,
          initialRemaining: oldBPoints + 5,
          completedPoints: oldBPoints,
        },
      });
      await tx.activity.create({
        data: {
          workspaceId,
          actorId: owner.id,
          action: reset ? 'demo.reset' : 'demo.created',
          detail: 'Synthetic workspace data. No real team, repository or client data is connected.',
          metadata: Prisma.JsonNull,
        },
      });
      return owner.id;
    },
    { timeout: 20000, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}

export async function seedDemo(workspaceId: string, reset = false): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await seedAttempt(workspaceId, reset);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034' &&
        attempt < 3
      )
        continue;
      throw error;
    }
  }
  throw new Error('Demo creation could not complete after concurrent database updates.');
}
