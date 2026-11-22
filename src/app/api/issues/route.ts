import { requireSession } from '@/lib/auth';
import { listIssues } from '@/lib/service';
import { failure, json } from '@/lib/http';
export async function GET(req: Request) {
  try {
    return json(await listIssues(await requireSession(), new URL(req.url).searchParams));
  } catch (e) {
    return failure(e);
  }
}
