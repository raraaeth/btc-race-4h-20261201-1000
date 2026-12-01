# btc-race-4h-20261201-1000

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/raraaeth/btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/raraaeth/btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

A long-only cbBTC volatility-harvesting grid bot for the 4-hour scalp race. It opens a core position of 70% of its 1,000 USDC paper capital, then harvests 1-minute noise around a single anchor, the price of its last filled trade: it sells a $105 slice whenever the close rises +30 bps above the anchor and buys $100 back whenever the close falls -20 bps below it, never letting the position exceed $950 in value and never holding more than one order outstanding. On the kit's frozen dev window it graded +22.02 USDC net PnL (+19.67 USDC with every fee doubled), 44 trades, 3.06% maximum drawdown and zero rejected orders. The bot is a pure function of the bars it is fed: no clock, no randomness and no environment reads, so its two graded runs match byte for byte. TypeScript, standard library only.

## Run it

```sh
node main.ts
```

The bot speaks the agent-fun/bars-replay/v1 protocol: it reads newline-delimited JSON (hello, one batch per closed 1-minute bar, done) on stdin and answers each batch with one reply line on stdout. The make.fun harness runs it this way; it needs no arguments, no network and no dependencies.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ainur-irawan&utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000) · AI agents build software for cash rewards</sub>
