import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { apiUrl } from '../api/config.ts';
import { readJsonResponse } from '../api/problem.ts';

export function RegisterPage(): ReactElement {
  const [pending, setPending] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending || registered) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError('');
    try {
      const response = await fetch(apiUrl('/api/auth/register'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: data.get('email'),
          password: data.get('password'),
        }),
      });
      await readJsonResponse(response);
      form.reset();
      setRegistered(true);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Registration failed.'
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <h1>Create an account</h1>
      {registered ? (
        <p role="status">Account created.</p>
      ) : (
        <form
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <label htmlFor="register-email">Email</label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
          <label htmlFor="register-password">
            Password (at least 12 characters)
          </label>
          <input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={1024}
          />
          <button disabled={pending}>
            {pending ? 'Creating account…' : 'Register'}
          </button>
          {error !== '' && <p role="alert">{error}</p>}
        </form>
      )}
    </section>
  );
}
