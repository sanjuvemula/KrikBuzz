import { ballKind, describeBall } from '../../../shared/describe.js';

// The newest ball, in large text right under the score.
export default function LatestBall({ ball }) {
  return (
    <section className={`latest ${ballKind(ball)}`} aria-label="Latest ball">
      <div key={ball.seq} className="latest-text">
        <p>{ball.commentary?.text ?? describeBall(ball)}</p>
        <p className="soft">{ball.over - 1}.{ball.ballInOver}, {ball.bowler} to {ball.striker}</p>
      </div>
    </section>
  );
}
