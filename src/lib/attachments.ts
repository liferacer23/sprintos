import { HttpError } from './http';
export function safeFilename(value: string) {
  return (
    Array.from(value)
      .map((c) => (c.charCodeAt(0) < 32 || ['/', '\\', '"'].includes(c) ? '_' : c))
      .join('')
      .slice(0, 120) || 'attachment'
  );
}
export function validateAttachment(bytes: Uint8Array, type: string) {
  if (!bytes.length || bytes.length > 2_000_000)
    throw new HttpError(400, 'Choose a non-empty attachment up to 2 MB.');
  const prefix = (values: number[]) => values.every((v, i) => bytes[i] === v);
  if (type === 'image/png' && prefix([137, 80, 78, 71, 13, 10, 26, 10])) return;
  if (type === 'image/jpeg' && prefix([255, 216, 255])) return;
  if (type === 'application/pdf' && new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-') return;
  if (type === 'text/plain') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!text.includes(String.fromCharCode(0))) return;
    } catch {
      /* Reject non-text bytes. */
    }
  }
  throw new HttpError(
    400,
    'Attachment content does not match an allowed text, PDF, PNG or JPEG format.',
  );
}
