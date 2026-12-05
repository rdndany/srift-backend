# The crowd

A few characters run by the server itself, so a quiet server is not an empty one. Off unless `BOTS=1`.

| Setting | Default | Meaning |
| --- | --- | --- |
| `BOTS` | off | `1` turns the crowd on |
| `BOTS_MAX` | 8 | most of them at once (1 to 20) |
| `BOTS_FADE_AT` | 10 | the number of real players at which none are left |

## What they do

They come and go through the day (a stay is 10 to 50 minutes), walk about near where players spawn, stand and look around, and now
and then say something in the public chat. They greet people who join and answer when their name is said. Their talk is plain
(`CROWD_LINES` in `crowd.ts`) and never about the token, money or facts of the game.

## What they are not

- **Not in the economy.** They are guests: no wallet and no account, so they cannot earn $SOLRIFT, win achievements, be on a
  leaderboard, use the Auction House or keep anything. Nothing of theirs is ever saved.
- **In the count.** `/health`, the lobby and the market page count them among the players. The server's replies also carry `bots`
  (how many of those are bots). The whitepaper (Fair play, "Server bots") says the server runs bots; keep that text in step with this.
- **Not in the way.** The more real players there are, the fewer of them; at `BOTS_FADE_AT` none are left. When the room is full a
  real player takes the place of one of them.
- **Not untruthful.** Asked whether they are bots (or real, or AI), they say they are.

Because the crowd is not marked in the game, tell the community that the server has bots (a pinned message, the FAQ, the
whitepaper). Keep the whitepaper's "Server bots" note for as long as they are in the count.

## How it works

`Crowd` (in `crowd.ts`) joins them with `GameRoom.joinCrowd` and feeds each one the same input a browser sends, from the room's own
tick (`GameRoom.onTick`). It reads the position from the snapshots it is sent, like a client.
