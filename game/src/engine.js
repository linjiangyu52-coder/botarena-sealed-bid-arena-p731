// BotArena engine: sealed-bid delivery duels, fully deterministic.
// A bot is a function bid(state) -> integer bid | null (pass).
// state = { orderIndex, ordersLeft, size, ceiling, cost, capacity, seat, score, seed }
// A bid is valid only when cost < bid <= ceiling and size <= capacity.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_SEAT = "A"; // fixed seat priority on equal bids, shown in the UI

export function hashString(text) {
  let h1 = 0xdeadbeef ^ 0;
  let h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

export function seededRandom(seedText) {
  let a = parseInt(hashString(String(seedText)).slice(0, 8), 16) >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rand = seededRandom("orders:" + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rand() * 5);            // 1..5 capacity units
    const ceiling = 8 + Math.floor(rand() * 21);        // pays at most 8..28
    orders.push({ index: i, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

function clampBid(state, wanted) {
  if (wanted === null || wanted === undefined) return null;
  const bid = Math.round(wanted);
  if (state.size > state.capacity) return null;
  if (bid <= state.cost || bid > state.ceiling) return null;
  return bid;
}

function marginBid(state, fraction) {
  const spread = state.ceiling - state.cost;
  if (spread < 1) return null;
  return clampBid(state, state.cost + Math.max(1, Math.round(spread * fraction)));
}

// --- Built-in reference bots (deterministic, shipped with the app) ---

export function sprintBot(state) {
  // Bids the lowest legal price to win volume before capacity runs out.
  return clampBid(state, state.cost + 1);
}

export function margeBot(state) {
  // Bids for margin: keeps about two thirds of the spread, passes thin orders.
  if (state.ceiling - state.cost < 3) return null;
  return marginBid(state, 0.68);
}

export function taktikBot(state) {
  // Adapts to remaining capacity and orders left: hoard early, spend late.
  const spread = state.ceiling - state.cost;
  if (spread < 1) return null;
  const capacityShare = state.capacity / START_CAPACITY;
  const timeShare = state.ordersLeft / ORDERS_PER_LEG;
  const pressure = capacityShare - timeShare; // >0: capacity is plentiful for the time left
  let fraction = 0.55 - pressure * 0.45;
  if (state.size >= 4 && state.ordersLeft > 8) fraction += 0.12; // big orders must pay
  if (state.ordersLeft <= 4 && state.capacity >= state.size) fraction = Math.min(fraction, 0.18);
  if (spread <= 2 && state.ordersLeft > 6 && state.capacity < 10) return null;
  return marginBid(state, Math.max(0.08, Math.min(0.85, fraction)));
}

export function zufallFixBot(state) {
  // Seeded pseudo-random margin: same seed + order always gives the same bid.
  const rand = seededRandom(["zufall", state.seed, state.orderIndex, state.seat, state.capacity].join(":"));
  const spread = state.ceiling - state.cost;
  if (spread < 1) return null;
  if (rand() < 0.12) return null;
  return marginBid(state, 0.1 + rand() * 0.75);
}

export function ledgerBot(state) {
  // Only takes orders whose profit per capacity unit clears a ledger threshold.
  const spread = state.ceiling - state.cost;
  const bestProfitPerUnit = spread / state.size;
  const threshold = state.ordersLeft > 10 ? 1.6 : 0.7;
  if (bestProfitPerUnit < threshold) return null;
  return marginBid(state, 0.42);
}

export function sniperBot(state) {
  // Waits for fat ceilings, then undercuts hard; dumps capacity at the end.
  const spread = state.ceiling - state.cost;
  if (state.ordersLeft <= 3) return clampBid(state, state.cost + 1);
  if (spread < 9) return null;
  return marginBid(state, 0.3);
}

export const BOTS = [
  { id: "sprint", name: "Sprint", tagline: "cost + 1, win volume early", bid: sprintBot },
  { id: "marge", name: "Marge", tagline: "keeps ~68% of the spread", bid: margeBot },
  { id: "taktik", name: "Taktik", tagline: "adapts to capacity vs orders left", bid: taktikBot },
  { id: "zufall-fix", name: "Zufall-fix", tagline: "seeded pseudo-random margin", bid: zufallFixBot },
  { id: "ledger", name: "Ledger", tagline: "profit-per-unit threshold", bid: ledgerBot },
  { id: "sniper", name: "Sniper", tagline: "waits for fat ceilings", bid: sniperBot },
];

export function botById(id) {
  return BOTS.find((b) => b.id === id) || BOTS[0];
}

// A custom bot from developer-page parameters (no eval anywhere).
export function makeCustomBot({ name, marginPercent, minSpread, reserve }) {
  return {
    id: "custom-" + hashString(name).slice(0, 6),
    name: name || "Custom",
    tagline: `margin ${marginPercent}%, min spread ${minSpread}, reserve ${reserve}`,
    bid(state) {
      if (state.ceiling - state.cost < minSpread) return null;
      if (state.capacity - state.size < reserve && state.ordersLeft > 3) return null;
      return marginBid(state, marginPercent / 100);
    },
  };
}

export function validBid(state, bid) {
  return Number.isInteger(bid) && bid > state.cost && bid <= state.ceiling && state.size <= state.capacity;
}

// One leg: botSeatA sits in seat A (tie priority), botSeatB in seat B.
export function runLeg(orders, botSeatA, botSeatB, seed, leg) {
  const seats = [
    { seat: "A", bot: botSeatA, capacity: START_CAPACITY, score: 0 },
    { seat: "B", bot: botSeatB, capacity: START_CAPACITY, score: 0 },
  ];
  const events = [];
  for (const order of orders) {
    const bids = seats.map((s) => {
      const state = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_LEG - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacity: s.capacity,
        seat: s.seat,
        score: s.score,
        seed: String(seed),
      };
      let raw = null;
      try { raw = s.bot.bid(state); } catch { raw = null; }
      return validBid(state, raw) ? raw : null;
    });
    let winnerSeat = null;
    if (bids[0] !== null && bids[1] !== null) {
      winnerSeat = bids[0] <= bids[1] ? "A" : "B"; // equal bids: seat A priority
    } else if (bids[0] !== null) winnerSeat = "A";
    else if (bids[1] !== null) winnerSeat = "B";

    let profit = 0;
    if (winnerSeat) {
      const w = seats[winnerSeat === "A" ? 0 : 1];
      profit = bids[winnerSeat === "A" ? 0 : 1] - order.cost;
      w.capacity -= order.size;
      w.score += profit;
    }
    events.push({
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bidA: bids[0],
      bidB: bids[1],
      botA: botSeatA.id,
      botB: botSeatB.id,
      winnerSeat,
      winnerBot: winnerSeat === "A" ? botSeatA.id : winnerSeat === "B" ? botSeatB.id : null,
      profit,
      capacityA: seats[0].capacity,
      capacityB: seats[1].capacity,
      scoreA: seats[0].score,
      scoreB: seats[1].score,
    });
  }
  return { events, scoreA: seats[0].score, scoreB: seats[1].score, capacityA: seats[0].capacity, capacityB: seats[1].capacity };
}

// A duel: the same 30 orders twice, seats swapped. Higher total wins.
export function runDuel(seed, botX, botY) {
  const orders = generateOrders(seed);
  const leg1 = runLeg(orders, botX, botY, seed, 1);
  const leg2 = runLeg(orders, botY, botX, seed, 2);
  const totalX = leg1.scoreA + leg2.scoreB;
  const totalY = leg1.scoreB + leg2.scoreA;
  const log = {
    format: "botarena/duel-log/v1",
    seed: String(seed),
    botX: botX.id,
    botY: botY.id,
    tieSeat: TIE_SEAT,
    orders,
    legs: [leg1.events, leg2.events],
    totals: { [botX.id]: totalX, [botY.id]: totalY },
    winner: totalX === totalY ? null : totalX > totalY ? botX.id : botY.id,
  };
  log.hash = hashString(JSON.stringify({ ...log, hash: undefined })).slice(0, 12);
  return log;
}

export function explainEvent(ev, nameOf) {
  const a = nameOf(ev.botA), b = nameOf(ev.botB);
  if (!ev.winnerSeat) {
    if (ev.ceiling <= ev.cost) return `No valid bid exists: ceiling ${ev.ceiling} is not above cost ${ev.cost}, so the order goes to nobody.`;
    return `Both bots passed or could not fit ${ev.size} units, so the order goes to nobody.`;
  }
  const winner = ev.winnerSeat === "A" ? a : b;
  const loserBid = ev.winnerSeat === "A" ? ev.bidB : ev.bidA;
  const winBid = ev.winnerSeat === "A" ? ev.bidA : ev.bidB;
  if (loserBid === null) return `${winner} was the only valid bid (${winBid}); profit ${winBid} - cost ${ev.cost} = ${ev.profit}.`;
  if (winBid === loserBid) return `Equal bids at ${winBid}: fixed seat-${TIE_SEAT} priority gives it to ${winner}; profit ${ev.profit}.`;
  return `${winner} underbid ${loserBid} with ${winBid}; lowest valid bid wins, profit ${winBid} - cost ${ev.cost} = ${ev.profit}.`;
}

export function runLeaderboard(seedBase = "league") {
  const table = new Map(BOTS.map((b) => [b.id, { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0 }]));
  const matches = [];
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      const log = runDuel(`${seedBase}-${BOTS[i].id}-vs-${BOTS[j].id}`, BOTS[i], BOTS[j]);
      matches.push(log);
      const rowI = table.get(BOTS[i].id), rowJ = table.get(BOTS[j].id);
      rowI.played++; rowJ.played++;
      rowI.scoreFor += log.totals[BOTS[i].id];
      rowJ.scoreFor += log.totals[BOTS[j].id];
      if (log.winner === null) { rowI.draws++; rowJ.draws++; rowI.points++; rowJ.points++; }
      else if (log.winner === BOTS[i].id) { rowI.wins++; rowJ.losses++; rowI.points += 3; }
      else { rowJ.wins++; rowI.losses++; rowJ.points += 3; }
    }
  }
  const rows = [...table.values()].map((r) => ({ ...r, avgScore: r.played ? r.scoreFor / r.played : 0 }));
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.bot.name.localeCompare(y.bot.name));
  return { rows, matches };
}

// Version comparison: X and Y face the same three opponents on the same seeds.
export function compareVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0;
  opponents.forEach((opp, k) => {
    const seed = seeds[k % seeds.length];
    const logX = runDuel(seed, botX, opp);
    const logY = runDuel(seed, botY, opp);
    const scoreX = logX.totals[botX.id], scoreY = logY.totals[botY.id];
    totalX += scoreX; totalY += scoreY;
    perOpponent.push({ opponent: opp, seed, scoreX, scoreY, diff: scoreX - scoreY, hashX: logX.hash, hashY: logY.hash });
    for (let leg = 0; leg < 2; leg++) {
      for (let idx = 0; idx < ORDERS_PER_LEG; idx++) {
        const ex = logX.legs[leg][idx], ey = logY.legs[leg][idx];
        const xWon = ex.winnerBot === botX.id, yWon = ey.winnerBot === botY.id;
        const xProfit = xWon ? ex.profit : 0, yProfit = yWon ? ey.profit : 0;
        if (xWon !== yWon || xProfit !== yProfit) {
          changedOrders.push({ opponent: opp.name, seed, leg: leg + 1, index: idx, size: ex.size, ceiling: ex.ceiling, xProfit, yProfit, note: xWon && !yWon ? "X wins it, Y does not" : yWon && !xWon ? "Y wins it, X does not" : "both win, different profit" });
        }
      }
    }
  });
  return { perOpponent, changedOrders, totalX, totalY, diff: totalX - totalY };
}

export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLog(text) {
  const log = JSON.parse(text);
  if (log.format !== "botarena/duel-log/v1") throw new Error("not a botarena/duel-log/v1 file");
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error("log needs exactly two legs");
  const recomputed = hashString(JSON.stringify({ ...log, hash: undefined })).slice(0, 12);
  return { log, hashOk: recomputed === log.hash, recomputed };
}
