# TradeKit

Download [TradeKit.html](https://github.com/deepankbisht/tradekit/raw/refs/heads/main/TradeKit.html) and open it in a browser to use the calculator offline. Choose **India** or **Global** in the top left. The first visit opens the Indian calculator. The browser remembers the last mode. The two modes keep separate inputs while the tab stays open.

![TradeKit showing an example NSE intraday setup, position size and trade preview](TradeKit-preview.png)

Open the menu beside the market selector for saved setups, history, risk budget, theme and animation controls. **Pause animations** freezes the reflections and disables transitions. The app remembers this setting and also respects your device’s reduced-motion preference.

Moving a mouse over a card shifts the reflection and tilts its glass surface. The numbers, form fields and drag handles stay in place. Touch screens use a static rim. Browsers without backdrop refraction use native blur.

Use **Search** (⌘K on Mac, Ctrl+K on Windows) to find saved setups, change markets or jump to a control. Use the arrow keys to select a result and press Enter to open it.

## Reading the trade preview

The area chart opens by default. Hover over the line to inspect a sample price, or choose candlesticks from the chart controls. Both views use illustrative prices. Drag a price label or focus it and use the arrow keys to change a level. On narrow screens, use **Edit trade** to jump to the inputs. Tap the compact readout that appears as you scroll to return to the results.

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

Rates and presets were checked on 27 December 2026. Confirm the [NSE lot size](https://www.nseindia.com/products-services/equity-derivatives-contract-information) or [BSE expiry-specific lot size](https://stockcalci.com/guides/fno-lot-sizes-2026/) and current broker margin. Both inputs are editable. The model assumes a single position closed before expiry and excludes exercise, settlement, portfolio offsets, additional margin, slippage, interest and income tax. There is no live data feed or broker connection.

## Global

Use the currency selector inside Account balance. This only changes the currency label and display format. Selecting INR in Global keeps the generic fee model. Switch to India for the exchange-specific calculator.

- Select Long or Short. Enter your balance, risk percentage, entry and stop. The take-profit target is optional.
- Set leverage to 1x for an unleveraged calculation. In Advanced settings, enter the trading fee charged per fill and the smallest tradable unit. Use a unit increment of 1 for whole shares.
- The summary updates immediately. Open Breakdown for break-even, margin and exit fees. Drag the chart labels or use the arrow keys to adjust them. The candles are illustrative.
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

The calculator assumes exact fills. It does not model slippage, price gaps, borrow charges, taxes, maintenance margin, funding or liquidation. It does not connect to a broker or live price feed. The assumptions do not cover options, inverse contracts or contracts with a multiplier other than one.

See [CME Group on position sizing](https://www.cmegroup.com/education/courses/trade-and-risk-management/proper-position-size) and [Bybit on linear P&L and fees](https://www.bybit.com/en/help-center/article/Profit-Loss-Calculations-USDC-Contract).

## Development

Use Node.js 24 and run `npm ci` to install dependencies.

- `npm run dev` starts Vite.
- `npm test` checks the calculation engine.
- `npm run build` type-checks the source and recreates both the website in `dist/` and the offline file.
- After building, `npm run test:browser` checks the standalone file in Chromium and also mobile WebKit on macOS. It requires the matching Playwright browsers. Install them with `npx playwright install chromium webkit` if needed. Screenshots go to the operating system’s temporary folder.
