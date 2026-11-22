import { db } from '@/lib/db';
import { requireSession, requireEditor } from '@/lib/auth';
import { assertOrigin, failure, HttpError, json } from '@/lib/http';
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const a = await requireSession();
    const file = await db.attachment.findFirst({
      where: { id: (await params).id, workspaceId: a.workspaceId },
    });
    if (!file) throw new HttpError(404, 'Attachment not found.');
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        'Content-Type': file.contentType,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertOrigin(req);
    const a = await requireSession();
    requireEditor(a);
    const result = await db.attachment.deleteMany({
      where: { id: (await params).id, workspaceId: a.workspaceId },
    });
    if (!result.count) throw new HttpError(404, 'Attachment not found.');
    return json({ message: 'Attachment removed.' });
  } catch (e) {
    return failure(e);
  }
}
