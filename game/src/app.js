// BotArena UI: arena, replay, leaderboard, version comparison, developer page.
// Every screen is driven by the real engine in engine.js — no hard-coded results.
import {
  BOTS, botById, runDuel, runLeaderboard, compareVersions,
  explainEvent, exportDuelLog, importDuelLog, makeCustomBot,
  ORDERS_PER_LEG, START_CAPACITY, TIE_SEAT,
} from "./engine.js";

const $ = (id) => document.getElementById(id);
const nameOf = (id) => (allBots.find((b) => b.id === id) || botById(id)).name;
let allBots = [...BOTS];

const state = {
  tab: "arena",
  log: null,        // current arena duel log
  cursor: 0,        // events revealed (0..60)
  timer: null,
  replayLog: null,
  replayCursor: 18,
};

function botOptions(select, selectedId) {
  select.innerHTML = allBots.map((b) =>
    `<option value="${b.id}" ${b.id === selectedId ? "selected" : ""}>${b.name} — ${b.tagline}</option>`).join("");
}

function flatEvents(log) {
  return [...log.legs[0], ...log.legs[1]];
}

function runningTotals(log, cursor) {
  const totals = { [log.botX]: 0, [log.botY]: 0 };
  const caps = { [log.botX]: START_CAPACITY, [log.botY]: START_CAPACITY };
  flatEvents(log).slice(0, cursor).forEach((ev) => {
    if (ev.winnerBot) { totals[ev.winnerBot] += ev.profit; caps[ev.winnerBot] -= ev.size; }
  });
  // Capacity resets for leg 2: recompute from the current leg only.
  const leg = cursor > ORDERS_PER_LEG ? 1 : 0;
  const legEvents = log.legs[leg].slice(0, leg === 0 ? cursor : cursor - ORDERS_PER_LEG);
  caps[log.botX] = START_CAPACITY; caps[log.botY] = START_CAPACITY;
  legEvents.forEach((ev) => { if (ev.winnerBot) caps[ev.winnerBot] -= ev.size; });
  return { totals, caps };
}

function bidCell(bid, won) {
  if (bid === null) return `<span class="pass">pass</span>`;
  return `<span class="${won ? "win-bid" : ""}">${bid}</span>`;
}

function eventRows(log, cursor, highlightIndex) {
  return flatEvents(log).map((ev, i) => {
    const shown = i < cursor;
    const cls = [i === highlightIndex ? "current" : "", shown ? "" : "dim"].join(" ");
    return `<tr class="${cls}">
      <td>L${ev.leg} #${ev.index + 1}</td><td>${ev.size}u</td><td>${ev.ceiling}</td><td>${ev.cost}</td>
      <td>${nameOf(ev.botA)} ${shown ? bidCell(ev.bidA, ev.winnerSeat === "A") : "···"}</td>
      <td>${nameOf(ev.botB)} ${shown ? bidCell(ev.bidB, ev.winnerSeat === "B") : "···"}</td>
      <td>${shown ? (ev.winnerBot ? `<b>${nameOf(ev.winnerBot)}</b> +${ev.profit}` : "nobody") : ""}</td>
      <td>${shown ? `${ev.capacityA} / ${ev.capacityB}` : ""}</td></tr>`;
  }).join("");
}

function scoreboard(log, cursor) {
  const { totals, caps } = runningTotals(log, cursor);
  const card = (id, accent) => `
    <div class="bot-card ${accent}">
      <div class="bot-name">${nameOf(id)}</div>
      <div class="bot-score">${totals[id]}</div>
      <div class="cap-label">capacity left this leg: ${caps[id]} / ${START_CAPACITY}</div>
      <div class="cap-bar"><span style="width:${(caps[id] / START_CAPACITY) * 100}%"></span></div>
    </div>`;
  return card(log.botX, "amber") + `<div class="vs">VS<div class="seed-line">seed <b>${log.seed}</b></div>
    <div class="hash-line">log hash <b>${log.hash}</b></div></div>` + card(log.botY, "teal");
}

function renderArena() {
  const log = state.log;
  $("arena-board").innerHTML = scoreboard(log, state.cursor);
  $("arena-rows").innerHTML = eventRows(log, state.cursor, state.cursor - 1);
  const ev = flatEvents(log)[state.cursor - 1];
  $("arena-why").textContent = ev
    ? `Order L${ev.leg} #${ev.index + 1}: ${explainEvent(ev, nameOf)}`
    : "Press play or step: both bots bid blind, lowest valid bid wins, equal bids go to seat A.";
  $("arena-progress").textContent = `${state.cursor} / 60 orders revealed` +
    (state.cursor === 60 ? ` — final: ${log.winner ? nameOf(log.winner) + " wins" : "draw"} ${log.totals[log.botX]}–${log.totals[log.botY]}` : "");
  $("arena-slider").value = state.cursor;
}

function newArenaDuel() {
  stopPlay();
  state.log = runDuel($("seed-input").value || "42",
    allBots.find((b) => b.id === $("bot-a").value),
    allBots.find((b) => b.id === $("bot-b").value));
  state.cursor = 0;
  renderArena();
}

function stepArena(delta) {
  state.cursor = Math.max(0, Math.min(60, state.cursor + delta));
  renderArena();
}

function stopPlay() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; $("play-btn").textContent = "▶ Play"; }
}

function togglePlay() {
  if (state.timer) { stopPlay(); return; }
  if (state.cursor >= 60) state.cursor = 0;
  $("play-btn").textContent = "⏸ Pause";
  state.timer = setInterval(() => {
    stepArena(1);
    if (state.cursor >= 60) stopPlay();
  }, 420);
}

function renderReplay() {
  const log = state.replayLog;
  const cursor = state.replayCursor;
  $("replay-board").innerHTML = scoreboard(log, cursor);
  $("replay-rows").innerHTML = eventRows(log, cursor, cursor - 1);
  const ev = flatEvents(log)[cursor - 1];
  $("replay-why").innerHTML = ev
    ? `<b>Why order L${ev.leg} #${ev.index + 1} went that way:</b> ${explainEvent(ev, nameOf)}`
    : "Step forward to reveal the first order.";
  $("replay-meta").innerHTML =
    `seed <span class="big-seed">${log.seed}</span> · log hash <span class="big-seed">${log.hash}</span>` +
    ` · same seed + same bots = same log, every time`;
  $("replay-slider").value = cursor;
  $("replay-progress").textContent = `replay at order ${cursor} / 60 · final ${log.totals[log.botX]}–${log.totals[log.botY]}` +
    (log.winner ? ` · ${nameOf(log.winner)} won` : " · draw");
}

function openReplay() {
  state.replayLog = runDuel($("replay-seed").value || "42",
    allBots.find((b) => b.id === $("replay-a").value),
    allBots.find((b) => b.id === $("replay-b").value));
  state.replayCursor = Math.min(60, Math.max(0, Number($("replay-at").value) || 18));
  renderReplay();
}

function renderLeaderboard() {
  const { rows, matches } = runLeaderboard($("league-seed").value || "league");
  const maxPoints = Math.max(...rows.map((r) => r.points), 1);
  $("league-rows").innerHTML = rows.map((r, i) => `<tr>
    <td>${i + 1}</td><td><b>${r.bot.name}</b><div class="tag">${r.bot.tagline}</div></td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.points}</b><div class="cap-bar small"><span style="width:${(r.points / maxPoints) * 100}%"></span></div></td>
    <td>${r.avgScore.toFixed(1)}</td></tr>`).join("");
  $("league-matches").innerHTML = matches.map((m) =>
    `<span class="match-chip">${nameOf(m.botX)} ${m.totals[m.botX]}–${m.totals[m.botY]} ${nameOf(m.botY)}</span>`).join(" ");
}

function renderCompare() {
  const botX = allBots.find((b) => b.id === $("version-x").value);
  const botY = allBots.find((b) => b.id === $("version-y").value);
  const opponents = allBots.filter((b) => b.id !== botX.id && b.id !== botY.id).slice(0, 3);
  const seeds = [$("compare-seed").value || "42", "7", "2026"];
  const result = compareVersions(botX, botY, opponents, seeds);
  $("compare-summary").innerHTML =
    `<b>Version X (${botX.name}) ${result.totalX}</b> vs <b>Version Y (${botY.name}) ${result.totalY}</b>` +
    ` — difference <b class="${result.diff >= 0 ? "pos" : "neg"}">${result.diff >= 0 ? "+" : ""}${result.diff}</b> for X` +
    ` over the same 3 opponents on seeds ${seeds.join(", ")}.`;
  $("compare-rows").innerHTML = result.perOpponent.map((p) => `<tr>
    <td>${p.opponent.name}</td><td>${p.seed}</td><td>${p.scoreX}</td><td>${p.scoreY}</td>
    <td class="${p.diff >= 0 ? "pos" : "neg"}">${p.diff >= 0 ? "+" : ""}${p.diff}</td>
    <td class="mono">${p.hashX} / ${p.hashY}</td></tr>`).join("");
  $("compare-changed").innerHTML = result.changedOrders.slice(0, 40).map((c) =>
    `<tr><td>vs ${c.opponent}</td><td>seed ${c.seed} L${c.leg} #${c.index + 1}</td>
     <td>${c.size}u / ceil ${c.ceiling}</td><td>+${c.xProfit}</td><td>+${c.yProfit}</td><td>${c.note}</td></tr>`).join("") ||
    `<tr><td colspan="6">No order changed between the versions.</td></tr>`;
  $("compare-changed-count").textContent =
    `${result.changedOrders.length} orders changed result between X and Y (showing first 40).`;
}

function renderDeveloper() {
  $("dev-log").value = exportDuelLog(state.log);
}

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".tab").forEach((el) => el.classList.toggle("active", el.dataset.tab === tab));
  document.querySelectorAll(".screen").forEach((el) => el.classList.toggle("active", el.id === "screen-" + tab));
  if (tab === "leaderboard") renderLeaderboard();
  if (tab === "compare") renderCompare();
  if (tab === "developer") renderDeveloper();
}

function init() {
  ["bot-a", "bot-b", "replay-a", "replay-b", "version-x", "version-y"].forEach((id) => {
    const defaults = { "bot-a": "taktik", "bot-b": "marge", "replay-a": "taktik", "replay-b": "marge", "version-x": "taktik", "version-y": "marge" };
    botOptions($(id), defaults[id]);
  });
  document.querySelectorAll(".tab").forEach((el) => el.addEventListener("click", () => switchTab(el.dataset.tab)));
  $("new-duel-btn").addEventListener("click", newArenaDuel);
  $("play-btn").addEventListener("click", togglePlay);
  $("step-fwd-btn").addEventListener("click", () => { stopPlay(); stepArena(1); });
  $("step-back-btn").addEventListener("click", () => { stopPlay(); stepArena(-1); });
  $("arena-slider").addEventListener("input", (e) => { stopPlay(); state.cursor = Number(e.target.value); renderArena(); });
  $("replay-open-btn").addEventListener("click", openReplay);
  $("replay-fwd-btn").addEventListener("click", () => { state.replayCursor = Math.min(60, state.replayCursor + 1); renderReplay(); });
  $("replay-back-btn").addEventListener("click", () => { state.replayCursor = Math.max(0, state.replayCursor - 1); renderReplay(); });
  $("replay-slider").addEventListener("input", (e) => { state.replayCursor = Number(e.target.value); renderReplay(); });
  $("league-btn").addEventListener("click", renderLeaderboard);
  $("compare-btn").addEventListener("click", renderCompare);
  $("export-btn").addEventListener("click", () => {
    const blob = new Blob([exportDuelLog(state.log)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-duel-${state.log.seed}-${state.log.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("import-btn").addEventListener("click", () => {
    try {
      const { log, hashOk } = importDuelLog($("dev-log").value);
      state.replayLog = log;
      state.replayCursor = 60;
      $("import-status").textContent = hashOk
        ? `Imported duel seed ${log.seed}, hash ${log.hash} verified. Open the Replay tab to step through it.`
        : `Imported, but the hash does not match the log contents — treat it as edited.`;
      renderReplay();
    } catch (err) {
      $("import-status").textContent = "Import failed: " + err.message;
    }
  });
  $("custom-bot-btn").addEventListener("click", () => {
    const bot = makeCustomBot({
      name: $("custom-name").value || "Custom",
      marginPercent: Number($("custom-margin").value) || 40,
      minSpread: Number($("custom-spread").value) || 2,
      reserve: Number($("custom-reserve").value) || 0,
    });
    allBots = [...allBots.filter((b) => b.id !== bot.id), bot];
    ["bot-a", "bot-b", "replay-a", "replay-b", "version-x", "version-y"].forEach((id) => botOptions($(id), $(id).value));
    $("bot-a").value = bot.id;
    $("import-status").textContent = `Bot "${bot.name}" added and selected in the Arena. Add it in code: see game/src/engine.js BOTS.`;
    newArenaDuel();
  });
  newArenaDuel();
  state.cursor = 21; // open mid-duel so the first screen already shows a fight
  renderArena();
  openReplay();
  renderLeaderboard();
  renderCompare();
  // Screenshot hooks: ?shot=arena|replay|league|compare&seed=42
  const params = new URLSearchParams(location.search);
  if (params.get("seed")) { $("seed-input").value = params.get("seed"); newArenaDuel(); state.cursor = 21; renderArena(); }
  const shot = params.get("shot");
  if (shot) switchTab({ arena: "arena", replay: "replay", league: "leaderboard", compare: "compare" }[shot] || "arena");
}

document.addEventListener("DOMContentLoaded", init);
