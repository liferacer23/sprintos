import { z } from 'zod';
import { requireSession, rateLimit } from '@/lib/auth';
import { syncIssues } from '@/lib/github';
import { body, failure, json } from '@/lib/http';
export async function POST(req: Request) {
  try {
    const actor = await requireSession();
    await rateLimit(req, 'github-sync', 10);
    const input = z.object({ teamId: z.string().min(1).max(100) }).parse(await body(req));
    return json(await syncIssues(actor, input.teamId));
  } catch (e) {
    return failure(e);
  }
}
