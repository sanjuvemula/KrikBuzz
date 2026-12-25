import { useState } from 'react';
import { BALLS_PER_OVER, formatOvers, isLegal, OVERS_PER_INNINGS } from '../../../shared/scoring.js';

const W = 340;
const H = 190;
const LEFT = 30;
const RIGHT = 12;
const TOP = 12;
const BOTTOM = 24;
const LAST_BALL = OVERS_PER_INNINGS * BALLS_PER_OVER;
const x = (legalBalls) => LEFT + (legalBalls / LAST_BALL) * (W - LEFT - RIGHT);

// For each innings, the total after every legal ball. runsAt[27] is the score after 4.3 overs.
function makeLines(balls) {
  const lines = [];
  for (const ball of balls) {
    const line = lines[ball.innings - 1] ??= { team: ball.battingTeam, runsAt: [0], wickets: [] };
    if (isLegal(ball)) line.runsAt.push(ball.score.runs);
    else line.runsAt[line.runsAt.length - 1] = ball.score.runs;
    if (ball.wicket) line.wickets.push({ at: line.runsAt.length - 1, runs: ball.score.runs });
  }
  return lines;
}

// Runs through the innings, both teams on one chart, so you can see who is ahead.
export default function RunsChart({ balls }) {
  const [at, setAt] = useState(null); // the ball under the finger or mouse
  const lines = makeLines(balls);
  const most = Math.max(40, ...lines.map((line) => line.runsAt.at(-1)));
  const step = most > 100 ? 40 : 20;
  const top = Math.ceil(most / step) * step;
  const y = (runs) => H - BOTTOM - (runs / top) * (H - TOP - BOTTOM);

  function follow(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const place = ((event.clientX - box.left) / box.width) * W;
    const ball = Math.round(((place - LEFT) / (W - LEFT - RIGHT)) * LAST_BALL);
    setAt(Math.min(LAST_BALL, Math.max(0, ball)));
  }
  function onKeyDown(event) {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setAt((old) => Math.min(LAST_BALL, Math.max(0, (old ?? lines.at(-1).runsAt.length - 1) + move)));
  }

  const overs = Array.from({ length: OVERS_PER_INNINGS }, (_, i) => i + 1)
    .filter((over) => lines.some((line) => line.runsAt[over * BALLS_PER_OVER] !== undefined));

  return (
    <section className="card">
      <h3 id="chart-title"><span>Runs through the innings</span></h3>
      <ul className="legend">
        {lines.map((line, i) => (
          <li key={line.team}>
            <span className={`key line-${i + 1}`} />{line.team}
            {at !== null && <strong>{line.runsAt[at] === undefined ? 'not there yet' : line.runsAt[at]}</strong>}
          </li>
        ))}
        <li><span className="key dot" />Wicket</li>
      </ul>
      <p className="soft chart-at">{at === null ? 'Touch or point at the chart to see the score at any ball.' : `After ${formatOvers(at)} overs`}</p>
      <svg
        className="chart" viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-labelledby="chart-title" aria-describedby="chart-table"
        onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setAt(null)} onKeyDown={onKeyDown} onBlur={() => setAt(null)}
      >
        {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((runs) => (
          <g key={runs}>
            <line className="grid" x1={LEFT} x2={W - RIGHT} y1={y(runs)} y2={y(runs)} />
            <text x={LEFT - 6} y={y(runs) + 4} textAnchor="end">{runs}</text>
          </g>
        ))}
        {[0, 2, 4, 6, 8, 10].map((over) => <text key={over} x={x(over * BALLS_PER_OVER)} y={H - 6} textAnchor="middle">{over}</text>)}
        {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} />}
        {lines.map((line, i) => (
          <g key={line.team} className={`line-${i + 1}`}>
            <polyline points={line.runsAt.map((runs, ball) => `${x(ball)},${y(runs)}`).join(' ')} />
            {line.wickets.map((wicket) => <circle key={`${wicket.at}-${wicket.runs}`} cx={x(wicket.at)} cy={y(wicket.runs)} r="4.5" />)}
          </g>
        ))}
      </svg>
      <details id="chart-table">
        <summary>See it as a table</summary>
        <table>
          <caption className="visually-hidden">Total runs after each over</caption>
          <thead><tr><th scope="col">After over</th>{lines.map((line) => <th key={line.team} scope="col">{line.team}</th>)}</tr></thead>
          <tbody>
            {overs.map((over) => (
              <tr key={over}>
                <th scope="row">{over}</th>
                {lines.map((line) => <td key={line.team}>{line.runsAt[over * BALLS_PER_OVER] ?? 'not yet'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
