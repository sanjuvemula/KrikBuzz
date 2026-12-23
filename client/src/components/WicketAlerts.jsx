import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// Turns on wicket notifications for this match and the next one.
export default function WicketAlerts({ matchId }) {
  const [publicKey, setPublicKey] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (canPush) api('/push-key').then((reply) => setPublicKey(reply.publicKey)).catch(() => {});
  }, []);
  if (!publicKey) return null; // not supported here, or not set up on the server

  async function turnOn() {
    setBusy(true);
    setMessage('');
    try {
      if (await Notification.requestPermission() !== 'granted') {
        setMessage('Notifications are blocked. Allow them in your browser’s site settings, then try again.');
        return;
      }
      const worker = await navigator.serviceWorker.ready;
      const subscription = await worker.pushManager.getSubscription()
        ?? await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      const { endpoint, keys } = subscription.toJSON();
      await api(`/matches/${matchId}/push`, { method: 'POST', body: { endpoint, keys } });
      setOn(true);
      setMessage('You’ll hear about every wicket in this match and the next one.');
    } catch (error) {
      setMessage(error.message || 'Could not turn on wicket alerts. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="alerts">
      {!on && <button type="button" className="quiet" onClick={turnOn} disabled={busy}>Tell me about wickets</button>}
      <p role="status">{message}</p>
    </div>
  );
}
