import { timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { json } from '@/lib/http';
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get('authorization') || '';
  const expected = `Bearer ${secret}`;
  if (
    !secret ||
    Buffer.byteLength(header) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(header), Buffer.from(expected))
  )
    return json({ error: 'Unauthorized' }, 401);
  const now = new Date();
  const result = await db.$transaction([
    db.workspace.deleteMany({ where: { demo: true, expiresAt: { lt: now } } }),
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.oAuthState.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.webhookDelivery.deleteMany({
      where: { receivedAt: { lt: new Date(Date.now() - 14 * 86400000) } },
    }),
  ]);
  await db.user.deleteMany({ where: { demo: true, memberships: { none: {} } } });
  return json({ expiredDemos: result[0].count });
}
