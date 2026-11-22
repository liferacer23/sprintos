import { redirect, notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { HttpError } from '@/lib/http';
import { AcceptInvitation } from '@/components/invitation';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token)) notFound();
  try {
    await requireSession();
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) redirect('/sign-in?invite=' + token);
    throw e;
  }
  return <AcceptInvitation token={token} />;
}
