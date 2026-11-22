import { requireSession } from '@/lib/auth';
import { getIssue } from '@/lib/service';
import { failure, json } from '@/lib/http';
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return json(await getIssue(await requireSession(), (await params).id));
  } catch (e) {
    return failure(e);
  }
}
