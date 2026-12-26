import { useEffect, useRef, useState } from 'react';
import { REACTIONS } from '../../../shared/reactions.js';

const MOST_AT_ONCE = 8; // for one kind, so a busy crowd can't fill the screen
const FLOAT_MS = 2200;

// Turns each batch of reactions from the server into emoji that float up and disappear.
export default function Floating({ reactions }) {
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
  return (
    <div className="floating" aria-hidden="true">
      {floating.map(({ id, emoji, left, delay }) => <span key={id} style={{ right: `${left}px`, animationDelay: `${delay}ms` }}>{emoji}</span>)}
    </div>
  );
}
