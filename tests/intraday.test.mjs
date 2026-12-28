import {test} from 'node:test'
import assert from 'node:assert/strict'
import {minuteBars,publicMinutes,yahooSymbol} from '../server/intraday.mjs'
import {marketApi} from '../server/market.mjs'
import {chartLink,groupMinutes,parseFrame,plotTime} from '../src/tradingview.ts'
import {freshness} from '../src/quotes.ts'
import {appendMinute,mergeMinutes} from '../src/useQuote.ts'
import {pricing,publicTick,publicUpdates,snapshotWindow} from '../server/public-stream.mjs'
import {EventEmitter} from 'node:events'

const open=Date.parse('2026-03-16T09:15:00+05:30')
const minute=60000
const source=Array.from({length:375},(_,i)=>({at:open+i*minute,open:100+i,high:103+i,low:99+i,close:102+i}))

test('Daily boundaries and all four OHLC intervals respect the 09:15 Indian open',()=>{
  for(const [size,count] of [[1,375],[5,75],[15,25],[60,7]]){
    const bars=groupMinutes(source,size)
    assert.equal(bars.length,count)
    assert.deepEqual(bars[0],{day:'2026-03-16',at:open,open:100,high:102+size,low:99,close:101+size})
    assert.equal(bars[1].at,open+minute*size)
    assert.equal(bars.at(-1).close,476)
    assert.equal(plotTime(bars[0]),open/1000)
  }
  const hours=groupMinutes([...source,{...source[0],at:open+86400000}],60)
  assert.equal(hours[6].at,Date.parse('2026-03-16T15:15:00+05:30'))
  assert.equal(hours[7].day,'2026-03-17')
  assert.equal(hours[7].open,100)
  assert.equal(source[0].close,102)
})

test('Sparse trading, provisional updates and invalid minute data leave no artificial candles',()=>{
  const {bars,asOf}=minuteBars([
    [open+42000,105,105,105,105],[open,101,103,99,102],
    [open+minute,105,104,104,105],[open+2*minute,null,null,null,null],
    [open+30*minute,100,102,99,102],
  ],open+31*minute)
  assert.equal(asOf,open+30*minute)
  assert.equal(bars.length,2)
  assert.deepEqual(bars[0],{at:open,open:101,high:105,low:99,close:105})
  assert.equal(groupMinutes(bars,5).length,2)
  const next=appendMinute(bars,{at:asOf+5000,price:105})
  assert.equal(next.at(-1).high,105)
  assert.equal(appendMinute(next,{at:asOf+minute,price:106}).length,3)
  assert.equal(appendMinute(next,{at:open,price:100}),next)
})

test('Public symbols and data are checked against exchange, ticker and timeframe',()=>{
  assert.equal(yahooSymbol('NSE:RELIANCE'),'RELIANCE.NS')
  assert.equal(yahooSymbol('BSE_CHART:RELIANCE'),'RELIANCE.BO')
  assert.equal(yahooSymbol('BSE_CHART:SENSEX'),'^BSESN')
  assert.equal(yahooSymbol('INDEX:NIFTY 50'),'^NSEI')
  assert.equal(yahooSymbol('INDEX:NIFTY BANK'),'^NSEBANK')
  assert.equal(yahooSymbol('NSE_FO|1234'),null)
  assert.equal(yahooSymbol('NSE:../foo'),null)
  const at=Math.floor(Date.now()/1000)
  const make=extra=>({chart:{result:[{
    meta:{currency:'INR',exchangeName:'NSI',symbol:'TEST.NS',dataGranularity:'1m',...extra},
    timestamp:[at],indicators:{quote:[{open:[1],high:[4],low:[1],close:[3]}]},
  }]}})
  for(const mismatch of [{exchangeName:'BSE'},{currency:'USD'},{dataGranularity:'1d'},{symbol:'OTHER.NS'}]){
    assert.equal(publicMinutes(make(mismatch),'TEST.NS'),null)
  }
  assert.equal(publicMinutes(make({}),'TEST.NS').bars[0].close,3)
  assert.equal(freshness({source:'Yahoo Finance',at:at*1000},Date.now()),'Snapshot')
  assert.equal(freshness({source:'Yahoo Finance',at:at*1000},Date.now()+900000),'Delayed')
})

test('Authenticated contracts request one-minute Upstox bars without switching symbols',async()=>{
  const paths=[]
  const api=marketApi('fixture',async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer fixture')
    paths.push(new URL(url).pathname)
    return Response.json({status:'success',data:{candles:[[new Date().toISOString(),25,30,22,28]]}})
  })
  const result=await api('intraday',new URLSearchParams({key:'NSE_FO|1234'}))
  assert.equal(result.bars[0].close,28)
  assert.ok(paths.includes('/v3/historical-candle/intraday/NSE_FO%7C1234/minutes/1'))
  assert.ok(paths.every(path=>path.includes('/NSE_FO%7C1234/minutes/1')))
})

test('Deep links accept supported resolutions and pass the interval to TradingView',()=>{
  assert.equal(parseFrame('5'),5)
  assert.equal(parseFrame('999'),'D')
  assert.equal(new URL(chartLink({key:'NSE:TEST',symbol:'TEST'},60)).searchParams.get('interval'),'60')
})

const wire=(overrides={})=>JSON.stringify({type:'pricing',message:Buffer.from(pricing.encode({
  id:'TEST.NS',exchange:'NSI',currency:'INR',price:120.45,time:open,marketHours:1,...overrides,
}).finish()).toString('base64')})

test('Public ticks require a regular trade in the selected Indian instrument',()=>{
  const read=fields=>publicTick(wire(fields),'TEST.NS',open)
  assert.deepEqual(read({}),[open,120.45,120.45,120.45,120.45])
  for(const fields of [{price:0},{price:NaN},{time:open+60000},{time:open-2*86400000},
    {marketHours:0},{id:'OTHER.NS'},{exchange:'BSE'},{currency:'USD'}]){
    assert.equal(read(fields),undefined)
  }
  assert.equal(publicTick(wire({id:'^BSESN',exchange:'BSE',currency:''}),'^BSESN',open)[1],120.45)
  assert.equal(publicTick('{"type":"heartbeat"}','TEST.NS',open),undefined)
})

test('One-second changes preserve observed extremes, roll over, and survive stale history',()=>{
  const prior={asOf:open+5000,bars:source.slice(0,1),previous:99}
  const next=mergeMinutes(prior,{asOf:open+12000,bars:[{at:open,open:105,high:106,low:101,close:103}]},'ticks')
  assert.deepEqual(next.bars,[{at:open,open:100,high:106,low:99,close:103}])
  const rolled=mergeMinutes(next,{asOf:open+minute,bars:[source[1]]},'ticks')
  assert.equal(rolled.previous,99)
  assert.equal(rolled.bars.length,2)
  assert.deepEqual(rolled.bars[1],source[1])
  assert.deepEqual(mergeMinutes(rolled,prior,'history'),rolled)
  assert.equal(mergeMinutes(rolled,prior,'ticks'),rolled)
  assert.equal(mergeMinutes(rolled,next,'snapshot'),rolled)
  assert.equal(prior.bars[0].high,103)
})

test('Public relay emits once a second, never invents a trade, and closes with the chart',t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:open+minute-500})
  let socket
  class Socket {
    constructor(){socket=this;this.readyState=1}
    send(data){assert.deepEqual(JSON.parse(data),{subscribe:['TEST.NS']})}
    close(){this.readyState=3;this.onclose()}
    tick(time,price){this.onmessage({data:wire({time,price})})}
  }
  const out=[]
  const res=Object.assign(new EventEmitter(),{setHeader(){},flushHeaders(){},end(){},write(line){out.push(JSON.parse(line));return true}})
  publicUpdates('TEST.NS',res,()=>assert.fail(),Socket)
  socket.onopen()
  socket.tick(Date.now(),105)
  socket.tick(Date.now(),103)
  t.mock.timers.tick(750)
  assert.equal(out.length,0)
  socket.tick(Date.now(),104)
  t.mock.timers.tick(250)
  assert.deepEqual(out[0].bars,[
    {at:open,open:105,high:105,low:103,close:103},
    {at:open+minute,open:104,high:104,low:104,close:104},
  ])
  t.mock.timers.tick(1000)
  assert.deepEqual(out[1],{checkedAt:Date.now()})
  assert.equal(out[1].checkedAt-out[0].checkedAt,1000)
  res.emit('close')
  t.mock.timers.tick(10000)
  assert.equal(out.length,2)
  assert.equal(socket.readyState,3)
})

test('Extra recovery requests stop after hours and respect the delayed BSE window',()=>{
  assert.ok(snapshotWindow('TEST.NS',open))
  assert.equal(snapshotWindow('TEST.NS',open-minute),false)
  assert.equal(snapshotWindow('TEST.NS',open+380*minute),false)
  assert.ok(snapshotWindow('TEST.BO',open+380*minute))
  assert.equal(snapshotWindow('TEST.BO',open+400*minute),false)
  assert.equal(snapshotWindow('TEST.NS',open+5*86400000),false)
})

test('Silent streams recover from short snapshots without overlapping requests and back off on rate limits',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:open+minute})
  class Silent {
    readyState=1
    constructor(){queueMicrotask(()=>this.onopen())}
    send(){}
    close(){this.onclose()}
  }
  const out=[]
  const res=Object.assign(new EventEmitter(),{setHeader(){},flushHeaders(){},end(){},write(line){out.push(JSON.parse(line));return true}})
  let calls=0,resolve
  const snapshot=()=>{
    if(++calls===1)return new Promise(done=>{resolve=done})
    throw Object.assign(Error('Rate limit'),{code:429})
  }
  publicUpdates('TEST.NS',res,snapshot,Silent)
  await Promise.resolve()
  const advance=async n=>{for(let i=0;i<n;i++){t.mock.timers.tick(1000);await Promise.resolve()}}
  await advance(4)
  assert.equal(calls,0)
  await advance(3)
  assert.equal(calls,1)
  resolve({asOf:open+minute,bars:source.slice(0,2)})
  await Promise.resolve()
  await advance(1)
  assert.equal(out.at(-1).bars.at(-1).close,source[1].close)
  assert.equal(calls,2)
  await advance(59)
  assert.equal(calls,2)
  await advance(1)
  assert.equal(calls,3)
  res.emit('close')
})
