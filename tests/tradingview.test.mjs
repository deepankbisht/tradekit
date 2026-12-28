import {test} from 'node:test'
import assert from 'node:assert/strict'
import {average20,bseWidget,chartLink,chartSymbol} from '../src/tradingview.ts'
import {reference,canUse} from '../src/quotes.ts'
import {indiaSample} from '../src/india.ts'

test('TradingView index links follow the selected NSE or BSE market',()=>{
  assert.equal(chartSymbol(reference('NIFTY 50')),'NSE:NIFTY')
  assert.equal(chartSymbol(reference('NIFTY BANK',true)),'NSE:BANKNIFTY')
  assert.equal(chartSymbol(reference('NIFTY FIN SERVICE')),'NSE:CNXFINANCE')
  assert.equal(chartSymbol(reference('BANKEX',true,'BSE')),'BSE:BANK')
  assert.equal(chartLink({key:'NSE_FO|1234',symbol:'NIFTY 26000 PE 24 DEC 26'}),null)
})

test('Hosted charts only request BSE data and cannot supply a trade entry',()=>{
  const item={key:'BSE_CHART:RELIANCE',symbol:'RELIANCE'}
  const url=new URL(bseWidget(item,'candles',false,false))
  assert.equal(url.origin,'https://www.tradingview-widget.com')
  const config=JSON.parse(decodeURIComponent(url.hash.slice(1)))
  assert.equal(config.symbol,'BSE:RELIANCE')
  assert.equal(config.theme,'dark')
  assert.equal(config.interval,'D')
  assert.equal(config.timezone,'Asia/Kolkata')
  assert.equal(config.allow_symbol_change,false)
  assert.equal(canUse(indiaSample('delivery','BSE'),item),false)
  assert.throws(()=>bseWidget(reference('NIFTY 50'),'area',true,true))
})

test('SMA 20 averages the last twenty closes with no partial averages',()=>{
  const data=Array.from({length:21},(_,i)=>({day:'2026-11-'+String(i+1).padStart(2,'0'),close:i+1}))
  assert.deepEqual(average20(data.slice(0,19)),[])
  assert.deepEqual(average20(data),[{time:'2026-11-20',value:10.5},{time:'2026-11-21',value:11.5}])
})
