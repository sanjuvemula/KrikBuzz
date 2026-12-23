import { formatOvers, OVERS_PER_INNINGS, runRate } from '../../../shared/scoring.js';
import { ballKind, ballMark } from '../lib/describeBall.js';

const TOTAL_BALLS = OVERS_PER_INNINGS * 6;

export default function Scoreboard({ match, innings, balls, fans, status }) {
  const last = balls.at(-1);
  const now = innings.at(-1);
  const thisOver = balls.filter((ball) =>
    ball.game === last.game && ball.innings === last.innings && ball.over === last.over);

  return (
    <section className="board" aria-label="Live score">
      <div className="board-top">
        <h2>{now.battingTeam}</h2>
        <Connection status={status} />
      </div>

      <p className="visually-hidden">{`${now.runs} for ${now.wickets} after ${formatOvers(now.legalBalls)} overs`}</p>
      <div className="score" aria-hidden="true">
        <Plates value={now.runs} />
        <span className="slash">/</span>
        <Plates value={now.wickets} />
        <div className="overs">
          <strong>{formatOvers(now.legalBalls)}</strong>
          <span>of {OVERS_PER_INNINGS} overs</span>
        </div>
      </div>

      <p className="situation">{last.result ?? situation(now, innings[0])}</p>

      <ol className="this-over" aria-label={`Over ${last.over}`}>
        {thisOver.map((ball) => (
          <li key={ball.seq} className={`mark ${ballKind(ball)}`}>{ballMark(ball)}</li>
        ))}
      </ol>

      <Players now={now} last={last} />
      <p className="board-foot">
        {match.title}, match {last.game}
        {fans !== null && <span>{fans} {fans === 1 ? 'fan' : 'fans'} watching</span>}
      </p>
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

function Connection({ status }) {
  const live = status === 'live';
  return (
    <p className={`connection ${live ? 'is-live' : ''}`} role="status">
      {live ? 'Live' : 'Reconnecting. You won’t miss a ball'}
    </p>
  );
}
