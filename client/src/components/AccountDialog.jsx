import { useState } from 'react';
import { api, saveToken } from '../lib/api.js';

const TITLES = { guest: 'Join the match', login: 'Log in', signup: 'Sign up' };
const BUTTONS = { guest: 'Start playing', login: 'Log in', signup: 'Sign up' };

export const GUEST_EMAIL = '@guest.krikbuzz.example';

// A guest is a normal account with an email and password nobody has to remember.
function guestAccount(name) {
  const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { name, email: `guest-${secret()}${GUEST_EMAIL}`, password: secret() };
}

export default function AccountDialog({ ref, mode, onMode, onLogin }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      const filled = Object.fromEntries(new FormData(form));
      const body = mode === 'guest' ? guestAccount(filled.name) : filled;
      const { token, user } = await api(mode === 'login' ? '/auth/login' : '/auth/signup', { method: 'POST', body });
      saveToken(token);
      onLogin(user);
      form.reset();
      ref.current.close();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  function change(next) {
    setError('');
    onMode(next);
  }

  const isNew = mode === 'signup';
  return (
    <dialog ref={ref} aria-labelledby="account-title" onClose={() => setError('')}>
      <form onSubmit={submit}>
        <div className="dialog-top">
          <h2 id="account-title">{TITLES[mode]}</h2>
          <button type="button" className="quiet" onClick={() => ref.current.close()}>Close</button>
        </div>
        {mode !== 'login' && <label>Your name<input name="name" autoComplete="nickname" maxLength={40} required /></label>}
        {mode === 'guest' ? (
          <p className="soft">No email needed. You stay logged in on this device for 7 days.</p>
        ) : (
          <>
            <label>Email<input name="email" type="email" autoComplete="email" required /></label>
            <label>
              Password
              <input
                name="password" type="password" required minLength={isNew ? 6 : 1}
                autoComplete={isNew ? 'new-password' : 'current-password'}
                aria-describedby={isNew ? 'password-help' : undefined}
              />
              {isNew && <small id="password-help">At least 6 characters</small>}
            </label>
          </>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? 'One moment…' : BUTTONS[mode]}</button>
        <div className="other-ways">
          {mode !== 'guest' && <button type="button" className="quiet" onClick={() => change('guest')}>Play as a guest</button>}
          {mode !== 'login' && <button type="button" className="quiet" onClick={() => change('login')}>Log in</button>}
          {mode !== 'signup' && <button type="button" className="quiet" onClick={() => change('signup')}>Create an account</button>}
        </div>
      </form>
    </dialog>
  );
}
