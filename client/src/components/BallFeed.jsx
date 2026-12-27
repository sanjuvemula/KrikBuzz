import { memo, useMemo, useState } from 'react';
import { ballKind, ballMark, describeBall } from '../../../shared/describe.js';

// One line for each ball. The newest ball is left out, because it has its own card above.
// Only the newest over is open and a finished innings is one line, so the page stays short.
// Big moments are few, so all of them show.
export default function BallFeed({ balls, summaries, onlyBig, onOnlyBig }) {
  const newest = balls.at(-1).seq;
  const overs = useMemo(() => groupByOver(balls), [balls]);
  const innings = groupByInnings(overs);
  const current = overs.find((over) => over.balls.some((ball) => ball.seq !== newest))?.key;
  const summaryOf = (ball) => ball.inningsEnd
    && summaries.find((one) => one.game === ball.game && one.innings === ball.innings);
  return (
    <section>
      <h2 className="feed-title">
        Earlier balls
        <button type="button" className="tool" aria-pressed={onlyBig} onClick={() => onOnlyBig(!onlyBig)}>Big moments only</button>
      </h2>
      {innings.map((one, i) => (
        <Innings key={one.key} last={one.overs[0].balls[0]} summary={summaryOf(one.overs[0].balls[0]) || null} isPast={i > 0} startsOpen={onlyBig}>
          {one.overs.map((over) => (
            <Over
              key={over.key} balls={over.balls} onlyBig={onlyBig} startsOpen={onlyBig || over.key === current}
              newest={over.balls[0].seq === newest ? newest : null}
            />
          ))}
        </Innings>
      ))}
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

function groupByInnings(overs) {
  const groups = [];
  for (const over of overs) {
    const [{ game, innings }] = over.balls;
    const key = `${game}-${innings}`;
    if (groups.at(-1)?.key !== key) groups.push({ key, overs: [] });
    groups.at(-1).overs.push(over);
  }
  return groups;
}

// The innings being played shows its overs. An earlier one shows its summary, and its overs after a tap.
function Innings({ last, summary, isPast, startsOpen, children }) {
  const [chosen, setChosen] = useState(null);
  const open = chosen ?? startsOpen;
  return (
    <>
      {last.inningsEnd && <InningsEnd ball={last} summary={summary} />}
      {isPast && (
        <h3 className="fold">
          <button type="button" aria-expanded={open} onClick={() => setChosen(!open)}>
            {last.battingTeam}<span>every over</span><span>{last.score.runs}/{last.score.wickets}</span>
          </button>
        </h3>
      )}
      {(!isPast || open) && children}
    </>
  );
}

const isBig = (ball) => ['wicket', 'four', 'six'].includes(ballKind(ball));

const sameOver = (before, after) => before.onlyBig === after.onlyBig && before.newest === after.newest
  && before.startsOpen === after.startsOpen
  && before.balls.length === after.balls.length && before.balls.every((ball, i) => ball === after.balls[i]);

const Over = memo(({ balls, onlyBig, newest, startsOpen }) => {
  const [chosen, setChosen] = useState(null); // what the fan tapped wins
  const open = chosen ?? startsOpen;
  const last = balls[0];
  const shown = balls.filter((ball) => ball.seq !== newest && (!onlyBig || isBig(ball)));
  if (!shown.length) return null;
  const runs = balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
  const wickets = balls.filter((ball) => ball.wicket).length;
  return (
    <section className={`over ${open ? 'is-open' : ''}`}>
      <h3 className="fold">
        <button type="button" aria-expanded={open} onClick={() => setChosen(!open)}>
          Over {last.over}
          <span>{count(runs, 'run')}{wickets > 0 && <strong>, {count(wickets, 'wicket')}</strong>}</span>
          <span>{last.score.runs}/{last.score.wickets}</span>
        </button>
      </h3>
      {open && shown.map((ball) => <BallRow key={ball.seq} ball={ball} />)}
    </section>
  );
}, sameOver);

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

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
