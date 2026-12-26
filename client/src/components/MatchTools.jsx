import { useEffect, useState } from 'react';
import { Headphones, Share } from './icons.jsx';
import WicketAlerts from './WicketAlerts.jsx';
import { formatOvers } from '../../../shared/scoring.js';
import { describeBall } from '../../../shared/describe.js';

// Listen, share and wicket alerts, as small buttons on the scoreboard.
export default function MatchTools({ last, now, matchId }) {
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  useSpokenCommentary(last, listening);

  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => setNote(''), 6000);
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
    <div className="tools">
      {'speechSynthesis' in window && (
        <button
          type="button" className="icon" aria-label="Listen to the commentary" title="Listen to the commentary"
          aria-pressed={listening} onClick={() => setListening(!listening)}
        >
          <Headphones />
        </button>
      )}
      <WicketAlerts matchId={matchId} onNote={setNote} />
      <button type="button" className="icon" aria-label="Share the score" title="Share the score" onClick={share}><Share /></button>
      <p className="tools-note" role="status">{note}</p>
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
