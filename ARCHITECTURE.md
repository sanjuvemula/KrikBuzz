# Architecture

```mermaid
flowchart TB
  Fans["<b>Fans' browsers</b><br/>React website"]

  subgraph Server["One Node server"]
    API["<b>Express API</b><br/>login, predictions,<br/>chat, questions"]
    Hub["<b>WebSocket hub</b><br/>sends every ball<br/>to every fan"]
    Match["<b>LiveMatch</b><br/>bowls a ball<br/>every 2.5 seconds"]
  end

  AI["<b>AI service</b><br/>commentary, questions,<br/>moderation"]
  DB[("<b>MongoDB</b><br/>users, balls,<br/>predictions, chat")]
  Redis[("<b>Redis</b><br/>only with<br/>two servers")]

  Fans <-->|HTTP| API
  Fans <-->|WebSocket| Hub
  Hub --- Match
  API --> AI
  API --> DB
  Match --> AI
  Match --> DB
  Hub <-.-> Redis
```

The hub also reads missed balls from MongoDB when a fan reconnects. Wicket alerts go to phones through the
browser's own push service.

## Website on Vercel

The Render service serves the website too, but the website can also be hosted on Vercel with `vercel.json`.
Vercel then forwards `/api` to Render, and the browser opens the WebSocket straight to Render. The match itself
cannot run on Vercel, because it needs a process that never stops. On Vercel the page arrives without the score
inside it, so the first view takes one more request.

## The life of a ball

```mermaid
sequenceDiagram
  participant F as Every fan
  participant H as WebSocket hub
  participant M as LiveMatch
  participant D as MongoDB

  M->>D: 1. Save the ball
  D-->>M: Saved
  M->>H: 2. Announce the ball
  H->>F: 3. Send the ball
  Note over F,D: The next ball does not wait for anything below
  Note over M,D: 4. Points, AI commentary,<br/>summary, wicket alerts
  M->>H: 5. Announce the updates
  H->>F: 6. Send the updates
```

1. `delivery.js` picks a random result using weighted odds.
2. `scoring.js` works out the new score on a copy.
3. `LiveMatch.js` saves the ball in MongoDB, with its commentary line.
4. Only then does the real score move and `hub.js` send the ball to every fan.
5. Points, new commentary lines, summaries and wicket alerts happen afterwards. If they are slow or
   fail, the next ball still goes out on time.

If saving fails, nobody sees the ball and the score stays the same. Balls go through one queue, so
two can never get the same number. There is no break between innings or matches, because the brief
needs a ball at least every 3 seconds.

## Running without anyone watching

- `/api/health` only says that the server is up. `/api/status` says whether balls are really moving, and
  returns 503 if not. The uptime monitor calls that one.
- If no ball has come for a minute and the database answers a ping, `watchdog.js` stops the process and
  Render starts it again. The match continues from the stored balls.
- If the database is down, the watchdog waits. A restart would not help.
- If the AI key expires or its free limit is used up, the match looks the same. 732 lines written by the AI
  are stored with the code, enough for every kind of ball. Chat keeps its word list, and simple questions
  still get answers.

## Seeing the score without waiting

`firstPage.js` puts the score and the balls of this match inside the page itself, so the browser can
draw them before it opens a connection. The page is built once per ball, not once per visitor.

The browser also keeps the last page it saw. If the network is dead, or takes longer than 2.5 seconds, that
page opens with the time of its score, and connects by itself.

## How a fan catches up

The browser remembers the last `seq` it received and sends it when reconnecting.

1. The hub adds the fan to the room. Live balls for this fan now wait in a list.
2. It reads every ball after `since` from MongoDB and sends them in order.
3. It sends the waiting balls, skipping any already sent.
4. The fan is live. If they missed three balls or more, a short message sums them up.

A phone often loses network without telling the browser. Balls come every 2.5 seconds, so after 12 silent
seconds the page stops saying "Live" and connects again.

Joining before reading is the important part. If we read first, a ball bowled between the two steps
would be lost.

## Predictions

- An over is locked when its first ball is bowled, even if that ball is a wide.
- A unique index on `(userId, matchId, game, innings, over)` stops a second prediction, even when two
  requests arrive together.
- After each over, `scorePredictions` looks for every finished over without points, not just the
  newest. If the server restarts at the wrong moment, the next over fixes it.
- If an innings ends early, predictions for overs that were never bowled get 0 points.
- "3 for the next one" is read as the bucket on either side of the right one.

## How the AI is kept honest

The rule: **the AI never writes a number that a fan sees as a fact.**

| Feature | What the AI does | What code does |
|---|---|---|
| Ask the match | Reads the question and picks from 18 facts | Works out the fact from stored balls and writes the sentence. Refuses unknown facts, teams and players |
| Commentary | Writes lines with blanks, such as `{batter} finds the gap at {zone}` | Fills in the names and the score. Throws away lines with numbers, names or events the ball does not prove |
| Innings summary | Rewords three highlights that code wrote | Checks each one: same numbers, no new names. Otherwise keeps the original |
| Chat moderation | Decides whether a message is abuse | Runs a word list first, and alone if the AI is down |

Two models share the work: one writes commentary, the other handles chat and questions, where a fan is
waiting. If that one is busy or over its limit, the commentary model is asked too.

Simple questions such as "who is the top scorer?" are understood without AI, so they are instant and
work even when the AI is down.

**Why commentary is written per kind of ball.** The match bowls about 34,000 balls a day. Free AI
plans allow only a tiny part of that. A line depends only on the ball's data, so balls of the same kind
("four, yorker") can share lines. There are 61 kinds with 12 lines each, written ahead of time and stored in
`lines.json`. The line goes out with the ball, with no delay.

**Live commentary.** While at least one fan is watching, the AI also writes about the exact ball. `moment.js`
picks one true fact, such as what the chase needs or how the batter is doing, and gives it to the AI with
blanks: "{team} now need {needed} to win". The AI writes the sentence and code fills in the blanks, so the
AI never sees the real numbers and cannot get one wrong. There is at most one such line every 5 seconds for fours,
sixes and wickets, and every 15 seconds for the rest. It replaces the first line a moment later. `AI_DAILY_BUDGET` (400 a day) stops one long evening from using up the
free limit. An empty stadium costs nothing.

## Win chance

`forecast.js` plays the rest of the match 400 times with the same odds the simulator uses, and counts who
wins. It runs in the fan's browser. The dice start from the ball's `seq`, so all fans see the same number. It
is an honest number for this simulator, not a claim about real cricket.

## Data

| Collection | Main fields | Unique | Kept for |
|---|---|---|---|
| users | email, name, passwordHash, role | email | always |
| balls | matchId, seq, game, innings, over, players, runs, extras, wicket, commentary, score after the ball | matchId + seq | newest 3 games |
| predictions | userId, matchId, game, innings, over, bucket, points | user + over | 7 days |
| chatmessages | matchId, userId, name, text | | 1 day |
| phrases | kind of ball, lines written by AI | kind | always |
| summaries | game, innings, headline, 3 highlights | game + innings | 1 day |
| pushsubscriptions | browser address, last game | address | 1 day |

`seq` keeps rising when a new game starts and is never reused. The balls are the only record of a
match: after a restart the server rebuilds the score from them. Old data is deleted because the free
database is small.

## Two servers

Both servers run the match and both try to save the next ball. The unique index on `(matchId, seq)`
lets one win. The other reads the winner's ball and carries on. So there is no leader to elect, and
if one server dies the other simply keeps winning.

Redis passes balls, chat, reactions and fan counts between them, and holds the chat limit so that both share it.
If Redis goes down, fans still get every ball, because each server finds the other's balls in MongoDB.

## Security

- Passwords are hashed with bcrypt.
- The token holds only the user's id. The role is read from the database on every request.
- Signup ignores any role it is sent. Admins come only from environment variables.
- A guest is a normal fan account with a random email and password made in the browser. Nobody can log in to
  it from another device, so its points are lost when the login ends after 7 days.
- Over the WebSocket a fan can only send a reaction. Three every half second are counted, the rest ignored.
- Ten wrong passwords for one email pause that email for 15 minutes.
- Questions and chat messages go to the AI as data. Even if someone tricks the AI, the worst it can do
  is pick a different true fact, or let a message through that the word list did not catch.
- Notifications are sent only to the real push services of Google, Mozilla, Apple and Microsoft.

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| One process for everything | One link, one free service, simple to run | API and match share one CPU |
| Scoring code shared by server and browser | They cannot disagree about the score | The browser needs the whole current game |
| Password hashing one at a time | 50 signups together cannot freeze the live feed | On a very slow server the last one waited 27 s in our test |
| Saving before sending | A fan never sees a ball that can disappear | Adds one database write to the delay |
| Code writes the answers | No invented stats | Only answers questions we have a fact for, in English |
| Guests need only a name | A fan can play in seconds | One person can join many times and fill the leaderboard |
| Chat continues if the AI is down | One broken service does not stop the fans | Only the word list protects chat during that time |

## What breaks first at 100,000 fans

The single process. Each ball means 100,000 sends from one CPU, and all those connections need
memory. Next would be reconnects: if the server restarts, everyone asks the database for missed
balls at once.

The fix is more servers behind a load balancer, which the Redis setup already allows, with only a few
of them bowling and the rest just passing balls on. Recent balls would be kept in memory, so catching
up does not touch the database. The leaderboard would be a running total instead of being added up
after every over.
