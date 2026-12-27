import { LiquidGlass } from './LiquidGlass.tsx'
import { AnimatedNumber } from './AnimatedNumber.tsx'
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChartPie, ChevronRight, TriangleAlert, ReceiptText, CircleCheck, CircleAlert } from 'lucide-react'
import { format, money, ratioLabel, quantity, type Setup, type Result, type Calculation } from './calculator.ts'
import { derivatives, manualMargin, segmentLabel } from './india.ts'
import { Hint } from './controls.tsx'

type Props = {s: Setup, calc: Calculation, details: () => void}

function Coverage({s,calc:{result:r,budget}}:Omit<Props,'details'>) {
  if (!r?.indian || !budget) return null
  const {lots,nextLoss,nextCapital}=r.indian
  const noun = lots ? 'lot' : 'share'
  const needs = [
    {label:'Funds for 1 '+noun, cost:nextCapital, available:s.balance,limit:'balance'},
    {label:'Risk for 1 '+noun, cost:nextLoss, available:budget,limit:'risk budget'},
  ]
  const gaps=needs.filter(n=>n.cost.gt(n.available)).map(n=>'your '+n.limit+' by '+money(n.cost.minus(n.available),'INR'))
  return <>
    {needs.map(({label,cost,available})=>{
      const covered = cost.lte(available)
      return <div key={label} className="metric">
        <div className="metric-title">{label}<span className={covered?'positive':'negative'}>{covered ? <CircleCheck/> : <CircleAlert/>}</span></div>
        <strong><AnimatedNumber value={money(cost,'INR')}/></strong>
      </div>
    })}
    <div className="warnings"><CircleAlert size={16}/><p>One {noun} exceeds {gaps.join(' and ')}.</p></div>
  </>
}
function QuickReadout({s,calc:{result:r},visible}:{s:Setup,calc:Calculation,visible:boolean}) {
  const {amount,label} = quantity(s,r)
  const min = r?.units.isZero() && r.indian
  return <button type="button" className={'quick-readout'+(visible?' visible':'')} tabIndex={visible ? 0 : -1}
    aria-label="Return to position summary" onClick={()=>window.scrollTo({top:0,behavior:document.documentElement.dataset.motion==='off'?'instant':'smooth'})}>
    <span><small>Position</small><b><AnimatedNumber value={amount}/> {label}</b></span>
    <span><small>{min?'Min. funds':'At target'}</small><b className={min?'':r?.profit?.lt(0)?'negative':'positive'}><AnimatedNumber value={min ? money(min.nextCapital,'INR') : r?.profit ? (r.profit.gt(0)?'+':'')+money(r.profit,s.currency) : '—'}/></b></span>
    <span><small>{min?'Min. risk':'At stop'}</small><b className="negative"><AnimatedNumber value={min?money(min.nextLoss,'INR'):r?money(r.loss.neg(),s.currency):'—'}/></b></span>
    <ArrowUp size={16}/>
  </button>
}

export function Metrics({s,calc}: Omit<Props,'details'>) {
  const {result:r}=calc
  const {amount:value,label} = quantity(s,r)
  const minimum = r?.units.isZero() ? r.indian : undefined
  const m = s.india
  const down = r?.profit?.lt(0)
  const gain = r?.profit ? (r.profit.gt(0) ? '+' : '')+money(r.profit,s.currency) : '—'
  const loss = r ? money(r.loss.neg(),s.currency) : '—'
  const root = useRef<HTMLElement>(null)
  const [collapsed,collapse] = useState(false)
  useEffect(()=>{
    const watch = new IntersectionObserver(([entry])=>collapse(entry.boundingClientRect.bottom < 1))
    watch.observe(root.current!)
    return ()=>watch.disconnect()
  },[])
  return <>
    <section ref={root} className="metrics" aria-label="Trade results" aria-live="polite" aria-atomic="true">
      <LiquidGlass/>
      <div className="metric size">
        <div className="metric-title">Position size<Hint>The quantity that fits both the risk budget and the available funds, rounded down to your trading increment.</Hint></div>
        <div className="metric-baseline"><strong className={value.length>8?'compact':''}><AnimatedNumber value={value}/> <small>{label}</small></strong>
          {m && derivatives(m) && r && <span><AnimatedNumber value={minimum?m.lotSize:format(r.units,0,0,true)}/>{minimum?' per lot':' units'}</span>}
        </div>
      </div>
      {minimum ? <Coverage s={s} calc={calc}/> : <>
        <div className="metric">
          <div className="metric-title">{down?'P&L at target':m?'Net profit at target':'Potential profit'}
            {r?.profitPct && <span className={down?'negative':'positive'}>{down?<ArrowDown/>:<ArrowUp/>}<AnimatedNumber value={format(r.profitPct.abs(),2,2)+'%'}/></span>}
          </div>
          <strong className={gain.length>12?'compact':''}><AnimatedNumber value={gain}/></strong>
        </div>
        <div className="metric">
          <div className="metric-title">{m?'Net loss at stop':'Potential loss'}
            {r && <span className="negative"><ArrowDown/><AnimatedNumber value={format(r.lossPct,2,2)+'%'}/></span>}
          </div>
          <strong className={loss.length>12?'compact':''}><AnimatedNumber value={loss}/></strong>
        </div>
      </>}
      {r && !minimum && <Warnings result={r}/>}
    </section>
    <QuickReadout s={s} calc={calc} visible={collapsed}/>
  </>
}

export function Summary({s,calc,details}: Props) {
  const {result:r,budget}=calc
  const minimum = r?.units.isZero() ? r.indian : undefined
  const m = s.india
  const funded = m?.segment==='delivery' || (m?.segment==='options' && s.side==='long')
  const margin = minimum && budget ? money(budget,'INR') : r ? money(r.margin, s.currency) : '—'
  const minRisk = minimum?.nextLoss.div(s.balance).mul(100)
  const ratio = r?.ratio
  const label = minRisk ? format(minRisk,0,2)+'%' : r ? ratioLabel(r) : '—'
  const share = minRisk ? Math.min(1,minRisk.toNumber()/100) : ratio ? ratio.div(ratio.add(1)).toNumber() : 0
  return <section className="panel summary" aria-labelledby="summary">
    <LiquidGlass/>
    <div className="row panel-heading">
      <h2 id="summary">Position summary</h2>
      <button onClick={details} disabled={!r} className="text-button breakdown-link">Breakdown<ChevronRight size={15}/></button>
    </div>
    <div className="stats">
      <div className="margin">
        <div className="metric-title">{minimum?'Risk budget':funded ? m.segment==='delivery' ? 'Purchase value' : 'Premium paid' : 'Required margin'}<Hint>{minimum?'The maximum estimated loss at your chosen risk percentage. Minimum risk is the percentage of your balance one share or lot would risk at the stop.':m && manualMargin(m,s.side) ? 'Lots times the broker margin you entered. Opening charges are separate.' : funded ? 'Full price times quantity. Opening fees are separate.' : 'Entry price times quantity, divided by leverage. Opening fees are separate.'}</Hint></div>
        <strong><AnimatedNumber value={margin}/></strong>
        <span><AnimatedNumber value={minimum?format(s.risk)+'%':r ? format(r.margin.mul(100).div(s.balance),0,2)+'%' : '—'}/> of balance</span>
      </div>
      <div className="ratio-ring">
        <div className="metric-title">{minimum ? 'Min. risk' : 'Risk / Reward'}</div>
        <strong><AnimatedNumber value={label}/></strong>
        <div className="ratio-scale" aria-hidden="true"><i style={{width:share*100+'%'}}/></div>
      </div>
    </div>
    <button className="charges-strip" disabled={!r} onClick={details}>
      {minimum ? <>
        <span><ReceiptText size={15}/>Available <b><AnimatedNumber value={money(s.balance,'INR')}/></b></span>
        <span><ChartPie size={15}/>Units per {minimum.lots?'lot':'share'} <b><AnimatedNumber value={minimum.lots && m ? m.lotSize : '1'}/></b></span>
      </> : <>
        <span><ReceiptText size={15}/>Charges at {r?.targetFees ? 'target' : 'stop'} <b><AnimatedNumber value={r ? money(r.targetFees ?? r.stopFees,s.currency) : '—'}/></b></span>
        <span><ChartPie size={15}/>Break-even <b><AnimatedNumber value={r?.breakEven ? money(r.breakEven,s.currency,!m) : '—'}/></b></span>
      </>}
    </button>
  </section>
}
function Warnings({ result:r }: {result:Result}) {
  const alerts: string[] = []
  if (r.units.eq(0)) alerts.push('No units fit this setup. Check your risk budget, margin or unit increment in Advanced settings.')
  else {
    if (r.limited) alerts.push('Available margin limits this position. Your estimated loss at the stop is below your risk budget.')
    if (r.exceedsMargin) alerts.push('The loss at the stop reaches or exceeds initial margin. Liquidation may occur before the stop fills.')
    if (r.profit?.lte(0)) alerts.push('The target does not cover the estimated fees.')
  }
  return alerts.length ? <div className="warnings"><TriangleAlert size={17}/><div>{alerts.map(a => <p key={a}>{a}</p>)}</div></div> : null
}

export function Breakdown({s,calc:{result:r,budget}}: Omit<Props,'details'>) {
  if (!r || !budget) return null
  if (s.india && r.indian) {
    const m=s.india
    const {atStop,atTarget,minimum}=r.indian
    if (minimum) {
      const noun = derivatives(m) ? 'lot' : 'share'
      return <>
        <p className="trade-id">{segmentLabel(m)} · {s.side==='long'?'Long':'Short'}</p>
        <h3 className="minimum-title">Minimum order · 1 {noun}{derivatives(m) && ' ('+m.lotSize+' units)'}</h3>
        <dl className="breakdown minimum-details">
          <div><dt>Available balance</dt><dd>{money(s.balance,'INR')}</dd></div>
          <div><dt>Capital before fees</dt><dd>{money(minimum.margin,'INR')}</dd></div>
          <div><dt>Entry charges</dt><dd>{money(minimum.entryFee,'INR')}</dd></div>
          <div><dt>Funds needed</dt><dd className={minimum.needed.gt(s.balance)?'negative':'positive'}>{money(minimum.needed,'INR')}</dd></div>
          <div><dt>Risk budget</dt><dd>{money(budget,'INR')}</dd></div>
          <div><dt>Price loss at stop</dt><dd>{money(minimum.loss.minus(minimum.atStop.total),'INR')}</dd></div>
          <div><dt>Entry and exit charges</dt><dd>{money(minimum.atStop.total,'INR')}</dd></div>
          <div><dt>Risk at stop</dt><dd className={minimum.loss.gt(budget)?'negative':'positive'}>{money(minimum.loss,'INR')}</dd></div>
        </dl>
        <div className="warnings"><CircleAlert size={16}/><p>No whole {noun} fits the current limits. The amounts above show what one {noun} would require.</p></div>
      </>
    }
    const fields = [
      ['brokerage','Brokerage'],['stt','STT'],['exchange','Exchange charges'],['sebi','SEBI fee'],
      ['stamp','Stamp duty'],['gst','GST'],['dp','DP incl. GST'],['total','Total charges'],
    ] as const
    const {amount,label}=quantity(s,r)
    return <>
      <p className="trade-id">{segmentLabel(m)} · {s.side==='long'?'Long':'Short'}</p>
      <dl className="breakdown india-breakdown">
        <div><dt>Risk budget</dt><dd>{money(budget,'INR')}</dd></div>
        <div><dt>Position size</dt><dd>{amount} {label}{derivatives(m) && ' × '+m.lotSize+' = '+format(r.units,0,0,true)+' units'}</dd></div>
        <div><dt>{m.segment==='options' ? 'Premium value' : 'Position value'}</dt><dd>{money(r.notional,'INR')}</dd></div>
        <div><dt>Funds incl. entry charges</dt><dd>{money(r.margin.add(r.entryFee),'INR')}</dd></div>
        <div><dt>Break-even price</dt><dd>{r.breakEven ? money(r.breakEven,'INR') : '—'}</dd></div>
      </dl>
      <table className="fee-table">
        <thead><tr><th>Round trip</th><th>At stop</th><th>At target</th></tr></thead>
        <tbody>
          <tr><td>Gross P&amp;L</td><td>{money(r.stopFees.minus(r.loss),'INR')}</td><td>{r.profit && atTarget ? money(r.profit.plus(atTarget.total),'INR') : '—'}</td></tr>
          {fields.map(([key,title]) => key==='dp' && m.segment!=='delivery' ? null : <tr key={key}>
            <td>{title}</td><td>{money(atStop[key],'INR')}</td><td>{atTarget ? money(atTarget[key],'INR') : '—'}</td>
          </tr>)}
          <tr><td>Net P&amp;L</td><td className="negative">{money(r.loss.neg(),'INR')}</td><td className={r.profit?.gt(0) ? 'positive' : 'negative'}>{r.profit ? money(r.profit,'INR') : '—'}</td></tr>
        </tbody>
      </table>
      <Warnings result={r}/>
      <p className="note">One order per side. {m.exchange==='NSE'?'Exchange charges include IPFT.':m.revisedBse?'BSE schedule from 1 Jan 2027.':'BSE schedule for Dec 2026.'} {derivatives(m) && 'Assumes an exit before expiry. '}Actual charges can differ due to rounding and daily aggregation.</p>
    </>
  }
  const rows = [
    ['Risk budget', money(budget,s.currency)],
    ['Loss per unit at stop', money(r.lossPerUnit,s.currency,true)],
    ['Position size', format(r.units)+' units'],
    ['Position value', money(r.notional,s.currency)],
    ['Initial margin', money(r.margin,s.currency)],
    ['Entry fee', money(r.entryFee,s.currency)],
    ['Margin plus entry fee', money(r.margin.add(r.entryFee),s.currency)],
    ['Break-even price', r.breakEven ? money(r.breakEven,s.currency,true) : '—'],
    ['Total fees at stop', money(r.stopFees,s.currency)],
    ['Total fees at target', r.targetFees ? money(r.targetFees,s.currency) : '—'],
    ['Net P&L at stop', money(r.loss.neg(),s.currency)],
    ['Net P&L at target', r.profit ? money(r.profit,s.currency) : '—'],
    ['Risk / Reward', ratioLabel(r)],
  ]
  return <>
    <dl className="breakdown">{rows.map(([key,val]) => <div key={key}><dt>{key}</dt><dd>{val}</dd></div>)}</dl>
    <Warnings result={r}/>
    <p className="note">Fees include entry and the indicated exit at {s.fee}% per side. Each percentage in the summary is based on the account balance.</p>
  </>
}
