import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Bell } from './icons.jsx';

const ON = 'You’ll hear about every wicket in this match and the next one.';
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// Turns on wicket notifications for this match and the next one.
export default function WicketAlerts({ matchId, onNote }) {
  const [publicKey, setPublicKey] = useState(null);
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (canPush) api('/push-key').then((reply) => setPublicKey(reply.publicKey)).catch(() => {});
  }, []);
  if (!publicKey) return null; // not supported here, or not set up on the server

  async function turnOn() {
    if (on) return onNote(ON);
    setBusy(true);
    try {
      if (await Notification.requestPermission() !== 'granted') {
        return onNote('Notifications are blocked. Allow them in your browser’s site settings, then try again.');
      }
      const worker = await navigator.serviceWorker.ready;
      const subscription = await worker.pushManager.getSubscription()
        ?? await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      const { endpoint, keys } = subscription.toJSON();
      await api(`/matches/${matchId}/push`, { method: 'POST', body: { endpoint, keys } });
      setOn(true);
      return onNote(ON);
    } catch (error) {
      return onNote(error.message || 'Could not turn on wicket alerts. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="icon" aria-label="Wicket alerts" title="Wicket alerts" aria-pressed={on} disabled={busy} onClick={turnOn}>
      <Bell />
    </button>
  );
}
