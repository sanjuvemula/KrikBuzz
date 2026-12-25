// Slides a big word across the scoreboard for a four, a six or a wicket, but only as it happens.
export default function Moment({ ball, caughtUpTo }) {
  const word = ball.wicket ? 'Wicket' : { 4: 'Four', 6: 'Six' }[ball.batRuns];
  if (!word || caughtUpTo === null || ball.seq <= caughtUpTo) return null;
  return <div key={ball.seq} className={`moment ${ball.wicket ? 'is-wicket' : ''}`} aria-hidden="true"><span>{word}</span></div>;
}
