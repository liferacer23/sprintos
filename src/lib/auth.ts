import { createHash, randomBytes, scrypt as rawScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { db } from './db';
import { HttpError } from './http';
const scrypt = promisify(rawScrypt);
const cookieName = 'sprintos_session';
export const hashToken = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password: string, value: string) {
  const [salt, expected] = value.split(':');
  if (!salt || !expected) return false;
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  const bytes = Buffer.from(expected, 'hex');
  return hash.length === bytes.length && timingSafeEqual(hash, bytes);
}
export async function createSession(membershipId: string, replaceSessionId?: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 7 * 86400000);
  await db.$transaction(async (tx) => {
    await tx.session.create({ data: { tokenHash: hashToken(token), membershipId, expiresAt } });
    if (replaceSessionId) await tx.session.deleteMany({ where: { id: replaceSessionId } });
  });
  const local =
    process.env.APP_URL &&
    new URL(process.env.APP_URL).hostname === '127.0.0.1' &&
    new URL(process.env.APP_URL).protocol === 'http:';
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' && !local,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}
export async function sessionFromToken(token: string) {
  const s = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { membership: { include: { user: true, workspace: true } } },
  });
  if (
    !s ||
    s.expiresAt < new Date() ||
    (s.membership.workspace.expiresAt && s.membership.workspace.expiresAt < new Date())
  )
    throw new HttpError(401, 'Your session has expired. Sign in or open a new demo.');
  const m = s.membership;
  return {
    sessionId: s.id,
    memberId: m.id,
    userId: m.userId,
    workspaceId: m.workspaceId,
    role: m.role,
    demo: m.workspace.demo,
    user: { id: m.user.id, name: m.user.name, email: m.user.email },
    workspace: m.workspace,
  };
}
export type Actor = Awaited<ReturnType<typeof sessionFromToken>>;
export async function requireSession() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) throw new HttpError(401, 'Sign in or open a demo to continue.');
  return sessionFromToken(token);
}
export function requireEditor(actor: Actor) {
  if (actor.role === 'VIEWER')
    throw new HttpError(403, 'This workspace role is read-only. Ask an owner for editing access.');
}
export function requireAdmin(actor: Actor) {
  if (!['OWNER', 'ADMIN'].includes(actor.role))
    throw new HttpError(403, 'Only workspace owners and admins can make this change.');
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(cookieName);
}
export async function rateLimit(req: Request, kind: string, limit: number, minutes = 15) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const window = Math.floor(Date.now() / (minutes * 60000));
  const key = hashToken(`${kind}:${ip}:${window}`);
  const bucket = await db.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, expiresAt: new Date((window + 1) * minutes * 60000) },
    update: { count: { increment: 1 } },
  });
  if (bucket.count > limit) throw new HttpError(429, 'Too many attempts. Please try again later.');
}
