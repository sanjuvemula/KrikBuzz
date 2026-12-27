import { useEffect, useState } from 'react';
import WicketAlerts from './WicketAlerts.jsx';
import { describeBall } from '../../../shared/describe.js';
import { REACTIONS } from '../../../shared/reactions.js';
import { formatOvers } from '../../../shared/scoring.js';

const LABELS = { fire: 'On fire', clap: 'Well played', wow: 'Wow', heartbreak: 'Heartbreak' };

const NOTE_MS = 6000;

// Reactions, listening, alerts and sharing, always in view on the Match tab.
export default function Toolbar({ live, now }) {
  const { match, balls, fans, status, react } = live;
  const last = balls.at(-1);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  useSpokenCommentary(last, listening);
  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => setNote(''), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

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
    <div className="toolbar">
      <div className="emoji" role="group" aria-label="React with other fans">
        {Object.entries(REACTIONS).map(([name, emoji]) => (
          <button key={name} type="button" data-reaction={name} aria-label={LABELS[name]} title={LABELS[name]} disabled={status !== 'live'} onClick={() => react(name)}>{emoji}</button>
        ))}
      </div>
      <div className="actions">
        {'speechSynthesis' in window && (
          <button type="button" className="tool" aria-pressed={listening} onClick={() => setListening(!listening)}>Listen</button>
        )}
        <WicketAlerts matchId={match.id} onNote={setNote} />
        <button type="button" className="tool" onClick={share}>Share score</button>
      </div>
      {!note && <p className="soft">{match.title}, match {last.game}{fans !== null && `. ${fans} ${fans === 1 ? 'fan' : 'fans'} watching`}</p>}
      <p className="note" role="status">{note}</p>
    </div>
  );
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
