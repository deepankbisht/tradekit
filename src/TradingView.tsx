import {useLayoutEffect,useRef,useState} from 'react'
import {
  AreaSeries,CandlestickSeries,ColorType,CrosshairMode,LineSeries,LineStyle,TickMarkType,createChart,
  type IChartApi,type ISeriesApi,type Time,
} from 'lightweight-charts'
import {ArrowUpRight,ChartCandlestick,ChartSpline,Maximize2,RotateCcw} from 'lucide-react'
import {Modal} from './controls.tsx'
import {format,money} from './calculator.ts'
import {isIndex,type Bar,type Instrument} from './quotes.ts'
import type {ChartStyle} from './Chart.tsx'
import {average20,bseWidget,chartLink,frameName,intervals,plotTime,type Frame} from './tradingview.ts'
import './tradingview.css'

export type FrameControls={timeframe:Frame,changeFrame:(f:Frame)=>void}
export type ChartControls=FrameControls&{style:ChartStyle,setStyle:(s:ChartStyle)=>void,light:boolean}
type Props=ChartControls & {item:Instrument,expanded:boolean,close:()=>void}
type Series=ISeriesApi<'Candlestick'>|ISeriesApi<'Area'>
type PlotProps={bars:Bar[],index:boolean,light:boolean,style:ChartStyle,average?:boolean,months:number,timeframe:Frame}
const price=(index:boolean,n:number)=>index?format(n,2,2,true):money(n,'INR')
const ist={timeZone:'Asia/Kolkata'} as const
const clock=new Intl.DateTimeFormat('en-GB',{...ist,hour:'2-digit',minute:'2-digit',hour12:false})
const seconds=new Intl.DateTimeFormat('en-GB',{...ist,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
const date=new Intl.DateTimeFormat('en-GB',{...ist,day:'numeric',month:'short'})
const intradayLabel=(time:Time)=>typeof time==='number'?date.format(time*1000)+' · '+clock.format(time*1000)+' IST':''

export function ChartStyles({style,setStyle}:Pick<ChartControls,'style'|'setStyle'>){
  return <div className="plot-style" role="group" aria-label="Market chart style">
    <button aria-label="Candlestick chart" aria-pressed={style==='candles'} onClick={()=>setStyle('candles')}><ChartCandlestick/></button>
    <button aria-label="Area chart" aria-pressed={style==='area'} onClick={()=>setStyle('area')}><ChartSpline/></button>
  </div>
}
export function ExpandChart({open}:{open:()=>void}){
  return <button className="mode-switch tv-open" aria-label="Expand TradingView chart" title="Expand TradingView chart" onClick={open}>
    <Maximize2 size={14}/><span>TradingView</span>
  </button>
}
export function Period({months,period}:{months:number,period:(m:number)=>void}){
  return <div className="period">{[1,3].map(n=><button key={n} aria-pressed={months===n} onClick={()=>period(n)}>{n}M</button>)}</div>
}
export function Timeframes({timeframe,changeFrame}:FrameControls){
  return <div className="period timeframes" role="group" aria-label="Candle interval">
    {intervals.map(f=><button key={f} aria-pressed={timeframe===f} onClick={()=>changeFrame(f)}
      title={f==='D'?'Daily':f===60?'1 hour':f===1?'1 minute':f+' minutes'}>{frameName(f)}</button>)}
  </div>
}
function ExternalChart({item,timeframe='D'}:{item:Instrument,timeframe?:Frame}){
  const url=chartLink(item,timeframe)
  return url?<a className="tv-link" href={url} target="_blank" rel="noreferrer">Open on TradingView <ArrowUpRight size={13}/></a>:null
}

function LightweightPlot({bars,index,light,style,average,months,timeframe}:PlotProps){
  const intraday=timeframe!=='D'
  const host=useRef<HTMLDivElement>(null)
  const view=useRef<{chart:IChartApi,series:Series,ma:ISeriesApi<'Line'>,range?:string}|undefined>(undefined)
  const current=useRef(bars)
  const [hover,pick]=useState<{i:number,left:boolean}|null>(null)
  const selected=hover&&bars[hover.i]
  useLayoutEffect(()=>{
    const el=host.current!
    const grid=light?'#10182714':'#ffffff14'
    const ink=light?'#263342':'#e3eaf3'
    const chart=createChart(el,{
      autoSize:true,
      layout:{background:{type:ColorType.Solid,color:'transparent'},textColor:light?'#465262':'#b9c1ce',
        fontSize:11,fontFamily:'system-ui, sans-serif',attributionLogo:true},
      grid:{vertLines:{visible:false},horzLines:{color:grid,style:LineStyle.Dashed}},
      crosshair:{mode:CrosshairMode.Normal,vertLine:{color:ink,labelBackgroundColor:'#424a56'},horzLine:{color:ink,labelBackgroundColor:'#424a56'}},
      rightPriceScale:{borderVisible:false,scaleMargins:{top:.12,bottom:.12},entireTextOnly:true},
      timeScale:{borderVisible:false,fixLeftEdge:true,fixRightEdge:true,minBarSpacing:1,lockVisibleTimeRangeOnResize:true,
        timeVisible:intraday,secondsVisible:false,
        tickMarkFormatter:(time:Time,kind:TickMarkType)=>typeof time==='number'?
          (kind===TickMarkType.Time?clock:date).format(time*1000):null},
      handleScroll:{vertTouchDrag:false,mouseWheel:false},handleScale:{pinch:true,mouseWheel:true},
      localization:{locale:'en-IN',priceFormatter:(n:number)=>price(index,n),dateFormat:'dd MMM yyyy',
        ...(intraday?{timeFormatter:intradayLabel}:{})},
    })
    const up=light?'#008057':'#42deb1', down=light?'#c6394a':'#ff7e89'
    const series=style==='candles'?chart.addSeries(CandlestickSeries,{
      borderVisible:false,upColor:up,downColor:down,wickUpColor:up,wickDownColor:down,
    }):chart.addSeries(AreaSeries,{
      lineColor:ink,lineWidth:2,topColor:light?'#31496636':'#d4ecff50',bottomColor:'#a2d0ff00',
      priceLineVisible:false,lastValueVisible:false,
    })
    const ma=chart.addSeries(LineSeries,{color:light?'#b15908':'#ffc17b',lineWidth:2,priceLineVisible:false,lastValueVisible:false})
    view.current={chart,series,ma}
    chart.subscribeCrosshairMove(e=>{
      if(!e.point||e.logical===undefined||!e.time){pick(null);return}
      pick({i:Math.round(e.logical),left:e.point.x>chart.paneSize().width/2})
    })
    return ()=>{view.current=undefined;chart.remove()}
  },[index,light,style,intraday])
  useLayoutEffect(()=>{
    const v=view.current!
    const prev=current.current
    current.current=bars
    const range=intraday?frameName(timeframe):months+'-'+bars[0].day+'-'+bars.length
    // Preserve the viewport and avoid rebuilding five sessions on each tick.
    // Corrections to older bars still take the full setData path.
    const last=prev.length-1
    if(intraday&&v.range===range&&bars!==prev&&bars.length>=prev.length&&
      prev.every((b,i)=>b.at===bars[i].at&&(i===last||
        b.open===bars[i].open&&b.high===bars[i].high&&b.low===bars[i].low&&b.close===bars[i].close))){
      for(let i=last;i<bars.length;i++){
        const b=bars[i],time=plotTime(b)
        if(v.series.seriesType()==='Candlestick'){
          v.series.update({time,open:b.open,high:b.high,low:b.low,close:b.close})
        }else v.series.update({time,value:b.close})
        if(average&&i>=19)v.ma.update(average20(bars.slice(i-19,i+1))[0])
      }
      return
    }
    if(v.series.seriesType()==='Candlestick'){
      v.series.setData(bars.map(b=>({time:plotTime(b),open:b.open,high:b.high,low:b.low,close:b.close})))
    }else{
      v.series.setData(bars.map(b=>({time:plotTime(b),value:b.close})))
    }
    v.ma.setData(average?average20(bars):[])
    if(range!==v.range){
      v.range=range
      if(intraday){
        const visible=Math.max(32,Math.floor(host.current!.clientWidth/8))
        v.chart.timeScale().setVisibleLogicalRange({from:Math.max(0,bars.length-visible),to:bars.length-1})
      }else v.chart.timeScale().fitContent()
      pick(null)
    }
  },[bars,months,average,index,style,light,timeframe,intraday])
  function clear(){
    view.current?.chart.clearCrosshairPosition()
    pick(null)
  }
  return <div className="tv-plot market-path" tabIndex={0} role="group" data-style={style} data-interval={frameName(timeframe)}
    aria-label={'TradingView '+frameName(timeframe)+' '+(style==='candles'?'candlesticks':'area chart')+'. Use arrow keys to inspect bars and Home to reset zoom.'}
    onBlur={clear} onKeyDown={e=>{
      const v=view.current
      if(!v)return
      if(e.key==='Escape'){clear();return}
      if(e.key==='Home'){e.preventDefault();v.chart.timeScale().fitContent();clear();return}
      if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
      e.preventDefault()
      const data=current.current
      const i=Math.max(0,Math.min(data.length-1,(hover?.i??data.length-1)+(e.key==='ArrowRight'?1:-1)))
      const b=data[i]
      v.chart.setCrosshairPosition(b.close,plotTime(b),v.series)
      pick({i,left:i>=data.length/2})
    }}>
    <div ref={host} className="tv-canvas"/>
    {selected&&<div role="status" className={'tv-inspect'+(hover.left?' left':'')}>
      {intraday?intradayLabel(plotTime(selected)):new Date(selected.day+'T12:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}
      <b>{price(index,selected.close)}</b>
      {style==='candles'&&<span>O {price(index,selected.open)}<br/>H {price(index,selected.high)}<br/>L {price(index,selected.low)}</span>}
    </div>}
  </div>
}

type IndiaProps=Props & {bars:Bar[],months:number,period:(m:number)=>void,source:string,notice:string,retry:()=>void,checkedAt:number|null}
export function IndiaChart({bars,item,style,setStyle,light,months,period,source,expanded,close,timeframe,changeFrame,notice,retry,checkedAt}:IndiaProps){
  const [average,toggleAverage]=useState(false)
  const [reset,resetZoom]=useState(0)
  const plot={bars,index:isIndex(item),style,light,months,timeframe}
  const ready=bars.length>=2
  const checked=checkedAt?<time className="tv-check" dateTime={new Date(checkedAt).toISOString()}
    title="Last check for new prices in IST. The quote keeps its original timestamp.">Checked {seconds.format(checkedAt)}</time>:'IST'
  const empty=<div className="feed-notice" role="status">{notice}
    {!notice.startsWith('Loading')&&<button className="button secondary" onClick={retry}>Retry chart</button>}</div>
  return <>
    <div className="tv-interval-row">
      <Timeframes {...{timeframe,changeFrame}}/>
      {timeframe==='D'?<Period months={months} period={period}/>:<span>{checked}</span>}
    </div>
    {ready?<LightweightPlot {...plot}/>:empty}
    {expanded&&<Modal title={item.symbol+' · '+frameName(timeframe)} close={close} wide>
      <div className="tv-expanded">
        <div className="tv-toolbar">
          <Timeframes {...{timeframe,changeFrame}}/>
          {timeframe==='D'&&<Period months={months} period={period}/>}
          <ChartStyles style={style} setStyle={setStyle}/>
          <button className="mode-switch" aria-pressed={average} disabled={bars.length<20} title="20-bar simple moving average" onClick={()=>toggleAverage(!average)}>SMA 20</button>
          <button className="mode-switch" aria-label="Reset chart zoom" onClick={()=>resetZoom(n=>n+1)}><RotateCcw size={14}/></button>
        </div>
        {ready?<LightweightPlot {...plot} key={reset} average={average}/>:empty}
        <div className="tv-credit"><span>{source} · {timeframe==='D'?'Daily':checked}</span><ExternalChart item={item} timeframe={timeframe}/></div>
        <div className="tv-notice">TradingView Lightweight Charts™ · Copyright (с) 2025 <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView, Inc.</a></div>
      </div>
    </Modal>}
  </>
}

export function BseChart({item,style,light,expanded,close,connect,underlying,timeframe,changeFrame}:Props & {connect:()=>void,underlying:boolean}){
  const url=bseWidget(item,style,light,expanded)
  const frame=<iframe className="tv-widget" key={url} src={url} title={'TradingView BSE '+item.symbol+' daily chart'} referrerPolicy="no-referrer" allowFullScreen/>
  return <>
    <Timeframes {...{timeframe,changeFrame}}/>
    {!expanded?frame:<Modal title={'BSE · '+item.symbol} close={close} wide>
      <div className="tv-expanded"><Timeframes {...{timeframe,changeFrame}}/>{frame}<div className="tv-credit"><span>BSE · End of day</span><ExternalChart item={item}/></div></div>
    </Modal>}
    <div className="tv-credit"><span>BSE · End of day{underlying?' · Underlying only':''}</span><ExternalChart item={item}/></div>
    <div className="tv-info">Enter prices manually or <button onClick={connect}>connect Upstox</button> for contract and stock quotes.</div>
  </>
}
