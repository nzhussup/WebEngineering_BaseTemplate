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

async function readEmail(response: Response): Promise<string> {
  const user = await readJsonResponse(response);
  if (
    typeof user !== 'object' ||
    user === null ||
    !('email' in user) ||
    typeof user.email !== 'string'
  ) {
    throw new Error('Invalid account response.');
  }
  return user.email;
}

export function LoginPanel(): ReactElement {
  const [email, setEmail] = useState<string | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await authRequest('me', { signal: controller.signal });
        if (response.status === 401) return;
        const account = await readEmail(response);
        if (!controller.signal.aborted) setEmail(account);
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
  }, []);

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
        setEmail(null);
      } else {
        const response = await authRequest('login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: data.get('email'),
            password: data.get('password'),
          }),
        });
        const account = await readEmail(response);
        form.reset();
        setEmail(account);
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
