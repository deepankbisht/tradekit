import {test} from 'node:test'
import assert from 'node:assert/strict'
import Decimal from 'decimal.js'
import {calculate,changeSide,money,summary} from '../src/calculator.ts'
import {charges,indiaSample,exchangeRate,derivatives,manualMargin} from '../src/india.ts'

test('rupees use lakh and crore grouping with paise',()=>{
  assert.equal(money('12345678.9','INR'),'₹1,23,45,678.90')
  assert.equal(money('-123456.78','INR'),'−₹1,23,456.78')
  assert.equal(money('12345678.9','USD'),'$12,345,678.90')
})
test('equity fees for 500 shares at ₹100 and ₹105',()=>{
  const entry=new Decimal(50000), exit=new Decimal(52500)
  const intraday=charges(indiaSample().india,'long',entry,exit)
  // Zerodha support's intraday STT example uses the average of both fills.
  assert.deepEqual([intraday.brokerage,intraday.stt,intraday.exchange,intraday.sebi,intraday.stamp,intraday.gst,intraday.total].map(Number),
    [30.75,13,3.15,0.10,2,6.12,55.12])
  const delivery=charges(indiaSample('delivery').india,'long',entry,exit)
  assert.deepEqual([delivery.stt,delivery.brokerage,delivery.dp,delivery.stamp].map(Number),[103,0,15.34,8])
})
test('charges apply to the right leg, including when selling first',()=>{
  const entry=new Decimal(100000), exit=new Decimal(180000)
  const m=indiaSample('options').india
  const buy=charges(m,'long',entry,exit), sell=charges(m,'short',entry,exit)
  assert.deepEqual([buy.stt,buy.stamp,sell.stt,sell.stamp].map(Number),[270,3,150,5])
  assert.equal(+charges(m,'short',new Decimal(3000)).stt,5)
  assert.equal(+charges(indiaSample('futures').india,'short',new Decimal(750000)).stt,375)
})
test('BSE cash and SENSEX use the selected fee schedule, NSE rates are independent',()=>{
  const cash=indiaSample('intraday','BSE').india
  const opts=indiaSample('options','BSE').india
  for(const [m,before,after] of [[cash,'0.00375','0.003'],[opts,'0.0325','0.0355']]){
    assert.equal(exchangeRate({...m,revisedBse:false}),before)
    assert.equal(exchangeRate({...m,revisedBse:true}),after)
  }
  assert.equal(exchangeRate(indiaSample('options','NSE').india),'0.03553')
})
test('NIFTY long premium uses full lots, broker charges and full premium',()=>{
  const s=indiaSample('options')
  const r=calculate(s).result
  assert.deepEqual([r.indian.lots,r.units,r.margin,r.stopFees,r.targetFees,r.loss,r.profit].map(Number),
    [1,65,9750,69.13,74.22,719.13,1875.78])
  assert.match(summary(s,r),/1 lot × 65 = 65 units/)
  assert.equal(+calculate({...s,balance:'70000'}).result.units,0)
  assert.equal(+calculate({...s,balance:'9750',risk:'100'}).result.units,0)
})
test('invalid lots, excessive leverage, delivery shorts and missing derivatives margin are rejected',()=>{
  for(const [kind,field,value] of [['options','lotSize','1.5'],['futures','marginLot',''],['delivery','dp','-1'],['intraday','brokerRate','-1']]){
    const s=indiaSample(kind)
    s.india[field]=value
    assert.ok(calculate(s).errors[field])
  }
  assert.equal(calculate(changeSide(indiaSample('delivery'),'short')).result,null)
  assert.equal(calculate(changeSide(indiaSample('options'),'short')).result,null)
  assert.equal(calculate({...indiaSample(),leverage:'5.1'}).result,null)
})
test('flat brokerage, zero brokerage and capped orders change sizing',()=>{
  const s=indiaSample()
  assert.equal(+calculate(s).result.units,61)
  s.india.brokerage='free'
  assert.equal(+calculate(s).result.units,64)
  s.india.brokerage='flat'
  s.india.brokerFee='200'
  assert.equal(+calculate(s).result.indian.atStop.brokerage,400)
  assert.ok(+calculate(s).result.units<61)
})
test('Indian position is maximal under both constraints and break-even covers all charges',()=>{
  for(const kind of ['delivery','intraday','futures','options']) for(const exchange of ['NSE','BSE']){
    for(const side of (kind==='delivery'?['long']:['long','short'])) for(const risk of ['0.05','1','7','75']){
      const s=changeSide(indiaSample(kind,exchange),side)
      const m=s.india
      s.balance='500000'
      s.risk=risk
      m.marginLot='130000'
      const {result:r,budget}=calculate(s)
      const lot=derivatives(m) ? +m.lotSize : 1
      assert.ok(r.units.mod(lot).eq(0))
      assert.ok(r.loss.lte(budget))
      assert.ok(r.margin.add(r.entryFee).lte(s.balance))
      const next=r.units.add(lot)
      const open=next.mul(s.entry)
      const required=(manualMargin(m,side) ? next.div(lot).mul(m.marginLot) : open).add(charges(m,side,open).total)
      const riskAtStop=next.mul(new Decimal(s.entry).minus(s.stop).abs()).add(charges(m,side,open,next.mul(s.stop)).total)
      assert.ok(required.gt(s.balance) || riskAtStop.gt(budget))
      if (r.units.gt(0)) {
        const pnl=price=>price.sub(s.entry).mul(side==='long'?1:-1).mul(r.units).minus(charges(m,side,r.notional,r.units.mul(price)).total)
        assert.ok(pnl(r.breakEven).gte(0))
        assert.ok(pnl(r.breakEven.add(side==='long'?-.01:.01)).lt(0))
      }
    }
  }
})
