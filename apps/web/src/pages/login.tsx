import { useState } from 'react';
import { Button, FormField, TextInput } from '@imake/ui';
import { api, type Session } from '../api.js';

export function LoginPage({ onLogin }: { onLogin: (session: Session) => void }) {
  const [email, setEmail] = useState('admin@imake.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[var(--color-bg)] p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 50% -10%, rgb(118 184 82 / 0.22), transparent 55%), radial-gradient(ellipse 50% 40% at 100% 100%, rgb(118 184 82 / 0.1), transparent 50%), radial-gradient(ellipse 40% 30% at 0% 80%, rgb(53 96 40 / 0.08), transparent 45%)',
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse 70% 60% at 50% 40%, black, transparent)',
        }}
      />

      <form
        className="relative w-full max-w-[420px] rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 shadow-[var(--shadow-card)] sm:p-10"
        onSubmit={async (event) => {
          event.preventDefault();
          setError('');
          setBusy(true);
          try {
            onLogin(
              await api<Session>('/v1/session', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
              }),
            );
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Sign in failed');
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="mb-8">
          <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-brand)] text-[var(--color-brand-fg)] shadow-[0_8px_20px_rgb(118_184_82_/_0.35)]">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
          </div>
          <p className="text-sm font-semibold tracking-wide text-[var(--color-brand-strong)]">iMake</p>
          <h1 className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-tight text-[var(--color-ink)]">
            Sign in
          </h1>
          <p className="mt-2 text-sm text-[var(--color-muted)]">
            Access your manufacturing workspace.
          </p>
        </div>

        <div className="grid gap-5">
          <FormField label="Email" htmlFor="login-email" required>
            <TextInput
              id="login-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full"
            />
          </FormField>
          <FormField label="Password" htmlFor="login-password" required>
            <TextInput
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full"
            />
          </FormField>
        </div>

        {error ? (
          <p
            role="alert"
            className="mt-5 rounded-[var(--radius-sm)] border border-[rgb(220_38_38_/_0.2)] bg-[rgb(220_38_38_/_0.06)] px-3 py-2.5 text-sm text-[var(--color-danger)]"
          >
            {error}
          </p>
        ) : null}

        <Button type="submit" loading={busy} className="mt-7 w-full justify-center">
          Sign in
        </Button>
      </form>
    </main>
  );
}
