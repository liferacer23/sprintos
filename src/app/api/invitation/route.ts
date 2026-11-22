import { requireSession, hashToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { failure, HttpError, json } from '@/lib/http';
export async function GET(req: Request) {
  try {
    const actor = await requireSession();
    const token = new URL(req.url).searchParams.get('token') || '';
    if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, 'Invalid invitation.');
    const invitation = await db.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { workspace: { select: { name: true } } },
    });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date())
      throw new HttpError(404, 'This invitation is invalid or expired.');
    if (invitation.email !== actor.user.email)
      throw new HttpError(403, 'Sign in with the email address this invitation was created for.');
    return json({
      workspace: invitation.workspace.name,
      role: invitation.role,
      email: invitation.email,
    });
  } catch (e) {
    return failure(e);
  }
}
