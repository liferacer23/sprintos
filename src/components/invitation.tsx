'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users, ArrowRight } from 'lucide-react';
import { request } from './auth';
export function AcceptInvitation({ token }: { token: string }) {
  const router = useRouter();
  const [data, setData] = useState<{ workspace: string; role: string; email: string } | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    request<{ workspace: string; role: string; email: string }>('/api/invitation?token=' + token)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the invitation.'));
  }, [token]);
  return (
    <main className="auth-page">
      <Link prefetch={false} href="/" className="wordmark">
        <span className="logo-mark">S</span>SprintOS
      </Link>
      <section className="auth-card">
        <Users size={28} />
        <h1>{data ? `Join ${data.workspace}` : 'An invitation to build together.'}</h1>
        {data && (
          <>
            <p>
              {data.email} has been invited with <strong>{data.role.toLowerCase()}</strong> access.
              Your other workspaces stay separate.
            </p>
            <button
              className="button primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await request('/api/actions', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'invitation.accept', token }),
                  });
                  router.push('/app/board');
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Could not accept invitation.');
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Joining…' : 'Accept invitation'}
              <ArrowRight size={15} />
            </button>
          </>
        )}
        {!data && !error && <p role="status">Checking your invitation…</p>}
        {error && (
          <div className="notice error" role="alert">
            {error}
          </div>
        )}
        <p className="auth-switch">
          <Link prefetch={false} href="/app/board">
            Back to your workspace
          </Link>
        </p>
      </section>
    </main>
  );
}
