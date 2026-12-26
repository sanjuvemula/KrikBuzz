import { useEffect, useRef, useState } from 'react';
import { REACTIONS } from '../../../shared/reactions.js';

const LABELS = { fire: 'On fire', clap: 'Well played', wow: 'Wow', heartbreak: 'Heartbreak' };
const MOST_AT_ONCE = 8; // for one kind, so a busy crowd can't fill the screen
const FLOAT_MS = 2200;

// One round button in the corner. It opens four emoji, and everyone's taps float up from it.
export default function Reactions({ reactions, react, status }) {
  const [open, setOpen] = useState(false);
  const floating = useFloating(reactions);
  const opener = useRef(null);

  function onKeyDown(event) {
    if (event.key !== 'Escape' || !open) return;
    setOpen(false);
    opener.current.focus();
  }

  return (
    <section className="reactions" aria-label="React with other fans" onKeyDown={onKeyDown}>
      <div className="floating" aria-hidden="true">
        {floating.map(({ id, emoji, left, delay }) => <span key={id} style={{ right: `${left}px`, animationDelay: `${delay}ms` }}>{emoji}</span>)}
      </div>
      {open && (
        <div className="emoji" id="emoji">
          {Object.entries(REACTIONS).map(([name, emoji]) => (
            <button key={name} type="button" aria-label={LABELS[name]} disabled={status !== 'live'} onClick={() => react(name)}>{emoji}</button>
          ))}
        </div>
      )}
      <button
        type="button" className="opener" ref={opener} aria-expanded={open} aria-controls={open ? 'emoji' : undefined}
        aria-label={open ? 'Close reactions' : 'React'} onClick={() => setOpen(!open)}
      >
        {open ? '✕' : REACTIONS.fire}
      </button>
    </section>
  );
}

// Turns each batch of reactions from the server into emoji that float up and disappear.
function useFloating(reactions) {
  const [floating, setFloating] = useState([]);
  const nextId = useRef(0);
  useEffect(() => {
    if (!reactions) return;
    const fresh = Object.entries(reactions).flatMap(([name, count]) =>
      Array.from({ length: Math.min(count, MOST_AT_ONCE) }, () => {
        nextId.current += 1;
        return { id: nextId.current, emoji: REACTIONS[name], left: Math.random() * 90, delay: Math.random() * 400 };
      }));
    setFloating((old) => [...old, ...fresh]);
    const ids = new Set(fresh.map(({ id }) => id));
    setTimeout(() => setFloating((old) => old.filter(({ id }) => !ids.has(id))), FLOAT_MS + 400);
  }, [reactions]);
  return floating;
}
