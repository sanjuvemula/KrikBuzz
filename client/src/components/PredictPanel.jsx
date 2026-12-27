import { useCallback, useEffect, useRef, useState } from 'react';
import { nextOver } from '../../../shared/scoring.js';
import { api } from '../lib/api.js';

const BUCKETS = ['0-5', '6-10', '11+'];
const sameOver = (a, b) => a.game === b.game && a.innings === b.innings && a.over === b.over;

export default function PredictPanel({ live, user, askToLogIn }) {
  const { match, balls, leaderboard, status, setLeaderboard } = live;
  const [mine, setMine] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const waiting = useRef(null); // picked before joining
  const last = balls.at(-1);
  const next = nextOver(last);
  const placed = mine.find((one) => sameOver(one, next));
  const base = `/matches/${match.id}`;

  const loadMine = useCallback(async () => {
    if (!user) return setMine([]);
    const { predictions } = await api(`${base}/predictions/me`);
    return setMine(predictions);
  }, [user, base]);

  // Runs again whenever the live leaderboard changes, because then an over was scored.
  useEffect(() => { loadMine().catch(() => {}); }, [loadMine, leaderboard]);
  useEffect(() => setError(''), [next.game, next.innings, next.over]);

  async function predict(bucket) {
    if (!user) {
      waiting.current = { ...next, bucket };
      return askToLogIn();
    }
    setBusy(true);
    setError('');
    try {
      const { prediction } = await api(`${base}/predictions`, { method: 'POST', body: { ...next, bucket } });
      setMine((old) => [prediction, ...old.filter((one) => one.id !== prediction.id)]);
      // The server sends the leaderboard after each over. Fetch it now, so a new fan is on it at once.
      return api(`${base}/leaderboard`).then((reply) => setLeaderboard(reply.leaderboard)).catch(() => {});
    } catch (problem) {
      if (problem.status === 401) waiting.current = { ...next, bucket };
      return setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  // Joining took a moment, so the pick only counts if its over is still the one to predict.
  useEffect(() => {
    const pick = waiting.current;
    if (!user || !pick) return;
    waiting.current = null;
    if (sameOver(pick, next)) predict(pick.bucket);
    else setError(`Over ${pick.over} has started. Pick again for over ${next.over}.`);
  }, [user]);

  return (
    <div className="stack">
      <section>
        <h3 id="predict-title">How many runs in over {next.over}?</h3>
        <p className="soft">
          {whichInnings(next, last)} {timeLeft(last)} 10 points for the right answer, 3 for the one beside it.
        </p>
        <div className="buckets" role="group" aria-labelledby="predict-title">
          {BUCKETS.map((bucket) => (
            <button
              key={bucket} type="button" disabled={busy || Boolean(placed) || status !== 'live'}
              aria-pressed={placed?.bucket === bucket} onClick={() => predict(bucket)}
            >
              {bucket}
            </button>
          ))}
        </div>
        <p role="status">
          {placed && `You picked ${placed.bucket}. Your points come when the over ends.`}
          {!placed && status !== 'live' && 'Predictions open again when you are back online.'}
          {!placed && status === 'live' && !user && 'Pick an answer to start. All you need is a name.'}
        </p>
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>

      {mine.length > 0 && (
        <section>
          <h3>Your last predictions</h3>
          <ul className="rows">
            {mine.slice(0, 5).map((one) => (
              <li key={one.id}>
                <span>Over {one.over}, innings {one.innings}<small>You picked {one.bucket}. {outcome(one)}</small></span>
                <strong>{one.points === null ? 'Waiting' : `+${one.points}`}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Leaderboard rows={leaderboard} user={user} />
    </div>
  );
}

function whichInnings(next, last) {
  if (next.game !== last.game) return 'This is the first over of the next match.';
  if (next.innings !== last.innings) return `${last.bowlingTeam} start their innings with this over.`;
  return `${last.battingTeam} are batting.`;
}

// Wides are bowled again, so an over can only get longer.
function timeLeft(last) {
  const bowled = Number(last.score.overs.split('.')[1]);
  const left = last.inningsEnd || bowled === 0 ? 0 : 6 - bowled;
  if (left === 0) return 'Locks on the very next ball.';
  return `Open for at least ${left} more ${left === 1 ? 'ball' : 'balls'}.`;
}

function outcome({ points, runs }) {
  if (points === null) return 'The over isn’t finished.';
  if (runs === null) return 'The over was never bowled.';
  return `It went for ${runs}.`;
}

function Leaderboard({ rows, user }) {
  return (
    <section>
      <h3>Leaderboard</h3>
      {!rows && <p className="soft">Loading the leaderboard…</p>}
      {rows?.length === 0 && <p className="soft">Nobody has predicted yet. Pick an answer above and take first place.</p>}
      {rows?.length > 0 && (
        <table>
          <caption className="soft">Points from the last 7 days</caption>
          <thead>
            <tr><th scope="col">Fan</th><th scope="col">Right</th><th scope="col">Points</th></tr>
          </thead>
          <tbody>
            {rows.slice(0, 20).map((row) => (
              <tr key={row.userId} className={row.userId === user?.id ? 'me' : undefined}>
                <th scope="row">{row.rank}. {row.name}{row.userId === user?.id && ' (you)'}</th>
                <td>{row.correct} of {row.predictions}</td>
                <td><strong>{row.points}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
