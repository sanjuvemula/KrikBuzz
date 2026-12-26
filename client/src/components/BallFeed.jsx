import { memo, useMemo } from 'react';
import { ballKind, ballMark, describeBall } from '../../../shared/describe.js';

// One line for each ball. The newest ball is left out, because it has its own card above.
export default function BallFeed({ balls, summaries, onlyBig, onShowAll }) {
  const newest = balls.at(-1).seq;
  const overs = useMemo(() => groupByOver(balls), [balls]);
  const summaryOf = (ball) => ball.inningsEnd
    && summaries.find((one) => one.game === ball.game && one.innings === ball.innings);
  return (
    <section>
      <h2 className="feed-title">
        {onlyBig ? 'Big moments' : 'Earlier balls'}
        {onlyBig && <button type="button" className="quiet" onClick={onShowAll}>Show every ball</button>}
      </h2>
      {overs.map((over) => (
        <Over
          key={over.key} balls={over.balls} onlyBig={onlyBig} newest={over.balls[0].seq === newest ? newest : null}
          summary={summaryOf(over.balls[0]) || null}
        />
      ))}
      {balls.some((ball) => ball.commentary && ball.commentary.source !== 'auto') && (
        <p className="note">AI writes the commentary: some lines live, about that exact ball, and the rest ahead of time for each kind of ball. The score comes only from the balls bowled.</p>
      )}
    </section>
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

const isBig = (ball) => ['wicket', 'four', 'six'].includes(ballKind(ball));

const sameOver = (before, after) => before.summary === after.summary && before.onlyBig === after.onlyBig && before.newest === after.newest
  && before.balls.length === after.balls.length && before.balls.every((ball, i) => ball === after.balls[i]);

const Over = memo(({ balls, summary, onlyBig, newest }) => {
  const last = balls[0];
  const shown = balls.filter((ball) => ball.seq !== newest && (!onlyBig || isBig(ball)));
  if (!shown.length && !last.inningsEnd) return null;
  const runs = balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
  return (
    <section className="over">
      {last.inningsEnd && <InningsEnd ball={last} summary={summary} />}
      <h3>Over {last.over}<span>{runs} {runs === 1 ? 'run' : 'runs'}</span><span>{last.score.runs}/{last.score.wickets}</span></h3>
      {shown.map((ball) => <BallRow key={ball.seq} ball={ball} />)}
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

// Tap a line to see who bowled it and what happened.
const BallRow = memo(({ ball }) => {
  const kind = ballKind(ball);
  return (
    <details className={`ball ${kind}`}>
      <summary><span className={`mark ${kind}`}>{ballMark(ball)}</span><span>{ball.commentary?.text ?? describeBall(ball)}</span></summary>
      <p className="soft">Ball {ball.over - 1}.{ball.ballInOver}, {ball.bowler} to {ball.striker}. {describeBall(ball)}.</p>
    </details>
  );
});
