# Krikbuzz Live

A live cricket match centre. A simulated T10 match never stops, and every fan sees every ball
within a second, even after losing network. Fans predict overs, chat, and ask the match questions.

Built by Sanju for India AI Open, Round 2 (Full Stack Developer, Build). MERN stack: MongoDB, Express, React, Node.

**Live link:** https://krikbuzz-live-ogrk.onrender.com

**Website on Vercel:** https://krikbuzz-live-sandy-five.vercel.app. The same website, using the server on Render. The API and
WebSocket are on the Render link.

**How it works:** [ARCHITECTURE.md](ARCHITECTURE.md) has the diagrams, the data model and the trade-offs. It also explains
[how a fan catches up](ARCHITECTURE.md#how-a-fan-catches-up), [how the AI is kept honest](ARCHITECTURE.md#how-the-ai-is-kept-honest)
and [what breaks first at 100,000 fans](ARCHITECTURE.md#what-breaks-first-at-100000-fans).

![The match on a computer](docs/match.png)

| On a phone | Scorecard in the dark theme |
|---|---|
| <img src="docs/phone.png" alt="The match on a phone" width="240"> | <img src="docs/dark.png" alt="The scorecard in the dark theme" width="560"> |

## Try it in 2 minutes

1. Open the live link. The score is there at once, and a new ball comes every 2.5 seconds.
2. **Predict:** pick the runs for the next over. All you need is a name. Your points come when that over ends.
3. **Chat, then Ask the match:** ask "Who is the top scorer?", then "Who won the 2011 World Cup?". It answers the first and refuses the second.
4. Turn off your internet for 10 seconds, then turn it on again. Every ball you missed comes back, in order.
5. Log in as the admin (see [Test logins](#test-logins)) and press "Bowl a ball now" on the score card.

## Feature status

"Live" means checked on the live link with `npm run check:live`, on top of the automated tests.

`npm run loadtest` puts 50 fans on the live link. Ten of them are cut off halfway and must get every ball they missed.

| Run | Fans with every ball, in order | Slowest ball |
|---|---|---|
| 26 Dec | 50 of 50 | 564 ms |
| 27 Dec, minutes after a deploy | 50 of 50 | 1,880 ms |
| 27 Dec, second run | 50 of 50 | 255 ms |
| 27 Dec, third run | 50 of 50 | 319 ms |

In the slow run one ball reached every fan late, over the 1 second goal. The cause is not known, and it did not happen
again in the next two runs.

| Requirement | Status | Where to look |
|---|---|---|
| M1 Auth and roles | Live | `server/src/lib/auth.js` |
| M2 Live feed and scorecard | Live | `shared/scoring.js`, `server/src/live/LiveMatch.js` |
| M3 Realtime and replay | Live, with 50 fans | `server/src/live/hub.js` |
| M4 Predictions and leaderboard | Live | `server/src/services/predictions.js` |
| M5 Fan chat | Live, with AI moderation | `server/src/ai/moderation.js` |
| M6 Commentary and "Ask the match" | Live | `server/src/ai/commentary.js`, `server/src/ai/ask.js` |
| M7 Product quality | Live, checked from 320 px wide to desktop, with the keyboard, and with the axe accessibility checker | `client/src` |
| G1 Two servers with Redis | Tested locally with two processes. The live link runs one | `server/src/live/bus.js` |
| G2 Innings summary | Live | `server/src/ai/summary.js` |
| Bonus: offline scorecard (PWA) | Live | `client/public/sw.js` |
| Extra: the score is already in the page, so a new visitor sees it before the live connection opens | Live | `server/src/lib/firstPage.js` |
| Extra: win chance, from 400 simulated finishes after every ball | Live | `shared/forecast.js` |
| Extra: reactions that every fan sees, and joining with only a name | Live | `client/src/components/Toolbar.jsx`, `Floating.jsx`, `AccountDialog.jsx` |
| Extra: runs chart, big moments only, what you missed while away, dark theme, sharing | Live, but sharing was only tried on a computer, where it copies the score | `client/src/components` |
| Extra: commentary read aloud | Tested locally on a computer. Not yet tried on a phone | `client/src/components/Toolbar.jsx` |
| Bonus: wicket notifications | Live, checked in Edge on Windows. Not yet tried on a phone | `server/src/services/push.js` |
| Bonus: voice "Ask the match" | Live. It listens, answers and speaks, but was only tried with a computer voice, which Chrome misheard | `client/src/components/AskPanel.jsx` |

## Run it

You need Node 22.12 or newer.

```
npm install
npm run build
npm run dev
```

Open http://localhost:4000. With no `.env`, a temporary database starts by itself; the first run
downloads it, and its data is gone when you stop. Only that
temporary database gets seven made-up fans, on the leaderboard and in the chat.

To keep data and turn on the AI, copy [`.env.example`](.env.example) to `.env` and fill it in.

To work on the website with instant reload, also run `npm run dev:client` and open http://localhost:5173.

| Command | What it does |
|---|---|
| `npm test` | Unit and contract tests |
| `npm run loadtest -- <link> 50 60` | 50 fans for about a minute. Drops 10 of them halfway and checks their replay |
| `npm run check:live -- <link>` | Goes through the whole contract on a running server, in under two minutes |
| `npm run check:ai` | Tries your AI key with real questions |
| `npm run write:lines` | Asks the AI for any commentary lines missing from `server/src/ai/lines.json` |
| `npm run keys` | Prints new secrets for `.env` |

The first `npm test` downloads MongoDB (about 900 MB), so give it a few minutes. After that it takes about
half a minute. The two-server test runs only when `REDIS_TEST_URL` is set, as it is in CI.

## Test logins

| Role | Email | Password |
|---|---|---|
| Admin | `admin@krikbuzz.example` | `admin-634b61626ebb` |
| Fan | `fan@krikbuzz.example` | `fan-1c0eec1bf4c6` |

These are only for judging. The admin can bowl extra balls and nothing else. The server creates them at startup from the
passwords in the environment.

## API

| Endpoint | Notes |
|---|---|
| `GET /api/health` | `{"status":"ok"}` |
| `GET /api/status` | 503 if the database is down or the match has stopped. For the uptime monitor |
| `POST /api/auth/signup` | `{email, password, name}`. Always creates a fan |
| `POST /api/auth/login` | `{email, password}` |
| `GET /api/auth/me` | The logged-in user |
| `GET /api/matches`, `GET /api/matches/:id` | Score, teams and `nextOver`, the over open for predictions |
| `GET /api/matches/:id/balls?since=<seq>` | Every stored ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Missed balls first, then live ones |
| `POST /api/matches/:id/predictions` | `{innings, over, bucket}`. 409 if locked or already predicted |
| `GET /api/matches/:id/predictions/me` | Your last 20 predictions |
| `GET /api/matches/:id/leaderboard` | Points from the last 7 days |
| `GET`, `POST /api/matches/:id/chat` | `{text}`. 429 after 5 messages in 10 seconds, 422 for abuse |
| `POST /api/matches/:id/ask` | `{question}`. Returns `{answer, answered}` |
| `GET /api/matches/:id/summaries` | Innings summaries with 3 highlights |
| `POST /api/matches/:id/simulate` | Admin only. `{balls: 1 to 6}` bowls extra balls now |
| `GET /api/push-key`, `POST /api/matches/:id/push` | Wicket notifications |

Overs are numbered from 1, so ball 3.2 on the scoreboard has `over: 4`. A prediction is accepted for
any over that has not started. The app offers the next one.

## AI usage log

| Date | Area | How AI helped | Key decision | How it was checked |
|---|---|---|---|---|
| 23 Dec | M1 to M3, website, docs | An AI coding assistant wrote the code, tests and docs from the official brief | I chose MERN. The assistant proposed one server for everything, and one scoring file shared by server and browser | Automated tests, bugs added on purpose, a 50-fan load test, and a server restart in a real browser |
| 23 Dec | M4 to M7, G1, G2, bonus | The assistant wrote the code, tests and docs | The AI never writes a number: it picks facts and words, and code fills in the rest | 67 automated tests, eight bugs added on purpose. Two were missed at first, so tests were added for them |
| 24 Dec | Review, test setup, watchdog, live link check | The assistant reviewed the code against the brief and wrote the fixes | Restart only when the match is stuck and the database is fine, because a restart can't fix a database | Hung a match on purpose and saw the server exit. Clicked through every screen in Chrome at 320, 390 and 1280 px, which showed a leaderboard that stayed empty after the first prediction |
| 25 Dec | Going live, Gemini | The assistant tested the deployed site, set up Gemini and updated the docs | Gemini instead of Groq, because Groq's page now shows a much lower daily limit | `check:live` and the 50-fan test on the live link, and 13 real questions, messages and commentary requests to Gemini. On the live link an abusive Hinglish message got through because the model was too slow. Chat now uses the faster model, and the other one if it is busy |
| 25 Dec | Wicket notifications and voice | The assistant tested both on the live link in real browsers | Log alerts that fail, because the server used to stay silent | A real wicket on the live link showed a notification in Edge. Chrome showed none, because its notifications were turned off in Windows |
| 25 and 26 Dec | Working until 31 January without anyone, faster first view, new features | I asked for a score with no waiting, commentary that survives an expired AI key, and a better design. The assistant wrote the code and tests | 732 lines written by Gemini are stored with the code. New lines are asked for only while a fan is watching, up to a daily limit | 87 automated tests, `check:live` and 50 fans on the live link. A match run at high speed for 32 games: memory stayed at about 260 MB. Freezing the network showed that the page still said "Live" for more than 20 seconds. It now notices within 12 |
| 26 Dec | Live commentary | I wanted real commentary when someone is watching. The assistant found that live lines knew only the kind of ball, and changed it | Code picks one true fact about the moment and the AI builds the sentence around it, without seeing the numbers | A test compares the fact with a recount for every ball of ten matches. 14 of 14 lines from the real AI passed the checks. It also wrote "into the cover", so code now removes that "the" |
| 26 Dec | New design, Vercel | I found the page bland and messy, and approved a night match theme. It still looked dull and cluttered to me, so I asked to see themes first and chose the printed match programme look from four previews. The assistant made the previews and wrote both versions | Cream, red and green in every match. The main page has only the score, the newest ball and one line for each older ball. Everything else is in four tabs and one menu | Every screen looked at in Chrome at 320, 390, 768 and 1280 px, with the axe accessibility checker |
| 26 Dec | Dark theme | I asked for a dark theme as well. The assistant wrote it | A switch in the menu. Cream stays the default and the choice is remembered | Every tab checked in both themes in Chrome with the axe accessibility checker |
| 27 Dec | No more menu | The menu felt awkward in the middle of the screen, so I first had it moved to the side, then asked for it to go and for each feature to have its own place. The assistant wrote both versions | Reactions, listening, wicket alerts and sharing are in a bar with the match. Theme and login are in the header, and big moments is above the overs | Every button tried in Chrome on a computer, except wicket alerts. Layout measured at 320, 390 and 768 px |
| 27 Dec | Sample fans | I wanted the leaderboard and the chat to have something in them when I run the app. The assistant wrote them | Only the temporary local database gets them, so the live link shows only real fans | Read both from a running local server |
| 27 Dec | Lost login, shorter ball list | An account that was gone left me stuck on an error, and the list of overs was too long to scroll. The assistant found the cause and wrote both changes | A login the server rejects now asks for a name again. Only the newest over is open, and a tap opens an older one | Spoiled a login on purpose in Chrome and joined again. Opened and closed overs in Chrome |
| 27 Dec | Full check of the site | I asked for everything to be checked, even small things. The assistant found eight problems and fixed them after I agreed | Guests are asked before logging out, because they cannot get back in. A pick made before joining is kept. "Last over" means the last finished one | Each fix tried in Chrome, at phone widths too where it matters. A new test covers "last over" |
| 27 Dec | Result, run rate, shorter list | The assistant suggested three more things and I said yes to all of them | The last result stays through the first over of the next match. The first innings shows its run rate. A finished innings is one line until you tap it | Watched a whole match end in Chrome on a faster local server. Phone layout checked at 320 and 390 px |
| 27 Dec | Clearer documents | The labels in the architecture diagram overlapped, so I asked for a better one, and then what the README was missing. The assistant made both | Two simple diagrams instead of one. The README shows every live test run, also the slow one | Diagrams drawn in light and dark. Screenshots taken from the live link |
