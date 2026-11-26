import { useEffect, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { apiUrl } from '../api/config.ts';
import { readJsonResponse } from '../api/problem.ts';

async function authRequest(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  return await fetch(apiUrl('/api/auth/' + path), {
    ...options,
    credentials: 'include',
  });
}

export interface Account {
  readonly id: string;
  readonly email: string;
  readonly role: string;
}

async function readAccount(response: Response): Promise<Account> {
  const user = await readJsonResponse(response);
  if (
    typeof user !== 'object' ||
    user === null ||
    !('email' in user) ||
    typeof user.email !== 'string' ||
    !('id' in user) ||
    typeof user.id !== 'string' ||
    !('role' in user) ||
    typeof user.role !== 'string'
  ) {
    throw new Error('Invalid account response.');
  }
  return { id: user.id, email: user.email, role: user.role };
}

export function LoginPanel({
  account,
  setAccount,
}: {
  readonly account: Account | null;
  readonly setAccount: (account: Account | null) => void;
}): ReactElement {
  const email = account?.email ?? null;
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await authRequest('me', { signal: controller.signal });
        if (response.status === 401) return;
        const user = await readAccount(response);
        if (!controller.signal.aborted) setAccount(user);
      } catch {
        if (!controller.signal.aborted)
          setError('Could not check your session.');
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    })();
    return () => {
      controller.abort();
    };
  }, [setAccount]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError('');
    try {
      if (email !== null) {
        const response = await authRequest('logout', { method: 'POST' });
        if (!response.ok) await readJsonResponse(response);
        setAccount(null);
      } else {
        const response = await authRequest('login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: data.get('email'),
            password: data.get('password'),
          }),
        });
        const user = await readAccount(response);
        form.reset();
        setAccount(user);
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Account request failed.'
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      aria-label="Account"
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      {email === null ? (
        <>
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="username"
            required
          />
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </>
      ) : (
        <p>Signed in as {email}</p>
      )}
      <button disabled={pending}>
        {email === null ? 'Log in' : 'Log out'}
      </button>
      {error !== '' && <p role="alert">{error}</p>}
    </form>
  );
}
