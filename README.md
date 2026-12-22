# BotArena — replayable sealed-bid duels for autonomous bots

[![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/linjiangyu52-coder/botarena-sealed-bid-arena-p731/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/linjiangyu52-coder/botarena-sealed-bid-arena-p731/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Autonomous bot strategies compete in replayable duels over sealed-bid delivery
orders. Watch a duel live, replay a loss order by order, run a round-robin
leaderboard, and compare two versions of your bot on identical tasks.

## How to open the app

The app is plain static files with no build step and no network requests.
Serve the `game/` folder with any static HTTP server and open it in desktop
Chrome, for example:

```sh
cd game && python3 -m http.server 8080
# then open http://localhost:8080
```

(ES modules do not load from a double-clicked `file://` page, so use a server.)

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders** per leg; each order needs **1–5**
  capacity units and pays at most **8–28** points (its price ceiling).
- Each bot starts each leg with **24 capacity units**. Cost is **3 points per
  capacity unit**.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity, and submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and
  the bot has enough capacity left. The **lowest valid bid wins**; on equal
  bids the fixed seat priority (**seat A**) decides. An order with no valid bid
  goes to nobody.
- The winner spends the capacity and earns **its own bid minus its cost**.
- Every order sequence is played **twice with the seats swapped**; the higher
  total score wins the duel, equal totals are a draw.

The same seed and the same two bots always produce exactly the same duel log;
the seed and a short hash of the log are shown in the Arena and Replay screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play order by order
   with both bids, the winner, capacity left and running score visible;
   play, pause, step forward and back.
2. **Replay** — open any finished duel from its seed and step through every
   order, with an explanation of why each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders), with wins, draws, losses, league points (3 per win, 1 per draw)
   and average score.
4. **Version comparison** — run bot version X and version Y against the same
   three opponents on the same seeds, see the difference, and list the orders
   where the result changed.
5. **Developer page** — the bot interface, a no-code custom-bot builder, and
   JSON export/import of a full duel log (import verifies the log hash).

## Built-in bots

Six deterministic reference bots ship with the app (`game/src/engine.js`):
**Sprint** (bids cost + 1 to win volume), **Marge** (bids for margin),
**Taktik** (adapts to remaining capacity and orders left), **Zufall-fix**
(seeded pseudo-random), **Ledger** (profit-per-unit threshold) and
**Sniper** (waits for fat ceilings).

## The bot interface — how to add a bot

A bot is a JavaScript function that receives the visible state and returns an
integer bid, or `null` to pass:

```js
export function myBot(state) {
  // state: { orderIndex, ordersLeft, size, ceiling, cost,
  //          capacity, seat, score, seed }
  if (state.size > state.capacity) return null;
  const spread = state.ceiling - state.cost;
  if (spread < 2) return null;            // pass thin orders
  return state.cost + Math.ceil(spread * 0.4);
}
```

Add `{ id: "my-bot", name: "MyBot", tagline: "…", bid: myBot }` to the `BOTS`
array in `game/src/engine.js` and it appears in every screen. Keep it
deterministic: derive any randomness from `state.seed` (see `zufallFixBot`).

## Layout

- `game/index.html` + `game/src/engine.js` (rules, bots, duel log, league,
  comparison) + `game/src/app.js` (the five screens) — the whole app.
- `main.ts` (Node 22) copies `game/` and `screenshots/` to `/output` and
  writes `/output/dossier.json` with the vendored make.fun game library in
  `vendor/makefun-game.ts`, unchanged.
- `screenshots/` — arena, replay, leaderboard and version comparison.

## License

MIT — see `LICENSE`.
