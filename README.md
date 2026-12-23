# Krikbuzz Live

A live cricket match centre. A simulated T10 match never stops, and every fan sees every ball
within a second, even after losing network.

Built by Sanju for India AI Open, Round 2 (Full Stack Developer, Build). MERN stack: MongoDB, Express, React, Node.

**Live link:** not deployed yet

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and roles | Done, tested locally |
| M2 Live feed and scorecard | Done, tested locally |
| M3 Realtime and replay | Done, tested locally with 50 fans |
| M4 Predictions and leaderboard | Not started |
| M5 Fan chat | Not started |
| M6 AI commentary and "Ask the match" | Not started |
| M7 Product quality | In progress: mobile layout, loading and error states, keyboard, screen reader |
| G1, G2 and bonus | Not started |

## Run it

You need Node 22.12 or newer.

```
npm install
npm run build
npm run dev
```

Open http://localhost:4000. With no `.env`, a temporary database starts by itself; the first run
downloads it, and its data is gone when you stop. To keep data, copy `.env.example` to `.env` and
fill in `MONGODB_URI`.

To work on the website with instant reload, also run `npm run dev:client` and open http://localhost:5173.

## Test it

```
npm test                                         # unit and contract tests
npm run loadtest -- http://localhost:4000 50 60  # 50 fans for about a minute
```

The load test drops 10 fans halfway and checks that they get every missed ball.

## Test logins

`admin@krikbuzz.example` and `fan@krikbuzz.example`. The server creates them at startup from the
passwords in the environment. Passwords for judges will be added here with the live link.

## API

| Endpoint | Notes |
|---|---|
| `GET /api/health` | `{"status":"ok"}` |
| `GET /api/status` | 503 if the database is down or the match has stopped. For the uptime monitor |
| `POST /api/auth/signup` | `{email, password, name}`. Always creates a fan |
| `POST /api/auth/login` | `{email, password}` |
| `GET /api/auth/me` | The logged-in user |
| `GET /api/matches` | All matches |
| `GET /api/matches/:id` | One match |
| `GET /api/matches/:id/balls?since=<seq>` | Every stored ball after `seq` |
| `POST /api/matches/:id/simulate` | Admin only. `{balls: 1 to 6}` bowls extra balls now |
| `WS /ws?matchId=<id>&since=<seq>` | Missed balls first, then live ones |

Overs are numbered from 1, so ball 3.2 on the scoreboard has `over: 4`.

## AI usage log

| Date | Area | How AI helped | Key decision | How it was checked |
|---|---|---|---|---|
| 23 Dec | M1 to M3, website, docs | Claude wrote the code, tests and docs from the official brief | I chose MERN. Claude proposed one server for everything, and one scoring file shared by server and browser | 32 automated tests, six bugs added on purpose (all caught), a 50-fan load test, and a server restart in a real browser |
