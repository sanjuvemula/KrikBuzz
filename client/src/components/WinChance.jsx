import { useMemo } from 'react';
import { forecast } from '../../../shared/forecast.js';
import { teamLook } from '../lib/teams.js';

// Works out who is likely to win by playing the rest of the match many times.
export default function WinChance({ innings, seq }) {
  const { firstTeam, total } = useMemo(() => forecast(innings, seq), [innings, seq]);
  const [first] = innings;
  return (
    <section className="card chance">
      <h3>Win chance</h3>
      <div className="chance-names">
        <span><strong>{firstTeam}%</strong> {first.battingTeam}</span>
        <span><strong>{100 - firstTeam}%</strong> {first.bowlingTeam}</span>
      </div>
      <div className="chance-bar" aria-hidden="true"><span style={{ width: `${firstTeam}%` }} /></div>
      {total && <p className="soft">{teamLook(first.battingTeam).short} are heading for {total[0]} to {total[1]}</p>}
    </section>
  );
}
