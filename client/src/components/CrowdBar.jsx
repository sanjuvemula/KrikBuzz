import { useEffect, useRef, useState } from 'react';
import { Headphones, Share } from './icons.jsx';
import { REACTIONS } from '../../../shared/reactions.js';
import { formatOvers } from '../../../shared/scoring.js';
import { describeBall } from '../../../shared/describe.js';

const LABELS = { fire: 'On fire', clap: 'Well played', wow: 'Wow', heartbreak: 'Heartbreak' };
const MOST_AT_ONCE = 8; // for one kind, so a busy crowd can't fill the screen
const FLOAT_MS = 2200;

// Things to do while you watch: react, listen and share.
export default function CrowdBar({ live, now }) {
  const { balls, reactions, react, status } = live;
  const last = balls.at(-1);
  const floating = useFloating(reactions);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  useSpokenCommentary(last, listening);

  async function share() {
    const text = `${now.battingTeam} ${now.runs}/${now.wickets} after ${formatOvers(now.legalBalls)} overs. Watch it live on Krikbuzz Live`;
    const url = window.location.origin;
    try {
      if (navigator.share) return await navigator.share({ title: 'Krikbuzz Live', text, url });
      await navigator.clipboard.writeText(`${text} ${url}`);
      setNote('Score copied. Paste it anywhere.');
    } catch (error) {
      if (error.name !== 'AbortError') setNote('Could not share the score here.');
    }
    return undefined;
  }

  return (
    <section className="crowd" aria-label="Join in">
      <div className="reactions" role="group" aria-label="React with other fans">
        {Object.entries(REACTIONS).map(([name, emoji]) => (
          <button key={name} type="button" aria-label={LABELS[name]} disabled={status !== 'live'} onClick={() => react(name)}>
            {emoji}
          </button>
        ))}
      </div>
      {'speechSynthesis' in window && (
        <button type="button" className={listening ? 'gold' : 'outline'} aria-pressed={listening} onClick={() => setListening(!listening)}>
          <Headphones /> <span>{listening ? 'Listening' : 'Listen'}</span>
        </button>
      )}
      <button type="button" className="outline" aria-label="Share the score" title="Share the score" onClick={share}><Share /></button>
      <p role="status">{note}</p>
      <div className="floating" aria-hidden="true">
        {floating.map(({ id, emoji, left, delay }) => <span key={id} style={{ left: `${left}%`, animationDelay: `${delay}ms` }}>{emoji}</span>)}
      </div>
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
        return { id: nextId.current, emoji: REACTIONS[name], left: 4 + Math.random() * 88, delay: Math.random() * 400 };
      }));
    setFloating((old) => [...old, ...fresh]);
    const ids = new Set(fresh.map(({ id }) => id));
    setTimeout(() => setFloating((old) => old.filter(({ id }) => !ids.has(id))), FLOAT_MS + 400);
  }, [reactions]);
  return floating;
}

// Reads the commentary aloud, like a radio. A quiet ball never interrupts, a big one does.
function useSpokenCommentary(ball, on) {
  useEffect(() => {
    if (!on) return;
    const isBig = ball.wicket || ball.batRuns >= 4;
    if (window.speechSynthesis.speaking && !isBig) return;
    const { runs, wickets } = ball.score;
    const overEnded = ball.score.overs.endsWith('.0');
    const text = `${ball.commentary?.text ?? describeBall(ball)}${ball.wicket || overEnded ? ` ${ball.battingTeam} ${runs} for ${wickets}.` : ''}`;
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = 'en-IN';
    speech.rate = 1.1;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(speech);
  }, [ball.seq, on]);
  useEffect(() => () => window.speechSynthesis?.cancel(), [on]);
}
