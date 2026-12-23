import { describeBall } from '../../../shared/describe.js';

// Screen readers hear wickets, the score after each over, and results. Reading out
// every ball would never stop talking.
export default function Announcer({ ball }) {
  let text = '';
  if (ball) {
    const { runs, wickets, overs } = ball.score;
    const overEnded = overs.endsWith('.0') && ball.extraType !== 'wide' && ball.extraType !== 'noball';
    if (ball.wicket) text = `Wicket. ${describeBall(ball)}. ${runs} for ${wickets}.`;
    else if (overEnded) text = `End of over ${ball.over}. ${ball.battingTeam} ${runs} for ${wickets}.`;
    if (ball.result) text += ` ${ball.result}.`;
  }
  return <p className="visually-hidden" aria-live="polite">{text}</p>;
}
