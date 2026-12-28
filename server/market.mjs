// Private local quote adapter. Upstox credentials never appear in a response.
import {randomUUID} from 'node:crypto'
import {relayFeed} from './upstox.mjs'
import {minuteBars,publicMinutes,yahooSymbol} from './intraday.mjs'
import {publicUpdates} from './public-stream.mjs'
const DAY = 86400000
const NSE = 'https://mcp.nseindia.in/'
const BROKER = 'https://api.upstox.com/'
const COINBASE = 'https://api.exchange.coinbase.com/products/'
const DAY_KEY = ms => new Date(ms).toISOString().slice(0,10)
const stock = /^[A-Z0-9&.-]{1,28}$/
const brokerKey = /^(NSE|BSE)_(EQ|FO|INDEX)\|[A-Za-z0-9&. -]{1,60}$/
const product = /^(BTC|ETH|SOL)-(USD|EUR|GBP)$/
const indices = ['NIFTY 50','NIFTY BANK','NIFTY FIN SERVICE','NIFTY MID SELECT','NIFTY NEXT 50','INDIA VIX']
class MarketError extends Error {
  constructor(message,code=502) { super(message); this.code=code }
}
function check(valid,message='Invalid symbol or market filter.',code=400) {
  if (!valid) throw new MarketError(message,code)
}
export function timestamp(value) {
  if (/^\d{13}$/.test(String(value))) return Number(value)
  const local=String(value).match(/^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}:\d{2}(?::\d{2})?)$/)
  if (local) return Date.parse(local[1]+' '+local[2]+' '+local[3]+' '+local[4]+' +0530')
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) return Date.parse(value.replace(' ','T')+'+05:30')
  return typeof value==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN
}
function normalize(source,price,previous,at,session=null,ohlc={}) {
  check(Number.isFinite(price) && price>0 && at>0 && at<=Date.now()+60000,'Price or exchange time unavailable.',502)
  const {open,high,low}=ohlc
  const bar=bars([{day:DAY_KEY(at+19800000),open,high,low,close:price}])[0]
  return {source,price,previous:Number.isFinite(previous)&&previous>0?previous:null,at,session,bar}
}
export function nsePrice(data,symbol,index) {
  const q=index?data.index:data.stock
  check(q && (index?q.indexName:q.symbol)?.toUpperCase()===symbol,'No quote for this symbol. Try another instrument.',404)
  if (!index) check(q.type==='CM' && q.series==='EQ','Choose an NSE EQ-series stock.',404)
  return index ? normalize('NSE',q.last,q.previousClose,timestamp(q.timeVal || data.nseTimestamp),null,q)
    : normalize('NSE',q.lastTradedPrice,q.preClosePrice,timestamp(q.latestTimestamp),null,{open:q.openPrice,high:q.highPrice,low:q.lowPrice})
}
export function brokerPrice(q,key,session) {
  check(q?.instrument_token===key,'The exchange did not return this instrument.',404)
  const price=Number(q.last_price)
  const previous=Number.isFinite(q.net_change)?price-q.net_change:q.ohlc?.close
  const last=timestamp(q.last_trade_time)
  // An exchange update without a last-trade timestamp is only a snapshot.
  return normalize('Upstox',Math.round(price*100)/100,previous,last>0?last:timestamp(q.timestamp),
    !last && session==='NORMAL_OPEN'?null:session,q.ohlc)
}
function bars(data) {
  return data.filter(b=>/^\d{4}-\d\d-\d\d$/.test(b.day) && [b.open,b.close,b.high,b.low].every(n=>Number.isFinite(n)&&n>0)
    && b.low<=Math.min(b.open,b.close) && b.high>=Math.max(b.close,b.open))
    .sort((a,b)=>a.day.localeCompare(b.day)).slice(-90)
}
export function marketApi(token='',request=fetch) {
  const cache=new Map()
  function cached(key,ttl,fn) {
    const item=cache.get(key)
    if(item?.until>Date.now()) return item.value
    if(cache.size>=256) cache.delete(cache.keys().next().value)
    const value=fn().catch(err=>{cache.delete(key);throw err})
    cache.set(key,{value,until:Date.now()+ttl})
    return value
  }
  async function json(url,init={}) {
    const r=await request(url,{...init,signal:AbortSignal.timeout(6500),redirect:'error'})
    if(r.status===429) throw new MarketError('Feed rate limit reached. Try again shortly.',429)
    if(url.startsWith(BROKER) && [401,403].includes(r.status)) throw new MarketError('Check your Upstox Analytics Token and data access.',403)
    check(r.ok,'Market feed unavailable. Please retry.',502)
    return r.json()
  }
  async function nse(name,args) {
    const route=name.startsWith('cm_')?'cmmkt':'bhavcopy/cm'
    const body=await json(NSE+route+'/mcp',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
    check(!body.result?.isError && body.result?.content?.[0]?.text,'NSE data unavailable.',502)
    return JSON.parse(body.result.content[0].text)
  }
  async function upstox(path) {
    check(token,'Connect Upstox to check this market.',403)
    const response=await json(BROKER+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'}})
    check(response.status==='success','Upstox data unavailable.',502)
    return response.data
  }
  async function search(query,exchange,kind) {
    check(/^[A-Z0-9&. -]{2,50}$/.test(query) && ['NSE','BSE'].includes(exchange) && ['stock','options','futures'].includes(kind))
    if (!token) {
      check(exchange==='NSE'&&kind==='stock','Connect Upstox to look up this instrument.',403)
      const {results}=await nse('search_symbols',{query})
      const recent=DAY_KEY(Date.now()-14*DAY)
      const symbols=(results??[]).filter(x=>stock.test(x.symbol)&&x.last_date>=recent).map(x=>x.symbol)
      return [...new Set(symbols)].sort((a,b)=>Number(b===query)-Number(a===query)).slice(0,15)
        .map(symbol=>({key:'NSE:'+symbol,symbol}))
    }
    const params=new URLSearchParams({query,exchanges:exchange,segments:kind==='stock'?'EQ':'FO',records:'30'})
    if(kind!=='stock') params.set('instrument_types',kind==='options'?'CE,PE':'FUT')
    const list=await upstox('v2/instruments/search?'+params)
    return list.filter(i=>i.exchange===exchange && brokerKey.test(i.instrument_key) &&
      (kind==='stock'?i.segment===exchange+'_EQ':i.segment===exchange+'_FO' && (kind==='options'?['CE','PE'].includes(i.instrument_type):i.instrument_type==='FUT')))
      .map(i=>({key:i.instrument_key,symbol:i.trading_symbol,underlying:i.underlying_symbol,lot:i.lot_size}))
  }
  async function quote(key) {
    const [market,symbol]=key.split(':')
    if (market==='NSE'||market==='INDEX') {
      const index=market==='INDEX'
      check(key===market+':'+symbol && (index?indices.includes(symbol):stock.test(symbol)))
      const args=index?{indexName:symbol}:{symbol}
      const q=await nse(index?'cm_get_index_quote':'cm_get_stock_quote',args)
      return nsePrice(q,symbol,index)
    }
    if(product.test(key)) {
      const q=await json(COINBASE+key+'/ticker')
      return normalize('Coinbase',Number(q.price),null,timestamp(q.time))
    }
    check(brokerKey.test(key))
    const exchange=key.slice(0,3)
    const [data,status]=await Promise.all([
      upstox('v2/market-quote/quotes?instrument_key='+encodeURIComponent(key)),
      cached('session:'+exchange,30000,()=>upstox('v2/market/status/'+exchange)).catch(()=>null)
    ])
    return brokerPrice(Object.values(data)[0],key,status?.status)
  }
  async function history(key) {
    const [market,symbol]=key.split(':')
    if (market==='NSE'||market==='INDEX') {
      const index=market==='INDEX'
      check(key===market+':'+symbol && (index?indices.includes(symbol):stock.test(symbol)))
      const params=index?{indexName:symbol}:{symbol}
      const h=await nse(index?'get_index_history':'get_stock_history',{...params,months:3,endDate:'today'})
      return bars((h.data??[]).filter(b=>index||b.series==='EQ').map(({date,open,high,low,close})=>({day:date,open,high,low,close})))
    }
    if(product.test(key)){
      const rows=await json(COINBASE+key+'/candles?granularity=86400')
      return bars(rows.map(([time,low,high,open,close])=>({day:DAY_KEY(time*1000),low,high,open,close})))
    }
    check(brokerKey.test(key))
    const today=Date.now()+19800000
    const data=await upstox('v3/historical-candle/'+encodeURIComponent(key)+'/days/1/'+DAY_KEY(today)+'/'+DAY_KEY(today-90*DAY))
    return bars(data.candles.map(([date,open,high,low,close])=>({day:date.slice(0,10),open,high,low,close})))
  }
  async function intraday(key,range='5d'){
    const symbol=yahooSymbol(key)
    let result
    if(symbol){
      const url='https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+'?interval=1m&range='+range+'&includePrePost=false'
      result=publicMinutes(await json(url,{headers:{Accept:'application/json','User-Agent':'TradeKit/1.0 (personal local chart viewer)'}}),symbol)
    }else{
      check(brokerKey.test(key))
      check(token,'Connect Upstox to check this contract.',403)
      const local=Date.now()+19800000
      const path=encodeURIComponent(key)+'/minutes/1'
      const [prior,today]=await Promise.all([
        cached('prior:'+key+':'+DAY_KEY(local),3600000,()=>upstox('v3/historical-candle/'+path+'/'+DAY_KEY(local-DAY)+'/'+DAY_KEY(local-7*DAY))).catch(()=>null),
        upstox('v3/historical-candle/intraday/'+path),
      ])
      result=minuteBars([...(prior?.candles??[]),...(today.candles??[])].map(([t,o,h,l,c])=>[timestamp(t),o,h,l,c]))
    }
    check(result?.bars.length,'No intraday prices available for this symbol. Try the daily chart.',404)
    return result
  }
  async function api(action,params){
    const key=params.get('key')||''
    if(action==='config') return {broker:!!token}
    if(action==='search'){
      const args=['query','exchange','kind'].map(k=>(params.get(k)||'').trim())
      return cached('search:'+JSON.stringify(args),60000,()=>search(...args))
    }
    if(action==='quote') return cached('price:'+key,/^(NSE|INDEX):/.test(key)?30000:2500,()=>quote(key))
    if(action==='history') return cached('history:'+key,300000,()=>history(key))
    if(action==='intraday') return cached('minutes:'+key,20000,()=>intraday(key))
    throw new MarketError('Unknown market data request.',404)
  }
  api.updates=(key,res,Socket)=>{
    const symbol=yahooSymbol(key)
    check(symbol)
    // Keep short recovery requests separate from the cached five-day history.
    const snapshot=()=>cached('latest:'+key,1000,()=>intraday(key,'1d'))
    publicUpdates(symbol,res,snapshot,Socket)
  }
  api.stream=async(key,res,Socket)=>{
    check(brokerKey.test(key))
    const {authorized_redirect_uri}=await upstox('v3/feed/market-data-feed/authorize')
    relayFeed(authorized_redirect_uri,key,res,brokerPrice,Socket)
  }
  return api
}

async function readToken(req) {
  let value=''
  for await(const chunk of req){
    value+=chunk
    check(value.length<=8192,'Token is too long.')
  }
  value=value.trim()
  check(/^[A-Za-z0-9._~+\/=-]{16,8192}$/.test(value),'Enter your Upstox Analytics Token.')
  return value
}

export function marketMiddleware(token='',request=fetch,Socket=WebSocket) {
  const base=marketApi(token,request)
  const sessions=new Map()
  function forget(id) {
    const session=sessions.get(id)
    if(!session)return
    clearTimeout(session.timer)
    for(const stream of session.streams) stream.end()
    sessions.delete(id)
  }
  return async (req,res,next)=>{
    if(!req.url?.startsWith('/api/market/')) return next()
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    try {
      check(/^(:{2}1|(::ffff:)?127\.0\.0\.1)$/.test(req.socket.remoteAddress) &&
        /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host) &&
        (!req.headers.origin||req.headers.origin==='http://'+req.headers.host) &&
        (!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin') &&
        req.headers['x-tradekit']==='quotes','Local requests only.',403)
      const {pathname,searchParams}=new URL(req.url,'http://localhost')
      const action=pathname.slice('/api/market/'.length)
      const name='tkupstox'+req.socket.localPort
      const id=req.headers.cookie?.split(/; */).find(c=>c.startsWith(name+'='))?.slice(name.length+1)
      const cookie='; Path=/api/market/; HttpOnly; SameSite=Strict'
      if(action==='connect'||action==='disconnect'){
        check(req.method==='POST' && req.headers.origin==='http://'+req.headers.host && !searchParams.size,'Local POST required.',403)
        if(action==='disconnect'){
          forget(id)
          res.setHeader('Set-Cookie',name+'=; Max-Age=0'+cookie)
          return res.end(JSON.stringify({broker:!!token}))
        }
        const candidate=marketApi(await readToken(req),request)
        // Confirm market-data access before activating or replacing a session.
        await candidate('quote',new URLSearchParams({key:'NSE_EQ|INE002A01018'}))
        if(res.destroyed)return
        forget(id)
        check(sessions.size<8,'Too many local sessions. Disconnect one and try again.',429)
        const sid=randomUUID()
        const timer=setTimeout(()=>forget(sid),8*3600000)
        timer.unref()
        sessions.set(sid,{api:candidate,timer,streams:new Set()})
        res.setHeader('Set-Cookie',name+'='+sid+cookie)
        return res.end(JSON.stringify({broker:true,session:true}))
      }
      check(req.method==='GET','Only quote requests are supported.',405)
      const session=sessions.get(id)
      const api=session?.api ?? base
      if(action==='updates')return base.updates(searchParams.get('key')||'',res,Socket)
      if(action==='config'&&session) return res.end(JSON.stringify({broker:true,session:true}))
      if(action==='stream'){
        if(session){
          check(session.streams.size<2,'Close another Upstox chart before starting a stream.',429)
          session.streams.add(res)
          res.on('close',()=>session.streams.delete(res))
        }
        await api.stream(searchParams.get('key'),res,Socket)
        return
      }
      res.end(JSON.stringify(await api(action,searchParams)))
    } catch(error) {
      if(res.headersSent||res.destroyed)return res.end()
      res.statusCode=error instanceof MarketError?error.code:502
      res.end(JSON.stringify({error:error instanceof MarketError?error.message:'Feed unreachable. Check your internet connection and retry.'}))
    }
  }
}
