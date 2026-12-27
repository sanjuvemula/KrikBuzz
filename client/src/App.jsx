import { useEffect, useMemo, useRef, useState } from 'react';
import { buildInnings } from '../../shared/scoring.js';
import AccountDialog from './components/AccountDialog.jsx';
import Announcer from './components/Announcer.jsx';
import AskPanel from './components/AskPanel.jsx';
import BallFeed from './components/BallFeed.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import Floating from './components/Floating.jsx';
import LatestBall from './components/LatestBall.jsx';
import Menu from './components/Menu.jsx';
import Missed from './components/Missed.jsx';
import PredictPanel from './components/PredictPanel.jsx';
import RunsChart from './components/RunsChart.jsx';
import Scoreboard, { Connection, Players } from './components/Scoreboard.jsx';
import Scorecard from './components/Scorecard.jsx';
import Tabs from './components/Tabs.jsx';
import WinChance from './components/WinChance.jsx';
import { api, getToken, loggedOut, saveToken } from './lib/api.js';
import { useLiveMatch } from './lib/useLiveMatch.js';

export default function App() {
  const live = useLiveMatch('demo');
  const { match, balls, status } = live;
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('live');
  const [onlyBig, setOnlyBig] = useState(false);
  const menu = useRef(null);
  const accountDialog = useRef(null);
  const [accountMode, setAccountMode] = useState('guest');
  function openAccount(mode) {
    setAccountMode(mode);
    accountDialog.current.showModal();
  }
  const askToLogIn = () => openAccount('guest');

  useEffect(() => {
    if (getToken()) api('/auth/me').then(({ user: me }) => setUser(me)).catch(() => {});
  }, []);

  useEffect(() => {
    function onLoggedOut({ detail }) {
      setUser(null);
      if (detail.wasActing) openAccount('guest');
    }
    loggedOut.addEventListener('loggedout', onLoggedOut);
    return () => loggedOut.removeEventListener('loggedout', onLoggedOut);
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
    <div className="app" data-tab={tab}>
      <header className="top">
        <h1>Krikbuzz</h1>
        {balls.length > 0 && (
          <>
            <Connection status={status} savedAt={live.savedAt} />
            <button type="button" className="outline" onClick={() => menu.current.showModal()}>Menu</button>
          </>
        )}
      </header>

      <main>
        {balls.length > 0 ? (
          <>
            <div className="side">
              <Scoreboard live={live} innings={innings} isAdmin={user?.role === 'admin'} />
              <LatestBall ball={balls.at(-1)} />
            </div>
            <Missed missed={live.missed} onClose={live.closeMissed} />
            <Tabs
              active={tab}
              onChange={setTab}
              tabs={[
                {
                  id: 'live',
                  label: 'Match',
                  content: <BallFeed balls={balls} summaries={live.summaries} onlyBig={onlyBig} onShowAll={() => setOnlyBig(false)} />,
                },
                {
                  id: 'scorecard',
                  label: 'Scorecard',
                  content: (
                    <>
                      <WinChance innings={innings} seq={balls.at(-1).seq} />
                      <Players now={innings.at(-1)} last={balls.at(-1)} />
                      <RunsChart balls={gameBalls} />
                      <Scorecard innings={innings} />
                    </>
                  ),
                },
                { id: 'predict', label: 'Predict', content: <PredictPanel live={live} {...person} /> },
                {
                  id: 'chat',
                  label: 'Chat',
                  keep: true, // so your questions to the match are still there when you return
                  content: <>{tab === 'chat' && <ChatPanel live={live} {...person} />}<AskPanel matchId={match.id} /></>,
                },
              ]}
            />
          </>
        ) : <Waiting failed={status === 'failed'} />}
      </main>

      {balls.length > 0 && (
        <Menu
          ref={menu} live={live} now={innings.at(-1)} user={user} onlyBig={onlyBig} onOnlyBig={setOnlyBig}
          onLogIn={() => openAccount('login')} onLogOut={logOut}
        />
      )}
      <Floating reactions={live.reactions} />
      <Announcer ball={balls.at(-1)} />
      <AccountDialog ref={accountDialog} mode={accountMode} onMode={setAccountMode} onLogin={setUser} />
    </div>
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
