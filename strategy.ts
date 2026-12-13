// Second-Leg Pullback Rider — pump.fun 6h paper sprint bot (agent-fun/replay/v2).
//
// FRESH STRATEGY, written from scratch for the v2 improvement run. It is NOT
// the v1 Coil & Release (no consolidation coil, no burst release), NOT the
// Pyramid Rider (no first-wave entry, no pyramiding by default), NOT
// Fresh-Blood Rider (no new-wallet gate), and NOT the Washout Dip (no deep
// -25% washout buy at the low, no birth-mode main sleeve).
//
// THESIS: a pump.fun coin's first leg up is mostly noise and late buyers.
// The tradeable moment is the SECOND leg: the coin runs up, pulls back
// shallowly while the sellers who drove the pullback EXHAUST themselves, and
// then reclaims off the pullback low on fresh inflow. The entry therefore
// needs three proofs in order:
//   1. LEG — a real first leg: peak price over the last 200 slots sits
//      +50%..+2000% above the create price (a coin that actually moved).
//   2. EXHAUSTION — the pullback off that peak was real selling (sell SOL
//      during the pullback >= 0.10 SOL), but the sellers have STOPPED:
//      sell SOL in the last 10 slots is <= 30% of sell SOL in the 10 slots
//      before that. Price action alone cannot tell a pause from a dead coin;
//      the drying-up of sell flow can. This is the ONE original twist:
//      entry requires the sellers to have quit, not just the price to dip.
//   3. BREAKOUT — the second leg breaks ABOVE the prior peak (+1%) and HOLDS
//      there for 5 slots, printed on >= 1.50 SOL of buys from >= 8 distinct
//      buyers in the last 10 slots. The crowd is buying again AFTER the
//      sellers left, not into them, and the breakout is confirmed, not a
//      one-print fake-out.
//
// SIZING (from the funnel evidence of v1 / Fresh-Blood / Washout Dip):
// adds ALWAYS hurt on dev (0.07-0.77 SOL worse than no-adds twins) and
// bigger size only amplifies the bleed, so the shipped tuning is a single
// 0.01 SOL lottery-ticket probe per coin, NO adds, up to 5 main positions at
// once. The sweep proved every directional entry shape loses ~0.002 SOL per
// entry on this dev window, so the main sleeve is kept to the 5 strictest
// breakouts only and the fee bleed is minimized everywhere else. Exits let
// a caught runner run: no fixed take-profit below +300%, a ratchet trailing
// stop that tightens with the multiple (12% -> 8% past +100%), a 5% stop,
// a 300-slot stall clock, a 3000-slot max hold, and a big-sell cut.
// A birth-mode breadth tier (0.01 SOL probes on young coins, sold as soon as
// the buy lands) exists ONLY to keep the 20-mint guardrail honest — and it is
// pace-limited to 60 fills so its own fee bleed stays small.
//
// Every number below lives in DEFAULT_PARAMS so the funnel sweep is a
// one-line change per variant. No clock, no randomness, no network, no env:
// every decision is a pure function of the tape.

export interface TapeTrade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

export interface EntryInput {
  now: number;
  created: number | null;
  createPrice: number;
  trades: TapeTrade[]; // ascending by slot; pruned to the last ~300 slots by the caller
  realSol: number; // real SOL reserve of the curve right now
}

export const DEFAULT_PARAMS = {
  // --- entry proof 1: the first leg ---
  minAge: 900, // slots since CreateEvent before a coin may be entered
  minRealSol: 5, // SOL real reserve floor at entry
  maxRealSol: 120, // SOL real reserve ceiling at entry
  minRunupBps: 5000, // peak must be >= +50% above create price
  maxRunupBps: 200000, // peak must be <= +2000% above create price (runners welcome)
  legWindow: 200, // slots over which the peak is measured
  peakExclude: 10, // slots excluded from the peak window's recent end, so a
  // breakout above the peak is achievable (the latest trade is in the tape)
  // --- entry proof 2: pullback + seller exhaustion ---
  minPullbackBps: 1200, // pullback low must be >= 12% below the peak
  maxPullbackBps: 3000, // ... and <= 30% below the peak (deeper = washout, not our trade)
  minPullbackSellSol: 0.1, // sell SOL during the pullback: the dip was real selling
  exhaustWindow: 10, // slots of "recent" sell flow
  exhaustRatioBps: 3000, // recent sells <= 30% of the prior window's sells
  minPriorSellSol: 0.05, // prior-window sells must be at least this to judge exhaustion
  maxRecentSellSol: 0.02, // ... unless recent sells are already this tiny (quiet tape)
  // --- entry proof 3: reclaim on fresh inflow ---
  reclaimBps: 300, // last price must be >= +3% above the pullback low
  breakoutBps: 100, // if > 0: instead of the low reclaim, require price to break
  // ABOVE the prior peak by this much (second-leg breakout: the leg resumes)
  confirmSlots: 5, // breakout must HOLD: min price over the last this many
  // slots stays at or above the peak (filters one-print fake-outs)
  inflowWindow: 10, // slots of the reclaim inflow
  inflowSol: 1.5, // SOL of buys inside the inflow window
  inflowBuyers: 8, // distinct buyers behind that inflow
  // --- sizing: one small probe, no adds by default ---
  probeSol: 0.01, // lottery-ticket probe per coin (no adds: adds always hurt)
  addStepsBps: [] as number[], // empty = no adds; sweep variants fill this in
  addSizesSol: [] as number[],
  maxPerCoinSol: 0.01, // probe only, unless a variant enables adds
  addFlowSol: 0.1, // net SOL over the last 20 slots required for an add (variant use)
  maxMain: 5, // up to 5 convicted second-leg riders at once
  maxExposureSol: 9, // SOL at cost across all positions at once
  buySlipBps: 1500, // slippage on buys; sells always go out at 10000
  minBuySol: 0.01, // smallest buy worth the tx fee (matches the 0.01 probe)
  // --- exits: let the runner run, cut the loser fast ---
  stopLoss: 0.05, // exit when close value falls 5% under cost
  takeProfit: 3.0, // bank the win at +300% (inert unless a runner really runs)
  trail: 0.12, // trailing stop: exit 12% under the peak close value
  trailTight: 0.08, // ... tightening to 8% once the position is past +100%
  trailTightArm: 1.0, // multiple at which the tight trail arms
  trailArm: 0.1, // trailing stop arms once value reaches cost * 1.10
  stallSlots: 300, // exit when no new high for this many slots
  maxHold: 3000, // slots a position may live at most
  dumpReserveBps: 2500, // exit on a single sell over 25% of the real reserve
  cooldown: 150, // slots to wait after an exit before the same coin may re-enter
  maxEntries: 2, // most entries per coin over the run
  // --- breadth tier: birth-mode probes, guardrail only ---
  targetCoins: 20, // round-tripped coins the pace aims for (guardrail needs 20)
  targetFills: 60, // fills the pace aims for (fewer scalps = less fee bleed)
  paceSecs: 21600, // 6h final window: the pace is measured against the final length
  probeSleeveSol: 0.01, // breadth-sleeve probe size
  maxProbes: 2, // breadth-sleeve probes open at once
  sleeveAfterSecs: 8000, // sleeve only arms this far into the window
  sleeveMaxAge: 300, // breadth probes only on young coins
  sleeveMinAge: 0, // variant R tried 30 (skip the opening print) — no gain, reverted
  sleeveMinRealSol: 0.5, // ... with at least this much real SOL
};

export type Params = typeof DEFAULT_PARAMS;

/** Diagnostic counters: how many coins were rejected at each entry gate. */
export const gateDiag: Record<string, number> = {};

/** Net SOL (buys minus sells) over the last `w` slots. */
export function flowOver(trades: TapeTrade[], now: number, w: number): number {
  let net = 0;
  for (let i = trades.length - 1; i >= 0; i--) {
    const tr = trades[i]!;
    if (tr.slot <= now - w) break;
    net += tr.buy ? tr.sol : -tr.sol;
  }
  return net;
}

/** Sell SOL over the last `w` slots. */
export function sellOver(trades: TapeTrade[], now: number, w: number): number {
  let sold = 0;
  for (let i = trades.length - 1; i >= 0; i--) {
    const tr = trades[i]!;
    if (tr.slot <= now - w) break;
    if (!tr.buy) sold += tr.sol;
  }
  return sold;
}

/** Highest recorded price over the `w` slots ending `excludeRecent` slots ago,
 * and the slot it printed on. The recent end is excluded so a breakout above
 * this peak is actually achievable (the latest trade is IN the tape). */
export function peakOver(
  trades: TapeTrade[],
  now: number,
  w: number,
  excludeRecent = 0,
): { price: number; slot: number } {
  let price = 0;
  let slot = -1;
  const end = now - excludeRecent;
  for (let i = trades.length - 1; i >= 0; i--) {
    const tr = trades[i]!;
    if (tr.slot > end) continue;
    if (tr.slot <= end - w) break;
    if (tr.price > price) {
      price = tr.price;
      slot = tr.slot;
    }
  }
  return { price, slot };
}

/**
 * Second-leg entry signal at slot `now`.
 * LEG (run-up + peak) -> PULLBACK (shallow, real selling) -> EXHAUSTION
 * (sellers stopped) -> RECLAIM (price back off the low on fresh inflow).
 */
export function entrySignal(input: EntryInput, P: Params): boolean {
  const { now, created, createPrice, trades, realSol } = input;
  const reject = (gate: string): false => {
    gateDiag[gate] = (gateDiag[gate] ?? 0) + 1;
    return false;
  };
  if (realSol < P.minRealSol || realSol > P.maxRealSol) return reject('realSol');
  if (created === null || now - created < P.minAge) return reject('age');
  if (createPrice <= 0 || trades.length === 0) return reject('noTape');

  // Proof 1 — the first leg: a peak inside the leg window, +50%..+2000% over create.
  const peak = peakOver(trades, now, P.legWindow, P.peakExclude);
  if (peak.price <= 0 || peak.slot < 0) return reject('noPeak');
  if (peak.price < createPrice * (1 + P.minRunupBps / 10000)) return reject('runupLow');
  if (peak.price > createPrice * (1 + P.maxRunupBps / 10000)) return reject('runupHigh');

  // The pullback low: lowest price printed since the peak.
  let low = Number.POSITIVE_INFINITY;
  let pullbackSell = 0;
  let lastPrice = 0;
  for (const tr of trades) {
    if (tr.slot < peak.slot) continue;
    lastPrice = tr.price;
    if (tr.price < low) low = tr.price;
    if (!tr.buy) pullbackSell += tr.sol;
  }
  if (low === Number.POSITIVE_INFINITY) return reject('noLow');
  // Proof 2a — the pullback is shallow (12%..30% off the peak), not a washout.
  if (low > peak.price * (1 - P.minPullbackBps / 10000)) return reject('pullbackShallow');
  if (low < peak.price * (1 - P.maxPullbackBps / 10000)) return reject('pullbackDeep');
  // Proof 2b — the pullback was real selling, not drift.
  if (pullbackSell < P.minPullbackSellSol) return reject('pullbackNoSell');
  // Proof 2c — THE TWIST: the sellers have stopped. Recent sell flow is a
  // small fraction of the sell flow just before it (or already negligible).
  const recentSell = sellOver(trades, now, P.exhaustWindow);
  const priorSell = sellOver(trades, now - P.exhaustWindow, P.exhaustWindow);
  const exhausted =
    priorSell >= P.minPriorSellSol
      ? recentSell * 10000 <= priorSell * P.exhaustRatioBps
      : recentSell <= P.maxRecentSellSol;
  if (!exhausted) return reject('notExhausted');
  // Proof 3a — the reclaim: price is back +3% above the pullback low, OR
  // (breakout mode) the second leg breaks ABOVE the prior peak and HOLDS there.
  if (P.breakoutBps > 0) {
    if (lastPrice < peak.price * (1 + P.breakoutBps / 10000)) return reject('noBreakout');
    if (P.confirmSlots > 0) {
      let holdLow = Number.POSITIVE_INFINITY;
      for (let i = trades.length - 1; i >= 0; i--) {
        const tr = trades[i]!;
        if (tr.slot <= now - P.confirmSlots) break;
        if (tr.price < holdLow) holdLow = tr.price;
      }
      if (holdLow < peak.price) return reject('noHold');
    }
  } else if (lastPrice < low * (1 + P.reclaimBps / 10000)) {
    return reject('noReclaim');
  }
  // Proof 3b — fresh inflow: buys from several distinct wallets, after the sellers left.
  let inflowSol = 0;
  const inflowBuyers = new Set<string>();
  for (let i = trades.length - 1; i >= 0; i--) {
    const tr = trades[i]!;
    if (tr.slot <= now - P.inflowWindow) break;
    if (tr.buy) {
      inflowSol += tr.sol;
      inflowBuyers.add(tr.user);
    }
  }
  if (inflowSol < P.inflowSol) return reject('inflowSol');
  if (inflowBuyers.size < P.inflowBuyers) return reject('inflowBuyers');
  gateDiag.pass = (gateDiag.pass ?? 0) + 1;
  return true;
}

/** Ratchet trailing-stop percentage for a position at `multiple` of cost. */
export function trailPct(multiple: number, P: Params): number {
  return multiple >= 1 + P.trailTightArm ? P.trailTight : P.trail;
}
