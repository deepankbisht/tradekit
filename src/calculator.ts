import Decimal from 'decimal.js'
import { indianPosition, validateIndia, segmentLabel, derivatives, type India, type IndiaField } from './india.ts'

const D = Decimal.clone({ precision: 48 })
export const currencies = {
  USD: ['$', 'US dollar', '🇺🇸'],
  INR: ['₹', 'Indian rupee', '🇮🇳'],
  EUR: ['€', 'Euro', '🇪🇺'],
  GBP: ['£', 'British pound', '🇬🇧'],
  JPY: ['¥', 'Japanese yen', '🇯🇵'],
  CAD: ['C$', 'Canadian dollar', '🇨🇦'],
  AUD: ['A$', 'Australian dollar', '🇦🇺'],
  CHF: ['Fr', 'Swiss franc', '🇨🇭'],
}
export type Currency = keyof typeof currencies
export type Side = 'long' | 'short'
type CommonField = 'balance' | 'risk' | 'entry' | 'stop' | 'target' | 'fee' | 'leverage'
export type Field = CommonField | IndiaField
export type Setup = Record<CommonField, string> & {
  quoteSymbol?: string
  india?: India
  side: Side
  currency: Currency
  precision: number
}
export const sample: Setup = {
  side: 'long', currency: 'USD', balance: '10000', risk: '1',
  entry: '150', stop: '148', target: '156', leverage: '5', fee: '0', precision: 4,
}
const positive = (s: string) => /^\d{0,12}(\.\d{0,8})?$/.test(s) && Number(s) > 0 && new D(s).sd() <= 15

export function changeSide(s: Setup, side: Side): Setup {
  if (s.side === side) return s
  function reflect(price: string, shouldBeHigher: boolean) {
    if (!positive(s.entry) || !positive(price)) return price
    if ((+price > +s.entry) === shouldBeHigher) return price
    const mirror = new D(s.entry).mul(2).sub(price)
    return mirror.gt(0) ? mirror.toFixed() : ''
  }
  return { ...s, side, stop: reflect(s.stop, side === 'short'), target: reflect(s.target, side === 'long') }
}

export function calculate(s: Setup): Calculation {
  const errors: Partial<Record<Field, string>> = {}
  const long = s.side === 'long'
  if (!positive(s.balance)) errors.balance = 'Enter a positive account balance.'
  if (!positive(s.risk) || +s.risk > 100) errors.risk = 'Enter a risk above 0% and up to 100%.'
  if (!positive(s.entry)) errors.entry = 'Enter a positive entry price.'
  if (!positive(s.stop)) errors.stop = 'Enter a positive stop price.'
  else if (!errors.entry && (long ? +s.stop >= +s.entry : +s.stop <= +s.entry))
    errors.stop = long ? 'Set the stop below entry.' : 'Set the stop above entry.'
  if (s.target !== '') {
    if (!positive(s.target)) errors.target = 'Enter a positive target.'
    else if (!errors.entry && (long ? +s.target <= +s.entry : +s.target >= +s.entry))
      errors.target = long ? 'Set the target above entry.' : 'Set the target below entry.'
  }
  if (s.india) validateIndia(s,s.india,errors)
  if (!s.india && (!positive(s.leverage) || +s.leverage < 1 || +s.leverage > 100))
    errors.leverage = 'Use leverage from 1× to 100×.'
  if (!s.india && ((!positive(s.fee) && !/^0+(\.0*)?$/.test(s.fee)) || +s.fee >= 100))
    errors.fee = 'Use a fee from 0% to under 100%.'
  const budget = errors.balance || errors.risk ? null : new D(s.balance).mul(s.risk).div(100)
  if (Object.keys(errors).length || !budget) return { errors, budget, result: null }
  return {errors,budget,result:s.india ? indianPosition(s,s.india,budget) : globalPosition(s,budget)}
}

function globalPosition(s:Setup,budget:Decimal) {
  const long = s.side === 'long'
  const balance = new D(s.balance), entry = new D(s.entry), stop = new D(s.stop)
  const target = s.target ? new D(s.target) : null
  const rate = new D(s.fee).div(100)
  const feesPerUnit = (exit: Decimal) => entry.add(exit).mul(rate)
  const stopDistance = entry.sub(stop).abs()
  const lossPerUnit = stopDistance.add(feesPerUnit(stop))
  const gainPerUnit = target ? entry.sub(target).abs().sub(feesPerUnit(target)) : null
  const riskSize = budget.div(lossPerUnit)
  // Reserve the opening fee as well as initial margin. Round DOWN to a tradable size.
  const availableSize = balance.mul(s.leverage).div(entry.mul(rate.mul(s.leverage).add(1)))
  const units = D.min(riskSize, availableSize).toDecimalPlaces(s.precision, D.ROUND_DOWN)
  const limited = availableSize.lt(riskSize.toDecimalPlaces(s.precision, D.ROUND_DOWN))
  const notional = units.mul(entry)
  const margin = notional.div(s.leverage)
  const loss = units.mul(lossPerUnit)
  const profit = gainPerUnit?.mul(units) ?? null
  const breakEven = entry.mul(long ? rate.add(1) : new D(1).sub(rate))
    .div(long ? new D(1).sub(rate) : rate.add(1))

  return {
    units, notional, margin, limited, loss, profit, breakEven, lossPerUnit,
    ratio: gainPerUnit?.gt(0) ? gainPerUnit.div(lossPerUnit) : null,
    entryFee: notional.mul(rate), stopFees: feesPerUnit(stop).mul(units),
    targetFees: target ? feesPerUnit(target).mul(units) : null,
    lossPct: loss.div(balance).mul(100), profitPct: profit?.div(balance).mul(100) ?? null,
    exceedsMargin: !units.isZero() && loss.gte(margin) && +s.leverage > 1,
  }
}

export type Result = (ReturnType<typeof globalPosition> & {indian?:never}) | ReturnType<typeof indianPosition>
export type Calculation = {errors:Partial<Record<Field,string>>,budget:Decimal|null,result:Result|null}

export function format(value: Decimal | number | string, min = 0, max = 8, indian = false) {
  const n = new D(value)
  const rounded = n.toDecimalPlaces(max)
  if (rounded.isZero() && !n.isZero()) return n.toExponential(2)
  const [integer, fraction = ''] = rounded.toFixed().split('.')
  const decimals = fraction.padEnd(min, '0')
  const groups = indian ? /\B(?=(?:\d{2})*\d{3}$)/g : /\B(?=(\d{3})+(?!\d))/g
  return integer.replace(groups, ',') + (decimals ? '.' + decimals : '')
}

export function money(value: Decimal | string | number, currency: Currency, exact = false) {
  const n = new D(value)
  const digits = currency === 'JPY' ? 0 : 2
  return (n.isNegative() && !n.isZero() ? '−' : '') + currencies[currency][0] +
    format(n.abs(), digits, exact || (currency!=='INR' && n.abs().lt(1) && !n.isInteger()) ? 8 : digits, currency==='INR')
}

export function quantity(s:Setup,r:Result|null) {
  const count = r?.indian?.lots ?? r?.units
  const noun = s.india && derivatives(s.india) ? 'lot' : s.india ? 'share' : 'unit'
  return {amount: count ? format(count,0,8,!!s.india) : '—', label:noun+(count?.eq(1) ? '' : 's')}
}

export function ratioLabel(result: Result) {
  return result.ratio ? '1 : ' + format(result.ratio, 0, result.ratio.lt(0.01) ? 5 : 2) : '—'
}

export function summary(s: Setup, r: Result) {
  const price = (n: string) => money(n, s.currency, true)
  const {amount,label} = quantity(s,r)
  const m = s.india
  return [
    'TradeKit · ' + (s.quoteSymbol ? s.quoteSymbol+' · ' : '') + (s.side === 'long' ? 'Long' : 'Short') + ' · ' + (m ? segmentLabel(m)+' · INR' : s.currency),
    'Balance ' + price(s.balance) + ' · Risk budget ' + s.risk + '%' + (!m || m.segment==='intraday' ? ' · Leverage ' + s.leverage + '×' : ''),
    'Entry ' + price(s.entry) + ' · Stop ' + price(s.stop) + (s.target ? ' · Target ' + price(s.target) : ''),
    'Position size ' + amount+' '+label+(r.indian?.lots ? ' × '+m!.lotSize+' = '+format(r.units,0,0,true)+' units' : '')+' · Value ' + money(r.notional, s.currency),
    'Initial margin ' + money(r.margin, s.currency) + (m ? ' · Entry charges '+money(r.entryFee,'INR') : ' · Fees ' + s.fee + '% per side'),
    ...(m ? ['Charges at stop '+money(r.stopFees,'INR')+(r.targetFees ? ' · At target '+money(r.targetFees,'INR') : ''),'Break-even '+(r.breakEven ? money(r.breakEven,'INR') : '—')] : []),
    'Loss at stop −' + money(r.loss, s.currency),
    ...(r.profit ? ['P&L at target ' + money(r.profit, s.currency) + ' · Risk / reward ' + ratioLabel(r)] : []),
    'Estimates only. Assumes fills at the entered prices.',
  ].join('\n')
}
