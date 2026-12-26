import { ballKind, ballMark, describeBall } from '../../../shared/describe.js';

// The newest ball, in large text right under the score.
export default function LatestBall({ ball }) {
  const kind = ballKind(ball);
  return (
    <section className={`latest ${kind}`} aria-label="Latest ball">
      <span className={`mark ${kind}`} aria-hidden="true">{ballMark(ball)}</span>
      <div key={ball.seq} className="latest-text">
        <p>{ball.commentary?.text ?? describeBall(ball)}</p>
        <p className="soft">{ball.over - 1}.{ball.ballInOver}, {ball.bowler} to {ball.striker}</p>
      </div>
    </section>
  );
}
