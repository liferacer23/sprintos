import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { burndown, cycleTime, remaining, validTransition } from '../src/lib/analytics';
import { encryptToken, decryptToken, validSignature } from '../src/lib/github';
import { safeFilename, validateAttachment } from '../src/lib/attachments';
import { date, actionSchema } from '../src/lib/validation';
test('burndown includes scope additions, removals and reopened work without inventing future observations', () => {
  const sprint = {
    id: 's',
    startDate: new Date('2026-01-01'),
    startedAt: new Date('2026-01-01'),
    endDate: new Date('2026-01-05'),
    initialRemaining: 10,
  };
  const todo = { status: 'TODO', points: 3, sprintId: 's' };
  const done = { ...todo, status: 'DONE' };
  const rows = burndown(
    sprint,
    [
      { at: new Date('2026-01-02T12:00:00Z'), before: todo, after: done },
      { at: new Date('2026-01-03T12:00:00Z'), before: done, after: todo },
      { at: new Date('2026-01-03T13:00:00Z'), before: null, after: { ...todo, points: 5 } },
      { at: new Date('2026-01-03T14:00:00Z'), before: { ...todo, points: 2 }, after: null },
    ],
    new Date('2026-01-03T20:00:00Z'),
  );
  assert.equal(rows[0].remaining, 10);
  assert.equal(rows[1].remaining, 7);
  assert.equal(rows[2].remaining, 13);
  assert.equal(rows[3].remaining, null);
  assert.equal(rows.at(-1)?.ideal, 0);
  assert.equal(remaining(done, 's'), 0);
  assert.equal(remaining(todo, 'different'), 0);
});
test('cycle time requires valid start/completion pairs and computes an even-sample median', () => {
  const result = cycleTime([
    { startedAt: new Date('2026-01-01'), completedAt: new Date('2026-01-02') },
    { startedAt: new Date('2026-01-01'), completedAt: new Date('2026-01-04') },
    { startedAt: null, completedAt: new Date('2026-01-03') },
  ]);
  assert.deepEqual(result, { count: 2, median: 48, average: 48 });
  assert.equal(validTransition('CANCELLED', 'DONE'), false);
  assert.equal(validTransition('CANCELLED', 'TODO'), true);
});
test('GitHub tokens are authenticated ciphertext with a fresh nonce and cannot be read with a different key', () => {
  const key = 'ab'.repeat(32);
  const a = encryptToken('synthetic-token', key),
    b = encryptToken('synthetic-token', key);
  assert.notEqual(a, b);
  assert.equal(a.includes('synthetic-token'), false);
  assert.equal(decryptToken(a, key), 'synthetic-token');
  assert.throws(() => decryptToken(a, 'cd'.repeat(32)));
});
test('GitHub webhook signatures reject tampering and missing signatures', () => {
  const raw = '{"synthetic":true}';
  const signature = 'sha256=' + createHmac('sha256', 'synthetic-secret').update(raw).digest('hex');
  assert.equal(validSignature(raw, signature, 'synthetic-secret'), true);
  assert.equal(validSignature(raw + 'x', signature, 'synthetic-secret'), false);
  assert.equal(validSignature(raw, null, 'synthetic-secret'), false);
});
test('attachment types are checked against content and names cannot become paths or headers', () => {
  assert.equal(safeFilename('../report\n.txt'), '.._report_.txt');
  assert.doesNotThrow(() =>
    validateAttachment(new TextEncoder().encode('Synthetic note'), 'text/plain'),
  );
  assert.throws(() => validateAttachment(new Uint8Array([0, 1, 2]), 'text/plain'));
  assert.throws(() =>
    validateAttachment(new TextEncoder().encode('<script>bad</script>'), 'image/png'),
  );
  assert.throws(() => validateAttachment(new Uint8Array(0), 'text/plain'));
});
test('issue and calendar input rejects impossible dates, unknown actions and invalid point values', () => {
  assert.equal(date.safeParse('2026-02-31').success, false);
  assert.equal(date.safeParse('2024-02-29').success, true);
  assert.equal(
    actionSchema.safeParse({ action: 'issue.move', id: 'test', version: -1, status: 'DONE' })
      .success,
    false,
  );
  assert.equal(actionSchema.safeParse({ action: 'unknown' }).success, false);
});
