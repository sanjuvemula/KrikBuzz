import { formatOvers, runRate } from '../../../shared/scoring.js';

export default function Scorecard({ innings }) {
  return [...innings].reverse().map((one) => <InningsCard key={one.number} innings={one} />);
}

const strikeRate = ({ runs, balls }) => (balls ? ((runs * 100) / balls).toFixed(0) : '0');

function InningsCard({ innings }) {
  const { wide, noball, bye, legbye } = innings.extras;
  return (
    <section className="card">
      <h3>
        <span>{innings.battingTeam}</span>
        <span>{innings.runs}/{innings.wickets} <small>({formatOvers(innings.legalBalls)})</small></span>
      </h3>
      <table>
        <caption className="visually-hidden">{innings.battingTeam} batting</caption>
        <thead>
          <tr><th scope="col">Batting</th><Head short="R" long="Runs" /><Head short="B" long="Balls" /><Head short="4s" long="Fours" /><Head short="6s" long="Sixes" /><Head short="SR" long="Strike rate" /></tr>
        </thead>
        <tbody>
          {innings.batters.map((batter) => (
            <tr key={batter.name}>
              <th scope="row">{batter.name}<small>{batter.out ?? 'not out'}</small></th>
              <td><strong>{batter.runs}</strong></td><td>{batter.balls}</td><td>{batter.fours}</td><td>{batter.sixes}</td><td>{strikeRate(batter)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="extras">
        Extras {wide + noball + bye + legbye} (wides {wide}, no-balls {noball}, byes {bye}, leg byes {legbye})
      </p>
      <table>
        <caption className="visually-hidden">{innings.bowlingTeam} bowling</caption>
        <thead>
          <tr><th scope="col">Bowling</th><Head short="O" long="Overs" /><Head short="R" long="Runs" /><Head short="W" long="Wickets" /><Head short="Econ" long="Runs per over" /></tr>
        </thead>
        <tbody>
          {innings.bowlers.map((bowler) => (
            <tr key={bowler.name}>
              <th scope="row">{bowler.name}</th>
              <td>{formatOvers(bowler.legalBalls)}</td><td>{bowler.runs}</td><td><strong>{bowler.wickets}</strong></td>
              <td>{runRate(bowler.runs, bowler.legalBalls).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {innings.fallOfWickets.length > 0 && (
        <p className="extras">
          Wickets fell at {innings.fallOfWickets.map((fall) => `${fall.runs}/${fall.wickets} (${fall.player}, ${fall.overs})`).join(', ')}
        </p>
      )}
    </section>
  );
}

const Head = ({ short, long }) => <th scope="col"><abbr title={long}>{short}</abbr></th>;
