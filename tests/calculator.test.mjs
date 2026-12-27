import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculate, changeSide, sample, money } from '../src/calculator.ts'

test('sample plan sizes by the loss at the stop', () => {
  const { result: r } = calculate(sample)
  assert.deepEqual([r.units, r.notional, r.loss, r.profit, r.margin, r.ratio].map(Number),
    [50, 7500, 100, 300, 1500, 3])
})
test('switching direction preserves distances and reverses P&L signs correctly', () => {
  const s = changeSide(sample, 'short')
  assert.equal(s.stop, '152')
  assert.equal(s.target, '144')
  const { result: r } = calculate(s)
  assert.equal(r.profit.toNumber(), 300)
  assert.equal(r.loss.toNumber(), 100)
  assert.deepEqual(changeSide(s, 'long'), sample)
})
test('risk accounts for opening and closing fees at different prices', () => {
  const { result: r } = calculate({ ...sample, fee: '0.1', precision: 0 })
  assert.equal(+r.units, 43)
  assert.equal(+r.stopFees, 12.814)
  assert.equal(+r.loss, 98.814)
  assert.equal(+r.targetFees, 13.158)
  assert.equal(+r.profit, 244.842)
  assert.ok(r.breakEven.gt(sample.entry))
  const short = calculate({ ...changeSide(sample, 'short'), fee: '0.1' }).result
  assert.ok(short.breakEven.lt(sample.entry))
  assert.equal(+short.lossPerUnit, 2.302)
})
test('tight stops respect the balance and leverage limit, including the entry fee', () => {
  const {result: r} = calculate({...sample, leverage: '1', stop: '149.99', fee: '0.1'})
  assert.ok(r.limited)
  assert.ok(r.margin.add(r.entryFee).lte(sample.balance))
  assert.ok(r.loss.lt(100))
})
test('decimal inputs round down at the specified quantity increment', () => {
  const {result: r} = calculate({...sample, entry: '0.30', stop: '0.29', target:'0.33'})
  assert.equal(+r.units, 10000)
  assert.equal(+r.ratio, 3)
  assert.equal(money(r.profit, 'INR'), '₹300.00')
  assert.equal(+calculate({...sample, stop: '147', precision: 0}).result.units, 33)
})
test('empty target leaves the size intact, without promising a reward', () => {
  const r = calculate({...sample, target: ''}).result
  assert.equal(+r.units, 50)
  assert.equal(r.profit, null)
  assert.equal(r.ratio, null)
})
test('invalid and reversed prices, fees, risk and leverage never return a position', () => {
  for (const patch of [{entry:'0'}, {balance:''}, {stop:'150'}, {target:'144'}, {side:'short'},
    {risk:'-5'}, {fee:'100'}, {risk:'101'}, {leverage:'0'}, {balance:'abc'}, {stop:'0.000000001'}])
    assert.equal(calculate({...sample, ...patch}).result, null)
})
test('a target inside the round-trip fees shows a loss and no reward ratio', () => {
  const r = calculate({...sample, target:'150.01', fee:'0.1'}).result
  assert.ok(r.profit.lt(0))
  assert.equal(r.ratio, null)
})
test('prices already placed for the new direction are preserved', () => {
  const s = changeSide({...sample,stop:'151',target:'145'}, 'short')
  assert.equal(s.stop, '151')
  assert.equal(s.target, '145')
  assert.equal(+calculate(s).result.ratio,5)
})
test('sizing never exceeds risk, margin or step constraints across a range of plans', () => {
  for (const side of ['long','short']) for (const risk of ['0.1','1','8','100']) {
    for (const fee of ['0','0.025','1.3']) for (const leverage of ['1','3','50']) {
      for (const precision of [0,4,8]) {
        const {result:r, budget} = calculate({...changeSide(sample,side),balance:'1234.56',risk,fee,leverage,precision})
        assert.ok(r.loss.lte(budget))
        assert.ok(r.margin.add(r.entryFee).lte('1234.56'))
        assert.ok(r.units.dp() <= precision)
      }
    }
  }
})
