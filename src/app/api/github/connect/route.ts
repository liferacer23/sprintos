import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireSession, requireAdmin, hashToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { encryptToken } from '@/lib/github';
import { failure, HttpError } from '@/lib/http';
export async function GET() {
  try {
    const actor = await requireSession();
    requireAdmin(actor);
    if (actor.demo) throw new HttpError(403, 'Connect GitHub from a private workspace.');
    if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET || !process.env.APP_URL)
      throw new HttpError(
        503,
        'GitHub OAuth is not configured. Add the client ID, secret, encryption key and canonical app URL.',
      );
    encryptToken('configuration-check');
    const state = randomBytes(32).toString('hex');
    await db.oAuthState.create({
      data: {
        workspaceId: actor.workspaceId,
        memberId: actor.memberId,
        tokenHash: hashToken(state),
        expiresAt: new Date(Date.now() + 10 * 60000),
      },
    });
    (await cookies()).set('sprintos_oauth', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure:
        process.env.NODE_ENV === 'production' &&
        !process.env.APP_URL.startsWith('http://127.0.0.1:'),
      path: '/api/github',
      maxAge: 600,
    });
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID);
    url.searchParams.set('redirect_uri', process.env.APP_URL + '/api/github/callback');
    url.searchParams.set('scope', 'read:user repo');
    url.searchParams.set('state', state);
    return NextResponse.redirect(url);
  } catch (e) {
    return failure(e);
  }
}
