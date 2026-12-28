import protobuf from 'protobufjs'
import { randomUUID } from 'node:crypto'

// Only the V3 fields needed for trade prices, session status and daily OHLC.
// https://assets.upstox.com/feed/market-data-feed/v3/MarketDataFeed.proto
export const feedResponse=protobuf.parse(`
  syntax = "proto3";
  message Tick { double ltp=1; int64 ltt=2; double cp=4; }
  message Candle { string interval=1; double open=2; double high=3; double low=4; int64 ts=7; }
  message Series { repeated Candle ohlc=1; }
  message Stock { Tick ltpc=1; Series marketOHLC=4; }
  message Index { Tick ltpc=1; Series marketOHLC=2; }
  message Full { Stock marketFF=1; Index indexFF=2; }
  message Feed { Tick ltpc=1; Full fullFeed=2; }
  message Info { map<string,int32> segmentStatus=1; }
  message Response { int32 type=1; map<string,Feed> feeds=2; int64 currentTs=3; Info marketInfo=4; }
`).root.lookupType('Response')

const sessions=['PRE_OPEN_START','PRE_OPEN_END','NORMAL_OPEN','NORMAL_CLOSE','CLOSING_START','CLOSING_END']
export function readFeed(bytes,key,priorSession) {
  const packet=feedResponse.decode(new Uint8Array(bytes))
  const segment=key.split('|')[0]
  const state=packet.marketInfo?.segmentStatus?.[segment]
  const session=state===undefined?priorSession:sessions[state]
  const feed=packet.feeds?.[key]
  const full=feed?.fullFeed
  const entry=full?.marketFF ?? full?.indexFF ?? feed
  const tick=entry?.ltpc
  if (!tick) return {session}
  // Indices are published levels, and sometimes have no last-trade time.
  const at=Number(tick.ltt) || (segment.endsWith('_INDEX') && packet.type===1 ? Number(packet.currentTs) : 0)
  const day=entry.marketOHLC?.ohlc.find(b=>b.interval==='1d')
  return {session,quote:{
    instrument_token:key, last_price:tick.ltp, last_trade_time:at, timestamp:Number(packet.currentTs),
    ohlc:{open:day?.open,high:day?.high,low:day?.low,close:tick.cp},
  }}
}

// Keep the single-use socket URL on the server. Forward only normalized prices.
export function relayFeed(url,key,res,normalize,Socket=WebSocket) {
  const endpoint=new URL(url)
  if(endpoint.protocol!=='wss:'||!endpoint.hostname.endsWith('.upstox.com')||endpoint.username||endpoint.password)
    throw Error('Unexpected Upstox endpoint')
  if(res.destroyed||res.writableEnded) return
  const socket=new Socket(endpoint.href)
  socket.binaryType='arraybuffer'
  let session, closed=false
  const timeout=setTimeout(stop,12000)
  function stop(){
    if(closed)return
    closed=true
    clearTimeout(timeout)
    socket.close()
    res.end()
  }
  res.on('close',stop)
  res.setHeader('Content-Type','application/x-ndjson')
  res.flushHeaders()
  socket.onopen=()=>{
    socket.send(Buffer.from(JSON.stringify({guid:randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:[key]}})))
  }
  socket.onmessage=event=>{
    if(closed)return
    try {
      const msg=readFeed(event.data,key,session)
      session=msg.session
      if(!msg.quote)return
      const q=normalize(msg.quote,key,session)
      clearTimeout(timeout)
      if(!res.write(JSON.stringify({...q,streaming:true})+'\n'))stop()
    } catch { stop() }
  }
  socket.onerror=stop
  socket.onclose=stop
}
