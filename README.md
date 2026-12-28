# TradeKit

For market prices, run the local web app with Node.js 24, `npm ci` and `npm run dev`. Open the local address Vite prints. For the offline calculator, download [TradeKit.html](https://github.com/deepankbisht/tradekit/raw/refs/heads/main/TradeKit.html) and open it in a browser.

Choose **India** or **Global** in the top left. The first visit opens the Indian calculator. The browser remembers the last mode. The two modes keep separate inputs while the tab stays open.

![TradeKit showing an example NSE intraday setup, position size and trade preview](TradeKit-preview.png)

Open the menu beside the market selector for saved setups, history, risk budget, theme and animation controls. **Pause animations** freezes the reflections and disables transitions. The app remembers this setting and also respects your device’s reduced-motion preference.

Moving a mouse over a card shifts the reflection and tilts its glass surface. The numbers, form fields and drag handles stay in place. Touch screens use a static rim. Browsers without backdrop refraction use native blur.

Use **Search** (⌘K on Mac, Ctrl+K on Windows) to find saved setups, change markets or jump to a control. Use the arrow keys to select a result and press Enter to open it.

## Checking market prices

Select the symbol above the chart to search. **1M** and **3M** show daily prices. Check the quote time in IST, especially outside trading hours. **Use price** freezes a snapshot for review. You can rescale stops and targets to keep their percentage distances or leave their prices unchanged. **Apply to plan** updates the calculator once. Incoming prices never change the plan automatically. TradeKit does not place orders.

- **India** starts with RELIANCE. The daily NSE view uses [NSE's public data](https://www.nse.in/nse-mcp) for EQ stocks and selected indices. Quotes there are delayed by 1–3 minutes and checked every minute while the panel is visible. The feed is for personal information and learning. Index levels are view-only, including when checking the underlying of a derivative.
- **Connect Upstox** enables real-time Indian quotes. The local server uses the [V3 WebSocket feed](https://upstox.com/developer/api-documentation/v3/get-market-data-feed/) for the selected NSE or BSE stock, index, future or option. If streaming stalls, TradeKit checks [full market quotes](https://upstox.com/developer/api-documentation/get-full-market-quote/) every five seconds and labels those prices as snapshots. **Live** requires a recent streaming price in an open session. Check the exact instrument, expiry and lot size before applying. For futures and short options, re-enter the current broker margin after import.
- **Global** streams BTC, ETH and SOL prices in USD, EUR or GBP from the [Coinbase Exchange ticker](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels). Change the currency inside Account balance. If streaming is interrupted, the app checks for snapshots every 15 seconds. Other currencies support manual inputs.

The quote service runs on localhost with `npm run dev` or `npm run preview` after a build. The standalone file works offline. A static copy of `dist/` alone does not include the server. The server sends instrument and search parameters to the data providers. Your account balance and trade levels stay in the browser.

### TradingView charts without a token

Select **India** and open **Market**. Use the symbol picker above the chart or switch between NSE and BSE in Trade setup. Open the local app with `/?chart=tradingview&interval=5` to start with five-minute Indian candlesticks. The interval buttons in the main and expanded views share a setting that the browser remembers.

- **1m, 5m, 15m and 1h** share a token-free Yahoo Finance stream while the chart is visible. Every second TradeKit checks for trades and updates the current candle with any prices received. Changing the interval keeps the stream open. **Checked** shows the last check time in IST. The timestamp next to the price stays tied to the latest data.
- TradingView Lightweight Charts displays the candles. TradeKit refreshes five sessions of minute history every 30 seconds. During trading hours, if no ticks arrive for five seconds, it also checks recent snapshots and backs off on errors. Yahoo Finance data may be delayed, cached, incomplete or unavailable. Verify prices with your broker before trading. Upstox sessions use [Upstox minute candles](https://upstox.com/developer/api-documentation/v3/get-intra-day-candle-data/) for the selected broker instrument instead.
- Candle times mark the start of the bar in IST. Hourly bars start at 09:15, 10:15 and so on. The last bar can be partial. Missing minutes are left out. **SMA 20** uses the last 20 bars at the selected interval.

- **1D on NSE** uses [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) and the public NSE data described above. Select **TradingView** or the expand icon for a larger view. Choose candles or area, zoom with the wheel or pinch, and use the arrow keys to inspect a bar. Home resets the zoom.
- **1D on BSE** uses TradingView’s hosted Advanced Chart widget for [end-of-day data](https://www.tradingview.com/widget-docs/markets/asia-pacific/). The browser sends the selected BSE symbol and chart settings to TradingView. BSE charts without Upstox are view-only. Enter trade prices manually or use the optional broker feed.
- **Open on TradingView** opens the selected stock or index on TradingView. Check the exchange and timestamp before using any price. These token-free charts do not provide real-time contract prices. The offline file keeps its illustrative trade preview.

### Connect a read-only Upstox session

1. Open [Upstox Developer Apps](https://account.upstox.com/developer/apps) and select **Analytics**. Copy your [Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/). Generate one if needed. Generating a new token replaces the existing one for the account.
2. In the local app choose **India → Market → Connect Upstox**. Paste the token into the password field and select **Connect**. Keep it out of chat and source control.
3. TradeKit verifies access with a read-only quote request. The token stays in local server memory for up to eight hours. A browser session cookie identifies the connection. Use **Manage feed → Disconnect** to end it early. Disconnecting leaves your Upstox token valid for other tools.

For a persistent server configuration, you can set `UPSTOX_ANALYTICS_TOKEN=your_token` in a private, ignored `.env.local` and restart TradeKit. Disconnecting a temporary session then restores that server configuration. Remove the variable and restart to disable it.

## Reading the trade preview

Choose **Trade plan** to switch from market data to the illustrative trade preview, which opens by default in the offline file. Hover over the line to inspect a sample price, or choose candlesticks from the chart controls. Drag a price label or focus it and use the arrow keys to change a level. On narrow screens, use **Edit trade** to jump to the inputs. Tap the compact readout that appears as you scroll to return to the results.

## India

Choose NSE or BSE and a segment. Type prices in rupees. Indian grouping is supported for amounts such as ₹1,00,000.00. The numbers shown at first are examples. Replace them with your own prices and account details.

| Segment | How size and capital are calculated |
| --- | --- |
| Intraday | Whole shares. Use the leverage available for the stock, from 1× to 5×. Both orders are assumed to fill on the same day. |
| Delivery | Whole shares, long only. Full purchase value plus opening charges. The sale includes one DP fee inclusive of GST. |
| Futures | Whole lots. Enter the broker’s margin for one lot and use prices of the futures contract. |
| Options | Whole lots. Use the option premium for every price. Long trades require the full premium. For short trades enter the broker’s margin per lot. |

The calculator finds the largest integer number of shares or lots that meets both conditions. The potential loss at the stop including both fills must fit the risk budget. The funds required at entry including opening charges must fit the balance. **Breakdown** compares gross and net results and itemises the charges for the two possible exits. Break-even uses a one-paise grid. Check tradable price increments with your broker.

Under **Brokerage & charges**, adjust the per-order pricing and delivery DP charge. Defaults follow [Zerodha’s resident retail charges](https://zerodha.com/charges/) for a single order each way. The estimates use [NSE levies](https://www.nseindia.com/static/invest/first-time-investor-sebi-turnover-fees-stt-other-levies) and [exchange fees](https://support.zerodha.com/category/account-opening/resident-individual/ri-charges/articles/exchange-transaction-charges), including IPFT for NSE. BSE uses standard non-exclusive cash rates. BSE custom options assume stock options. The BSE fee schedule defaults to the one in effect when creating a plan, including the announced 1 January 2027 change. Saved plans retain the selection.

STT and stamp duty round to rupees. The [intraday STT calculation](https://support.zerodha.com/category/account-opening/resident-individual/ri-charges/articles/how-is-the-securities-transaction-tax-stt-calculated) assumes equal quantities on both fills and uses the average price for the sale. The estimate for entry alone uses the opening price. Daily aggregation, multiple orders and broker-specific rounding can change the actual bill.

Rates and presets were checked on 27 December 2026. Confirm the [NSE lot size](https://www.nseindia.com/products-services/equity-derivatives-contract-information) or [BSE expiry-specific lot size](https://stockcalci.com/guides/fno-lot-sizes-2026/) and current broker margin. Both inputs are editable. The model assumes a single position closed before expiry and excludes exercise, settlement, portfolio offsets, additional margin, slippage, interest and income tax.

## Global

The currency selector inside Account balance sets the display format and available market pairs. It does not convert your inputs. Selecting INR in Global keeps the generic fee model. Switch to India for the exchange-specific calculator.

- Select Long or Short. Enter your balance, risk percentage, entry and stop. The take-profit target is optional.
- Set leverage to 1x for an unleveraged calculation. In Advanced settings, enter the trading fee charged per fill and the smallest tradable unit. Use a unit increment of 1 for whole shares.
- The summary updates immediately. Open Breakdown for break-even, margin and exit fees. Drag the labels in **Trade plan** or use the arrow keys to adjust them.
- Save a named plan or copy the results as text. Saved plans, the 30 most recent edited setups, theme and currency use browser storage on this device. Clearing browser data can remove them.

### Global calculation model

This tool models assets priced per unit with linear gains and losses. A fee rate of 0.1% means 0.001 times the value of each fill.

- Risk budget = balance × risk percentage ÷ 100
- Loss per unit = absolute distance from entry to stop + fee rate × (entry + stop)
- Risk-limited units = risk budget ÷ loss per unit
- Margin-limited units = balance ÷ (entry ÷ leverage + entry × fee rate)
- Position size = the smaller of the two limits, rounded down to the unit increment
- Initial margin = units × entry ÷ leverage
- P&L at exit = units × (direction × (exit − entry) − fee rate × (entry + exit)), with direction +1 for long and −1 for short

Percentages on the profit and loss cards refer to the account balance. Percentages on the chart show price changes from entry. The risk/reward ratio uses estimated net results after fees.

The calculator assumes exact fills. It does not model slippage, price gaps, borrow charges, taxes, maintenance margin, funding or liquidation. The assumptions do not cover options, inverse contracts or contracts with a multiplier other than one.

See [CME Group on position sizing](https://www.cmegroup.com/education/courses/trade-and-risk-management/proper-position-size) and [Bybit on linear P&L and fees](https://www.bybit.com/en/help-center/article/Profit-Loss-Calculations-USDC-Contract).

## Development

Use Node.js 24 and run `npm ci` to install dependencies.

- `npm run dev` starts Vite.
- `npm test` checks the calculation engine, quote adapters and price import without contacting providers.
- `npm run build` type-checks the source and recreates both the website in `dist/` and the offline file.
- After building, `npm run test:browser` checks the standalone file in Chromium and also mobile WebKit on macOS. It requires the matching Playwright browsers. Install them with `npx playwright install chromium webkit` if needed. Screenshots go to the operating system’s temporary folder.
- To check the public feeds, start `npm run preview -- --host 127.0.0.1 --port 4173` without a broker token and run `node scripts/market-preview.mjs` in another terminal. This browser test requires internet access to NSE, TradingView and Coinbase.
- Run `node scripts/intraday-preview.mjs` against the same preview to compare each displayed candle with Yahoo Finance minute observations and test switching markets and intervals.
- After building, run `node scripts/second-preview.mjs` to replay prices in an isolated preview. It checks one-second updates and candle boundaries on every intraday interval, stale history and stream cleanup in both browsers.
- After building, `node scripts/upstox-preview.mjs` starts an isolated preview with simulated Upstox responses, exercises streaming and disconnect in both browsers and stops the test server. No broker account is needed.
