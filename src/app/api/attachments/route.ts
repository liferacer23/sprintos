import { safeFilename, validateAttachment } from '@/lib/attachments';
import { db } from '@/lib/db';
import { requireSession, requireEditor, hashToken } from '@/lib/auth';
import { assertOrigin, failure, HttpError, json } from '@/lib/http';
export async function POST(req: Request) {
  try {
    assertOrigin(req);
    const actor = await requireSession();
    requireEditor(actor);
    if (Number(req.headers.get('content-length') || 0) > 2_200_000)
      throw new HttpError(413, 'Attachments are limited to 2 MB.');
    const data = await req.formData();
    const issueId = String(data.get('issueId') || '');
    const file = data.get('file');
    if (!(file instanceof File) || file.size > 2_000_000 || !file.size)
      throw new HttpError(400, 'Choose a non-empty attachment up to 2 MB.');
    if (!['text/plain', 'application/pdf', 'image/png', 'image/jpeg'].includes(file.type))
      throw new HttpError(400, 'Allowed types: text, PDF, PNG and JPEG.');
    if (!(await db.issue.findFirst({ where: { id: issueId, workspaceId: actor.workspaceId } })))
      throw new HttpError(404, 'Issue not found.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    validateAttachment(bytes, file.type);
    const name = safeFilename(file.name);
    const result = await db.$transaction(async (tx) => {
      if ((await tx.attachment.count({ where: { workspaceId: actor.workspaceId, issueId } })) >= 20)
        throw new HttpError(409, 'Each issue can hold up to 20 attachments.');
      const record = await tx.attachment.create({
        data: {
          workspaceId: actor.workspaceId,
          issueId,
          name,
          contentType: file.type,
          size: file.size,
          sha256: hashToken(bytes),
          bytes,
        },
      });
      await tx.activity.create({
        data: {
          workspaceId: actor.workspaceId,
          issueId,
          actorId: actor.memberId,
          action: 'attachment.created',
          detail: `Attached ${name}`,
        },
      });
      return record.id;
    });
    return json({ message: 'Attachment saved.', id: result }, 201);
  } catch (e) {
    return failure(e);
  }
}
