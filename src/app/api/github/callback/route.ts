import { z } from 'zod';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireSession, requireAdmin, hashToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { encryptToken, githubRequest } from '@/lib/github';
import { failure, HttpError } from '@/lib/http';
export async function GET(req: Request) {
  try {
    const actor = await requireSession();
    requireAdmin(actor);
    const params = new URL(req.url).searchParams;
    const state = params.get('state');
    const code = params.get('code');
    const jar = await cookies();
    if (!state || state !== jar.get('sprintos_oauth')?.value || !code)
      throw new HttpError(403, 'OAuth state validation failed. Start the connection again.');
    const stored = await db.oAuthState.findUnique({ where: { tokenHash: hashToken(state) } });
    if (
      !stored ||
      stored.workspaceId !== actor.workspaceId ||
      stored.memberId !== actor.memberId ||
      stored.expiresAt < new Date()
    )
      throw new HttpError(403, 'The OAuth request is invalid or expired.');
    await db.oAuthState.delete({ where: { id: stored.id } });
    jar.delete({ name: 'sprintos_oauth', path: '/api/github' });
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: process.env.APP_URL + '/api/github/callback',
      }),
      signal: AbortSignal.timeout(10000),
    });
    const result = z.object({ access_token: z.string().min(1) }).safeParse(await response.json());
    if (!response.ok || !result.success)
      throw new HttpError(
        502,
        'GitHub did not return an access token. Start the connection again.',
      );
    const user = z
      .object({ login: z.string().min(1) })
      .safeParse(await githubRequest('/user', result.data.access_token));
    if (!user.success) throw new HttpError(502, 'GitHub returned an invalid profile.');
    const encryptedToken = encryptToken(result.data.access_token);
    await db.gitHubConnection.upsert({
      where: { workspaceId: actor.workspaceId },
      create: { workspaceId: actor.workspaceId, login: user.data.login, encryptedToken },
      update: { login: user.data.login, encryptedToken },
    });
    return NextResponse.redirect(process.env.APP_URL + '/app/settings');
  } catch (e) {
    return failure(e);
  }
}
