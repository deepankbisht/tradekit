import { LiquidGlass } from './LiquidGlass.tsx'
import { AnimatedNumber } from './AnimatedNumber.tsx'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Bookmark, Check, SlidersHorizontal, ChevronDown, CircleHelp, Copy, History, Moon, Sun, Trash2, TrendingDown, TrendingUp, ArrowRight, ChartCandlestick, CheckCircle2, CircleAlert, Globe } from 'lucide-react'
import { sample, currencies, summary, calculate, money, changeSide, quantity, type Setup, type Currency } from './calculator.ts'
import { Navigation, SearchDialog, scrollToSetup, type CommandItem } from './Navigation.tsx'
import { derivatives, indiaSample, segmentLabel, type Segment } from './india.ts'
import { TradeForm, Help, IndiaHelp, Modal, type Update } from './controls.tsx'
import { Summary, Breakdown, Metrics } from './Summary.tsx'
import { Chart, type ChartStyle } from './Chart.tsx'
import { Market } from './Market.tsx'
import { parseFrame,type Frame } from './tradingview.ts'
import { marketKind } from './quotes.ts'
import '@fontsource-variable/dm-sans/standard.css'
import './style.css'
import './glass.css'

type Library = 'saved' | 'history'
type Overlay = 'search' | 'help' | Library | 'chart' | 'save' | 'breakdown' | 'copy'
type Plan = { name: string, setup: Setup, created: number }
const keyPrefix = 'tradekit.v1.'
const onlineApp=location.protocol==='http:'||location.protocol==='https:'
const connectUpstox=onlineApp && new URLSearchParams(location.search).get('connect')==='upstox'
const tradingView=onlineApp && new URLSearchParams(location.search).get('chart')==='tradingview'
const linkedFrame=tradingView?new URLSearchParams(location.search).get('interval'):null
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(keyPrefix+key) || 'null') ?? fallback }
  catch { return fallback }
}
function store(key: string, value: unknown) {
  try { localStorage.setItem(keyPrefix+key, JSON.stringify(value)); return true }
  catch { return false }
}
function currencyCode() {
  const code = read('currency',sample.currency)
  return Object.hasOwn(currencies, code) ? code : 'USD'
}
function validPlan(plan: Plan) {
  try { return Object.hasOwn(currencies,plan.setup.currency) && !!calculate(plan.setup).result }
  catch { return false }
}
function plans(key: Library) {
  const items = read<Plan[]>(key, [])
  return Array.isArray(items) ? items.filter(validPlan) : []
}
function same(a: Setup,b: Setup) {
  return a.quoteSymbol===b.quoteSymbol && JSON.stringify(a.india) === JSON.stringify(b.india) &&
    (Object.keys(sample) as (keyof typeof sample)[]).every(k => a[k] === b[k] || Number(a[k]) === Number(b[k]))
}
function planTitle(s:Setup) {
  return (s.quoteSymbol || (s.india ? segmentLabel(s.india) : s.currency))+' · '+(s.side === 'long' ? 'Long' : 'Short')+' at '+money(s.entry,s.currency,true)
}

function CurrencyPicker({code, change}: {code: Currency, change: (c:Currency) => void}) {
  const [open,toggle] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function close(e: Event) { if (!box.current?.contains(e.target as Node)) toggle(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('focusin',close) }
  }, [])
  return <div className="currency" ref={box} onKeyDown={e => {
    if (e.key === 'Escape') { toggle(false); box.current?.querySelector('button')?.focus() }
  }}>
    <button className="currency-toggle" aria-label={'Currency '+code} aria-expanded={open} onClick={() => toggle(!open)}>
      <span className="flag">{currencies[code][2]}</span>{code}<ChevronDown size={15}/>
    </button>
    {open && <div className="currency-list">
      {(Object.keys(currencies) as Currency[]).map(k => <button key={k} onClick={() => { change(k); toggle(false) }}>
        <span className="flag">{currencies[k][2]}</span>{k}<span>{currencies[k][1]}</span>{k === code && <Check size={15}/>}
      </button>)}
      <p>Changes the currency label only. Prices aren’t converted.</p>
    </div>}
  </div>
}

function LibraryList({items,kind,replace,load,close}: {
  items: Plan[], kind: Library, replace: (plans: Plan[]) => void, load: (p:Plan) => void, close: () => void
}) {
  const [confirm,setConfirm] = useState<number|'all'|null>(null)
  if (!items.length) return <div className="empty-library">
    {kind === 'saved' ? <Bookmark/> : <History/>}
    <h3>{kind === 'saved' ? 'No saved setups yet' : 'No calculations yet'}</h3>
    <p>{kind === 'saved' ? 'Use “Save setup” to keep a plan in this browser.' : 'Your last 30 edited setups will appear here once the prices and risk are valid.'}</p>
    <button className="button primary" onClick={close}>Back to calculator</button>
  </div>
  return <>
    <div className="row library-top">
      <p className="note">{kind === 'history' ? 'Last 30 edits in this browser' : 'Stored in this browser'}</p>
      {kind === 'history' && <button className="text-button" onClick={() => setConfirm('all')}>Clear history</button>}
    </div>
    {confirm === 'all' && <div className="delete-box">Clear all history?
      <button onClick={() => setConfirm(null)}>Cancel</button>
      <button className="negative" onClick={() => replace([])}>Clear all</button>
    </div>}
    <div className="library">
      {items.map(p => {
        const s = p.setup
        return <div className="plan" key={p.created}>
          <button className="load-plan" onClick={() => load(p)} title="Load setup">
            {s.side === 'long' ? <TrendingUp className="positive"/> : <TrendingDown className="negative"/>}
            <span>
              <strong>{p.name}</strong>
              <small>{s.india ? segmentLabel(s.india) : s.currency+' · '+s.leverage+'x'} · {s.risk}% risk · {new Date(p.created).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</small>
              <small>Entry {money(s.entry,s.currency,true)} · Stop {money(s.stop,s.currency,true)}{s.target ? ' · Target '+money(s.target,s.currency,true) : ''}</small>
            </span>
            <ArrowRight size={17}/>
          </button>
          <button aria-label={'Delete '+p.name} className="icon-button" onClick={() => setConfirm(p.created)}><Trash2 size={16}/></button>
          {confirm === p.created && <div className="delete-box">Delete setup?
            <button onClick={() => setConfirm(null)}>Cancel</button>
            <button className="negative" onClick={() => { replace(items.filter(t => t !== p)); setConfirm(null) }}>Delete</button>
          </div>}
        </div>
      })}
    </div>
  </>
}

function Atmosphere({motion}:{motion:boolean}) {
  const layer=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const scene=layer.current!
    if (!motion) return
    let frame=0
    let active:HTMLElement|null=null
    function leave() {
      cancelAnimationFrame(frame)
      active?.removeAttribute('data-lit')
      active=null
    }
    function move(e:PointerEvent) {
      if (e.pointerType!=='mouse' || e.buttons) return leave()
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{
        const pane=(e.target as Element)?.closest<HTMLElement>('.panel,.metrics') ?? null
        const bounds=pane?.getBoundingClientRect()
        scene.style.setProperty('--pan',((.5-e.clientX/innerWidth)*32)+'px')
        scene.style.setProperty('--rise',((.5-e.clientY/innerHeight)*22)+'px')
        if (pane!==active) {
          active?.removeAttribute('data-lit')
          active=pane
        }
        const glass=pane?.querySelector<HTMLElement>(':scope > .liquid')
        if (!glass || !bounds || !pane) return
        const x=e.clientX-bounds.left, y=e.clientY-bounds.top
        glass.style.setProperty('--glint-x',x+'px')
        glass.style.setProperty('--glint-y',y+'px')
        glass.style.setProperty('--tip-x',((.5-y/bounds.height)*.74)+'deg')
        glass.style.setProperty('--tip-y',((x/bounds.width-.5)*.56)+'deg')
        pane.dataset.lit=''
      })
    }
    window.addEventListener('pointermove',move,{passive:true})
    document.documentElement.addEventListener('pointerleave',leave)
    window.addEventListener('blur',leave)
    window.addEventListener('scroll',leave,{passive:true})
    return ()=>{
      leave()
      window.removeEventListener('pointermove',move)
      document.documentElement.removeEventListener('pointerleave',leave)
      window.removeEventListener('blur',leave)
      window.removeEventListener('scroll',leave)
      scene.removeAttribute('style')
    }
  },[motion])
  return <div ref={layer} className="atmosphere" aria-hidden="true"><div className="reflections"><div className="chrome"/></div></div>
}

function App() {
  const [setup,setSetup] = useState<Setup>(() => !connectUpstox && !tradingView && read<string>('market','india') === 'global' ? {...sample,currency:currencyCode()} : indiaSample())
  const initialConnection=useRef(connectUpstox)
  useEffect(()=>{
    if(initialConnection.current||tradingView){
      initialConnection.current=false
      const url=new URL(location.href)
      url.searchParams.delete('connect')
      url.searchParams.delete('chart')
      url.searchParams.delete('interval')
      window.history.replaceState(null,'',url)
    }
  },[])
  const drafts = useRef<Partial<Record<Segment|'global',Setup>>>({})
  const lastSegment = useRef<Segment>('intraday')
  const [light,theme] = useState(() => read('light',false))
  const [motion,setMotion]=useState(()=>read('motion',true) && !matchMedia('(prefers-reduced-motion: reduce)').matches)
  useLayoutEffect(()=>{
    document.documentElement.dataset.motion=motion?'on':'off'
  },[motion])
  useEffect(()=>{
    const query=matchMedia('(prefers-reduced-motion: reduce)')
    const sync=()=>setMotion(!query.matches && read('motion',true))
    query.addEventListener('change',sync)
    return ()=>query.removeEventListener('change',sync)
  },[])
  const [chartStyle, setChartStyle] = useState<ChartStyle>(()=>tradingView?'candles':read<ChartStyle>('chartStyle','area'))
  const [timeframe,setFrame]=useState<Frame>(()=>parseFrame(linkedFrame??read('indiaFrame','D')))
  const changeFrame=(f:Frame)=>{setFrame(f);store('indiaFrame',f)}
  const [market,showMarket]=useState(onlineApp)
  const instrumentGroup=[setup.currency,setup.india?.exchange,marketKind(setup),setup.india?.contract].join(':')
  const chart = { style:chartStyle,setStyle:(style:ChartStyle)=>{setChartStyle(style);store('chartStyle',style)} }
  const [overlay,show] = useState<Overlay|null>(null)
  const [name,rename] = useState('')
  const [saved,setSaved] = useState(() => plans('saved'))
  const [history,setHistory] = useState(() => plans('history'))
  const [toast,notify] = useState('')
  const [issue,setIssue] = useState('')
  const pending = useRef<Setup | null>(null)
  const calc = calculate(setup)
  const ready = calc.result?.units.gt(0)
  const close = () => { show(null); setIssue('') }
  const update: Update = patch => {
    const next = {...setup, ...patch}
    if (!patch.quoteSymbol && (next.entry!==setup.entry||next.currency!==setup.currency||
      next.india?.exchange!==setup.india?.exchange||next.india?.contract!==setup.india?.contract)) delete next.quoteSymbol
    pending.current = next
    setSetup(next)
    if (!next.india && next.currency !== setup.currency) store('currency',next.currency)
  }
  function activate(next:Setup) {
    saveHistory()
    pending.current = null
    drafts.current[setup.india?.segment ?? 'global'] = setup
    if (next.india) lastSegment.current=next.india.segment
    else store('currency',next.currency)
    store('market',next.india ? 'india' : 'global')
    setSetup(next)
  }
  function switchMarket(toIndia:boolean) {
    if (!!setup.india === toIndia) return
    activate(toIndia ? drafts.current[lastSegment.current] ?? indiaSample()
      : drafts.current.global ?? {...sample,currency:currencyCode()})
  }
  function switchSegment(segment:Segment) {
    const m=setup.india!
    const draft=drafts.current[segment]
    const next=draft?.india?.exchange === m.exchange ? {...draft} : indiaSample(segment,m.exchange)
    if (!derivatives(m) && !derivatives(next.india!)) {
      const cash=segment==='delivery' ? changeSide(setup,'long') : setup
      Object.assign(next,{entry:cash.entry,stop:cash.stop,target:cash.target,side:cash.side,quoteSymbol:cash.quoteSymbol})
    } else if (derivatives(m) && derivatives(next.india!) && !draft) {
      next.india={...next.india!,contract:m.contract,lotSize:m.lotSize}
    }
    activate({...next,balance:setup.balance,risk:setup.risk})
  }
  function saveHistory() {
    const s = pending.current
    if (!s || !calculate(s).result?.units.gt(0)) return
    pending.current = null
    const next = [{name:planTitle(s), setup:s, created:Date.now()}, ...history.filter(p => !same(s,p.setup))].slice(0,30)
    store('history', next)
    setHistory(next)
  }
  useEffect(() => {
    const id = setTimeout(saveHistory, 1200)
    window.addEventListener('pagehide', saveHistory)
    return () => { clearTimeout(id); window.removeEventListener('pagehide',saveHistory) }
  }, [setup, history])
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
    store('light', light)
  }, [light])
  useEffect(() => {
    const id = setTimeout(() => notify(''), 2600)
    return () => clearTimeout(id)
  }, [toast])
  function replace(kind: Library, items: Plan[]) {
    if (kind === 'saved') setSaved(items)
    else setHistory(items)
    const ok = store(kind, items)
    if (!ok) setIssue('Storage unavailable. Changes last only in this tab.')
    return ok
  }
  function load(p:Plan) {
    activate(p.setup)
    showMarket(false)
    close()
    notify('Setup loaded')
  }
  async function copy() {
    if (!calc.result) return
    try {
      await navigator.clipboard.writeText(summary(setup,calc.result))
      notify('Results copied')
    } catch { show('copy') }
  }
  useEffect(()=>{
    const shortcut = (e:KeyboardEvent)=>{
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==='k' && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        show(v=>v==='search'?null:v??'search')
      }
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[])
  function open(v:'history'|'saved'|'search'|'help') {
    if (v==='history') saveHistory()
    show(v)
  }
  function commands():CommandItem[] {
    return [
      {name:'Trade setup',icon:SlidersHorizontal,run:()=>{close();requestAnimationFrame(scrollToSetup)}},
      {name:'Saved setups',icon:Bookmark,run:()=>open('saved')},
      {name:'History',icon:History,run:()=>open('history')},
      {name:'India',icon:Globe,detail:'NSE / BSE',run:()=>{close();switchMarket(true)}},
      {name:'Global',icon:Globe,detail:'Multi-currency',run:()=>{close();switchMarket(false)}},
      {name:light?'Dark mode':'Light mode',icon:light?Moon:Sun,run:()=>{theme(!light);close()}},
      {name:'How it works',icon:CircleHelp,run:()=>open('help')},
      ...saved.map(p=>({name:p.name,icon:Bookmark,detail:'Saved setup',run:()=>load(p)})),
    ]
  }
  return <>
    <main>
      <Atmosphere motion={motion}/>
      <div className="container">
      <Navigation setup={setup} calc={calc} count={saved.length} light={light} theme={()=>theme(!light)}
        motion={motion} setMotion={v=>{setMotion(v);store('motion',v)}} switchMarket={switchMarket} open={open}>
        <div className="actions">
          <button className="button secondary jump-setup" title="Edit trade" aria-label="Edit trade" onClick={scrollToSetup}><SlidersHorizontal/><span>Edit trade</span></button>
          <button className="button secondary" title="Copy results" aria-label="Copy results" disabled={!ready} onClick={copy}><Copy/><span>Copy results</span></button>
          <button className="button primary" aria-label="Save setup" disabled={!ready} onClick={() => {rename(planTitle(setup)); show('save')}}><Bookmark/><span>Save setup</span></button>
        </div>
      </Navigation>
      <Metrics s={setup} calc={calc}/>
      <div className="workspace">
        <TradeForm key={setup.india ? 'india':'global'} setup={setup} calc={calc} update={update} switchSegment={switchSegment}
          currencyPicker={<CurrencyPicker code={setup.currency} change={currency => { if (currency !== setup.currency) update({currency}) }}/>}
          reset={() => {
          saveHistory(); pending.current=null
          setSetup(setup.india ? indiaSample(setup.india.segment,setup.india.exchange) : {...sample,currency:setup.currency}); notify('Default setup restored')
        }}/>
        <div className="results">
          <Market {...chart} key={instrumentGroup} active={market} setup={setup} update={update} plan={()=>showMarket(false)} showConnection={initialConnection.current} light={light}
            timeframe={setup.india?timeframe:'D'} changeFrame={changeFrame}/>
          {!market && (calc.result ?
            <Chart {...chart} setup={setup} update={update} expand={() => show('chart')} market={onlineApp?()=>showMarket(true):undefined}/> :
            <div className="panel placeholder"><LiquidGlass/><ChartCandlestick/><h2>Trade preview</h2><p>Check the highlighted fields to see the updated setup.</p>
              {onlineApp&&<button className="button secondary" onClick={()=>showMarket(true)}>Market</button>}</div>)}
          <Summary s={setup} calc={calc} details={() => show('breakdown')}/>
        </div>
      </div>
      <footer><CircleAlert size={14}/>{setup.india ? 'Estimates include trading charges. Verify rates, margin and lot sizes with your broker.' : 'Estimates assume trades fill at the prices shown. Actual results may vary.'}</footer>
      </div>
    </main>
    {overlay === 'search' && <SearchDialog items={commands()} close={close}/>}
    {overlay === 'help' && <Modal title="How it works" close={close}>{setup.india ? <IndiaHelp/> : <Help/>}</Modal>}
    {overlay === 'breakdown' && <Modal title="Position breakdown" close={close}><Breakdown calc={calc} s={setup}/></Modal>}
    {overlay === 'chart' && <Modal title="Trade preview" wide close={close}>
      {calc.result && <>
        <Chart {...chart} setup={setup} update={update}/>
        <div className="chart-footer">
          <span>Size <b><AnimatedNumber value={quantity(setup,calc.result).amount}/> {quantity(setup,calc.result).label}</b></span>
          <span>At target <b className={calc.result.profit?.lt(0) ? 'negative' : 'positive'}><AnimatedNumber value={calc.result.profit ? money(calc.result.profit,setup.currency) : '—'}/></b></span>
          <span>At stop <b className="negative"><AnimatedNumber value={money(calc.result.loss.neg(),setup.currency)}/></b></span>
        </div>
      </>}
    </Modal>}
    {overlay === 'save' && <Modal title="Save setup" close={close}>
      <form onSubmit={e => {
        e.preventDefault()
        if (!name.trim()) return
        const ok = replace('saved',[{name:name.trim(),setup,created:Date.now()}, ...saved])
        close()
        notify(ok ? 'Setup saved' : 'Storage unavailable. Saved only in this tab.')
      }}>
        <label htmlFor="name" className="field-label">Setup name</label>
        <div className="input-shell"><input id="name" maxLength={64} value={name} onChange={e => rename(e.target.value)} autoFocus onFocus={e => e.target.select()} required/></div>
        <p className="note">Your inputs and currency will be saved in this browser.</p>
        <div className="actions"><button type="button" className="button secondary" onClick={close}>Cancel</button>
          <button className="button primary" disabled={!name.trim()}><Bookmark/>Save setup</button>
        </div>
      </form>
    </Modal>}
    {overlay === 'copy' && calc.result && <Modal title="Copy results" close={close}>
      <p className="note">Clipboard access is unavailable. Select the text below and copy it.</p>
      <textarea readOnly rows={10} value={summary(setup,calc.result)} onFocus={e => e.target.select()} autoFocus />
    </Modal>}
    {(overlay === 'saved' || overlay === 'history') && <Modal title={overlay === 'saved' ? 'Saved setups' : 'History'} close={close}>
      {issue && <p className="error">{issue}</p>}
      <LibraryList kind={overlay} items={overlay === 'saved' ? saved : history} replace={items => replace(overlay,items)} load={load} close={close}/>
    </Modal>}
    {toast && <div className="toast" role="status"><CheckCircle2 size={18}/>{toast}</div>}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
