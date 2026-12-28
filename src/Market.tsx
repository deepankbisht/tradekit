import {useState,useEffect,useMemo} from 'react'
import {ChevronDown,Search,RefreshCw,ArrowUpRight,Radio,SlidersHorizontal} from 'lucide-react'
import {Modal,type Update} from './controls.tsx'
import {LiquidGlass} from './LiquidGlass.tsx'
import {AnimatedNumber} from './AnimatedNumber.tsx'
import {money,format,calculate,type Setup} from './calculator.ts'
import {IndiaChart,BseChart,Period,ExpandChart,ChartStyles,Timeframes,type ChartControls} from './TradingView.tsx'
import {frameName,groupMinutes} from './tradingview.ts'
import {MarketChart} from './MarketChart.tsx'
import {marketRequest,useQuote,type BrokerConfig} from './useQuote.ts'
import {Upstox} from './Upstox.tsx'
import {marketKind,cryptoPairs,indexNames,isIndex,reference,freshness,withLatest,canUse,pricePatch,type Instrument,type Quote} from './quotes.ts'
import './market.css'

const stocks:Record<string,string>={
  RELIANCE:'INE002A01018',TCS:'INE467B01029',HDFCBANK:'INE040A01034',INFY:'INE009A01021',
  SBIN:'INE062A01020',ITC:'INE154A01025',ICICIBANK:'INE090A01021',BHARTIARTL:'INE397D01024',
}
const stockItem=(symbol:string,broker:boolean,exchange:string)=>({key:broker?exchange+'_EQ|'+stocks[symbol]:'NSE:'+symbol,symbol})
const bseItem=(symbol:string)=>({symbol,key:'BSE_CHART:'+symbol})
const bseList=['SENSEX','BANKEX',...Object.keys(stocks),'LT','TATASTEEL','AXISBANK','BAJFINANCE','WIPRO','HCLTECH','SUNPHARMA','MARUTI','ASIANPAINT','HINDUNILVR']
const timeText=(q:Quote)=>new Date(q.at).toLocaleString('en-GB',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})+' IST'
type MarketProps=ChartControls & {setup:Setup,update:Update,plan:()=>void}
type ChartView={expanded:boolean,close:()=>void}
const kindName=(i:Instrument)=>isIndex(i)?(i.key.startsWith('BSE')?'BSE':'NSE')+' index':i.key.startsWith('NSE:')?'NSE equity':
  i.key.startsWith('BSE_CHART:')?'BSE · Chart':i.key.includes('|')?i.key.slice(0,6).replace('_',' '):'Coinbase'

function Finder({setup,broker,pick,close,connect}:{setup:Setup,broker:boolean,pick:(item:Instrument)=>void,close:()=>void,connect:()=>void}){
  const kind=marketKind(setup), m=setup.india
  const options=kind==='options'||kind==='futures'
  const bseChart=m?.exchange==='BSE'&&!broker
  const [input,setInput]=useState(options&&!bseChart&&m?.contract!=='Custom'?m!.contract.split(' ')[0]:'')
  const [found,setFound]=useState<Instrument[]>([])
  const [note,setNote]=useState('')
  const query=input.trim().toUpperCase()
  const available=broker||(!options&&m?.exchange==='NSE')
  useEffect(()=>{
    setFound([])
    if(!available||!m||query.length<2){setNote('');return}
    const abort=new AbortController()
    setNote('Searching…')
    const timer=setTimeout(async()=>{
      try {
        const matches=await marketRequest<Instrument[]>('search',{query,exchange:m.exchange,kind},abort.signal)
        if(abort.signal.aborted)return
        const eligible=matches.filter(i=>canUse(setup,i))
        setFound(eligible)
        setNote(eligible.length?'':'No matching instruments')
      } catch(e) { if(!abort.signal.aborted)setNote((e as Error).message) }
    },320)
    return ()=>{abort.abort();clearTimeout(timer)}
  },[query,kind,available,m,setup])
  const local=!m?cryptoPairs(setup.currency):bseChart?bseList.filter(s=>s.includes(query)).map(bseItem):!options&&available?[
    ...(m.exchange==='NSE'?Object.keys(stocks):['RELIANCE']).map(symbol=>stockItem(symbol,broker,m.exchange)),
    ...(m.exchange==='NSE'?[...Object.values(indexNames),'INDIA VIX']:['SENSEX','BANKEX']).map(symbol=>reference(symbol,broker,m.exchange)),
  ].filter(i=>i.symbol.includes(query)):[]
  const items:Instrument[]=Array.from(new Map([...local,...found].map(i=>[i.key,i])).values())
  return <Modal title="Market search" close={close}>
    {(available||bseChart) && <form className="input-shell instrument-search" onSubmit={e=>{
      e.preventDefault()
      const match=items.length===1?items[0]:items.find(i=>i.symbol===query)
      if(match)pick(match)
    }}>
      <Search size={16}/><input autoFocus autoComplete="off" aria-label="Search market symbols" maxLength={50} placeholder={bseChart?'Search BSE charts':options?'Symbol, strike, expiry or CE / PE':'Search by ticker or company'} value={input} onChange={e=>setInput(e.target.value)}/>
    </form>}
    <div className="instrument-list">
      {items.map(i=><button key={i.key} onClick={()=>pick(i)}><b>{i.symbol}</b><small>{kindName(i)}{i.lot&&options?' · Lot '+i.lot:''}</small></button>)}
      {bseChart && /^[A-Z0-9&.-]{2,24}$/.test(query)&&!bseList.includes(query)&&
        <button onClick={()=>pick(bseItem(query))}><b>{query}</b><small>Try BSE ticker ↗</small></button>}
    </div>
    {m && !items.length && available && <p role="status" className="note">{note||'Enter at least two characters to search '+m.exchange+'.'}</p>}
    {m&&!broker && <button className="broker-link" onClick={connect}><Radio size={14}/>Connect Upstox for live prices</button>}
  </Modal>
}

function Apply({item,q,setup,update,close}:{item:Instrument,q:Quote,setup:Setup,update:Update,close:()=>void}){
  const [scale,setScale]=useState(+setup.entry>0)
  const patch=pricePatch(setup,item,q,scale)
  const next={...setup,...patch}
  const {errors}=calculate(next)
  return <Modal title="Use market price" close={close}>
    <p className="trade-id">{item.symbol} · {q.source}</p>
    <p className="note">{freshness(q,Date.now())==='Last quote'?'Last available price':'Snapshot'} from {timeText(q)}. Later ticks won’t change your plan.</p>
    <div className="breakdown">
      {(['entry','stop','target'] as const).map(k=><div key={k}><span>{{entry:'Entry',stop:'Stop loss',target:'Take profit'}[k]}</span>
        <b>{+next[k]>0?money(next[k],setup.currency,true):'—'}</b></div>)}
      {patch.india&&<div><span>Units per lot</span><b>{patch.india.lotSize}</b></div>}
    </div>
    {+setup.entry>0 && <label className="rate-check"><input type="checkbox" checked={scale} onChange={e=>setScale(e.target.checked)}/>Keep stop and target distances in percent</label>}
    {errors.marginLot&&<p className="note">Enter the current broker margin per lot after applying. Any previous margin will be cleared.</p>}
    {(errors.stop||errors.target)&&<p className="note">Review {errors.stop?'the stop loss':'the target'} after applying.</p>}
    <div className="actions">
      <button className="button secondary" onClick={close}>Cancel</button>
      <button className="button primary" onClick={()=>update(patch)}>Apply to plan</button>
    </div>
  </Modal>
}

function Ticker({item,setup,style,setStyle,light,update,plan,broker,connect,expanded,close,timeframe,changeFrame}:{item:Instrument,broker:boolean,connect:()=>void}&MarketProps&ChartView){
  const {quote:q,error,history,minutes,chartState,retry,busy,now,checkedAt}=useQuote(item.key,timeframe)
  const [snapshot,capture]=useState<Quote>()
  const [months,period]=useState(1)
  const daily=useMemo(()=>timeframe==='D'&&q?withLatest(history,q).filter(b=>Date.parse(b.day)>=q.at-(months*31+1)*86400000):[],[history,q,months,timeframe])
  const bars=useMemo(()=>timeframe==='D'?daily:groupMinutes(minutes,timeframe),[minutes,daily,timeframe])
  const source=q?.source==='NSE'?'NSE · 1–3 min delay':q?.source==='Upstox'?(q.streaming?'Upstox stream':'Upstox · 5s checks'):
    q?.source==='Yahoo Finance'?setup.india?.exchange+' · Yahoo Finance'+(checkedAt?' · 1s checks':'')+' · May be delayed':q?.source||kindName(item)
  const change=q?.previous?(q.price/q.previous-1)*100:null
  const status=q&&freshness(q,now)
  const tradable=canUse(setup,item)
  const index=isIndex(item)
  return <>
    {!q&&setup.india&&!expanded&&<Timeframes {...{timeframe,changeFrame}}/>}
    {q?<div className="quote-head">
      <div><strong><AnimatedNumber value={index?format(q.price,2,2,true):money(q.price,setup.currency,true)}/></strong>
        {change!==null&&<span className={change>=0?'positive':'negative'}>{change>0?'+':''}{format(change,2,2)}%{q.source==='Coinbase'?' 24h':''}</span>}
      </div>
      <div className="asof"><span className={error?'negative':status==='Live'?'positive':'warning'}>{error?'Disconnected':status}</span>
        <time dateTime={new Date(q.at).toISOString()}>{timeText(q)}</time>
        <button aria-label="Refresh price" title="Refresh price" disabled={busy} onClick={retry}><RefreshCw size={13}/></button></div>
    </div>:<div className="feed-notice" role="status">{error||'Checking '+item.symbol+'…'}{error&&<button className="button secondary" onClick={retry}>Retry</button>}</div>}
    {(q||expanded)&&setup.india&&
      <IndiaChart {...{item,style,setStyle,light,bars,months,period,source,expanded,close,timeframe,changeFrame,retry,checkedAt}} notice={error||chartState}/>}
    {q&&!setup.india&&(bars.length>=2?<MarketChart bars={bars} style={style} currency={setup.currency}/>:<div className="feed-notice">{chartState}</div>)}
    <div className="quote-foot">
      {!setup.india&&<Period months={months} period={period}/>}
      <span>{source} · {timeframe==='D'?'Daily':frameName(timeframe)}</span>
      {setup.india&&<button className="broker-link" onClick={connect}><Radio size={14}/>{broker?'Manage feed':'Connect Upstox'}</button>}
      {tradable?<button className="use-price" disabled={!q||!!error||now-q.at>7*86400000||status==='Check time'} onClick={()=>capture(q)}>Use price<ArrowUpRight size={14}/></button>
        :<span className="reference-only">{marketKind(setup)==='stock'?index?'Index only':'Chart only':'Underlying only'}</span>}
    </div>
    {error&&q&&<p className="error">{error} Showing the last received price.</p>}
    {!tradable && setup.india && marketKind(setup)!=='stock'&&<p className="reference-note">Reference price only. {broker?'Select the exact contract above.':'Connect Upstox for contract prices.'}</p>}
    {snapshot&&<Apply item={item} setup={setup} q={snapshot} update={patch=>{update(patch);plan()}} close={()=>capture(undefined)}/>}
  </>
}

export function Market({setup,update,style,setStyle,light,plan,active,timeframe,changeFrame,showConnection=false}:MarketProps & {active:boolean,showConnection?:boolean}) {
  const [item,select]=useState<Instrument>()
  const [config,setConfig]=useState<BrokerConfig>({broker:false})
  const {broker}=config
  const [connection,showBroker]=useState(showConnection)
  const [search,showSearch]=useState(false)
  const [expanded,expand]=useState(false)
  const view={style,setStyle,light,expanded,close:()=>expand(false),timeframe,changeFrame}
  const [issue,message]=useState('')
  const [attempt,retry]=useState(0)
  const m=setup.india, kind=marketKind(setup)
  const exchange=m?.exchange,contract=m?.contract,currency=setup.currency
  const connect=()=>{showSearch(false);showBroker(true)}
  // If the user connected while checking an equity outside the quick list,
  // resolve the same symbol to its broker key before switching data sources.
  useEffect(()=>{
    if(!active||!broker||!item?.key.startsWith('NSE:'))return
    const abort=new AbortController()
    marketRequest<Instrument[]>('search',{query:item.symbol,exchange:'NSE',kind:'stock'},abort.signal)
      .then(matches=>{
        const exact=matches.find(i=>i.symbol===item.symbol&&i.key.startsWith('NSE_EQ|'))
        if(!abort.signal.aborted&&exact)select(exact)
      }).catch(()=>{/* Keep the clearly labelled delayed price if lookup is unavailable. */})
    return ()=>abort.abort()
  },[active,broker,item])
  function changed(next:BrokerConfig) {
    showBroker(false)
    setConfig(next)
    message('')
    if(item?.key.startsWith('BSE_CHART:')||(!next.broker&&exchange==='BSE')){
      select(undefined)
    }else if(item&&exchange&&isIndex(item)&&(next.broker||exchange==='NSE')){
      select(reference(item.symbol,next.broker,exchange))
    }else if(item&&exchange==='NSE'&&kind==='stock'&&!next.broker){
      select(stockItem(item.symbol,false,exchange))
    }else if(item&&exchange&&kind==='stock'&&next.broker){
      select(stocks[item.symbol]?stockItem(item.symbol,true,exchange):item)
    }else select(undefined)
    retry(n=>n+1)
  }
  useEffect(()=>{
    if(!active||item) return
    const abort=new AbortController()
    async function start(){
      message('')
      if(kind==='crypto'){
        select(cryptoPairs(currency)[0])
        return
      }
      const next=await marketRequest<BrokerConfig>('config',{},abort.signal)
      if(abort.signal.aborted)return
      setConfig(next)
      const broker=next.broker
      if(exchange==='BSE'&&!broker){
        select(bseItem(kind==='stock'?'RELIANCE':contract==='BANKEX'?'BANKEX':'SENSEX'))
      }else if(kind==='stock'){
        if(broker||exchange==='NSE') select(stockItem('RELIANCE',broker,exchange!))
      } else if(contract && contract!=='Custom' && (broker||exchange==='NSE')){
        select(reference(indexNames[contract]||contract.split(' ')[0],broker,exchange))
      }
    }
    start().catch(e=>{if(!abort.signal.aborted)message(e.message)})
    return ()=>abort.abort()
  },[exchange,kind,contract,currency,attempt,active,item])
  if(!active)return null
  return <section className="panel preview market-view" aria-label="Market data">
    <LiquidGlass/>
    <div className="row panel-heading">
      <button className="symbol-picker" aria-label="Choose market symbol" onClick={()=>showSearch(true)}>
        <Radio size={17}/><span>{item?.symbol||'Market search'}</span><ChevronDown size={15}/>
      </button>
      <div className="plot-controls">
        {m&&item&&<ExpandChart open={()=>expand(true)}/>}
        <button className="mode-switch" onClick={plan}><SlidersHorizontal size={14}/>Trade plan</button>
        <ChartStyles style={style} setStyle={setStyle}/>
      </div>
    </div>
    {item?.key.startsWith('BSE_CHART:')&&timeframe==='D'?<BseChart {...view} item={item} connect={connect} underlying={kind!=='stock'}/>:
      item ? <Ticker key={item.key+attempt+(timeframe==='D'?'daily':'minute')} {...view} item={item} setup={setup} update={update} plan={plan} broker={broker} connect={connect}/> :
      <div className="feed-notice">{issue?<>{issue}<button className="button secondary" onClick={()=>retry(n=>n+1)}>Retry</button></> :
        !m?'Select USD, EUR or GBP to check Coinbase prices.':broker||exchange==='NSE'&&kind==='stock'?
          <button className="button secondary" onClick={()=>showSearch(true)}>Choose instrument</button>:
            <>Live prices for this market require Upstox.<button className="button secondary" onClick={connect}>Connect Upstox</button></>}
        {broker&&<button className="broker-link" onClick={connect}>Manage feed</button>}</div>}
    {search&&<Finder setup={setup} broker={broker} connect={connect} close={()=>showSearch(false)} pick={i=>{select(i);showSearch(false)}}/>}
    {connection&&<Upstox config={config} changed={changed} close={()=>showBroker(false)}/>}
  </section>
}
