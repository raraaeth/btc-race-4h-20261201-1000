// BTC scalp race bot (btc-race-4h-20261201-1000).
//
// Strategy: a long-only volatility-harvesting grid built around a core
// position. The bot opens a core of 70% of its starting cash, then harvests
// the minute-to-minute noise: whenever the latest close rises at least
// +30 bps above the price of the last filled trade it sells a $105 slice,
// and whenever the close falls at least -20 bps below that same anchor it
// buys $100 back, never letting the position exceed $950 in value. A full
// round trip costs roughly 26 bps in fees, slippage and price impact, so
// the +30/-20 bps trigger pair is set just wide enough that a completed
// harvest cycle clears the cost of trading while still firing often enough
// to keep the trade count high over a 4-hour race.
//
// Protocol: agent-fun/bars-replay/v1, newline-delimited JSON on stdin and
// stdout. The bot is a pure function of the messages it receives: no clock,
// no randomness, no environment reads, so two runs over the same bars
// produce byte-identical action logs.

import { createInterface } from "node:readline";

// ---- strategy parameters (amounts in quote units, micro-USDC) ----
const CORE_BUY = 700_000_000n; // initial core: 70% of the 1,000 USDC start
const SLICE_SELL = 105_000_000n; // value of the slice sold on a rise
const BUY_BACK = 100_000_000n; // value bought back on a fall
const MAX_POSITION = 950_000_000n; // position value cap
const SELL_TRIGGER_BPS = 30n; // sell when close >= anchor * (1 + 30 bps)
const BUY_TRIGGER_BPS = 20n; // buy when close <= anchor * (1 - 20 bps)
const MAX_SLIPPAGE_BPS = 100; // fills slip ~2 bps plus impact; stay generous

// ---- configuration from the hello message ----
let symbol = "";
let priceScale = 0;
let qtyScale = 0;
let quoteScale = 6;
let minNotional = 100_000_000n;

// ---- trading state ----
let lastFillPrice: bigint | null = null; // raw price of the last filled order
let pendingId: string | null = null; // client_id awaiting its fill report
let orderSeq = 0;

// Value, in quote units, of a base-unit quantity marked at a raw price.
function valueOf(qty: bigint, price: bigint): bigint {
  return (
    (qty * price * 10n ** BigInt(quoteScale)) /
    10n ** BigInt(priceScale + qtyScale)
  );
}

// Base units that a quote-unit value buys at a raw price (floor).
function qtyForValue(value: bigint, price: bigint): bigint {
  return (
    (value * 10n ** BigInt(priceScale + qtyScale)) /
    (10n ** BigInt(quoteScale) * price)
  );
}

interface Order {
  side: string;
  client_id: string;
  symbol: string;
  notional_quote_units?: string;
  qty?: string;
  max_slippage_bps: number;
}

function buyOrder(notional: bigint): Order {
  orderSeq += 1;
  const id = "b" + orderSeq;
  pendingId = id;
  return {
    side: "buy",
    client_id: id,
    symbol,
    notional_quote_units: notional.toString(),
    max_slippage_bps: MAX_SLIPPAGE_BPS,
  };
}

function sellOrder(qty: bigint): Order {
  orderSeq += 1;
  const id = "s" + orderSeq;
  pendingId = id;
  return {
    side: "sell",
    client_id: id,
    symbol,
    qty: qty.toString(),
    max_slippage_bps: MAX_SLIPPAGE_BPS,
  };
}

// Fold the fills of the previous order into the state, then decide the
// orders for this batch. At most one order is ever outstanding: an order
// decided now fills at the next bar's open and is reported in the next
// batch, so the grid walks one filled trade at a time.
function decide(msg: any): Order[] {
  for (const f of msg.fills ?? []) {
    if (pendingId !== null && f.client_id === pendingId) {
      pendingId = null;
      if (f.status === "filled") lastFillPrice = BigInt(f.price);
    }
  }
  if (pendingId !== null) return [];

  const bar = (msg.bars ?? []).find((b: any) => b.symbol === symbol);
  if (!bar) return [];
  const close = BigInt(bar.c);
  if (close <= 0n) return [];

  const cash = BigInt(msg.account.cash_quote_units);
  const pos = (msg.account.positions ?? []).find(
    (p: any) => p.symbol === symbol,
  );
  const posQty = pos ? BigInt(pos.qty) : 0n;
  const posValue = posQty > 0n ? valueOf(posQty, close) : 0n;

  if (posQty === 0n) {
    if (lastFillPrice === null) {
      // No trade yet: open the core position.
      if (cash >= CORE_BUY) return [buyOrder(CORE_BUY)];
      return [];
    }
    // Flat after a full exit: re-enter only on a dip below the exit price.
    if (
      close * 10000n <= lastFillPrice * (10000n - BUY_TRIGGER_BPS) &&
      cash >= BUY_BACK
    ) {
      return [buyOrder(BUY_BACK)];
    }
    return [];
  }

  if (lastFillPrice === null) return [];

  // Harvest a rise: sell one slice above the anchor.
  if (close * 10000n >= lastFillPrice * (10000n + SELL_TRIGGER_BPS)) {
    let q = qtyForValue(SLICE_SELL, close);
    if (q <= 0n) return [];
    if (q >= posQty) {
      q = posQty;
    } else if (valueOf(posQty - q, close) < minNotional) {
      q = posQty; // never leave a dust remainder behind
    }
    return [sellOrder(q)];
  }

  // Harvest a fall: buy one slice back below the anchor, under the cap.
  if (close * 10000n <= lastFillPrice * (10000n - BUY_TRIGGER_BPS)) {
    if (posValue < MAX_POSITION && cash >= BUY_BACK) {
      return [buyOrder(BUY_BACK)];
    }
  }
  return [];
}

function onHello(msg: any): void {
  const s = msg.symbols[0];
  symbol = s.symbol;
  priceScale = s.price_scale;
  qtyScale = s.qty_scale;
  quoteScale = msg.capital.quote_scale;
  minNotional = BigInt(msg.fees.min_notional_quote_units);
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.type === "hello") {
    onHello(msg);
  } else if (msg.type === "batch") {
    const orders = decide(msg);
    process.stdout.write(
      JSON.stringify({ type: "reply", seq: msg.seq, orders }) + "\n",
    );
  } else if (msg.type === "done") {
    process.exit(0);
  }
});
