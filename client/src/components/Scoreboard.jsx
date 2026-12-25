import { useState } from 'react';
import { formatOvers, OVERS_PER_INNINGS, runRate } from '../../../shared/scoring.js';
import { ballKind, ballMark } from '../../../shared/describe.js';
import { api } from '../lib/api.js';
import Moment from './Moment.jsx';
import WinChance from './WinChance.jsx';

const TOTAL_BALLS = OVERS_PER_INNINGS * 6;

export default function Scoreboard({ live, innings, isAdmin }) {
  const { match, balls, fans, status, savedAt } = live;
  const last = balls.at(-1);
  const now = innings.at(-1);
  const thisOver = balls.filter((ball) =>
    ball.game === last.game && ball.innings === last.innings && ball.over === last.over);

  return (
    <section className="board" aria-label="Live score">
      <div className="board-top">
        <h2>{now.battingTeam}</h2>
        <Connection status={status} savedAt={savedAt} />
      </div>

      <p className="visually-hidden">{`${now.runs} for ${now.wickets} after ${formatOvers(now.legalBalls)} overs`}</p>
      <div className="score" aria-hidden="true" data-digits={`${now.runs}${now.wickets}`.length}>
        <Plates value={now.runs} />
        <span className="slash">/</span>
        <Plates value={now.wickets} />
        <div className="overs">
          <strong>{formatOvers(now.legalBalls)}</strong>
          <span>of {OVERS_PER_INNINGS} overs</span>
        </div>
        <Moment ball={last} caughtUpTo={live.caughtUpTo} />
      </div>

      <p className="situation">{last.result ?? situation(now, innings[0])}</p>

      <div className="board-detail">
        <ol className="this-over" aria-label={`Over ${last.over}`}>
          {thisOver.map((ball) => (
            <li key={ball.seq} className={`mark ${ballKind(ball)}`}>{ballMark(ball)}</li>
          ))}
        </ol>

        <WinChance innings={innings} seq={last.seq} match={match} />
        <Players now={now} last={last} />
        <p className="board-foot">
          {match.title}, match {last.game}
          {fans !== null && status === 'live' && <span>{fans} {fans === 1 ? 'fan' : 'fans'} watching</span>}
        </p>
        {isAdmin && <BowlButton matchId={match.id} />}
      </div>
    </section>
  );
}

function situation(now, first) {
  const rate = `Run rate ${runRate(now.runs, now.legalBalls).toFixed(2)}`;
  if (now.target === null) return `${rate}. Batting first against ${now.bowlingTeam}`;
  const need = now.target - now.runs;
  const left = TOTAL_BALLS - now.legalBalls;
  if (need <= 0 || left === 0 || now.wickets === 10) return rate;
  return `Need ${need} from ${left} ${left === 1 ? 'ball' : 'balls'} to pass ${first.runs}. ${rate}`;
}

// Each digit hangs on its own plate, like a ground scoreboard, and only changed plates drop.
function Plates({ value }) {
  return String(value).split('').map((digit, place, digits) => (
    <span className="plate" key={`${digits.length - place}-${digit}`}>{digit}</span>
  ));
}

function Players({ now, last }) {
  const batters = [last.striker, last.nonStriker]
    .map((name) => now.batters.find((batter) => batter.name === name));
  const bowler = now.bowlers.find(({ name }) => name === last.bowler);
  return (
    <dl className="players">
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
    </dl>
  );
}

function Connection({ status, savedAt }) {
  if (status === 'live') return <p className="connection is-live" role="status">Live</p>;
  const time = savedAt && new Date(savedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const isOld = savedAt && Date.now() - savedAt > 60_000;
  const text = {
    connecting: isOld ? `Connecting. Score from ${time}` : 'Connecting',
    offline: `Offline. Score from ${time}`,
  }[status] ?? 'Reconnecting. You won’t miss a ball';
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
