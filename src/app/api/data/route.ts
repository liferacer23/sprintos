import { requireSession } from '@/lib/auth';
import { getData } from '@/lib/service';
import { failure, json } from '@/lib/http';
export async function GET() {
  try {
    return json(await getData(await requireSession()));
  } catch (e) {
    return failure(e);
  }
}
