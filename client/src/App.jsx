import { useEffect, useMemo, useRef, useState } from 'react';
import { buildInnings } from '../../shared/scoring.js';
import AccountDialog from './components/AccountDialog.jsx';
import Announcer from './components/Announcer.jsx';
import BallFeed from './components/BallFeed.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import Scorecard from './components/Scorecard.jsx';
import Tabs from './components/Tabs.jsx';
import { api, getToken, saveToken } from './lib/api.js';
import { useLiveMatch } from './lib/useLiveMatch.js';

export default function App() {
  const { match, balls, fans, status } = useLiveMatch('demo');
  const [user, setUser] = useState(null);
  const accountDialog = useRef(null);

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me').then(({ user: me }) => setUser(me)).catch((error) => {
      if (error.status === 401) saveToken(null);
    });
  }, []);

  const game = balls.at(-1)?.game;
  const innings = useMemo(() => buildInnings(balls.filter((ball) => ball.game === game)), [balls, game]);

  function logOut() {
    saveToken(null);
    setUser(null);
  }

  return (
    <>
      <header className="top">
        <h1>Krikbuzz Live</h1>
        <div className="account">
          {user ? (
            <>
              <span className="account-name">{user.name}{user.role === 'admin' && ' (admin)'}</span>
              <button type="button" className="quiet" onClick={logOut}>Log out</button>
            </>
          ) : (
            <button type="button" className="quiet" onClick={() => accountDialog.current.showModal()}>Log in</button>
          )}
        </div>
      </header>

      <main>
        {balls.length > 0 ? (
          <>
            <Scoreboard match={match} innings={innings} balls={balls} fans={fans} status={status} />
            <Tabs tabs={[
              { id: 'feed', label: 'Ball by ball', content: <BallFeed balls={balls} /> },
              { id: 'scorecard', label: 'Scorecard', content: <Scorecard innings={innings} /> },
            ]} />
          </>
        ) : <Waiting failed={status === 'failed'} />}
      </main>

      <Announcer ball={balls.at(-1)} />
      <AccountDialog ref={accountDialog} onLogin={setUser} />
    </>
  );
}

function Waiting({ failed }) {
  return (
    <section className="waiting" role="status">
      <h2>{failed ? 'Can’t reach the match' : 'Opening the match'}</h2>
      <p>
        {failed
          ? 'We keep trying, so you can leave this open. If the server was asleep, it needs about a minute to wake up.'
          : 'Getting every ball of this innings.'}
      </p>
      {failed && <button type="button" onClick={() => window.location.reload()}>Try now</button>}
    </section>
  );
}
