import type { Bar, Instrument, MinuteBar } from './quotes.ts'
import type { ChartStyle } from './Chart.tsx'
import type { UTCTimestamp } from 'lightweight-charts'

export const intervals=[1,5,15,60,'D'] as const
export type Frame=typeof intervals[number]
export const frameName=(f:Frame)=>f==='D'?'1D':f===60?'1h':f+'m'
export function parseFrame(value:unknown):Frame {
  return intervals.find(f=>String(f)===String(value))??'D'
}
export const plotTime=(bar:Bar)=>bar.at===undefined?bar.day:bar.at/1000 as UTCTimestamp

// Market sessions start at 09:15 IST (03:45 UTC). The final candle of
// a session may be short. Missing minutes and overnight gaps stay empty.
export function groupMinutes(bars:MinuteBar[],frame:Exclude<Frame,'D'>):Bar[] {
  const result:Bar[]=[]
  const width=frame*60000
  let day='',start=0,end=0
  for(const b of bars){
    if(b.at>=end){
      const midnight=Math.floor((b.at+19800000)/86400000)*86400000
      day=new Date(midnight).toISOString().slice(0,10)
      start=midnight+225*60000
      end=midnight+86400000-19800000
    }
    const at=start+Math.floor((b.at-start)/width)*width
    const last=result.at(-1)
    if(last&&last.at===at&&last.day===day){
      last.high=Math.max(last.high,b.high)
      last.low=Math.min(last.low,b.low)
      last.close=b.close
    }else result.push({...b,day,at})
  }
  return result
}

const indexes:Record<string,string>={
  'NIFTY 50':'NIFTY','NIFTY BANK':'BANKNIFTY','NIFTY FIN SERVICE':'CNXFINANCE',
  'NIFTY MID SELECT':'NIFTY_MID_SELECT','NIFTY NEXT 50':'NIFTYJR','INDIA VIX':'INDIAVIX',
  SENSEX:'SENSEX',BANKEX:'BANK',
}

// Never substitute a continuous future or an underlying for an exact contract.
export function chartSymbol(item:Instrument){
  if(item.key.includes('_FO|'))return null
  const exchange=item.key.startsWith('BSE')?'BSE':'NSE'
  const ticker=indexes[item.symbol]||item.symbol.replaceAll('&','_').replaceAll('-','_')
  return exchange+':'+ticker
}

export function chartLink(item:Instrument,frame:Frame='D') {
  const symbol=chartSymbol(item)
  return symbol?'https://in.tradingview.com/chart/?symbol='+encodeURIComponent(symbol)+(frame==='D'?'':'&interval='+frame):null
}

// The hosted widget runs in a separate origin. Only the BSE symbol and display
// preferences go to TradingView, never trade inputs or broker credentials.
export function bseWidget(item:Instrument,style:ChartStyle,light:boolean,expanded:boolean) {
  const symbol=chartSymbol(item)
  if(!symbol?.startsWith('BSE:'))throw Error('This widget requires a BSE instrument.')
  const config={
    symbol,interval:'D',timezone:'Asia/Kolkata',locale:'en',autosize:true,
    theme:light?'light':'dark',style:style==='candles'?'1':'3',allow_symbol_change:false,
    hide_top_toolbar:!expanded,hide_side_toolbar:!expanded,hide_volume:!expanded,
    withdateranges:expanded,save_image:false,calendar:false,details:false,
  }
  return 'https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=en#'+encodeURIComponent(JSON.stringify(config))
}

export function average20(bars:Bar[]) {
  const values=[]
  let sum=0
  for(let i=0;i<bars.length;i++){
    sum+=bars[i].close
    if(i>=20)sum-=bars[i-20].close
    if(i>=19)values.push({time:plotTime(bars[i]),value:sum/20})
  }
  return values
}
