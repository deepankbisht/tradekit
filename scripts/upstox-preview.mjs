// Exercise the real localhost server and browser flow with a private, offline
// fixture. No broker credentials, provider requests or account access.
import { preview } from 'vite'
import { chromium, webkit, expect } from '@playwright/test'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { marketMiddleware } from '../server/market.mjs'
import { feedResponse } from '../server/upstox.mjs'
import { audit } from '../tests/browser.mjs'

const token='offline-test-token-for-browser'
const requests=[]
const connected=new Set()
const ok=data=>Response.json({status:'success',data})
const days=[1,2,3,4].map(i=>new Date(Date.now()-i*86400000).toISOString().slice(0,10))
async function fixture(url,init){
  const u=new URL(url)
  requests.push(u.pathname)
  if(u.hostname==='mcp.nseindia.in'){
    const stock={type:'CM',symbol:'RELIANCE',series:'EQ',latestTimestamp:Date.now()-120000,lastTradedPrice:1250}
    const data=days.map(date=>({date,open:1240,low:1230,high:1260,close:1250,series:'EQ'}))
    return Response.json({result:{content:[{text:JSON.stringify({stock,data})}]}})
  }
  if(init.headers.Authorization!=='Bearer '+token)return new Response('',{status:401})
  if(u.pathname.endsWith('/authorize'))return ok({authorized_redirect_uri:'wss://test.upstox.com/stream?code=local-fixture'})
  if(u.pathname.includes('/market/status/'))return ok({status:'NORMAL_OPEN'})
  if(u.pathname.endsWith('/quotes'))return ok({example:{instrument_token:u.searchParams.get('instrument_key'),
    last_price:1250,last_trade_time:Date.now(),net_change:0}})
  if(u.pathname.includes('/minutes/1')){
    const candles=Array.from({length:80},(_,i)=>[new Date(Date.now()-(i+1)*60000).toISOString(),1240,1260,1230,1250])
    return ok({candles})
  }
  if(u.pathname.includes('/historical-candle/'))return ok({candles:days.map(d=>[d,1240,1260,1230,1250])})
  if(u.pathname.endsWith('/search'))return ok([])
  throw Error('Unexpected request')
}
class FixtureSocket{
  constructor(){
    connected.add(this)
    queueMicrotask(()=>this.onopen())
  }
  send(data){
    assert.ok(Buffer.isBuffer(data))
    const sub=JSON.parse(data)
    assert.equal(sub.data.mode,'full')
    assert.equal(sub.method,'sub')
    this.key=sub.data.instrumentKeys[0]
    this.emit({type:2,marketInfo:{segmentStatus:{[this.key.split('|')[0]]:2}}})
    this.tick(1251.25)
  }
  emit(packet){
    const bytes=feedResponse.encode(packet).finish()
    this.onmessage({data:Uint8Array.from(bytes).buffer})
  }
  tick(ltp){
    const part=this.key.includes('_INDEX|')?'indexFF':'marketFF'
    const quote={ltpc:{ltp,ltt:Date.now(),cp:1250},marketOHLC:{ohlc:[{interval:'1d',open:1240,high:1300,low:1200}]}}
    this.emit({type:1,feeds:{[this.key]:{fullFeed:{[part]:quote}}}})
  }
  close(){connected.delete(this)}
}
const server=await preview({configFile:false,preview:{port:0,host:'127.0.0.1'},plugins:[{
  name:'offline-market',configurePreviewServer(s){s.middlewares.use(marketMiddleware('',fixture,FixtureSocket))}
}]})
try{
  const base='http://127.0.0.1:'+server.httpServer.address().port
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch()
    try{
      const mobile=engine===webkit
      const page=await browser.newPage({viewport:mobile?{width:375,height:812}:{width:1280,height:710},isMobile:mobile,hasTouch:mobile})
      const button=name=>page.getByRole('button',{name,exact:true})
      const activate=locator=>mobile?locator.tap({timeout:7000}):locator.click()
      const entry=page.getByLabel('Entry price',{exact:true})
      const password=page.getByLabel('Analytics Token',{exact:true})
      const screenshot=async name=>page.screenshot({path:resolve(tmpdir(),'tradekit-upstox-'+engine.name()+'-'+name+'.png')})
      const errors=[]
      page.on('pageerror',e=>errors.push(e))
      await page.goto(base+'/?connect=upstox')
      await expect(password).toBeVisible()
      await page.evaluate(()=>document.fonts.ready)
      await page.waitForTimeout(600)
      await screenshot('form')
      if(!mobile)await audit(page)
      await password.fill('deliberately-invalid-token')
      await activate(button('Connect'))
      await expect(page.getByRole('alert')).toContainText('Upstox Analytics Token')
      await expect(password).toHaveValue('')
      await password.fill(token)
      await activate(button('Connect'))
      await expect(page.locator('.asof')).toContainText('Live')
      await expect(page.locator('.quote-head strong')).toHaveText('₹1,251.25')
      const [socket]=connected
      assert.equal(socket.key,'NSE_EQ|INE002A01018')
      socket.tick(1253.75)
      await expect(page.locator('.quote-head strong')).toHaveText('₹1,253.75')
      await expect(entry).toHaveValue('1,250.00')
      assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,document.cookie])).then(s=>s.includes(token)),false)
      const cookies=await page.context().cookies()
      assert(cookies.some(c=>c.name.startsWith('tkupstox')&&c.httpOnly&&c.sameSite==='Strict'&&c.value!==token))
      assert.deepEqual(await (await fetch(base+'/api/market/config',{headers:{'X-TradeKit':'quotes'}})).json(),{broker:false})
      await page.waitForTimeout(500)
      await screenshot('stream')
      socket.onclose()
      await expect(page.locator('.asof')).toContainText('Snapshot')
      await expect(page.locator('.quote-foot')).toContainText('5s checks')
      await activate(button('5m'))
      await expect(page.locator('.tv-plot')).toHaveAttribute('data-interval','5m')
      await expect(page.locator('.asof')).toContainText('Live')
      await expect(page.locator('.quote-foot')).toContainText('Upstox stream')
      await activate(button('1D'))
      await expect(page.locator('.tv-plot')).toHaveAttribute('data-interval','1D')
      await activate(button('Choose market symbol'))
      await activate(page.getByRole('dialog').getByRole('button',{name:/NIFTY 50/}))
      await expect(page.locator('.asof')).toContainText('Live')
      await expect(button('Use price')).toHaveCount(0)
      assert.equal([...connected].at(-1).key,'NSE_INDEX|Nifty 50')
      await page.reload()
      await expect(page.locator('.asof')).toContainText('Live')
      await activate(button('Manage feed'))
      await activate(button('Disconnect'))
      await expect(button('Connect Upstox')).toBeVisible()
      await expect(page.locator('.asof')).toContainText('Delayed')
      await expect.poll(()=>connected.size).toEqual(0)
      assert.equal(errors.length,0)
      console.log(engine.name(),'passed token rejection, connection, live ticks, index, session isolation and disconnect')
    } finally {await browser.close()}
  }
  assert(requests.includes('/v3/feed/market-data-feed/authorize'))
}finally{await server.close()}
