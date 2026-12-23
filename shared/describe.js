const EXTRA_NAMES = { wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg bye' };

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Short text for the round marker, as written in a scorebook.
export function ballMark(ball) {
  if (ball.wicket) return 'W';
  const total = ball.batRuns + ball.extraRuns;
  if (ball.extraType === 'wide') return total > 1 ? `${total}wd` : 'wd';
  if (ball.extraType === 'noball') return total > 1 ? `${total}nb` : 'nb';
  if (ball.extraType === 'bye') return `${total}b`;
  if (ball.extraType === 'legbye') return `${total}lb`;
  return String(total);
}

export function ballKind(ball) {
  if (ball.wicket) return 'wicket';
  if (ball.batRuns === 6) return 'six';
  if (ball.batRuns === 4) return 'four';
  return ball.batRuns + ball.extraRuns === 0 ? 'dot' : 'runs';
}

// One plain sentence made only from the ball's own data.
export function describeBall(ball) {
  if (ball.wicket) {
    const { kind, playerOut, fielder } = ball.wicket;
    if (kind === 'caught') {
      return fielder === ball.bowler ? `${playerOut} is caught and bowled` : `${playerOut} is caught by ${fielder}`;
    }
    if (kind === 'stumped') return `${playerOut} is stumped by ${fielder}`;
    if (kind === 'run out') return `${playerOut} is run out by ${fielder}`;
    return `${playerOut} is ${kind === 'lbw' ? 'out lbw' : 'bowled'}`;
  }
  const where = ball.zone ? ` towards ${ball.zone}` : '';
  const hit = {
    0: 'no run', 4: `four${where}`, 6: `six${where}`,
  }[ball.batRuns] ?? `${plural(ball.batRuns, 'run')}${where}`;
  if (!ball.extraType) return `${ball.length}, ${hit}`.replace(/^./, (letter) => letter.toUpperCase());
  const extra = plural(ball.extraRuns, EXTRA_NAMES[ball.extraType]);
  if (ball.extraType === 'noball') return ball.batRuns ? `No-ball, and ${hit}` : 'No-ball';
  return ball.extraType === 'wide' && ball.extraRuns === 5 ? 'Wide, and it runs away for four more' : extra.replace(/^1 (.)/, (_, letter) => letter.toUpperCase());
}
