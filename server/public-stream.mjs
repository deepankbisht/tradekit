import protobuf from 'protobufjs'
import {minuteBars,yahooExchange} from './intraday.mjs'

// Yahoo's public pricing messages use a signed millisecond timestamp.
export const pricing=protobuf.parse(`
  syntax = "proto3";
  message Price {
    string id=1; float price=2; sint64 time=3;
    string currency=4; string exchange=5; int32 marketHours=7;
  }
`).root.lookupType('Price')

export function publicTick(message,symbol,now=Date.now()){
  const packet=JSON.parse(message)
  if(packet.type!=='pricing'||typeof packet.message!=='string')return
  const tick=pricing.decode(Buffer.from(packet.message,'base64'))
  const at=Number(tick.time)
  if(tick.id!==symbol||tick.exchange!==yahooExchange(symbol)||tick.marketHours!==1||
     (tick.currency&&tick.currency!=='INR')||!Number.isSafeInteger(at)||at>now+1000||
     at<now-86400000||!Number.isFinite(tick.price)||tick.price<=0)return
  const price=Number(tick.price.toFixed(2))
  return [at,price,price,price,price]
}

// Restrict additional HTTP requests to regular trading hours plus time
// for delayed quotes. The socket also works during special sessions.
export function snapshotWindow(symbol,now){
  const local=new Date(now+19800000)
  const minute=local.getUTCHours()*60+local.getUTCMinutes()
  const end=15*60+31+(yahooExchange(symbol)==='BSE'?15:0)
  return local.getUTCDay()%6!==0&&minute>=9*60+15&&minute<end
}

// One visible intraday chart owns one subscription. Send all extremes observed in
// each second, including both minutes if ticks straddle a candle boundary.
export function publicUpdates(symbol,res,snapshot,Socket=WebSocket){
  let socket,renew,reconnect,timeout
  let closed=false,pending=[],lastTrade=0,lastArrival=Date.now()
  let loading=false,nextTry=0,backoff=1000,backup
  const subscription=JSON.stringify({subscribe:[symbol]})
  function connect(){
    if(closed)return
    const ws=socket=new Socket('wss://streamer.finance.yahoo.com/?version=2')
    timeout=setTimeout(()=>ws.close(),10000)
    ws.onopen=()=>{
      clearTimeout(timeout)
      ws.send(subscription)
      renew=setInterval(()=>{if(ws.readyState===1)ws.send(subscription)},15000)
    }
    ws.onmessage=event=>{
      try{
        const row=publicTick(event.data,symbol)
        if(!row||row[0]<lastTrade)return
        lastTrade=row[0]
        lastArrival=Date.now()
        pending.push(row)
      }catch{/* Ignore malformed packets without replacing a valid candle. */}
    }
    ws.onerror=()=>ws.close()
    ws.onclose=()=>{
      clearTimeout(timeout)
      clearInterval(renew)
      if(!closed)reconnect=setTimeout(connect,5000)
    }
  }
  async function recover(){
    loading=true
    try{
      const {bars,asOf}=await snapshot()
      backup={bars:bars.slice(-3),asOf}
      backoff=1000
    }catch(error){
      backoff=error.code===429?60000:Math.min(backoff*2,60000)
      nextTry=Date.now()+backoff
    }finally{loading=false}
  }
  function flush(){
    const now=Date.now()
    const data=pending.length?{...minuteBars(pending,now),partial:true}:backup
    pending=[]
    backup=undefined
    const connected=socket.readyState===1
    if(!res.write(JSON.stringify({checkedAt:connected||data?now:null,...data})+'\n'))return stop()
    if(now-lastArrival>=5000&&now>=nextTry&&!loading&&snapshotWindow(symbol,now))void recover()
  }
  function stop(){
    if(closed)return
    closed=true
    clearInterval(timer)
    clearInterval(renew)
    clearTimeout(timeout)
    clearTimeout(reconnect)
    socket.close()
    res.end()
  }
  connect()
  const timer=setInterval(flush,1000)
  res.on('close',stop)
  res.setHeader('Content-Type','application/x-ndjson')
  res.flushHeaders()
}
