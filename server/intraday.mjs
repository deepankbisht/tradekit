const DAY=86400000
const indexes=new Map([
  ['INDEX:NIFTY 50','^NSEI'],['INDEX:NIFTY BANK','^NSEBANK'],
  ['INDEX:NIFTY FIN SERVICE','NIFTY_FIN_SERVICE.NS'],['INDEX:NIFTY MID SELECT','NIFTY_MID_SELECT.NS'],
  ['INDEX:NIFTY NEXT 50','^NSMIDCP'],['INDEX:INDIA VIX','^INDIAVIX'],
  ['BSE_CHART:SENSEX','^BSESN'],['BSE_CHART:BANKEX','BSE-BANK.BO'],
])

export function yahooSymbol(key){
  if(indexes.has(key))return indexes.get(key)
  const stock=key.match(/^(NSE|BSE_CHART):([A-Z0-9][A-Z0-9&.-]{0,27})$/)
  return stock?stock[2]+(stock[1]==='NSE'?'.NS':'.BO'):null
}

export const yahooExchange=symbol=>symbol.endsWith('.BO')||symbol==='^BSESN'?'BSE':'NSI'

// The final Yahoo record can be a trade inside an existing minute. Keep
// the opening price and extremes, and never fill missing minutes.
export function minuteBars(rows,now=Date.now()){
  const byTime=new Map()
  let asOf=0
  for(const [time,o,h,l,c] of rows.sort((a,b)=>a[0]-b[0])){
    if(!Number.isSafeInteger(time)||time<=0||time>now+60000||time<now-14*DAY)continue
    if(![o,h,l,c].every(n=>Number.isFinite(n)&&n>0)||l>Math.min(o,c)||h<Math.max(o,c))continue
    const at=Math.floor(time/60000)*60000
    const previous=byTime.get(at)
    const [open,high,low,close]=[o,h,l,c].map(n=>Number(n.toFixed(4)))
    byTime.set(at,{at,open:previous?.open??open,high:Math.max(high,previous?.high??high),
      low:Math.min(low,previous?.low??low),close})
    asOf=time
  }
  return {bars:Array.from(byTime.values()).slice(-2500),asOf}
}

export function publicMinutes(body,symbol){
  const series=body?.chart?.result?.[0]
  const meta=series?.meta
  const ohlc=series?.indicators?.quote?.[0]
  const exchange=yahooExchange(symbol)
  if(!ohlc||!Array.isArray(series.timestamp)||meta?.symbol!==symbol||meta.currency!=='INR'||
    meta.exchangeName!==exchange||meta.dataGranularity!=='1m')return null
  const data=minuteBars(series.timestamp.map((t,i)=>[t*1000,ohlc.open?.[i],ohlc.high?.[i],ohlc.low?.[i],ohlc.close?.[i]]))
  const lastDay=new Date(data.asOf+19800000).toISOString().slice(0,10)
  const prior=data.bars.findLast(b=>new Date(b.at+19800000).toISOString().slice(0,10)<lastDay)
  return {...data,previous:prior?.close??null}
}
