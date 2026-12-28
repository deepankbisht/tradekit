// Run against the local no-token preview. Independently compare the last
// rendered candle with the matching set of one-minute source observations.
import {chromium,webkit,expect} from '@playwright/test'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {audit} from '../tests/browser.mjs'

const origin='http://127.0.0.1:4173/'
const time=ms=>new Date(ms).toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})
const price=n=>'₹'+n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})
for(const engine of [chromium,webkit]){
  const mobile=engine===webkit
  const browser=await engine.launch()
  try{
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:710},isMobile:mobile,hasTouch:mobile})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const button=(name,root=page)=>root.getByRole('button',{name,exact:true})
    const activate=locator=>mobile?locator.tap({timeout:7000}):locator.click()
    const capture=name=>page.screenshot({path:resolve(tmpdir(),'tradekit-intraday-'+engine.name()+'-'+name+'.png')})
    const plot=page.locator('.tv-plot')
    const data=page.waitForResponse(r=>r.url().includes('/api/market/intraday?'))
    await page.goto(origin+'?chart=tradingview&interval=5')
    const {bars,error}=await (await data).json()
    assert.ok(bars?.length>50,error)
    await expect(plot).toHaveAttribute('data-interval','5m')
    await expect(page.locator('.quote-foot')).toContainText('Yahoo Finance')
    await expect(page.locator('.asof')).not.toContainText('Live')
    await page.waitForTimeout(900)
    await capture('start')
    if(!mobile)await audit(page)
    for(const [name,n] of [['1m',1],['5m',5],['15m',15],['1h',60]]){
      await activate(button(name))
      await expect(plot).toHaveAttribute('data-interval',name)
      await plot.press('Escape')
      await plot.press('ArrowRight')
      const last=bars.at(-1)
      const date=new Date(last.at+19800000).toISOString().slice(0,10)
      const start=Date.parse(date+'T09:15:00+05:30')
      const from=start+Math.floor((last.at-start)/(60000*n))*n*60000
      const group=bars.filter(b=>b.at>=from)
      const tip=page.locator('.tv-inspect')
      await expect(tip).toContainText(time(from)+' IST')
      await expect(tip).toContainText('O '+price(group[0].open))
      await expect(tip).toContainText('H '+price(Math.max(...group.map(b=>b.high))))
      await expect(tip).toContainText('L '+price(Math.min(...group.map(b=>b.low))))
      await expect(tip.locator('b')).toHaveText(price(last.close))
      console.log(engine.name(),name,time(from),'IST',group.length,'source bars verified')
    }
    await activate(button('Expand TradingView chart'))
    const dialog=page.getByRole('dialog')
    await activate(button('15m',dialog))
    await activate(button('SMA 20',dialog))
    await expect(dialog.locator('.tv-plot')).toHaveAttribute('data-interval','15m')
    await expect(dialog.getByRole('link',{name:'Open on TradingView'})).toHaveAttribute('href',/interval=15/)
    await page.waitForTimeout(450)
    await capture('expanded')
    await activate(button('1D',dialog))
    await expect(dialog.locator('.tv-plot')).toHaveAttribute('data-interval','1D',{timeout:10000})
    await activate(button('5m',dialog))
    await expect(dialog.locator('.tv-plot')).toHaveAttribute('data-interval','5m')
    await activate(button('Close'))
    await expect(page.getByLabel('Entry price',{exact:true})).toHaveValue('1,250.00')
    await activate(button('Choose market symbol'))
    await activate(dialog.getByRole('button',{name:/NIFTY 50/}))
    await expect(plot).toHaveAttribute('data-interval','5m',{timeout:10000})
    await expect(button('Use price')).toHaveCount(0)
    await page.getByLabel('Exchange',{exact:true}).selectOption('BSE')
    await expect(page.locator('.quote-foot')).toContainText('BSE · Yahoo Finance',{timeout:10000})
    await expect(plot).toHaveAttribute('data-interval','5m')
    await expect(button('Use price')).toHaveCount(0)
    await activate(button('1h'))
    await page.reload()
    await expect(plot).toHaveAttribute('data-interval','1h',{timeout:10000})
    if(!mobile)for(const width of [920,761,639,320]){
      await page.setViewportSize({width,height:810})
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width)
    }
    const route='**/api/market/intraday?*'
    await page.route(route,r=>r.fulfill({status:502,json:{error:'Minute feed offline'}}))
    await page.reload()
    await expect(page.getByText('Minute feed offline',{exact:false})).toBeVisible()
    await activate(button('1D'))
    await expect(plot).toHaveAttribute('data-interval','1D',{timeout:10000})
    assert.deepEqual(errors,[])
    console.log(engine.name(),'expanded chart, market change, reload and daily recovery passed')
  }finally{await browser.close()}
}
