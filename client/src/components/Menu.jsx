import { useEffect, useState } from 'react';
import { isDark, setDark } from '../lib/theme.js';
import WicketAlerts from './WicketAlerts.jsx';
import { describeBall } from '../../../shared/describe.js';
import { REACTIONS } from '../../../shared/reactions.js';
import { formatOvers } from '../../../shared/scoring.js';

const LABELS = { fire: 'On fire', clap: 'Well played', wow: 'Wow', heartbreak: 'Heartbreak' };

// Everything that is not the match itself: reactions, listening, alerts, sharing and your account.
export default function Menu({ ref, live, now, user, onlyBig, onOnlyBig, onLogIn, onLogOut }) {
  const { match, balls, fans, status, react } = live;
  const last = balls.at(-1);
  const [listening, setListening] = useState(false);
  const [dark, chooseDark] = useState(isDark);
  const [note, setNote] = useState('');
  useSpokenCommentary(last, listening);
  const close = () => ref.current.close();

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
    <dialog ref={ref} className="menu" aria-labelledby="menu-title" onClose={() => setNote('')}>
      <div className="dialog-top">
        <h2 id="menu-title">Menu</h2>
        <button type="button" className="quiet" onClick={close}>Close</button>
      </div>
      <div className="emoji" role="group" aria-label="React with other fans">
        {Object.entries(REACTIONS).map(([name, emoji]) => (
          <button key={name} type="button" aria-label={LABELS[name]} disabled={status !== 'live'} onClick={() => { react(name); close(); }}>{emoji}</button>
        ))}
      </div>
      {'speechSynthesis' in window && (
        <Switch on={listening} onClick={() => setListening(!listening)}>Listen to commentary</Switch>
      )}
      <WicketAlerts matchId={match.id} onNote={setNote} />
      <Switch on={onlyBig} onClick={() => onOnlyBig(!onlyBig)}>Show only big moments</Switch>
      <Switch on={dark} onClick={() => { setDark(!dark); chooseDark(!dark); }}>Dark theme</Switch>
      <button type="button" className="item" onClick={share}>Share the score</button>
      {user
        ? <button type="button" className="item" onClick={onLogOut}>Log out<span className="account-name">{user.name}</span></button>
        : <button type="button" className="item" onClick={() => { close(); onLogIn(); }}>Log in</button>}
      <p className="menu-note" role="status">{note}</p>
      <p className="soft">{match.title}, match {last.game}{fans !== null && `. ${fans} ${fans === 1 ? 'fan' : 'fans'} watching`}</p>
    </dialog>
  );
}

export const Switch = ({ on, children, ...rest }) => (
  <button type="button" className="item" aria-pressed={on} {...rest}>{children}<span aria-hidden="true">{on ? 'On' : 'Off'}</span></button>
);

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
