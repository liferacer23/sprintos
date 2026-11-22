import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db } from '../src/lib/db';
import { hashToken, sessionFromToken } from '../src/lib/auth';
import { execute, getData, getIssue } from '../src/lib/service';
import { actionSchema } from '../src/lib/validation';
import { seedDemo } from '../src/lib/seed';
if (!new URL(process.env.DATABASE_URL || 'postgresql://invalid/invalid').pathname.endsWith('_test'))
  throw new Error('Database tests require a dedicated _test database.');
test('workspace roles, cross-tenant references, versions, sprint concurrency, rollover, invitations and demo reset use real PostgreSQL', async () => {
  const users: string[] = [],
    spaces: string[] = [];
  async function actor(name: string, demo = false) {
    const u = await db.user.create({
      data: {
        name,
        email: `${randomUUID()}@example.test`,
        passwordHash: 'synthetic-not-a-login',
        demo,
        memberships: { create: { role: 'OWNER', workspace: { create: { name, demo } } } },
      },
      include: { memberships: true },
    });
    users.push(u.id);
    spaces.push(u.memberships[0].workspaceId);
    const token = randomUUID();
    await db.session.create({
      data: {
        membershipId: u.memberships[0].id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    return sessionFromToken(token);
  }
  try {
    const a = await actor('Synthetic owner'),
      b = await actor('Foreign owner'),
      d = await actor('Synthetic demo', true);
    const run = (who: typeof a, payload: unknown) => execute(who, actionSchema.parse(payload));
    const team = await run(a, { action: 'team.create', name: 'Engineering', key: 'ENG' });
    const foreignTeam = await run(b, {
      action: 'team.create',
      name: 'Foreign engineering',
      key: 'EXT',
    });
    assert.ok(team.id);
    const teamId = team.id!;
    const base = {
      action: 'issue.create',
      teamId,
      title: 'Synthetic issue',
      status: 'TODO',
      priority: 2,
      points: 3,
    };
    const created = await run(a, base);
    assert.ok(created.id);
    const first = await getIssue(a, created.id!);
    assert.equal(first.issue.key, 'ENG-1');
    await assert.rejects(() => getIssue(b, created.id!));
    await assert.rejects(() => run(b, { ...base, teamId }));
    await assert.rejects(() => run(a, { ...base, teamId: foreignTeam.id }));
    await run(a, { action: 'issue.move', id: created.id, version: 0, status: 'IN_PROGRESS' });
    await assert.rejects(
      () => run(a, { action: 'issue.move', id: created.id, version: 0, status: 'DONE' }),
      /changed elsewhere/,
    );
    assert.equal((await getIssue(a, created.id!)).issue.status, 'IN_PROGRESS');
    const comment = await run(a, {
      action: 'comment.create',
      issueId: created.id,
      body: 'Synthetic review context',
    });
    assert.ok(comment);
    assert.equal((await getIssue(a, created.id!)).comments.length, 1);
    const subtask = await run(a, {
      ...base,
      title: 'Synthetic subtask',
      parentId: created.id,
      points: 0,
    });
    assert.equal((await getIssue(a, created.id!)).subtasks.length, 1);
    await assert.rejects(() => run(a, { ...base, parentId: subtask.id }));
    const now = new Date().toISOString().slice(0, 10),
      later = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const s1 = await run(a, {
      action: 'sprint.create',
      teamId,
      name: 'First sprint',
      goal: 'Ship a coherent increment',
      startDate: now,
      endDate: later,
    });
    const s2 = await run(a, {
      action: 'sprint.create',
      teamId,
      name: 'Concurrent sprint',
      goal: 'Another focused increment',
      startDate: now,
      endDate: later,
    });
    const issue = await getIssue(a, created.id!);
    await run(a, {
      ...issue.issue,
      action: 'issue.update',
      id: issue.issue.id,
      version: issue.issue.version,
      sprintId: s1.id,
    });
    const cancelled = await run(a, {
      ...base,
      title: 'Keep this cancellation',
      status: 'CANCELLED',
      sprintId: s1.id,
    });
    const done = await run(a, {
      ...base,
      title: 'Completed work',
      status: 'DONE',
      sprintId: s1.id,
      points: 5,
    });
    const races = await Promise.allSettled([
      run(a, { action: 'sprint.start', id: s1.id }),
      run(a, { action: 'sprint.start', id: s2.id }),
    ]);
    assert.equal(races.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await db.sprint.count({ where: { teamId, status: 'ACTIVE' } }), 1);
    const active = await db.sprint.findFirstOrThrow({ where: { teamId, status: 'ACTIVE' } });
    if (active.id !== s1.id) {
      await run(a, { action: 'sprint.complete', id: active.id });
      await run(a, { action: 'sprint.start', id: s1.id });
    }
    await run(a, { action: 'sprint.complete', id: s1.id });
    assert.equal((await getIssue(a, created.id!)).issue.sprintId, null);
    assert.equal((await getIssue(a, cancelled.id!)).issue.status, 'CANCELLED');
    assert.equal((await getIssue(a, done.id!)).issue.status, 'DONE');
    assert.equal((await db.sprint.findUniqueOrThrow({ where: { id: s1.id } })).completedPoints, 5);
    const invitation = await run(a, {
      action: 'invitation.create',
      email: b.user.email,
      role: 'VIEWER',
    });
    assert.ok(invitation.inviteToken);
    const joined = await run(b, { action: 'invitation.accept', token: invitation.inviteToken });
    assert.ok(joined.membershipId);
    const token = randomUUID();
    await db.session.create({
      data: {
        tokenHash: hashToken(token),
        membershipId: joined.membershipId!,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    const viewer = await sessionFromToken(token);
    assert.equal(viewer.role, 'VIEWER');
    assert.equal((await getIssue(viewer, created.id!)).issue.id, created.id);
    await assert.rejects(() => run(viewer, base), /read-only/);
    await assert.rejects(() =>
      run(b, { action: 'invitation.accept', token: invitation.inviteToken }),
    );
    await assert.rejects(() => run(a, { action: 'member.role', id: a.memberId, role: 'VIEWER' }));
    await assert.rejects(() => run(a, { action: 'demo.reset' }));
    const ownerDemo = await seedDemo(d.workspaceId);
    assert.ok(ownerDemo);
    await seedDemo(d.workspaceId, true);
    const seeded = await getData(d);
    assert.equal(seeded.projects.length, 3);
    assert.equal(seeded.issues.length, 48);
    assert.equal((await getData(a)).teams.length, 1);
    await run(a, { action: 'issue.delete', id: created.id });
    await assert.rejects(() => getIssue(a, subtask.id!));
  } finally {
    await db.workspace.deleteMany({ where: { id: { in: spaces } } });
    await db.user.deleteMany({
      where: { OR: [{ id: { in: users } }, { demo: true, memberships: { none: {} } }] },
    });
    await db.$disconnect();
  }
});
