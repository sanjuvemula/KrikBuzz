# Architecture

```mermaid
flowchart LR
  Fans["Fans' browsers (React)"] -- "HTTP: login, matches" --> API
  Fans <-- "WebSocket: every ball" --> Hub
  subgraph Server["One Node process"]
    API["Express API"]
    Match["LiveMatch (simulator)"]
    Hub["WebSocket hub"]
  end
  API --> DB[(MongoDB)]
  Match -- "1. save ball" --> DB
  Match -- "2. announce ball" --> Hub
  Hub -- "read missed balls" --> DB
```

## The life of a ball

1. `delivery.js` picks a random result using weighted odds.
2. `scoring.js` works out the new score on a copy.
3. `LiveMatch.js` saves the ball in MongoDB.
4. Only then does the real score move and `hub.js` send the ball to every fan.

If saving fails, nobody sees the ball and the score stays the same. Balls go through one queue, so
two can never get the same number. There is no break between innings or matches, because the brief
needs a ball at least every 3 seconds.

## How a fan catches up

The browser remembers the last `seq` it received and sends it when reconnecting.

1. The hub adds the fan to the room. Live balls for this fan now wait in a list.
2. It reads every ball after `since` from MongoDB and sends them in order.
3. It sends the waiting balls, skipping any already sent.
4. The fan is live.

Joining before reading is the important part. If we read first, a ball bowled between the two steps
would be lost.

## Data

**users**: `email` (unique), `name`, `passwordHash`, `role`

**balls**: `matchId`, `seq`, `game`, `innings`, `over`, `ballInOver`, teams, `striker`, `nonStriker`,
`bowler`, `batRuns`, `extraRuns`, `extraType`, `wicket`, `score` after the ball, `bowledAt`

- `(matchId, seq)` is unique in the database.
- `seq` keeps rising when a new game starts and is never reused.
- The balls are the only record of a match. After a restart the server rebuilds the score from them.
- The newest 3 games are kept, because the free database is small.

## Security

- Passwords are hashed with bcrypt.
- The token holds only the user's id. The role is read from the database on every request.
- Signup ignores any role it is sent. Admins come only from environment variables.
- Ten wrong passwords for one email pause that email for 15 minutes.

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| One process for everything | One link, one free service, simple to run | API and match share one CPU |
| Scoring code shared by server and browser | They cannot disagree about the score | The browser needs the whole current game |
| Password hashing one at a time | 50 signups together cannot freeze the live feed | On a very slow server the last one waited 27 s in our test |
| Saving before sending | A fan never sees a ball that can disappear | Adds one database write to the delay |

## What breaks first at 100,000 fans

The single process. Each ball means 100,000 sends from one CPU, and all those connections need
memory. Next would be reconnects: if the server restarts, everyone asks the database for missed
balls at once. The fix is several hub servers fed by Redis pub/sub, with recent balls kept in
memory so catching up does not touch the database.
