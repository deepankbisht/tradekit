import Decimal from 'decimal.js'
import type { Field, Setup, Side } from './calculator.ts'

const D = Decimal.clone({precision:48})
const zero = new D(0)
export const segments = {intraday:'Intraday',delivery:'Delivery',futures:'Futures',options:'Options'}
export type Segment = keyof typeof segments
export type Exchange = 'NSE' | 'BSE'
export const contracts = {
  NSE: {NIFTY:65, BANKNIFTY:30, FINNIFTY:60, MIDCPNIFTY:120, NIFTYNXT50:25, Custom:0},
  BSE: {'SENSEX · Dec 26':20,'SENSEX · Jan 27+':25,BANKEX:30,Custom:0},
}
export const brokeragePlans = {capped:'Percentage with cap',flat:'Flat per order',percent:'Percentage',free:'Zero brokerage'}
export type IndiaField = 'lotSize'|'marginLot'|'brokerFee'|'brokerRate'|'dp'
export type India = Record<IndiaField,string> & {
  segment:Segment, exchange:Exchange, contract:string,
  brokerage:keyof typeof brokeragePlans, revisedBse:boolean
}
export const derivatives = (m:India) => m.segment === 'options' || m.segment === 'futures'
export const manualMargin = (m:India, side:Side) => m.segment === 'futures' || (m.segment === 'options' && side === 'short')
export function segmentLabel(m:India) {
  return m.exchange+' · '+(derivatives(m) ? m.contract+' ' : '')+segments[m.segment]
}
export function defaultContract(exchange:Exchange, revisedBse:boolean) {
  const contract = exchange === 'NSE' ? 'NIFTY' : revisedBse ? 'SENSEX · Jan 27+' : 'SENSEX · Dec 26'
  return {contract,lotSize:exchange === 'NSE' ? '65' : revisedBse ? '25' : '20',marginLot:''}
}
export function indiaSample(segment:Segment = 'intraday',exchange:Exchange = 'NSE'):Setup & {india:India} {
  const revisedBse = Date.now() >= Date.parse('2027-01-01T00:00:00+05:30')
  const prices = segment === 'options' ? ['150','140','180']
    : segment === 'futures' ? ['25000','24950','25150'] : ['1250','1235','1295']
  return {
    side:'long',currency:'INR',balance:'100000',risk:'1',leverage:'1',fee:'0',precision:0,
    entry:prices[0],stop:prices[1],target:prices[2],
    india:{segment,exchange,revisedBse,...defaultContract(exchange,revisedBse),
      brokerage:segment === 'delivery' ? 'free' : segment === 'options' ? 'flat' : 'capped',
      brokerFee:'20',brokerRate:'0.03',dp:'15.34'},
  }
}

export function validateIndia(s:Setup, m:India, errors:Partial<Record<Field,string>>) {
  const amount = (value:string) => /^(?:\d{1,12}(\.\d{0,2})?|\.\d{1,2})$/.test(value)
  if (s.currency !== 'INR') errors.balance = 'Indian trades use rupees.'
  for (const k of ['balance','entry','stop','target'] as const) {
    if (s[k] && !errors[k] && !amount(s[k])) errors[k] = 'Use up to two decimal places.'
  }
  if (m.segment === 'delivery' && s.side === 'short') errors.entry = 'Delivery requires a long position.'
  if (m.segment === 'intraday' && (!amount(s.leverage) || +s.leverage < 1 || +s.leverage > 5))
    errors.leverage = 'Use 1× to 5×, subject to your broker’s limit.'
  if (derivatives(m) && (!/^\d{1,8}$/.test(m.lotSize) || +m.lotSize < 1))
    errors.lotSize = 'Enter whole units per lot.'
  if (manualMargin(m,s.side) && (!amount(m.marginLot) || +m.marginLot <= 0))
    errors.marginLot = 'Enter your broker’s margin for one lot.'
  if (['flat','capped'].includes(m.brokerage) && !amount(m.brokerFee))
    errors.brokerFee = 'Enter a non-negative amount.'
  if (['percent','capped'].includes(m.brokerage) && (!/^(?:\d{1,2}(\.\d{0,6})?|\.\d{1,6})$/.test(m.brokerRate) || +m.brokerRate > 10))
    errors.brokerRate = 'Enter a rate from 0 to 10%.'
  if (m.segment === 'delivery' && !amount(m.dp)) errors.dp = 'Enter a non-negative DP fee.'
}

// Rates are percentages of turnover. NSE includes IPFT. BSE cash uses the
// standard non-exclusive group. The selected schedule is frozen in saved plans.
// https://support.zerodha.com/category/account-opening/resident-individual/ri-charges/articles/exchange-transaction-charges
export function exchangeRate(m:India) {
  if (m.exchange === 'NSE') return {intraday:'0.00307',delivery:'0.00307',futures:'0.00183',options:'0.03553'}[m.segment]
  if (m.segment === 'futures') return '0'
  if (m.segment !== 'options') return m.revisedBse ? '0.003' : '0.00375'
  if (m.contract === 'Custom') return '0.005'
  return m.revisedBse ? '0.0355' : '0.0325'
}

function broker(m:India, value:Decimal) {
  if (m.brokerage === 'free') return zero
  if (m.brokerage === 'flat') return new D(m.brokerFee)
  const proportional = value.mul(m.brokerRate).div(100)
  return (m.brokerage === 'percent' ? proportional : D.min(proportional,m.brokerFee)).toDP(2)
}

// One order per leg, closed before exercise/expiry. For intraday cash STT
// the sell quantity is valued at the day's average across the two equal fills.
// https://support.zerodha.com/category/account-opening/resident-individual/ri-charges/articles/how-is-the-securities-transaction-tax-stt-calculated
export function charges(m:India,side:Side,opening:Decimal,closing?:Decimal) {
  const long = side === 'long'
  const turnover = opening.add(closing ?? 0)
  const buy = long ? opening : closing ?? zero
  const sell = long ? closing ?? zero : opening
  const brokerage = opening.isZero() ? zero : broker(m,opening).add(closing ? broker(m,closing) : 0)
  const stt = m.segment === 'delivery' ? buy.mul('.001').round().add(sell.mul('.001').round())
    : m.segment === 'intraday' ? (closing ? turnover.div(2) : sell).mul('.00025').round()
    : sell.mul(m.segment === 'options' ? '.0015' : '.0005').round()
  const stamp = buy.mul(m.segment === 'delivery' ? '.00015' : m.segment === 'futures' ? '.00002' : '.00003').round()
  const exchange = turnover.mul(exchangeRate(m)).div(100).toDP(2)
  const sebi = turnover.mul('.000001').toDP(2)
  const gst = brokerage.add(exchange).add(sebi).mul('.18').toDP(2)
  const dp = m.segment === 'delivery' && sell.gt(0) ? new D(m.dp) : zero
  const total = brokerage.add(stt).add(stamp).add(exchange).add(sebi).add(gst).add(dp)
  return {brokerage,stt,stamp,exchange,sebi,gst,dp,total}
}

export function indianPosition(s:Setup,m:India,budget:Decimal) {
  const balance = new D(s.balance), entry = new D(s.entry), stop = new D(s.stop)
  const step = new D(derivatives(m) ? m.lotSize : 1)
  const marginStep = manualMargin(m,s.side) ? new D(m.marginLot)
    : entry.mul(step).div(m.segment === 'intraday' ? s.leverage : 1)
  const gap = entry.sub(stop).abs()
  function quote(count:Decimal) {
    const units = count.mul(step)
    const notional = units.mul(entry)
    const margin = marginStep.mul(count)
    const entryFee = charges(m,s.side,notional).total
    const atStop = charges(m,s.side,notional,units.mul(stop))
    const loss = gap.mul(units).add(atStop.total)
    return {units,notional,margin,entryFee,atStop,loss,needed:margin.add(entryFee)}
  }
  // Rounded taxes, caps and flat costs make fees non-linear. Both the cost at
  // entry and loss at the stop grow monotonically with the whole-lot count.
  let low = zero
  let high = D.min(balance.div(marginStep),budget.div(step.mul(gap))).floor()
  while (high.gt(low)) {
    const mid = high.add(low).add(1).div(2).floor()
    const q = quote(mid)
    if (q.loss.lte(budget) && q.needed.lte(balance)) low = mid
    else high = mid.sub(1)
  }
  const next = quote(low.add(1))
  const {units,notional,margin,entryFee,atStop,loss} = quote(low)
  const atTarget = s.target ? charges(m,s.side,notional,units.mul(s.target)) : null
  const profit = atTarget ? entry.sub(s.target).abs().mul(units).sub(atTarget.total) : null
  const long = s.side === 'long'
  // Re-price the exit charges until the move covers both fills, on a paise grid.
  function findBreakEven() {
    if (units.isZero()) return null
    let move = zero
    for (let i=0;i<24;i++) {
      const price = long ? entry.add(move) : entry.sub(move)
      if (price.lte(0)) return null
      const cost = charges(m,s.side,notional,price.mul(units)).total
      if (move.mul(units).gte(cost)) return price
      move = cost.div(units).toDP(2,D.ROUND_CEIL)
      if (!long) {
        // Short exit charges decrease as price falls. Find the smallest
        // profitable move using the cost at entry as an upper bound.
        let lo = zero, hi = D.min(move,entry).mul(100)
        while (lo.lt(hi)) {
          const mid = lo.add(hi).div(2).floor(), fall = mid.div(100)
          if (fall.mul(units).gte(charges(m,s.side,notional,entry.sub(fall).mul(units)).total)) hi = mid
          else lo = mid.add(1)
        }
        const exit = entry.sub(lo.div(100))
        return exit.gt(0) ? exit : null
      }
    }
    return null
  }
  return {
    units, notional, margin, entryFee, loss, profit, breakEven:findBreakEven(),
    lossPerUnit:units.gt(0) ? loss.div(units) : next.loss.div(step),
    ratio:profit?.gt(0) ? profit.div(loss) : null,
    limited:next.loss.lte(budget) && next.needed.gt(balance),
    stopFees:atStop.total, targetFees:atTarget?.total ?? null,
    lossPct:loss.mul(100).div(balance),profitPct:profit?.mul(100).div(balance) ?? null,
    exceedsMargin:units.gt(0) && loss.gte(margin) && (manualMargin(m,s.side) || (m.segment==='intraday' && +s.leverage>1)),
    indian:{lots:derivatives(m) ? low : null,atStop,atTarget,nextLoss:next.loss,nextCapital:next.needed,
      minimum:low.isZero() ? next : null},
  }
}
