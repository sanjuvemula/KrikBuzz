import { useEffect, useRef, useState } from 'react';
import { REACTIONS } from '../../../shared/reactions.js';

const MOST_AT_ONCE = 8; // for one kind, so a busy crowd can't fill the screen
const FLOAT_MS = 2200;
const HIGHEST_PX = 240;

// Emoji rise from their own button. If it is not on the screen, they rise in the corner.
function startOf(name) {
  const box = document.querySelector(`[data-reaction="${name}"]`)?.getBoundingClientRect();
  if (!box?.width || box.top < 0 || box.bottom > window.innerHeight) return null;
  return { left: box.left + box.width / 2 - 15, top: box.top, right: 'auto', bottom: 'auto', '--rise': `${-Math.min(HIGHEST_PX, box.top)}px` };
}

// Turns each batch of reactions from the server into emoji that float up and disappear.
export default function Floating({ reactions }) {
  const [floating, setFloating] = useState([]);
  const nextId = useRef(0);
  useEffect(() => {
    if (!reactions) return;
    const fresh = Object.entries(reactions).flatMap(([name, count]) => {
      const start = startOf(name);
      return Array.from({ length: Math.min(count, MOST_AT_ONCE) }, () => {
        nextId.current += 1;
        return { id: nextId.current, emoji: REACTIONS[name], start, aside: Math.random() * 90, delay: Math.random() * 400 };
      });
    });
    setFloating((old) => [...old, ...fresh]);
    const ids = new Set(fresh.map(({ id }) => id));
    setTimeout(() => setFloating((old) => old.filter(({ id }) => !ids.has(id))), FLOAT_MS + 400);
  }, [reactions]);
  return (
    <div className="floating" aria-hidden="true">
      {floating.map(({ id, emoji, start, aside, delay }) => <span key={id} style={{ ...(start ? { ...start, left: start.left + (aside - 45) / 3 } : { right: aside + 16 }), animationDelay: `${delay}ms` }}>{emoji}</span>)}
    </div>
  );
}
