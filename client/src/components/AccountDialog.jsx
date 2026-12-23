import { useState } from 'react';
import { api, saveToken } from '../lib/api.js';

export default function AccountDialog({ ref, onLogin }) {
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      const body = Object.fromEntries(new FormData(form));
      const { token, user } = await api(isNew ? '/auth/signup' : '/auth/login', { method: 'POST', body });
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

  const action = isNew ? 'Sign up' : 'Log in';
  return (
    <dialog ref={ref} aria-labelledby="account-title" onClose={() => setError('')}>
      <form onSubmit={submit}>
        <div className="dialog-top">
          <h2 id="account-title">{action}</h2>
          <button type="button" className="quiet" onClick={() => ref.current.close()}>Close</button>
        </div>
        {isNew && <label>Name<input name="name" autoComplete="name" maxLength={40} required /></label>}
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
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? 'One moment…' : action}</button>
        <button type="button" className="quiet" onClick={() => { setIsNew(!isNew); setError(''); }}>
          {isNew ? 'I already have an account' : 'Create a new account'}
        </button>
      </form>
    </dialog>
  );
}
