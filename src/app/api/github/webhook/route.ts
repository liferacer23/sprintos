import { z } from 'zod';
import { db } from '@/lib/db';
import { validSignature } from '@/lib/github';
import { failure, HttpError, json } from '@/lib/http';
export async function POST(req: Request) {
  try {
    if (!process.env.GITHUB_WEBHOOK_SECRET)
      throw new HttpError(503, 'GitHub webhook verification is not configured.');
    if (Number(req.headers.get('content-length') || 0) > 1_000_000)
      throw new HttpError(413, 'Webhook payload exceeds 1 MB.');
    const raw = await req.text();
    if (raw.length > 1_000_000) throw new HttpError(413, 'Webhook payload exceeds 1 MB.');
    if (
      !validSignature(
        raw,
        req.headers.get('x-hub-signature-256'),
        process.env.GITHUB_WEBHOOK_SECRET,
      )
    )
      throw new HttpError(403, 'Invalid webhook signature.');
    const delivery = req.headers.get('x-github-delivery');
    if (!delivery || !/^[a-f0-9-]{20,64}$/i.test(delivery))
      throw new HttpError(400, 'Missing delivery identifier.');
    if (req.headers.get('x-github-event') !== 'pull_request') return json({ ignored: true });
    const payload = z
      .object({
        repository: z.object({ full_name: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/) }),
        pull_request: z.object({
          number: z.number().int().positive(),
          title: z.string().max(1000),
          body: z.string().nullable(),
          state: z.enum(['open', 'closed']),
          merged: z.boolean().optional(),
          html_url: z.url(),
        }),
      })
      .parse(JSON.parse(raw));
    const url = new URL(payload.pull_request.html_url);
    if (
      url.origin !== 'https://github.com' ||
      !url.pathname.startsWith('/' + payload.repository.full_name + '/pull/')
    )
      throw new HttpError(400, 'Unexpected pull request URL.');
    const result = await db.$transaction(async (tx) => {
      const claimed = await tx.webhookDelivery.createMany({
        data: [{ id: delivery }],
        skipDuplicates: true,
      });
      if (!claimed.count) return { duplicate: true };
      const connections = await tx.gitHubConnection.findMany({
        where: { repository: payload.repository.full_name, workspace: { demo: false } },
      });
      for (const c of connections) {
        const match = (payload.pull_request.title + ' ' + (payload.pull_request.body || '')).match(
          /\b([A-Z]{2,6})-(\d+)\b/,
        );
        const issue = match
          ? await tx.issue.findFirst({
              where: {
                workspaceId: c.workspaceId,
                team: { key: match[1] },
                number: Number(match[2]),
              },
            })
          : null;
        const pr = payload.pull_request;
        await tx.pullRequest.upsert({
          where: {
            workspaceId_repository_number: {
              workspaceId: c.workspaceId,
              repository: payload.repository.full_name,
              number: pr.number,
            },
          },
          create: {
            workspaceId: c.workspaceId,
            issueId: issue?.id,
            repository: payload.repository.full_name,
            number: pr.number,
            title: pr.title.slice(0, 200),
            state: pr.merged ? 'MERGED' : pr.state.toUpperCase(),
            url: pr.html_url,
            source: 'GITHUB',
          },
          update: {
            issueId: issue?.id,
            title: pr.title.slice(0, 200),
            state: pr.merged ? 'MERGED' : pr.state.toUpperCase(),
            url: pr.html_url,
            updatedAt: new Date(),
          },
        });
      }
      return { processed: connections.length };
    });
    return json(result);
  } catch (e) {
    return failure(e);
  }
}
