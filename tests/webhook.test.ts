import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { db } from '../src/lib/db';
import { POST } from '../src/app/api/github/webhook/route';
if (!new URL(process.env.DATABASE_URL || 'postgresql://invalid/invalid').pathname.endsWith('_test'))
  throw new Error('Webhook tests require a dedicated _test database.');
test('signed pull request ingestion scopes repository workspaces, links issue keys and deduplicates deliveries', async () => {
  const previous = process.env.GITHUB_WEBHOOK_SECRET;
  process.env.GITHUB_WEBHOOK_SECRET = randomUUID();
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const repository = 'synthetic/' + randomUUID();
  const delivery = randomUUID();
  const spaces: string[] = [];
  try {
    for (const demo of [false, true]) {
      const w = await db.workspace.create({ data: { name: 'Synthetic webhook fixture', demo } });
      spaces.push(w.id);
      const team = await db.team.create({
        data: { workspaceId: w.id, key: 'ENG', name: 'Engineering' },
      });
      await db.issue.create({
        data: {
          workspaceId: w.id,
          teamId: team.id,
          number: 1,
          title: 'Synthetic linked work',
          labels: [],
        },
      });
      await db.gitHubConnection.create({
        data: {
          workspaceId: w.id,
          repository,
          login: 'synthetic',
          encryptedToken: 'unused-by-ingestion',
        },
      });
    }
    const body = JSON.stringify({
      repository: { full_name: repository },
      pull_request: {
        number: 12,
        title: 'ENG-1 Synthetic change',
        body: 'Synthetic acceptance fixture',
        state: 'closed',
        merged: true,
        html_url: `https://github.com/${repository}/pull/12`,
      },
    });
    const signature = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
    const req = (sig = signature) =>
      new Request('http://127.0.0.1:3202/api/github/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-github-delivery': delivery,
          'x-github-event': 'pull_request',
          'x-hub-signature-256': sig,
        },
        body,
      });
    assert.equal((await POST(req('sha256=' + '0'.repeat(64)))).status, 403);
    assert.equal(await db.webhookDelivery.count({ where: { id: delivery } }), 0);
    const result = await POST(req());
    assert.equal(result.status, 200);
    assert.equal((await result.json()).processed, 1);
    assert.equal((await (await POST(req())).json()).duplicate, true);
    const records = await db.pullRequest.findMany({ where: { repository } });
    assert.equal(records.length, 1);
    assert.equal(records[0].workspaceId, spaces[0]);
    assert.equal(records[0].state, 'MERGED');
    assert.ok(records[0].issueId);
    assert.equal(records[0].source, 'GITHUB');
  } finally {
    await db.workspace.deleteMany({ where: { id: { in: spaces } } });
    await db.webhookDelivery.deleteMany({ where: { id: delivery } });
    if (previous === undefined) delete process.env.GITHUB_WEBHOOK_SECRET;
    else process.env.GITHUB_WEBHOOK_SECRET = previous;
    await db.$disconnect();
  }
});
