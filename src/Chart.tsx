import { LiquidGlass } from './LiquidGlass.tsx'
import { AnimatedNumber } from './AnimatedNumber.tsx'
import { useRef, useState, useId, type PointerEvent } from 'react'
import Decimal from 'decimal.js'
import { ChartCandlestick, ChartSpline, GripVertical, Maximize2, MoveVertical, Radio, TrendingDown, TrendingUp } from 'lucide-react'
import { segmentLabel } from './india.ts'
import { format, money, type Setup } from './calculator.ts'
import { Hint, type Update } from './controls.tsx'

type Level = 'entry' | 'stop' | 'target'
export type ChartStyle = 'area'|'candles'
type ChartProps = { setup: Setup, update: Update, expand?: () => void, market?:()=>void, style:ChartStyle, setStyle:(v:ChartStyle)=>void }
const labels = {entry:'Entry', stop:'SL', target:'TP'}
const names = {entry:'Entry price', stop:'Stop loss', target:'Take profit'}
const colors = {entry:'accent', stop:'negative', target:'positive'}

// Deterministic illustrative candles, never presented as market observations.
const series = [85,78,82,88,83,70,63,68,62,68,74,71,59,54,46,52,48,35,26,34,30,40,47,44,55,60,57,50,53,61,73,81,75,78,68,61,69,74,70,64]
function adjusted(side: Setup['side'],entry:number) {
  const reference = side === 'long' ? entry : 100-entry
  return (v: number, i: number) => {
    const weight = (i/series.length) ** 3
    const y = Math.min(96, Math.max(4, v + weight*(reference-64)))
    return side === 'long' ? y : 100-y
  }
}
function Illustration({side,entry,style,id}: {side: Setup['side'],entry:number,style:ChartStyle,id:string}) {
  const adjust=adjusted(side,entry)
  if (style==='area') {
    const trace=series.reduce((d,v,i)=>d+' L'+((i+1)*1000/series.length)+' '+adjust(v,i+1),'M0 '+adjust(91,0))
    return <>
      <defs>
        <linearGradient id={id+'fill'} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".26"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
        </linearGradient>
      </defs>
      <path d={trace+' V100 H0 Z'} fill={'url(#'+id+'fill)'}/>
      <path d={trace} className="price-trace" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round" fill="none" vectorEffect="non-scaling-stroke"/>
    </>
  }
  return series.map((value,i) => {
    const open = adjust(i ? series[i-1] : 91, i)
    const close = adjust(value, i+1)
    const top = Math.min(open,close), bottom = Math.max(open,close)
    const x = i * 13 + 7
    return <g key={i} className={close < open ? 'positive' : 'negative'}>
      <line x1={x} y1={top - 1.2 - (i*31 % 7)*0.75} x2={x} y2={bottom+1.7+(i*13 % 9)*0.56}
        stroke="currentColor" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
      <rect x={x-4.2} y={top} width="8.4" height={Math.max(1,bottom-top)} rx="0.7" ry="0.25" fill="currentColor" />
    </g>
  })
}

function coordinates(s: Setup) {
  const stop = Math.abs(+s.entry - +s.stop)
  const target = s.target ? Math.abs(+s.target - +s.entry) : stop
  const share = target / (stop + target)
  // Keep all three handles reachable for extreme ratios.
  const longEntry = 12 + 76 * Math.max(.215, Math.min(.785, share))
  return {
    entry: s.side === 'long' ? longEntry : 100-longEntry,
    stop: s.side === 'long' ? 88 : 12,
    target: s.side === 'long' ? 12 : 88,
  }
}

const priceDigits = (s:Setup) => Math.max(2,...[s.entry,s.stop,s.target].map(v=>v.split('.')[1]?.length || 0))
const stepFor = (s:Setup) => 10 ** -priceDigits(s)

export function Chart({setup:s,update,expand,market,style,setStyle}: ChartProps) {
  const id = useId()
  const surface = useRef<HTMLDivElement>(null)
  const [hover,setHover]=useState<number|null>(null)
  const [drag, setDrag] = useState<{key: Level, start: number, original: Setup, scale:number} | null>(null)
  const coords = coordinates(drag?.original ?? s)
  if (drag && surface.current) {
    const {key, original, scale} = drag
    const height = surface.current.clientHeight
    const translated = coords[key] + (+original[key] - +s[key]) / (height * scale) * 100
    const gap = 3400 / height
    const above = key === (s.side === 'long' ? 'target' : 'stop')
    const upper = Math.min(coords.stop,coords.target), lower = Math.max(coords.stop,coords.target)
    const min = key === 'entry' ? upper + gap : above ? 6 : coords.entry + gap
    const max = key === 'entry' ? lower - gap : above ? coords.entry - gap : 94
    coords[key] = Math.max(min,Math.min(max,translated))
  }
  const levels: Level[] = s.target ? ['target','entry','stop'] : ['entry','stop']
  const pct = (key: Level) => {
    const diff = new Decimal(s[key]).minus(s.entry).times(100).div(s.entry)
    return (diff.gt(0) ? '+' : '−') + format(diff.abs(),2,diff.abs().lt(0.01) ? 5 : 2) + '%'
  }
  function setLevel(original: Setup, key: Level, next: number) {
    const step = stepFor(original)
    const sign = original.side === 'long' ? 1 : -1
    let value = Math.max(next,step)
    if (key === 'entry') {
      if (sign === 1) value = Math.max(value, +original.stop + step)
      else value = Math.min(value, +original.stop - step)
      if (original.target) {
        if (sign === 1) value = Math.min(value, +original.target - step)
        else value = Math.max(value, +original.target + step)
      }
    } else {
      const up = (key === 'target') === (sign === 1)
      value = up ? Math.max(value, +original.entry + step) : Math.min(value, +original.entry - step)
    }
    const rounded = Math.round(value / step) * step
    const clean = new Decimal(rounded.toFixed(8)).toFixed()
    if (+clean >= step && /^\d{1,12}(\.\d{1,8})?$/.test(clean) && new Decimal(clean).sd() <= 15) {
      update({[key]:clean})
    }
  }
  function startDrag(e: PointerEvent<HTMLButtonElement>, key: Level) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const range = Math.abs((+s.target || 2*+s.entry - +s.stop) - +s.stop)
    setDrag({key, original:s, start:e.clientY, scale:range / (surface.current!.clientHeight * .76)})
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (drag) setLevel(drag.original, drag.key, +drag.original[drag.key] + (drag.start-e.clientY) * drag.scale)
  }
  // Map each side of the illustration separately since very close handles are spaced out.
  function sampleMarker(index:number) {
    const y=adjusted(s.side,coords.entry)(series[index],index+1)
    const x=(index+1)/series.length*100
    const end=(y<coords.entry)===(s.side==='long') && s.target ? 'target':'stop'
    const price=new Decimal(s.entry).add(new Decimal(s[end]).minus(s.entry).mul((y-coords.entry)/(coords[end]-coords.entry)))
    if (price.lte(0)) return null
    return <div aria-hidden="true" className="guide" style={{left:x+'%'}}>
      <i style={{top:y+'%'}}/>
      <span className={x>50?'align-left':''} style={{top:Math.max(15,Math.min(85,y))+'%'}}>Sample price<b>{money(price.toFixed(priceDigits(s)),s.currency,true)}</b></span>
    </div>
  }
  return <section className={'preview '+style+(expand ? ' panel' : ' large')+(s.currency==='INR'?' rupee-chart':'')} aria-label="Illustrative price preview">
    {expand && <LiquidGlass/>}
    <div className="row panel-heading">
      {expand && <h2>Trade preview<Hint>This illustration uses sample prices. Percentages show movement from entry, before leverage and fees. Very close levels are separated for readability.</Hint></h2>}
      <div className="plot-controls">
        {market && <button className="mode-switch" onClick={market}><Radio size={15}/>Market</button>}
        <div className="plot-style" role="group" aria-label="Chart style">
          <button aria-label="Candlestick chart" title="Candlesticks" aria-pressed={style==='candles'} onClick={()=>setStyle('candles')}><ChartCandlestick/></button>
          <button aria-label="Area chart" title="Area chart" aria-pressed={style==='area'} onClick={()=>setStyle('area')}><ChartSpline/></button>
        </div>
        {expand && <button onClick={expand} className="icon-button" aria-label="Expand trade preview"><Maximize2 size={16}/></button>}
      </div>
    </div>
    {expand && <div className="preview-info">
      <strong><AnimatedNumber value={money(s.entry,s.currency,true)}/></strong>
      {s.side==='long' ? <span className="positive"><TrendingUp/>Long</span> : <span className="negative"><TrendingDown/>Short</span>}
      <span>{s.quoteSymbol && s.quoteSymbol+' · '}{s.india ? segmentLabel(s.india) : s.currency+' · '+s.leverage+'×'}</span>
    </div>}
    <div className="plot-frame">
    {style==='area' && <div className="axis">
      {levels.map(key=><span key={key} className={colors[key]} style={{top:coords[key]+'%'}}>
        {key==='entry'?'0%':pct(key)}
      </span>)}
    </div>}
    <div className="plot" ref={surface} onPointerMove={e=>{
      if (style!=='area' || drag || e.pointerType==='touch') return
      const b = e.currentTarget.getBoundingClientRect()
      const index=Math.round((e.clientX-b.left)/b.width*series.length)-1
      setHover(index>=0 && index<series.length?index:null)
    }} onPointerLeave={()=>setHover(null)}>
      <div className="grid-bg"/>
      <svg key={style+s.side} preserveAspectRatio="none" className="drawing" viewBox="0 0 1000 100" aria-hidden="true">
        <defs>
          {(['positive','negative'] as const).map(color => <linearGradient key={color} id={id+color}
            className={color} x1="0" x2="0" y1={coords[color === 'positive' ? 'target':'stop'] < 50 ? '0' : '1'} y2={coords[color === 'positive' ? 'target':'stop'] < 50 ? '1' : '0'}>
            <stop offset="0%" stopColor="currentColor" stopOpacity=".26"/>
            <stop offset="100%" stopColor="currentColor" stopOpacity=".055"/>
          </linearGradient>)}
        </defs>
        {style==='candles' && levels.map(key => key !== 'entry' && <rect key={key} className={colors[key]} x="520" width="435"
          y={Math.min(coords[key], coords.entry)} height={Math.abs(coords[key]-coords.entry)}
          fill={'url(#'+id+colors[key]+')'} />)}
        {levels.map(key => <line key={key} x1="0" x2="1000" y1={coords[key]} y2={coords[key]}
          className={colors[key]} stroke="currentColor" strokeWidth="1" strokeDasharray="4 5"
          opacity={style==='area'?'.42':'.68'} vectorEffect="non-scaling-stroke" />)}
        <g className="accent"><Illustration side={s.side} entry={coords.entry} style={style} id={id}/></g>
      </svg>
      {style==='area' && !drag && hover!==null && sampleMarker(hover)}
      <i className="entry-mark" style={{top:coords.entry+'%'}}/>
      {style==='candles' && levels.map(key => key !== 'entry' && <span key={key} className={'movement ' + colors[key]}
        style={{top: ((coords.entry + coords[key])/2)+'%'}}>{pct(key)}</span>)}
      {levels.map(key => <div key={key} className={'level '+colors[key]} style={{top:coords[key]+'%'}}>
        <button className="level-tag" aria-label={names[key]+' '+money(s[key],s.currency,true)+', drag or use up and down arrows to adjust'}
          onPointerDown={e => startDrag(e,key)} onPointerMove={move} onLostPointerCapture={() => setDrag(null)}
          onKeyDown={e => {
            if (!['ArrowDown','ArrowUp'].includes(e.key)) return
            e.preventDefault()
            setLevel(s,key,+s[key] + (e.key === 'ArrowUp' ? 1 : -1) * stepFor(s) * (e.shiftKey ? 10 : 1))
          }}>
          <GripVertical size={13}/><span>{labels[key]}</span><strong>{money(s[key],s.currency,true)}</strong>
        </button>
      </div>)}
    </div>
    </div>
    <div className="plot-caption"><MoveVertical size={14}/>Drag price labels to adjust <span>Illustrative chart</span></div>
  </section>
}
