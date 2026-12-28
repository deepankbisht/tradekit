import {useId, useState} from 'react'
import {format,money,type Currency} from './calculator.ts'
import type {Bar} from './quotes.ts'
import type {ChartStyle} from './Chart.tsx'

const dayText=(day:string)=>new Date(day+'T12:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})

export function MarketChart({bars,style,currency}:{bars:Bar[],style:ChartStyle,currency:Currency|null}) {
  const id='series-'+useId().replace(/[^a-zA-Z0-9]/g,'')
  const [hover,mark]=useState<number|null>(null)
  const candles=style==='candles'
  const lo=Math.min(...bars.map(b=>candles?b.low:b.close))
  const hi=Math.max(...bars.map(b=>candles?b.high:b.close))
  const spread=hi-lo||Math.max(.01,hi*.001)
  const mid=(hi+lo)/2
  const x=(j:number)=>(j+.5)/bars.length*1000
  const y=(p:number)=>50-((p-mid)/spread)*80
  const d=bars.map((b,j)=>(j?'L':'M')+x(j)+' '+y(b.close)).join(' ')
  const active=hover===null?null:Math.min(hover,bars.length-1)
  const point=active===null?null:bars[active]
  const price=(v:number)=>currency?money(v,currency):format(v,2,2,true)
  return <div className="market-graph" role="group" aria-label="Daily market prices">
    <div className="market-axis">{[.5,0,-.5].map(n=><span key={n} style={{top:(50-80*n)+'%'}}>{price(mid+spread*n)}</span>)}</div>
    <div className="market-path" tabIndex={0} aria-label="Use the arrow keys to inspect daily prices"
      onPointerMove={e=>{
        const box=e.currentTarget.getBoundingClientRect()
        mark(Math.max(0,Math.min(bars.length-1,Math.floor((e.clientX-box.left)/box.width*bars.length))))
      }} onPointerLeave={()=>mark(null)} onBlur={()=>mark(null)}
      onKeyDown={e=>{
        if(e.key==='Escape') mark(null)
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return
        e.preventDefault()
        mark(Math.max(0,Math.min(bars.length-1,(active??bars.length-1)+(e.key==='ArrowRight'?1:-1))))
      }}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        {[10,30,50,70,90].map(v=><path key={v} d={'M0 '+v+'H1000'} stroke="var(--grid)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>)}
        {candles?bars.map((b,j)=>{
          const width=620/bars.length
          return <g key={b.day} className={b.close>=b.open?'positive':'negative'}>
            <path d={'M'+x(j)+' '+y(b.high)+'V'+y(b.low)} stroke="currentColor" vectorEffect="non-scaling-stroke"/>
            <rect x={x(j)-width/2} y={y(Math.max(b.open,b.close))} width={width}
              height={Math.max(.6,Math.abs(y(b.open)-y(b.close)))} fill="currentColor"/>
          </g>
        }):<>
          <defs><linearGradient id={id} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".23"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
          </linearGradient></defs>
          <path d={d+'V100H'+x(0)+'Z'} fill={'url(#'+id+')'}/>
          <path d={d} stroke="currentColor" strokeLinejoin="round" strokeWidth="1.6" vectorEffect="non-scaling-stroke" fill="none"/>
        </>}
      </svg>
      {!candles && <i className="last-dot" style={{left:x(bars.length-1)/10+'%',top:y(bars.at(-1)!.close)+'%'}}/>}
      <div className="market-dates">{[0,Math.floor((bars.length-1)/2),bars.length-1].map((n,j)=><span key={j}>{dayText(bars[n].day)}</span>)}</div>
      {active!==null&&point&&<div className="crosshair" style={{left:x(active)/10+'%'}}>
        <i className="last-dot" style={{top:y(point.close)+'%'}}/>
        <div className={x(active)>500?'left':''} role="status">
          {dayText(point.day)}<b>{price(point.close)}</b>
          {candles&&<small>O {price(point.open)}<br/>H {price(point.high)}<br/>L {price(point.low)}</small>}
        </div>
      </div>}
    </div>
  </div>
}
