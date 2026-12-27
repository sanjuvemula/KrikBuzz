import { useState } from 'react';
import { formatOvers, OVERS_PER_INNINGS, runRate } from '../../../shared/scoring.js';
import { ballKind, ballMark } from '../../../shared/describe.js';
import { api } from '../lib/api.js';
import Moment from './Moment.jsx';

const TOTAL_BALLS = OVERS_PER_INNINGS * 6;

export default function Scoreboard({ live, innings, isAdmin }) {
  const { match, balls } = live;
  const last = balls.at(-1);
  const now = innings.at(-1);
  const thisOver = balls.filter((ball) =>
    ball.game === last.game && ball.innings === last.innings && ball.over === last.over);

  return (
    <section className="board" aria-label="Live score">
      <div className="board-top">
        <h2>{now.battingTeam}</h2>
        <p>{formatOvers(now.legalBalls)} overs</p>
      </div>

      <p className="visually-hidden">{`${now.runs} for ${now.wickets} after ${formatOvers(now.legalBalls)} overs`}</p>
      <div className="score" aria-hidden="true">
        <Digits value={now.runs} /><small>/<Digits value={now.wickets} /></small>
        <Moment ball={last} caughtUpTo={live.caughtUpTo} />
      </div>

      <p className="situation">
        {last.result ?? situation(now)}
        {now.target === null && <small>Run rate {runRate(now.runs, now.legalBalls).toFixed(2)}</small>}
      </p>

      <ol className="this-over" aria-label={`Over ${last.over}`}>
        {thisOver.map((ball) => (
          <li key={ball.seq} className={`mark ${ballKind(ball)}`}>{ballMark(ball)}</li>
        ))}
      </ol>
      {isAdmin && <BowlButton matchId={match.id} />}
    </section>
  );
}

function situation(now) {
  const rate = `Run rate ${runRate(now.runs, now.legalBalls).toFixed(2)}`;
  if (now.target === null) return `Against ${now.bowlingTeam}`;
  const need = now.target - now.runs;
  const left = TOTAL_BALLS - now.legalBalls;
  if (need <= 0 || left === 0 || now.wickets === 10) return rate;
  return `Need ${need} from ${left} ${left === 1 ? 'ball' : 'balls'}`;
}

// Matches follow each other without a break, so the last result stays through the first over.
export function LastResult({ balls }) {
  const last = balls.at(-1);
  if (last.innings !== 1 || last.over !== 1) return null;
  const result = balls.findLast((ball) => ball.game === last.game - 1 && ball.result)?.result;
  return result ? <p className="last-result"><strong>{result}.</strong> The next match has started.</p> : null;
}

// Only the digits that change move.
function Digits({ value }) {
  return String(value).split('').map((digit, place, digits) => (
    <span className="digit" key={`${digits.length - place}-${digit}`}>{digit}</span>
  ));
}

// The two batters and the bowler, on their own card.
export function Players({ now, last }) {
  const batters = [last.striker, last.nonStriker]
    .map((name) => now.batters.find((batter) => batter.name === name));
  const bowler = now.bowlers.find(({ name }) => name === last.bowler);
  return (
    <section className="card players">
      <h3>At the crease</h3>
      <dl>
        {batters.map((batter) => (
          <div key={batter.name} className={batter.out ? 'gone' : undefined}>
            <dt>
              {batter.name}
              {batter.name === now.striker && <span className="on-strike"> on strike</span>}
              {batter.out && <span className="on-strike"> out</span>}
            </dt>
            <dd><strong>{batter.runs}</strong> ({batter.balls})</dd>
          </div>
        ))}
        <div className="bowling">
          <dt>{bowler.name} <span className="on-strike">bowling</span></dt>
          <dd><strong>{bowler.wickets}/{bowler.runs}</strong> ({formatOvers(bowler.legalBalls)})</dd>
        </div>
        <div>
          <dt>Run rate</dt>
          <dd><strong>{runRate(now.runs, now.legalBalls).toFixed(2)}</strong></dd>
        </div>
      </dl>
    </section>
  );
}

export function Connection({ status, savedAt }) {
  if (status === 'live') return <p className="connection is-live" role="status">Live</p>;
  const time = savedAt && new Date(savedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const isOld = savedAt && Date.now() - savedAt > 60_000;
  const text = {
    connecting: isOld ? `Score from ${time}` : 'Connecting',
    offline: `Score from ${time}`,
  }[status] ?? 'Reconnecting';
  return <p className="connection" role="status">{text}</p>;
}

// Only admins see this, and the server checks it again.
function BowlButton({ matchId }) {
  const [error, setError] = useState('');
  async function bowl() {
    setError('');
    try {
      await api(`/matches/${matchId}/simulate`, { method: 'POST', body: { balls: 1 } });
    } catch (problem) {
      setError(problem.message);
    }
  }
  return (
    <div className="admin">
      <button type="button" className="gold" onClick={bowl}>Bowl a ball now</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
