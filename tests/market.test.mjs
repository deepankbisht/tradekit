import test from 'node:test'
import assert from 'node:assert/strict'
import { brokerPrice, marketApi, marketMiddleware, nsePrice, timestamp } from '../server/market.mjs'
import { feedResponse, readFeed, relayFeed } from '../server/upstox.mjs'
import { canUse, freshness, pricePatch, reference, withLatest } from '../src/quotes.ts'
import { indiaSample } from '../src/india.ts'
import { sample } from '../src/calculator.ts'

const at=Date.parse('2025-05-20T10:00:00Z')
const stock={type:'CM',series:'EQ',symbol:'TEST',latestTimestamp:'20-May-2025 15:30:00',
  lastTradedPrice:100,preClosePrice:95,openPrice:96,highPrice:105,lowPrice:93}
const equity={symbol:'TEST',key:'NSE:TEST'}
const q=nsePrice({stock},'TEST',false)

test('Exchange timestamps are IST and NSE data never gets a Live badge',()=>{
  assert.equal(q.at,at)
  assert.equal(timestamp('2025-05-20 15:30:00'),at)
  assert.equal(timestamp(String(at)),at)
  assert.equal(q.previous,95)
  assert.equal(q.bar.day,'2025-05-20')
  assert.equal(freshness(q,at),'Delayed')
  assert.equal(freshness(q,at+360000),'Last quote')
  assert.equal(freshness(q,at-120000),'Check time')
  for(const patch of [{symbol:'OTHER'},{series:'BE'},{latestTimestamp:''},{lastTradedPrice:0},{lastTradedPrice:Infinity}]){
    assert.throws(()=>nsePrice({stock:{...stock,...patch}},'TEST',false))
  }
})

test('Only recent ticks or open-session broker prices are live',()=>{
  const coin={source:'Coinbase',at,price:100,streaming:true}
  assert.equal(freshness(coin,at),'Live')
  assert.equal(freshness({...coin,streaming:false},at),'Snapshot')
  assert.equal(freshness(coin,at+35000),'Last quote')
  const broker={source:'Upstox',at,price:100,session:'NORMAL_OPEN',streaming:true}
  assert.equal(freshness(broker,at),'Live')
  assert.equal(freshness({...broker,streaming:false},at),'Snapshot')
  assert.equal(freshness(broker,at+90000),'Last quote')
  assert.equal(freshness({...broker,session:'NORMAL_CLOSE'},at),'Closed')
  assert.equal(freshness({...broker,session:null},at),'Snapshot')
  const update=brokerPrice({instrument_token:'NSE_EQ|TEST',last_price:100,timestamp:String(at)},'NSE_EQ|TEST','NORMAL_OPEN')
  assert.equal(freshness(update,at),'Snapshot')
})

test('Quote import keeps the draft intact and scales only existing levels on request',()=>{
  const plan=indiaSample()
  assert.deepEqual(pricePatch(plan,equity,q,true),{entry:'100',stop:'98.8',target:'103.6',quoteSymbol:'TEST'})
  assert.deepEqual(pricePatch(plan,equity,q,false),{entry:'100',quoteSymbol:'TEST'})
  assert.equal(pricePatch({...plan,target:''},equity,q,true).target,undefined)
  assert.deepEqual(plan,indiaSample())
  assert.throws(()=>pricePatch(plan,reference('NIFTY 50'),q,true))
  assert.throws(()=>pricePatch(plan,equity,{...q,price:NaN},true))
  assert.equal(canUse(indiaSample('delivery','BSE'),equity),false)
  assert.equal(canUse(sample,{key:'BTC-USD'}),true)
  assert.equal(canUse(sample,{key:'BTC-EUR'}),false)
})

test('Contract quotes require matching segment and underlying and replace the old lot and margin',()=>{
  const plan=indiaSample('futures')
  plan.india.marginLot='90000'
  const instrument={symbol:'NIFTY FUT 26 MAR 26',key:'NSE_FO|1234',underlying:'NIFTY',lot:55}
  const patch=pricePatch(plan,instrument,q,false)
  assert.equal(patch.india.lotSize,'55')
  assert.equal(patch.india.marginLot,'')
  assert.equal(plan.india.marginLot,'90000')
  assert.equal(canUse(plan,reference('NIFTY 50')),false)
  assert.equal(canUse(plan,{...instrument,underlying:'BANKNIFTY'}),false)
  assert.equal(canUse(plan,{...instrument,lot:0}),false)
  assert.equal(canUse(indiaSample('options'),instrument),false)
  assert.equal(canUse(indiaSample('options'),{...instrument,symbol:'NIFTY 25000 PE 26 MAR 26'}),true)
})

test('Daily bars do not duplicate a date, overwrite a later day or mutate the history',()=>{
  const bars=[{...q.bar,close:98}]
  assert.deepEqual(withLatest(bars,q),[q.bar])
  assert.deepEqual(withLatest(bars,{...q,bar:{...q.bar,day:'2025-05-19'}}),bars)
  assert.deepEqual(withLatest(bars,{source:'Coinbase',price:110,at}),[{...q.bar,high:110,close:110}])
  assert.equal(bars[0].close,98)
})

test('Public quote requests are deduplicated and invalid symbols never go upstream',async()=>{
  let calls=0
  const api=marketApi('',async(url,options)=>{
    calls++
    assert.equal(url,'https://mcp.nseindia.in/cmmkt/mcp')
    assert.deepEqual(JSON.parse(options.body).params,{name:'cm_get_stock_quote',arguments:{symbol:'TEST'}})
    return Response.json({result:{content:[{text:JSON.stringify({stock})}]}})
  })
  const quote=key=>api('quote',new URLSearchParams({key}))
  assert.deepEqual(await Promise.all([quote(equity.key),quote(equity.key)]),[q,q])
  for(const key of ['NSE:bad/input','INDEX:UNKNOWN','BTC-INR','NSE_FO|123','https://example.com']) {
    await assert.rejects(quote(key))
  }
  assert.equal(calls,1)
})

test('Symbol search returns exchange matches without inventing a ticker from the query',async()=>{
  const recent=new Date().toISOString().slice(0,10)
  const results=[{symbol:'TESTCO',last_date:recent},{symbol:'TESTCO',last_date:recent},{symbol:'TESTOLD',last_date:'2000-01-01'}]
  const api=marketApi('',async()=>Response.json({result:{content:[{text:JSON.stringify({results})}]}}))
  const found=await api('search',new URLSearchParams({kind:'stock',exchange:'NSE',query:'TEST'}))
  assert.deepEqual(found,[{symbol:'TESTCO',key:'NSE:TESTCO'}])
})

test('Broker search, session and full quote use only the selected instrument',async()=>{
  const key='BSE_EQ|TEST'
  const api=marketApi('test-token',async(url,options)=>{
    const u=new URL(url)
    assert.equal(u.origin,'https://api.upstox.com')
    assert.equal(options.headers.Authorization,'Bearer test-token')
    const ok=data=>Response.json({status:'success',data})
    if(u.pathname==='/v2/market/status/BSE') return ok({status:'NORMAL_OPEN'})
    if(u.pathname==='/v2/instruments/search'){
      assert.equal(u.searchParams.get('exchanges'),'BSE')
      return ok([{exchange:'BSE',segment:'BSE_EQ',instrument_key:key,trading_symbol:'TEST',lot_size:1}])
    }
    assert.equal(u.pathname,'/v2/market-quote/quotes')
    return ok({test:{instrument_token:key,last_price:105,net_change:5,last_trade_time:String(at)}})
  })
  assert.deepEqual(await api('config',new URLSearchParams()),{broker:true})
  const [match]=await api('search',new URLSearchParams({kind:'stock',exchange:'BSE',query:'TEST'}))
  assert.equal(match.key,key)
  const result=await api('quote',new URLSearchParams({key}))
  assert.equal(result.price,105)
  assert.equal(result.previous,100)
  assert.equal(freshness(result,at),'Snapshot')
  await assert.rejects(api('quote',new URLSearchParams({key:'BSE_EQ|OTHER'})),/instrument/)
})

test('Local adapter refuses requests from other sites and keeps broker credentials private',async()=>{
  const handler=marketMiddleware('test-token')
  const headers={host:'localhost:4173','x-tradekit':'quotes'}
  async function config(extra){
    const req={url:'/api/market/config',method:'GET',socket:{remoteAddress:'127.0.0.1'},headers:{...headers,...extra}}
    const res={statusCode:200,setHeader(){},end(body){this.body=JSON.parse(body)}}
    await handler(req,res)
    return res
  }
  assert.deepEqual((await config({})).body,{broker:true})
  for(const extra of [{origin:'https://example.com'},{'x-tradekit':null},{host:'example.com'},{'sec-fetch-site':'cross-site'}]){
    assert.equal((await config(extra)).statusCode,403)
  }
})

test('V3 updates use the correct segment, instrument and trade time',()=>{
  const key='NSE_FO|1234'
  const encode=value=>feedResponse.encode(value).finish()
  const info=readFeed(encode({type:2,marketInfo:{segmentStatus:{NSE_EQ:3,NSE_FO:2}}}),key)
  assert.equal(info.session,'NORMAL_OPEN')
  const entry={ltpc:{ltp:122.5,ltt:at,cp:125},marketOHLC:{ohlc:[
    {interval:'I1',open:121,low:120,high:123},{interval:'1d',open:120,low:110,high:130},
  ]}}
  const frame=encode({type:1,currentTs:at+500,feeds:{[key]:{fullFeed:{marketFF:entry}}}})
  assert.equal(readFeed(frame,'NSE_FO|5678',info.session).quote,undefined)
  const {quote,session}=readFeed(frame,key,info.session)
  const value=brokerPrice(quote,key,session)
  assert.equal(value.price,122.5)
  assert.equal(value.previous,125)
  assert.equal(value.at,at)
  assert.equal(value.bar.high,130)
  assert.equal(freshness({...value,streaming:true},at+500),'Live')
  assert.equal(freshness({...value,streaming:true},at+60000),'Last quote')
})

test('Upstox index ticks stay view-only and the relay accepts only secure Upstox hosts',()=>{
  const index=reference('NIFTY 50',true)
  assert.equal(index.key,'NSE_INDEX|Nifty 50')
  assert.equal(canUse(indiaSample(),index),false)
  assert.equal(canUse(indiaSample('options'),index),false)
  const msg={type:1,currentTs:at,feeds:{[index.key]:{fullFeed:{indexFF:{ltpc:{ltp:24800,cp:24600}}}}}}
  const {quote}=readFeed(feedResponse.encode(msg).finish(),index.key,'NORMAL_OPEN')
  assert.equal(quote.last_trade_time,at)
  for(const url of ['ws://data.upstox.com/','wss://example.com/','wss://upstox.com.example.com/']){
    assert.throws(()=>relayFeed(url,index.key,{},brokerPrice),/Unexpected Upstox endpoint/)
  }
})

test('Broker login requires a same-origin POST and never accepts a token in a URL',async()=>{
  let calls=0
  const handler=marketMiddleware('',async()=>{calls++})
  const host='localhost:4173'
  for(const [method,origin,query] of [['POST','https://example.com',''],['GET','http://'+host,''],['POST','http://'+host,'?token=test']]){
    const req={url:'/api/market/connect'+query,method,socket:{remoteAddress:'127.0.0.1'},headers:{host,origin,'x-tradekit':'quotes'}}
    const res={setHeader(){},end(){}}
    await handler(req,res)
    assert.equal(res.statusCode,403)
  }
  assert.equal(calls,0)
})
