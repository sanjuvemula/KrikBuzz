import { memo, useMemo } from 'react';
import { ballKind, ballMark, describeBall } from '../lib/describeBall.js';

export default function BallFeed({ balls }) {
  const overs = useMemo(() => groupByOver(balls), [balls]);
  return overs.map((over) => <Over key={over.key} balls={over.balls} />);
}

// Newest over first, and the newest ball first inside each over.
function groupByOver(balls) {
  const overs = [];
  for (const ball of balls) {
    const key = `${ball.game}-${ball.innings}-${ball.over}`;
    if (overs.at(-1)?.key !== key) overs.push({ key, balls: [] });
    overs.at(-1).balls.unshift(ball);
  }
  return overs.reverse();
}

const Over = memo(function Over({ balls }) {
  const last = balls[0];
  const runs = balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
  return (
    <section className="over">
      {last.inningsEnd && (
        <p className="innings-end">
          {last.result ?? `${last.battingTeam} finish on ${last.score.runs}/${last.score.wickets}. ${last.bowlingTeam} need ${last.score.runs + 1} to win`}
        </p>
      )}
      <h3>
        <span>Over {last.over}<small>{runs} {runs === 1 ? 'run' : 'runs'}</small></span>
        <span className="over-score">{last.battingTeam} {last.score.runs}/{last.score.wickets}</span>
      </h3>
      <ol>{balls.map((ball) => <BallRow key={ball.seq} ball={ball} />)}</ol>
    </section>
  );
}, (before, after) => before.balls.length === after.balls.length);

const BallRow = memo(function BallRow({ ball }) {
  const kind = ballKind(ball);
  return (
    <li className={`ball ${kind}`}>
      <span className="ball-number">{ball.over - 1}.{ball.ballInOver}</span>
      <span className={`mark ${kind}`} aria-hidden="true">{ballMark(ball)}</span>
      <div>
        <p className="ball-text">{describeBall(ball)}</p>
        <p className="ball-players">{ball.bowler} to {ball.striker}</p>
      </div>
    </li>
  );
});
