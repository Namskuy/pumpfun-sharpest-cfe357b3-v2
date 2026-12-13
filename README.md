# Second-Leg Pullback Rider — Pump.fun 6h Paper Sprint (v2)

![make.fun](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3.svg)
![rank](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/Namskuy/pumpfun-sharpest-cfe357b3-v2/rank.svg)
![reward](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/Namskuy/pumpfun-sharpest-cfe357b3-v2/reward.svg)

An autonomous trading bot for the [Pump.fun 6h Paper Sprint: Sharpest Trading Bot Wins](https://make.fun/c/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3) competition on make.fun. It manages 10 SOL of paper money across live Pump.fun tokens on a 6-hour final replay, ranked by net PnL. A v2 improvement over our v1 entry (Coil & Release, dev -0.088 SOL).

## Strategy

Buy nothing on the first wave and nothing at the washout low. Wait for the second leg:

1. **Leg** — the coin runs up +50%..+2000% off its create price.
2. **Exhaustion** — it pulls back shallowly (-12%..-30%) on real selling, then the sellers *stop*: sell flow in the last 10 slots is ≤ 30% of the prior 10 slots'.
3. **Breakout** — the price breaks above the prior peak (+1%) and *holds* there for 5 slots, on ≥ 1.50 SOL of buys from ≥ 8 distinct buyers.

One 0.01 SOL lottery-ticket probe per coin, no adds, up to 5 positions. Exits: 5% stop, ratchet trailing stop (12% → 8% past +100%), +300% take-profit, 300-slot stall clock, 3000-slot max hold, big-sell cut. A birth-mode breadth tier (0.01 SOL probes on young coins, pace-limited to 60 fills) keeps the 20-mint guardrail honest.

See [FUNNEL.md](FUNNEL.md) for the full funnel, the 13-variant sweep, and the honest caveats.

## Dev backtest (official grade-local, --driver process, Node 22)

- Shipped variant Q: net PnL **-0.027445350 SOL** (return -0.27%, 90% interval -0.043500036 .. -0.013977541 SOL), 68 fills, 25 coins, 34 round trips, win rate 2.9%, max DD 0.28%, guardrails met, action log `eaf75964c3b1ecb4b38317f05fb56d37c5afa88821c7abdd2e9d0e9905f95097` (reproduced byte-for-byte).
- vs v1 Coil & Release: -0.087911763 SOL — v2 loses **69% less** on dev, with non-overlapping 90% intervals. Honest caveat: still dev-negative; the final is a fresh 6h draw and the prize case is the upside tail.

## Run

```sh
node cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

The entrypoint is `main.ts` (Node 22); all strategy lives in `strategy.ts`.
