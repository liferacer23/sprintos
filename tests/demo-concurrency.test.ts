import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/lib/db';
import { seedDemo } from '../src/lib/seed';
if (!new URL(process.env.DATABASE_URL || 'postgresql://invalid/invalid').pathname.endsWith('_test'))
  throw new Error('Separate test database required.');
test('concurrent demo creation stays isolated and repeated initialization is idempotent', async () => {
  const workspaces = await Promise.all(
    Array.from({ length: 4 }, () =>
      db.workspace.create({ data: { name: 'Concurrent synthetic demo', demo: true } }),
    ),
  );
  const ids = workspaces.map((w) => w.id);
  let userIds: string[] = [];
  try {
    const members = await Promise.all(ids.map((id) => seedDemo(id)));
    assert.equal(new Set(members).size, 4);
    assert.equal(await seedDemo(ids[0]), members[0]);
    for (const id of ids) assert.equal(await db.issue.count({ where: { workspaceId: id } }), 48);
  } finally {
    userIds = (
      await db.membership.findMany({
        where: { workspaceId: { in: ids } },
        select: { userId: true },
      })
    ).map((m) => m.userId);
    await db.workspace.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: userIds }, demo: true } });
    await db.$disconnect();
  }
});
