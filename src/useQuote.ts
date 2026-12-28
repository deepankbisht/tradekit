import { useEffect, useRef, useState } from 'react'
import type { Bar, MinuteBar, Quote } from './quotes.ts'
import type { Frame } from './tradingview.ts'

type MinuteFeed={bars:MinuteBar[],asOf:number,previous?:number|null}
type MinuteUpdate={checkedAt:number|null,partial?:boolean}&Partial<MinuteFeed>
type FeedKind='history'|'snapshot'|'ticks'

// A full history response may arrive behind the stream. Keep the newer
// close and merge only the overlapping minute, never the overnight gap.
export function mergeMinutes(current:MinuteFeed|undefined,update:MinuteFeed,kind:FeedKind):MinuteFeed{
  if(!current)return update
  if(!update.bars.length)return current
  if(update.asOf<current.asOf){
    if(kind!=='history')return current
    const tail=current.bars.filter(b=>b.at>=update.bars.at(-1)!.at)
    return mergeMinutes(update,{...current,bars:tail,previous:update.previous},'ticks')
  }
  if(kind==='history')return update
  if(kind==='snapshot'&&update.asOf===current.asOf)return current
  const first=update.bars[0]
  const bars=current.bars.slice()
  while(bars.length&&bars.at(-1)!.at>first.at)bars.pop()
  const overlap=bars.at(-1)?.at===first.at?bars.pop():undefined
  if(kind==='ticks'&&overlap){
    bars.push({...first,open:overlap.open,high:Math.max(overlap.high,first.high),low:Math.min(overlap.low,first.low)})
    bars.push(...update.bars.slice(1))
  }else bars.push(...update.bars)
  return {bars:bars.slice(-2500),asOf:update.asOf,previous:update.previous??current.previous}
}

export function appendMinute(bars:MinuteBar[],q:Quote){
  const at=Math.floor(q.at/60000)*60000
  const last=bars.at(-1)
  if(!last||at<last.at)return bars
  if(last.at===at)return [...bars.slice(0,-1),{...last,close:q.price,high:Math.max(last.high,q.price),low:Math.min(last.low,q.price)}]
  return [...bars,{at,open:q.price,high:q.price,low:q.price,close:q.price}]
}

export async function marketRequest<T>(action:string, params:Record<string,string>,signal?:AbortSignal):Promise<T> {
  const res=await fetch('/api/market/'+action+'?'+new URLSearchParams(params),
    {headers:{'X-TradeKit':'quotes'},cache:'no-store',signal})
  if(!res.headers.get('content-type')?.includes('application/json')) throw Error('Start TradeKit with its local quote server.')
  const data=await res.json()
  if(!res.ok) throw Error(data.error || 'Feed unavailable. Please retry.')
  return data
}

export type BrokerConfig={broker:boolean,session?:boolean}
export async function changeConnection(action:'connect'|'disconnect',token:string):Promise<BrokerConfig>{
  if(!['127.0.0.1','localhost','[::1]'].includes(location.hostname)) throw Error('Connect from the local TradeKit app.')
  const res=await fetch('/api/market/'+action,{
    method:'POST',redirect:'error',mode:'same-origin',cache:'no-store',
    headers:{'X-TradeKit':'quotes'},body:token,signal:AbortSignal.timeout(12000),
  })
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Start TradeKit with its local quote server.')
  const result=await res.json()
  if(!res.ok)throw Error(result.error || 'Could not verify this connection.')
  return result
}

async function marketStream<T>(action:'stream'|'updates',key:string,signal:AbortSignal,accept:(q:T)=>void) {
  const res=await fetch('/api/market/'+action+'?'+new URLSearchParams({key}),{
    headers:{'X-TradeKit':'quotes'},cache:'no-store',signal,
  })
  if(!res.ok||!res.body||!res.headers.get('content-type')?.includes('application/x-ndjson'))return
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending=''
  try {
    while(!signal.aborted){
      const {value,done}=await reader.read()
      if(done)break
      const lines=(pending+value).split('\n')
      pending=lines.pop()!
      for(const line of lines)if(line)accept(JSON.parse(line))
    }
  } finally {await reader.cancel().catch(()=>{})}
}

export function useQuote(key:string,timeframe:Frame='D') {
  const intraday=timeframe!=='D'
  // All intraday views aggregate the same minute feed. Keep the subscription
  // open when only the displayed candle length changes.
  const publicMinutes=intraday&&!key.includes('|')
  const [quote,setQuote]=useState<Quote>()
  const [error,setError]=useState('')
  const [history,setHistory]=useState<Bar[]>([])
  const [minutes,setMinutes]=useState<MinuteBar[]>([])
  const lastMinuteFeed=useRef(0)
  const publicFeed=useRef<MinuteFeed|undefined>(undefined)
  const [checkedAt,setCheckedAt]=useState<number|null>(null)
  const [chartState,setChartState]=useState('Loading price history…')
  const [now,setNow]=useState(Date.now)
  const [attempt,refresh]=useState(0)
  const [busy,setBusy]=useState(false)
  const [visible,setVisible]=useState(!document.hidden)
  useEffect(()=>{
    const sync=()=>setVisible(!document.hidden)
    document.addEventListener('visibilitychange',sync)
    return ()=>document.removeEventListener('visibilitychange',sync)
  },[])
  useEffect(()=>{
    if(!visible) return
    const abort=new AbortController()
    const {signal}=abort
    const crypto=/^(BTC|ETH|SOL)-/.test(key)
    const upstox=key.includes('|')
    const interval=crypto?15000:key.includes(':')?60000:5000
    let socket:WebSocket|undefined
    let tick:Quote|undefined
    let reconnect=0, timer=0, flush=0, lastStream=0
    function receive(q:Quote) {
      if(signal.aborted) return
      if(upstox&&intraday&&q.streaming&&q.session==='NORMAL_OPEN')setMinutes(old=>appendMinute(old,q))
      setQuote(old=>old && old.at>q.at ? old : q)
      setError('')
      setNow(Date.now())
    }
    function queue(q:Quote){
      lastStream=Date.now()
      tick=q
      if(!flush) flush=window.setTimeout(()=>{flush=0;if(tick)receive(tick)},250)
    }
    function reconnectStream(){
      if(signal.aborted) return
      lastStream=0
      tick=undefined
      setQuote(q=>q?{...q,streaming:false}:q)
      reconnect=window.setTimeout(stream,upstox?15000:5000)
    }
    function stream() {
      if(signal.aborted) return
      if(publicMinutes){
        const reconnectPublic=()=>{
          if(signal.aborted)return
          setCheckedAt(null)
          reconnect=window.setTimeout(stream,3000)
        }
        void marketStream<MinuteUpdate>('updates',key,signal,packet=>{
          if(signal.aborted)return
          setCheckedAt(packet.checkedAt)
          if(packet.bars?.length&&packet.asOf)applyPublic({bars:packet.bars,asOf:packet.asOf},packet.partial?'ticks':'snapshot')
        }).then(reconnectPublic,reconnectPublic)
        return
      }
      if(upstox){
        void marketStream('stream',key,signal,queue).then(reconnectStream,reconnectStream)
        return
      }
      // Snapshots remain available if the browser blocks WebSockets.
      try { socket=new WebSocket('wss://ws-feed.exchange.coinbase.com') }
      catch { return }
      socket.onopen=()=>socket?.send(JSON.stringify({type:'subscribe',product_ids:[key],channels:['ticker']}))
      socket.onmessage=event=>{
        let msg
        try { msg=JSON.parse(event.data) } catch { return }
        if(msg.type!=='ticker'||msg.product_id!==key) return
        const price=Number(msg.price), at=Date.parse(msg.time)
        if(!Number.isFinite(price)||price<=0||!Number.isFinite(at)||at>Date.now()+60000) return
        queue({price,at,source:'Coinbase',previous:Number(msg.open_24h)||null,streaming:true})
      }
      socket.onclose=reconnectStream
    }
    async function poll() {
      if(signal.aborted) return
      if(Date.now()-lastStream>10000) {
        setBusy(true)
        try {
          const q=await marketRequest<Quote>('quote',{key},signal)
          if(!lastStream||Date.now()-lastStream>10000)receive(q)
        } catch(e) {
          if(!signal.aborted && Date.now()-lastStream>10000) setError((e as Error).message)
        } finally { if(!signal.aborted) setBusy(false) }
      }
      if(!signal.aborted) timer=window.setTimeout(poll,interval)
    }
    function applyPublic(data:MinuteFeed,kind:FeedKind){
      const next=mergeMinutes(publicFeed.current,data,kind)
      if(next===publicFeed.current)return
      publicFeed.current=next
      setMinutes(next.bars)
      setChartState('Waiting for more intraday bars…')
      receive({price:next.bars.at(-1)!.close,at:next.asOf,source:'Yahoo Finance',previous:next.previous??null})
    }
    async function candles() {
      if(publicMinutes)setBusy(true)
      try {
        if(intraday){
          const {bars,asOf,previous}=await marketRequest<MinuteFeed>('intraday',{key},signal)
          if(signal.aborted)return
          if(publicMinutes)return applyPublic({bars,asOf,previous},'history')
          // A cached response may arrive after a newer snapshot or socket tick.
          if(asOf<lastMinuteFeed.current)return
          lastMinuteFeed.current=asOf
          if(upstox&&tick?.session==='NORMAL_OPEN'&&tick.at>asOf)setMinutes(appendMinute(bars,tick))
          else setMinutes(bars)
          setChartState('Waiting for more intraday bars…')
          return
        }
        const data=await marketRequest<Bar[]>('history',{key},signal)
        if(!signal.aborted){setHistory(data);setChartState('No daily history yet')}
      } catch(e) {
        if(signal.aborted)return
        setChartState(intraday?(e as Error).message:'Daily history unavailable')
        if(publicMinutes)setError((e as Error).message)
        else if(intraday)setMinutes([])
      } finally {if(publicMinutes&&!signal.aborted)setBusy(false)}
    }
    setNow(Date.now())
    setCheckedAt(null)
    if(crypto||upstox) setQuote(q=>q?.streaming?{...q,streaming:false}:q)
    setBusy(false)
    if(!publicMinutes)void poll()
    void candles()
    if(crypto||upstox||publicMinutes) stream()
    const update=window.setInterval(()=>setNow(Date.now()),5000)
    const chart=window.setInterval(candles,intraday?30000:300000)
    return ()=>{
      abort.abort()
      clearInterval(update);clearInterval(chart)
      clearTimeout(timer);clearTimeout(reconnect);clearTimeout(flush)
      socket?.close()
    }
  },[key,attempt,visible,intraday,publicMinutes])
  return {quote,now,history,minutes,chartState,error,busy,checkedAt:publicMinutes&&visible?checkedAt:null,retry:()=>refresh(n=>n+1)}
}
