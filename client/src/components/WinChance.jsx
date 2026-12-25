import { useMemo } from 'react';
import { forecast } from '../../../shared/forecast.js';

// Works out who is likely to win by playing the rest of the match many times.
export default function WinChance({ innings, seq, match }) {
  const { firstTeam, total } = useMemo(() => forecast(innings, seq), [innings, seq]);
  const [first] = innings;
  const short = (name) => match.teams.find((team) => team.name === name)?.short ?? name;
  return (
    <div className="chance">
      <div className="chance-names">
        <span>{short(first.battingTeam)} <strong>{firstTeam}%</strong></span>
        <span className="chance-title">Win chance</span>
        <span><strong>{100 - firstTeam}%</strong> {short(first.bowlingTeam)}</span>
      </div>
      <div className="chance-bar" aria-hidden="true"><span style={{ width: `${firstTeam}%` }} /></div>
      {total && <p>{short(first.battingTeam)} are heading for {total[0]} to {total[1]}</p>}
    </div>
  );
}
