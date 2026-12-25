import { useEffect, useMemo, useRef, useState } from 'react';
import { buildInnings } from '../../shared/scoring.js';
import AccountDialog from './components/AccountDialog.jsx';
import Announcer from './components/Announcer.jsx';
import AskPanel from './components/AskPanel.jsx';
import BallFeed from './components/BallFeed.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import CrowdBar from './components/CrowdBar.jsx';
import Missed from './components/Missed.jsx';
import PredictPanel from './components/PredictPanel.jsx';
import RunsChart from './components/RunsChart.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import Scorecard from './components/Scorecard.jsx';
import Tabs from './components/Tabs.jsx';
import { api, getToken, saveToken } from './lib/api.js';
import { useLiveMatch } from './lib/useLiveMatch.js';

export default function App() {
  const live = useLiveMatch('demo');
  const { match, balls, status } = live;
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('live');
  const accountDialog = useRef(null);
  const [accountMode, setAccountMode] = useState('guest');
  function openAccount(mode) {
    setAccountMode(mode);
    accountDialog.current.showModal();
  }
  const askToLogIn = () => openAccount('guest');

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me').then(({ user: me }) => setUser(me)).catch((error) => {
      if (error.status === 401) saveToken(null);
    });
  }, []);

  const game = balls.at(-1)?.game;
  const gameBalls = useMemo(() => balls.filter((ball) => ball.game === game), [balls, game]);
  const innings = useMemo(() => buildInnings(gameBalls), [gameBalls]);

  function logOut() {
    saveToken(null);
    setUser(null);
  }

  const person = { user, askToLogIn };
  return (
    <>
      <header className="top">
        <h1>Krikbuzz Live</h1>
        <div className="account">
          {user ? (
            <>
              <span className="account-name">{user.name}</span>
              <button type="button" className="quiet" onClick={logOut}>Log out</button>
            </>
          ) : (
            <button type="button" className="quiet" onClick={() => openAccount('login')}>Log in</button>
          )}
        </div>
      </header>

      <main data-tab={tab}>
        {balls.length > 0 ? (
          <>
            <div className="side">
              <Scoreboard live={live} innings={innings} isAdmin={user?.role === 'admin'} />
              <CrowdBar live={live} now={innings.at(-1)} />
            </div>
            <Missed missed={live.missed} onClose={live.closeMissed} />
            <Tabs
              active={tab}
              onChange={setTab}
              tabs={[
                { id: 'live', label: 'Live', content: <BallFeed balls={balls} summaries={live.summaries} matchId={match.id} /> },
                { id: 'scorecard', label: 'Scorecard', content: <><RunsChart balls={gameBalls} /><Scorecard innings={innings} /></> },
                { id: 'predict', label: 'Predict', content: <PredictPanel live={live} {...person} /> },
                { id: 'chat', label: 'Chat', content: <ChatPanel live={live} {...person} /> },
                // Kept open in the background, so your questions are still there when you return.
                { id: 'ask', label: 'Ask', keep: true, content: <AskPanel matchId={match.id} /> },
              ]}
            />
          </>
        ) : <Waiting failed={status === 'failed'} />}
      </main>

      <Announcer ball={balls.at(-1)} />
      <AccountDialog ref={accountDialog} mode={accountMode} onMode={setAccountMode} onLogin={setUser} />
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
          : 'Getting every ball of this match.'}
      </p>
      {failed && <button type="button" onClick={() => window.location.reload()}>Try now</button>}
    </section>
  );
}
