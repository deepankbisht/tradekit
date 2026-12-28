import Decimal from 'decimal.js'
import type { Setup } from './calculator.ts'

export type Instrument = {key:string, symbol:string, lot?:number, underlying?:string}
export type Bar = {day:string, at?:number, open:number, high:number, low:number, close:number}
export type MinuteBar=Omit<Bar,'day'|'at'>&{at:number}
export type Quote = {
  price:number, previous:number|null, at:number, source:'NSE'|'Upstox'|'Coinbase'|'Yahoo Finance',
  session?:string, bar?:Bar, streaming?:boolean
}
export type MarketKind = 'stock'|'options'|'futures'|'crypto'
export const indexNames:Record<string,string> = {
  NIFTY:'NIFTY 50', BANKNIFTY:'NIFTY BANK', FINNIFTY:'NIFTY FIN SERVICE',
  MIDCPNIFTY:'NIFTY MID SELECT', NIFTYNXT50:'NIFTY NEXT 50',
}
export const marketKind=(s:Setup):MarketKind=>!s.india?'crypto':
  s.india.segment==='delivery'||s.india.segment==='intraday'?'stock':s.india.segment
export const cryptoPairs=(currency:string)=>['USD','EUR','GBP'].includes(currency)?
  ['BTC','ETH','SOL'].map(base=>({symbol:base+'-'+currency,key:base+'-'+currency})):[]
const indexKeys:Record<string,string>={
  'NIFTY 50':'Nifty 50','NIFTY BANK':'Nifty Bank','NIFTY NEXT 50':'Nifty Next 50',
  'NIFTY FIN SERVICE':'Nifty Fin Service','INDIA VIX':'India VIX',
}
export const reference=(symbol:string,broker=false,exchange='NSE')=>({
  key:broker?exchange+'_INDEX|'+(indexKeys[symbol]||symbol):'INDEX:'+symbol,symbol,
})
export const isIndex=(i:Instrument)=>i.key.startsWith('INDEX:')||i.key.includes('_INDEX|')||
  i.key==='BSE_CHART:SENSEX'||i.key==='BSE_CHART:BANKEX'
export function canUse(s:Setup,i:Instrument) {
  const m=s.india
  if(!m) return cryptoPairs(s.currency).some(p=>p.key===i.key)
  if(marketKind(s)==='stock') return (m.exchange==='NSE' && i.key.startsWith('NSE:')) || i.key.startsWith(m.exchange+'_EQ|')
  const contract=m.contract.split(' ')[0]
  return i.key.startsWith(m.exchange+'_FO|') && !!i.lot && Number.isInteger(i.lot) && i.lot>0 &&
    (m.contract==='Custom' || i.underlying===contract) &&
    (m.segment==='options'?/\b(CE|PE)\b/.test(i.symbol):/\bFUT\b/.test(i.symbol))
}

// Price, lot size and the derived levels are frozen together on confirmation.
export function pricePatch(s:Setup,i:Instrument,quote:Quote,scale:boolean):Partial<Setup> {
  if(!canUse(s,i) || !Number.isFinite(quote.price) || quote.price<=0) throw Error('Instrument does not match this trade.')
  const entry=new Decimal(quote.price)
  const patch:Partial<Setup>={entry:entry.toFixed(),quoteSymbol:i.symbol}
  if(scale && +s.entry>0){
    for (const field of ['stop','target'] as const) {
      if (+s[field]>0) patch[field]=entry.mul(s[field]).div(s.entry).toDecimalPlaces(s.india?2:Math.min(8,Math.max(entry.dp(),2))).toFixed()
    }
  }
  if(s.india && i.lot && i.key.includes('_FO|')){
    patch.india={...s.india,lotSize:String(i.lot),marginLot:''}
  }
  return patch
}

export function freshness(q:Quote,now:number) {
  const age=now-q.at
  if(age< -60000) return 'Check time'
  if(q.source==='Yahoo Finance') return age>1800000?'Last bar':age>120000?'Delayed':'Snapshot'
  if(q.source==='NSE') return age>300000?'Last quote':'Delayed'
  if(q.source==='Coinbase') return age>30000?'Last quote':q.streaming?'Live':'Snapshot'
  if(q.session?.endsWith('_CLOSE')) return 'Closed'
  return q.streaming&&q.session==='NORMAL_OPEN'&&age<30000?'Live':age>30000?'Last quote':'Snapshot'
}
export function withLatest(history:Bar[],q:Quote) {
  const last=history.at(-1)
  if(q.bar && (!last||last.day<=q.bar.day)){
    return [...history.filter(b=>b.day<q.bar!.day),q.bar]
  }
  if(last && q.source==='Coinbase' && new Date(q.at).toISOString().slice(0,10)===last.day) {
    return [...history.slice(0,-1),{...last,high:Math.max(last.high,q.price),low:Math.min(last.low,q.price),close:q.price}]
  }
  return history
}
