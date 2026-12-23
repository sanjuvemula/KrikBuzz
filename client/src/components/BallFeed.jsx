import { memo, useMemo } from 'react';
import { ballKind, ballMark, describeBall } from '../../../shared/describe.js';
import WicketAlerts from './WicketAlerts.jsx';

export default function BallFeed({ balls, summaries, matchId }) {
  const overs = useMemo(() => groupByOver(balls), [balls]);
  const summaryOf = (ball) => ball.inningsEnd
    && summaries.find((one) => one.game === ball.game && one.innings === ball.innings);
  return (
    <>
      <WicketAlerts matchId={matchId} />
      {overs.map((over) => <Over key={over.key} balls={over.balls} summary={summaryOf(over.balls[0]) || null} />)}
      {balls.some((ball) => ball.commentary?.source === 'ai') && (
        <p className="note">AI writes the commentary for each kind of ball. The score comes only from the balls bowled.</p>
      )}
    </>
  );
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

const sameOver = (before, after) => before.summary === after.summary
  && before.balls.length === after.balls.length && before.balls.every((ball, i) => ball === after.balls[i]);

const Over = memo(({ balls, summary }) => {
  const last = balls[0];
  const runs = balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
  return (
    <section className="over">
      {last.inningsEnd && <InningsEnd ball={last} summary={summary} />}
      <h3>
        <span>Over {last.over}<small>{runs} {runs === 1 ? 'run' : 'runs'}</small></span>
        <span className="over-score">{last.battingTeam} {last.score.runs}/{last.score.wickets}</span>
      </h3>
      <ol>{balls.map((ball) => <BallRow key={ball.seq} ball={ball} />)}</ol>
    </section>
  );
}, sameOver);

function InningsEnd({ ball, summary }) {
  const { battingTeam, bowlingTeam, score, result } = ball;
  const plain = `${battingTeam} finished on ${score.runs}/${score.wickets}`;
  return (
    <div className="innings-end">
      <h3>{result ?? 'End of the innings'}</h3>
      <p>{summary?.headline ?? plain}</p>
      {summary && <ul>{summary.highlights.map((text) => <li key={text}>{text}</li>)}</ul>}
      {!result && <p><strong>{bowlingTeam} need {score.runs + 1} to win</strong></p>}
    </div>
  );
}

const BallRow = memo(({ ball }) => {
  const kind = ballKind(ball);
  const plain = describeBall(ball);
  const line = ball.commentary?.text ?? plain;
  return (
    <li className={`ball ${kind}`}>
      <span className="ball-number">{ball.over - 1}.{ball.ballInOver}</span>
      <span className={`mark ${kind}`} aria-hidden="true">{ballMark(ball)}</span>
      <div>
        <p className="ball-text">{line}</p>
        <p className="ball-players">{ball.bowler} to {ball.striker}{line !== plain && `: ${plain.toLowerCase().startsWith(ball.striker.toLowerCase()) ? plain : plain.replace(/^./, (letter) => letter.toLowerCase())}`}</p>
      </div>
    </li>
  );
});
