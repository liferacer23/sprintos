import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { z } from 'zod';
import { db } from './db';
import { HttpError } from './http';
import { requireAdmin, type Actor } from './auth';
export function encryptToken(token: string, key = process.env.INTEGRATION_KEY) {
  if (!key || !/^[a-f0-9]{64}$/i.test(key))
    throw new HttpError(503, 'Configure a 32-byte INTEGRATION_KEY before connecting GitHub.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join(
    '.',
  );
}
export function decryptToken(value: string, key = process.env.INTEGRATION_KEY) {
  if (!key || !/^[a-f0-9]{64}$/i.test(key))
    throw new HttpError(503, 'GitHub token encryption is not configured.');
  const [iv, tag, encrypted] = value.split('.');
  if (!iv || !tag || !encrypted)
    throw new HttpError(503, 'The GitHub connection needs to be reconnected.');
  const cipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), Buffer.from(iv, 'hex'));
  cipher.setAuthTag(Buffer.from(tag, 'hex'));
  return Buffer.concat([cipher.update(Buffer.from(encrypted, 'hex')), cipher.final()]).toString(
    'utf8',
  );
}
export function validSignature(payload: string, signature: string | null, secret: string) {
  if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex');
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
export async function githubRequest(path: string, token: string) {
  if (
    !/^\/repos\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/issues(?:\?.*)?)?$/.test(path) &&
    path !== '/user'
  )
    throw new HttpError(400, 'Unsupported GitHub API path.');
  const response = await fetch('https://api.github.com' + path, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  if (!response.ok)
    throw new HttpError(
      response.status === 403 || response.status === 429 ? 429 : 502,
      response.status === 403 || response.status === 429
        ? 'GitHub access is limited or rate-limited. Retry after the provider reset.'
        : 'GitHub is unavailable or this account cannot access that repository.',
    );
  return response.json() as Promise<unknown>;
}
export async function connection(actor: Actor) {
  requireAdmin(actor);
  if (actor.demo)
    throw new HttpError(
      403,
      'Connect GitHub from a private workspace. Demo integration records are synthetic.',
    );
  const c = await db.gitHubConnection.findUnique({ where: { workspaceId: actor.workspaceId } });
  if (!c) throw new HttpError(409, 'Connect GitHub first.');
  return { ...c, token: decryptToken(c.encryptedToken) };
}
export async function verifyRepository(actor: Actor, repository: string) {
  const c = await connection(actor);
  const result = z
    .object({ full_name: z.string(), permissions: z.object({ pull: z.boolean() }).optional() })
    .safeParse(await githubRequest('/repos/' + repository, c.token));
  if (
    !result.success ||
    result.data.full_name.toLowerCase() !== repository.toLowerCase() ||
    result.data.permissions?.pull === false
  )
    throw new HttpError(403, 'This GitHub account cannot read the selected repository.');
}
const remoteIssue = z.object({
  number: z.number().int().positive(),
  title: z.string().max(1000),
  body: z.string().nullable(),
  state: z.enum(['open', 'closed']),
  pull_request: z.unknown().optional(),
  html_url: z.url(),
});
export async function syncIssues(actor: Actor, teamId: string) {
  const c = await connection(actor);
  if (!c.repository) throw new HttpError(409, 'Choose a repository first.');
  const t = await db.team.findFirst({ where: { id: teamId, workspaceId: actor.workspaceId } });
  if (!t) throw new HttpError(404, 'Team not found.');
  const parsed = z
    .array(remoteIssue)
    .safeParse(
      await githubRequest(`/repos/${c.repository}/issues?state=all&per_page=100`, c.token),
    );
  if (!parsed.success) throw new HttpError(502, 'GitHub returned an unrecognized issue payload.');
  const issues = parsed.data.filter((i) => !i.pull_request);
  let added = 0,
    updated = 0;
  await db.$transaction(
    async (tx) => {
      for (const remote of issues) {
        const key = `${c.repository}#${remote.number}`;
        const existing = await tx.issue.findUnique({
          where: { workspaceId_githubKey: { workspaceId: actor.workspaceId, githubKey: key } },
        });
        const title = remote.title.slice(0, 200);
        const description = (remote.body || '').slice(0, 19800) + `\n\nSource: ${remote.html_url}`;
        if (existing) {
          const status =
            remote.state === 'closed'
              ? 'DONE'
              : ['DONE', 'CANCELLED'].includes(existing.status)
                ? 'BACKLOG'
                : existing.status;
          if (
            existing.title === title &&
            existing.description === description &&
            existing.status === status
          )
            continue;
          const changed = await tx.issue.update({
            where: { id: existing.id },
            data: {
              title,
              description,
              status,
              completedAt: remote.state === 'closed' ? existing.completedAt || new Date() : null,
              version: { increment: 1 },
            },
          });
          await tx.activity.create({
            data: {
              workspaceId: actor.workspaceId,
              actorId: actor.memberId,
              issueId: existing.id,
              action: 'github.issue.updated',
              detail: 'updated from the connected GitHub repository.',
              metadata: {
                before: {
                  status: existing.status,
                  points: existing.points,
                  sprintId: existing.sprintId,
                },
                after: {
                  status: changed.status,
                  points: changed.points,
                  sprintId: changed.sprintId,
                },
              },
            },
          });
          updated++;
        } else {
          const team = await tx.team.update({
            where: { id: teamId },
            data: { counter: { increment: 1 } },
          });
          await tx.issue.create({
            data: {
              workspaceId: actor.workspaceId,
              teamId,
              creatorId: actor.memberId,
              number: team.counter,
              position: team.counter,
              title: remote.title.slice(0, 200),
              description: (remote.body || '').slice(0, 19800) + `\n\nSource: ${remote.html_url}`,
              status: remote.state === 'closed' ? 'DONE' : 'BACKLOG',
              completedAt: remote.state === 'closed' ? new Date() : null,
              labels: [],
              githubKey: key,
            },
          });
          added++;
        }
      }
      await tx.activity.create({
        data: {
          workspaceId: actor.workspaceId,
          actorId: actor.memberId,
          action: 'github.synced',
          detail: `Synced up to 100 repository issues: ${added} created, ${updated} updated.`,
        },
      });
    },
    { timeout: 15000 },
  );
  return {
    message: `GitHub sync: ${added} created, ${updated} updated. Latest 100 repository entries inspected.`,
  };
}
