// Replay price messages through the local relay and the built chart. This uses
// an isolated preview and never connects to a broker or a public market feed.
import {preview} from 'vite'
import {chromium,webkit,expect} from '@playwright/test'
import assert from 'node:assert/strict'
import {marketMiddleware} from '../server/market.mjs'
import {pricing} from '../server/public-stream.mjs'

// End the fixture at :14 IST so all four intervals roll over at :15.
const hour=new Date(Date.now()-120000)
hour.setUTCMinutes(hour.getUTCMinutes()>=45?45:-15,0,0)
// Keep the last 60 observations on one Indian calendar day.
if(hour.getUTCHours()===18)hour.setUTCHours(17)
const minute=hour.getTime()-60000
const times=Array.from({length:90},(_,i)=>minute/1000-(89-i)*60)
const frames=[['1m',1],['5m',5],['15m',15],['1h',60]]
const openings=[100,101,102,99]
const ist=ms=>new Date(ms).toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})
const sockets=new Set()
const fixture=async(url,init)=>{
  assert.equal(new URL(url).hostname,'query1.finance.yahoo.com')
  assert.equal(init.headers.Authorization,undefined)
  const values=n=>times.map(()=>n)
  const open=values(100)
  frames.forEach(([,width],i)=>{open[times.length-width]=openings[i]})
  return Response.json({chart:{result:[{
    meta:{symbol:'RELIANCE.NS',exchangeName:'NSI',currency:'INR',dataGranularity:'1m'},
    timestamp:times,indicators:{quote:[{open,high:values(102),low:values(99),close:values(101)}]},
  }]}})
}
class Replay {
  constructor(url){
    assert.equal(url,'wss://streamer.finance.yahoo.com/?version=2')
    sockets.add(this)
    this.readyState=1
    queueMicrotask(()=>this.onopen())
  }
  send(data){assert.deepEqual(JSON.parse(data),{subscribe:['RELIANCE.NS']})}
  tick(offset,price){
    const msg=pricing.encode({id:'RELIANCE.NS',exchange:'NSI',marketHours:1,time:minute+offset,price}).finish()
    this.onmessage({data:JSON.stringify({type:'pricing',message:Buffer.from(msg).toString('base64')})})
  }
  close(){this.readyState=3;sockets.delete(this);this.onclose()}
}

const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0},plugins:[{
  name:'replay',configurePreviewServer(s){s.middlewares.use(marketMiddleware('',fixture,Replay))}
}]})
try{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch()
    try{
      const mobile=engine===webkit
      const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      const plot=page.locator('.tv-plot')
      const quote=page.locator('.asof time')
      const check=page.locator('.tv-interval-row .tv-check')
      const button=name=>page.getByRole('button',{name,exact:true})
      const activate=b=>mobile?b.tap({timeout:6000}):b.click()
      await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?chart=tradingview&interval=1')
      await expect(plot).toHaveAttribute('data-interval','1m')
      await expect(check).toBeVisible()
      const first=await check.getAttribute('datetime')
      await expect(check).not.toHaveAttribute('datetime',first)
      const elapsed=Date.parse(await check.getAttribute('datetime'))-Date.parse(first)
      assert.ok(elapsed>=950&&elapsed<1300)
      const at=ms=>expect(quote).toHaveAttribute('datetime',new Date(minute+ms).toISOString())
      await at(0)
      const [ws]=sockets
      const inspect=async(open,high,low,close,start)=>{
        // TradingView applies the new logical range on the next canvas render.
        await plot.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
        await plot.press('Escape')
        await plot.press('ArrowRight')
        const tip=page.locator('.tv-inspect')
        await expect(tip).toContainText(ist(start)+' IST')
        await expect(tip.locator('b')).toHaveText('₹'+close.toFixed(2))
        for(const [label,n] of [['O',open],['H',high],['L',low]])await expect(tip).toContainText(label+' ₹'+n.toFixed(2))
      }
      const select=async name=>{
        await activate(button(name))
        await expect(plot).toHaveAttribute('data-interval',name)
        await expect(check).toBeVisible()
        assert.deepEqual([...sockets],[ws])
      }
      for(const [i,[name,width]] of frames.entries()){
        await select(name)
        const offset=30000+i*6000
        ws.tick(offset,110+i)
        ws.tick(offset+1000,97-i)
        ws.tick(offset+2000,103.5+i)
        await at(offset+2000)
        await inspect(openings[i],110+i,97-i,103.5+i,minute-(width-1)*60000)
      }
      ws.tick(61000,105)
      await at(61000)
      for(const [name] of frames){
        await select(name)
        await inspect(105,105,105,105,minute+60000)
      }
      await activate(button('Refresh price'))
      await expect(check).toBeVisible()
      await at(61000)
      await inspect(105,105,105,105,minute+60000)
      await activate(button('Trade plan'))
      await expect(check).toHaveCount(0)
      await expect.poll(()=>sockets.size).toBe(0)
      await expect(page.getByLabel('Entry price',{exact:true})).toHaveValue('1,250.00')
      assert.deepEqual(errors,[])
      console.log(engine.name(),elapsed+'ms, 1m/5m/15m/1h OHLC, shared stream, rollover, cached refresh and cleanup passed')
    }finally{await browser.close()}
  }
}finally{await server.close()}
