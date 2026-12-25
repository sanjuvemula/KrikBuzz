import { useEffect } from 'react';

const GONE_AFTER_MS = 10_000;
const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

// Tells a fan who lost network what happened while they were away.
export default function Missed({ missed, onClose }) {
  useEffect(() => {
    if (!missed) return undefined;
    const timer = setTimeout(onClose, GONE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [missed]);
  return (
    <div role="status">
      {missed && (
        <div className="missed">
          <p>
            <strong>You’re back.</strong> You missed {count(missed.balls, 'ball')}: {count(missed.runs, 'run')} and{' '}
            {missed.wickets ? count(missed.wickets, 'wicket') : 'no wickets'}. They’re all below.
          </p>
          <button type="button" className="quiet" onClick={onClose}>Close</button>
        </div>
      )}
    </div>
  );
}
