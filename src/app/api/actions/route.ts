import { requireSession, createSession } from '@/lib/auth';
import { execute } from '@/lib/service';
import { body, failure, json } from '@/lib/http';
import { actionSchema } from '@/lib/validation';
import { verifyRepository } from '@/lib/github';
export async function POST(req: Request) {
  try {
    const actor = await requireSession();
    const input = actionSchema.parse(await body(req));
    if (input.action === 'github.repository') await verifyRepository(actor, input.repository);
    const result = await execute(actor, input);
    if (result.membershipId) {
      await createSession(result.membershipId, actor.sessionId);
    }
    return json(result);
  } catch (e) {
    return failure(e);
  }
}
