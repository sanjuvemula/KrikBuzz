import { memo, useMemo, useState } from 'react';
import { ballKind, ballMark, describeBall } from '../../../shared/describe.js';
import { teamLook } from '../lib/teams.js';

// The newest ball is left out of the list, because it has its own card above.
export default function BallFeed({ balls, summaries }) {
  const newest = balls.at(-1).seq;
  const overs = useMemo(() => groupByOver(balls), [balls]);
  const [onlyBig, setOnlyBig] = useState(false);
  const summaryOf = (ball) => ball.inningsEnd
    && summaries.find((one) => one.game === ball.game && one.innings === ball.innings);
  return (
    <>
      <div className="feed-tools">
        <div role="group" aria-label="Balls to show">
          <button type="button" aria-pressed={!onlyBig} onClick={() => setOnlyBig(false)}>Every ball</button>
          <button type="button" aria-pressed={onlyBig} onClick={() => setOnlyBig(true)}>Big moments</button>
        </div>
      </div>
      {overs.map((over) => <Over key={over.key} balls={over.balls} onlyBig={onlyBig} newest={over.balls[0].seq === newest ? newest : null} summary={summaryOf(over.balls[0]) || null} />)}
      {balls.some((ball) => ball.commentary && ball.commentary.source !== 'auto') && (
        <p className="note">AI writes the commentary: some lines live, about that exact ball, and the rest ahead of time for each kind of ball. The score comes only from the balls bowled.</p>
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

const isBig = (ball) => ['wicket', 'four', 'six'].includes(ballKind(ball));

const sameOver = (before, after) => before.summary === after.summary && before.onlyBig === after.onlyBig && before.newest === after.newest
  && before.balls.length === after.balls.length && before.balls.every((ball, i) => ball === after.balls[i]);

const Over = memo(({ balls, summary, onlyBig, newest }) => {
  const last = balls[0];
  const shown = balls.filter((ball) => ball.seq !== newest && (!onlyBig || isBig(ball)));
  if (!shown.length && !last.inningsEnd) return null;
  const runs = balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
  return (
    <section className="over" style={{ '--team': teamLook(last.battingTeam).colour }}>
      {last.inningsEnd && <InningsEnd ball={last} summary={summary} />}
      <h3>
        <span>Over {last.over}<small>{runs} {runs === 1 ? 'run' : 'runs'}</small></span>
        <span className="over-score">{last.battingTeam} {last.score.runs}/{last.score.wickets}</span>
      </h3>
      <ol>{shown.map((ball) => <BallRow key={ball.seq} ball={ball} />)}</ol>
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
        {kind !== 'dot' && <p className="ball-players">{ball.bowler} to {ball.striker}{line !== plain && `: ${plain.toLowerCase().startsWith(ball.striker.toLowerCase()) ? plain : plain.replace(/^./, (letter) => letter.toLowerCase())}`}</p>}
      </div>
    </li>
  );
});
