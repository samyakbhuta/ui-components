import "../../styles/base.css";
import "../ai-composer/docs.css";
import "./market.css";
import "@ui-sdk/web/toggle";
import "@samyakbhuta/ui-components/market-price";
import "@samyakbhuta/ui-components/market-sparkline";
import "@samyakbhuta/ui-components/market-range";
import "@samyakbhuta/ui-components/market-holdings";
import type { Holding } from "@samyakbhuta/ui-components/market-holdings";
import "@samyakbhuta/ui-components/market-order";
import { addCopyButtons } from "../copy-code.ts";
import { setUpThemePicker, themePickerMarkup } from "../../theme-picker.ts";

// Sample data only: these prices are made up, and nothing here fetches a live feed.
type Quote = { symbol: string; name: string; previousClose: number; prices: number[]; low: number; high: number };

/** A random walk that's the same on every load, so the page and its tests start from the same prices. */
function walk(seed: number, start: number, steps: number, size: number) {
  let state = seed;
  const random = () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
  const prices = [start];
  for (let index = 1; index < steps; index += 1) prices.push(Math.round((prices[index - 1] * (1 + (random() - 0.5) * size)) / 0.05) * 0.05);
  return prices.map((price) => Number(price.toFixed(2)));
}

const quote = (symbol: string, name: string, previousClose: number, seed: number, size = 0.006): Quote => {
  const prices = walk(seed, previousClose, 40, size);
  return { symbol, name, previousClose, prices, low: Math.min(...prices), high: Math.max(...prices) };
};

const quotes: Quote[] = [
  quote("NIFTY 50", "NSE index", 24180.8, 7, 0.003),
  quote("RELIANCE", "Reliance Industries", 2921.7, 11),
  quote("TCS", "Tata Consultancy Services", 3871.05, 5),
  quote("HDFCBANK", "HDFC Bank", 1719.4, 3),
  quote("NIFTYBEES", "Nippon India ETF Nifty 50 BeES", 267.1, 13, 0.003),
];

const bySymbol = (symbol: string) => quotes.find((item) => item.symbol === symbol)!;
const last = (item: Quote) => item.prices[item.prices.length - 1];

const portfolio: Omit<Holding, "lastPrice" | "previousClose">[] = [
  { symbol: "RELIANCE", name: "Reliance Industries", quantity: 25, averagePrice: 2480.35 },
  { symbol: "TCS", name: "Tata Consultancy Services", quantity: 12, averagePrice: 3421.5 },
  { symbol: "HDFCBANK", name: "HDFC Bank", quantity: 40, averagePrice: 1812.6 },
  { symbol: "NIFTYBEES", name: "Nippon India ETF Nifty 50 BeES", quantity: 150, averagePrice: 241.12 },
];

const holdings = (): Holding[] =>
  portfolio.map((holding) => {
    const item = bySymbol(holding.symbol);
    return { ...holding, lastPrice: last(item), previousClose: item.previousClose };
  });

type Demo = { id: string; title: string; intro: string; html: string; script?: string; setup?: (root: HTMLElement) => void };

const demos: Demo[] = [
  {
    id: "portfolio",
    title: "A portfolio page",
    intro:
      "All five together, on sample data that moves every couple of seconds. Press Sell on a holding to open the order ticket for it. Nothing here fetches prices or places orders: your app passes prices in and handles ordersubmit.",
    html: `<div class="market-split">
<div class="market-watch" role="list" aria-label="Watchlist">
  ${quotes
    .map(
      (item) => `<div class="market-watch-row" role="listitem">
    <market-price symbol="${item.symbol}" name="${item.name}"${item.symbol === "NIFTY 50" ? ' currency=""' : ""}></market-price>
    <market-sparkline label="${item.symbol} today"${item.symbol === "NIFTY 50" ? ' currency=""' : ""}></market-sparkline>
  </div>`,
    )
    .join("\n  ")}
</div>
<market-order symbol="TCS"></market-order>
</div>
<market-holdings caption="Holdings" default-sort="current descending"></market-holdings>`,
    setup: (root) => {
      const table = root.querySelector("market-holdings")!;
      table.actions = [
        { value: "buy", label: "Buy" },
        { value: "sell", label: "Sell" },
      ];
      const ticket = root.querySelector("market-order")!;
      table.addEventListener("holdingaction", (event) => {
        const { action, symbol } = event.detail.value;
        const held = portfolio.find((holding) => holding.symbol === symbol)!;
        ticket.symbol = symbol;
        ticket.lastPrice = last(bySymbol(symbol));
        ticket.maxQuantity = action === "sell" ? held.quantity : null;
        ticket.api.setValue({ side: action as "buy" | "sell", type: "market", quantity: action === "sell" ? held.quantity : 1 });
        ticket.querySelector<HTMLElement>("[data-part='quantity'] input")!.focus();
      });
    },
  },
  {
    id: "market-price",
    title: "<market-price>",
    intro: "The latest price, with the change since the previous close. It flashes as the price moves, except for people who prefer reduced motion. Rupees in lakhs and crores by default; currency and locale change that, and an index has no currency.",
    html: `<market-price symbol="RELIANCE" name="Reliance Industries" price="2945.10" previous-close="2921.70"></market-price>
<market-price symbol="HDFCBANK" name="HDFC Bank" price="1708.90" previous-close="1719.40"></market-price>
<market-price symbol="NIFTY 50" price="24320.55" previous-close="24180.80" currency=""></market-price>
<market-price symbol="AAPL" name="Apple" price="229.87" previous-close="227.52" currency="USD" locale="en-US"></market-price>`,
    script: `const ticker = document.querySelector("market-price")
feed.on("tick", ({ ltp }) => (ticker.price = ltp))`,
  },
  {
    id: "market-sparkline",
    title: "<market-sparkline>",
    intro: "A small chart of the day's prices, with the previous close dashed. Screen readers hear the summary instead of the drawing.",
    html: `<market-sparkline label="RELIANCE today" previous-close="2921.70"
  values="2921.7 2925 2918.4 2930.15 2938 2934.6 2945.1"></market-sparkline>
<market-sparkline label="HDFCBANK today" previous-close="1719.40"
  values="1719.4 1716 1712.3 1714.8 1709.05 1708.9"></market-sparkline>`,
  },
  {
    id: "market-range",
    title: "<market-range>",
    intro: "Where the price sits in the day's range, or the 52-week range, as ui-sdk's Meter.",
    html: `<market-range low="2915" high="2951" value="2945.10"></market-range>
<market-range label="52-week range" low="2220.30" high="3217.90" value="2945.10"></market-range>`,
  },
  {
    id: "market-holdings",
    title: "<market-holdings>",
    intro: "Holdings with invested and current value, P&L and the day's change, a totals row, and sorting from every heading. Values group in lakhs and crores.",
    html: `<market-holdings caption="Equity holdings" sort="pnl descending"></market-holdings>`,
    script: `table.holdings = [
  { symbol: "TCS", name: "Tata Consultancy Services", quantity: 12, averagePrice: 3421.5, lastPrice: 3895.2, previousClose: 3871.05 },
  { symbol: "HDFCBANK", name: "HDFC Bank", quantity: 400, averagePrice: 1812.6, lastPrice: 1708.9, previousClose: 1719.4 },
  …
]
table.addEventListener("sortchange", (event) => (table.sort = event.detail.value))`,
    setup: (root) => {
      const table = root.querySelector("market-holdings")!;
      table.holdings = [
        { symbol: "TCS", name: "Tata Consultancy Services", quantity: 12, averagePrice: 3421.5, lastPrice: 3895.2, previousClose: 3871.05 },
        { symbol: "HDFCBANK", name: "HDFC Bank", quantity: 400, averagePrice: 1812.6, lastPrice: 1708.9, previousClose: 1719.4 },
        { symbol: "INFY", name: "Infosys", quantity: 60, averagePrice: 1430.25, lastPrice: 1888.4, previousClose: 1874 },
        { symbol: "PPFAS-FLEXI", name: "Parag Parikh Flexi Cap Fund (units)", quantity: 1520.347, averagePrice: 62.18, lastPrice: 88.92 },
      ];
      // Controlled: the sort is the app's, so it follows each sortchange.
      table.addEventListener("sortchange", (event) => (table.sort = event.detail.value ?? ""));
    },
  },
  {
    id: "market-order",
    title: "<market-order>",
    intro: "An order ticket. It checks the lot and tick sizes before ordersubmit fires, and an AI agent has to ask the person before it can press the button. The second is for a futures lot of 75, in index points.",
    html: `<market-order symbol="TCS" last-price="3895.20"></market-order>
<market-order symbol="NIFTY DEC FUT" last-price="24410" lot-size="75" tick-size="0.05" currency=""></market-order>`,
    script: `ticket.addEventListener("ordersubmit", (event) => {
  const { symbol, side, type, quantity, price } = event.detail.value
  placeOrder({ symbol, side, type, quantity, price }) // your broker's API
})`,
  },
];

const escape = (text: string) => text.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]!);

const main = document.querySelector<HTMLElement>("#app")!;
main.innerHTML = `
  <header class="docs-header">
    <a class="back" href="/">← Home</a>
    <div class="docs-title">
      <h1>Market components</h1>
      <div class="market-title-tools">
        <ui-toggle class="market-live" default-pressed><button type="button">Live prices</button></ui-toggle>
        ${themePickerMarkup()}
      </div>
    </div>
    <p>Live examples of <code>&lt;market-price&gt;</code>, <code>&lt;market-sparkline&gt;</code>, <code>&lt;market-range&gt;</code>, <code>&lt;market-holdings&gt;</code> and <code>&lt;market-order&gt;</code>, for stocks, funds, ETFs and indices. Each has a <a href="/guides/components/market-price.html">README</a> with its full API. The prices are made up.</p>
  </header>
  <nav class="docs-nav" aria-label="Examples">
    <details open>
      <summary>Jump to an example</summary>
      <h2>Market components</h2>
      <ul>${demos.map((demo) => `<li><a href="#${demo.id}">${escape(demo.title)}</a></li>`).join("")}</ul>
    </details>
  </nav>
  <div class="docs-examples">
  ${demos
    .map(
      (demo) => `
    <section class="demo" id="${demo.id}" aria-labelledby="${demo.id}-title">
      <h2 id="${demo.id}-title">${escape(demo.title)}</h2>
      <p>${escape(demo.intro)}</p>
      <div class="demo-stage">${demo.html}</div>
      <p class="event-log" aria-live="off"></p>
      <details class="demo-code">
        <summary>Code</summary>
        <pre><code>${escape(demo.html)}</code></pre>
        ${demo.script ? `<pre><code>${escape(demo.script)}</code></pre>` : ""}
      </details>
    </section>`,
    )
    .join("")}
  </div>
`;

// As on the components page: a Jump to list that starts closed on a narrow screen, and a sidebar on a wide one.
const nav = main.querySelector<HTMLElement>(".docs-nav")!;
const list = nav.querySelector("details")!;
const wide = matchMedia("(min-width: 72rem)");
const fitList = () => (list.open = wide.matches);
fitList();
wide.addEventListener("change", fitList);
nav.addEventListener("click", (event) => {
  if ((event.target as Element).closest("a") && !wide.matches) list.open = false;
});

for (const demo of demos) {
  const section = document.getElementById(demo.id)!;
  demo.setup?.(section);
  // Capture, since the components' events don't bubble.
  for (const type of ["sortchange", "holdingaction", "valuechange", "ordersubmit"]) {
    section.addEventListener(
      type,
      (event) => {
        if (!(event.target as Element).localName.startsWith("market-")) return;
        section.querySelector(".event-log")!.textContent = `${type} ${JSON.stringify((event as CustomEvent).detail)}`;
      },
      true,
    );
  }
}

const portfolioSection = document.getElementById("portfolio")!;

/** Shows the latest sample prices in the portfolio demo. */
function show() {
  for (const row of portfolioSection.querySelectorAll(".market-watch-row")) {
    const ticker = row.querySelector("market-price")!;
    const item = bySymbol(ticker.symbol);
    ticker.previousClose = item.previousClose;
    ticker.price = last(item);
    const chart = row.querySelector("market-sparkline")!;
    chart.previousClose = item.previousClose;
    chart.values = item.prices;
  }
  portfolioSection.querySelector("market-holdings")!.holdings = holdings();
  const ticket = portfolioSection.querySelector("market-order")!;
  ticket.lastPrice = last(bySymbol(ticket.symbol) ?? bySymbol("TCS"));
}
show();

// The sample feed: every couple of seconds each price takes one more step of its walk.
let seed = 101;
const timer = () =>
  setInterval(() => {
    for (const item of quotes) {
      const next = walk((seed += 1), last(item), 2, item.symbol === "NIFTY 50" || item.symbol === "NIFTYBEES" ? 0.003 : 0.006)[1];
      item.prices = [...item.prices.slice(1), next];
    }
    show();
  }, 2000);
let ticking = timer();
document.querySelector(".market-live")!.addEventListener("pressedchange", (event) => {
  clearInterval(ticking);
  if ((event as CustomEvent<{ value: boolean }>).detail.value) ticking = timer();
});

const orders = portfolioSection.querySelector("market-order")!;
orders.addEventListener("ordersubmit", (event) => {
  const { side, quantity, symbol } = event.detail.value;
  portfolioSection.querySelector(".event-log")!.textContent = `ordersubmit: ${side} ${quantity} ${symbol} (sample only, nothing was placed)`;
});

addCopyButtons(document, ".demo-code pre");
setUpThemePicker();
