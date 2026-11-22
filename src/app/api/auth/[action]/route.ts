import { z } from 'zod';
import { db } from '@/lib/db';
import { body, failure, HttpError, json } from '@/lib/http';
import { createSession, hashPassword, logout, rateLimit, verifyPassword } from '@/lib/auth';
import { seedDemo } from '@/lib/seed';
const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(200)),
  password: z.string().min(12, 'Use at least 12 characters.').max(128),
  name: z.string().trim().min(1).max(80).optional(),
});
export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await params;
    if (!['demo', 'register', 'login', 'logout'].includes(action))
      throw new HttpError(404, 'Route not found.');
    const input = await body(req);
    if (action === 'logout') {
      await logout();
      return json({ ok: true });
    }
    await rateLimit(req, action, action === 'demo' ? 40 : 15);
    if (action === 'demo') {
      const workspace = await db.workspace.create({
        data: { name: 'Orbit Studio', demo: true, expiresAt: new Date(Date.now() + 7 * 86400000) },
      });
      try {
        const member = await seedDemo(workspace.id);
        await createSession(member);
      } catch (e) {
        await db.workspace.delete({ where: { id: workspace.id } });
        throw e;
      }
      return json({ ok: true }, 201);
    }
    const c = credentials.parse(input);
    if (action === 'register') {
      const passwordHash = await hashPassword(c.password);
      const user = await db.user.create({
        data: {
          name: c.name || 'Member',
          email: c.email,
          passwordHash,
          memberships: {
            create: {
              role: 'OWNER',
              workspace: { create: { name: `${c.name || 'My'} workspace` } },
            },
          },
        },
        include: { memberships: true },
      });
      await createSession(user.memberships[0].id);
      return json({ ok: true }, 201);
    }
    const user = await db.user.findUnique({
      where: { email: c.email },
      include: {
        memberships: {
          where: { workspace: { demo: false } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    const valid = await verifyPassword(
      c.password,
      user?.passwordHash || '00000000000000000000000000000000:' + '00'.repeat(64),
    );
    if (!user || user.demo || !valid || !user.memberships.length)
      throw new HttpError(401, 'Email or password is incorrect.');
    await createSession(user.memberships[0].id);
    return json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
