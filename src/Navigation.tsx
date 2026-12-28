import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bookmark, CircleHelp, Command, Globe, History, Moon, PanelLeft, Pause, Play, Search, Sun, Wallet, X, type LucideIcon } from 'lucide-react'
import { IndiaFlag, Logomark } from './Artwork.tsx'
import { format, money, type Calculation, type Setup } from './calculator.ts'
import { Modal } from './controls.tsx'

export function scrollToSetup() {
  document.getElementById('setup-title')?.closest('section')?.scrollIntoView({behavior:document.documentElement.dataset.motion==='off' ? 'instant' : 'smooth'})
}

type NavigationProps = {
  calc: Calculation
  setup: Setup
  count: number
  light: boolean
  theme: () => void
  motion: boolean
  setMotion: (v:boolean)=>void
  switchMarket: (india:boolean) => void
  open: (v:'history'|'saved'|'help'|'search') => void
  children: ReactNode
}

function Brand() {
  return <div className="brand"><Logomark/><span>TradeKit</span></div>
}

export function Navigation({setup,calc,count,light,theme,motion,setMotion,switchMarket,open,children}: NavigationProps) {
  const [expanded,expand]=useState(false)
  const themeName = light ? 'Use dark theme' : 'Use light theme'
  const motionName = motion ? 'Pause animations' : 'Enable animations'
  const sidebar=useRef<HTMLElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  function dismiss() {
    expand(false)
    trigger.current?.focus({preventScroll:true})
  }
  useEffect(()=>{
    if (!expanded) return
    sidebar.current?.querySelector('button')?.focus({preventScroll:true})
    function escape(e:KeyboardEvent) {
      if (e.key==='Escape') dismiss()
    }
    function leave(e:FocusEvent) {
      if (!sidebar.current?.contains(e.target as Node) && e.target!==trigger.current) expand(false)
    }
    document.addEventListener('keydown',escape)
    document.addEventListener('focusin',leave)
    return ()=>{
      document.removeEventListener('keydown',escape)
      document.removeEventListener('focusin',leave)
    }
  },[expanded])
  const {budget,result:r} = calc
  const used = r && budget ? r.loss.mul(100).div(budget) : null
  return <>
    <header className="page-heading">
      <div className="head-controls">
        <button className="menu-trigger icon-button" ref={trigger} title="Menu" aria-label="Expand sidebar" aria-controls="tools" aria-expanded={expanded} onClick={()=>expand(!expanded)}><PanelLeft size={17}/></button>
        <div className="markets" role="group" aria-label="Market">
          <button aria-pressed={!!setup.india} aria-label="India" title="India" onClick={()=>switchMarket(true)}><IndiaFlag/><span>India</span></button>
          <button aria-pressed={!setup.india} aria-label="Global" title="Global" onClick={()=>switchMarket(false)}><Globe size={15}/><span>Global</span></button>
        </div>
      </div>
      <Brand/>
      {children}
      <h1>Trade calculator</h1>
    </header>
    {expanded && <div className="drawer-scrim" aria-hidden="true" onClick={dismiss}/>}
    <aside ref={sidebar} id="tools" className={'sidebar '+(expanded?'expanded':'dock')} aria-label="Workspace">
      {expanded && <div className="brand-row"><Brand/><button className="icon-button" aria-label="Collapse sidebar" onClick={dismiss}><X size={17}/></button></div>}
      <nav aria-label="Main navigation" onClick={e=>{if(expanded && (e.target as Element).closest('button')) dismiss()}}>
        <button aria-label="Search" title="Search" aria-keyshortcuts="Control+k Meta+k" onClick={()=>open('search')}><Search/><span>Search</span><kbd><Command size={12}/>K</kbd></button>
        <button aria-label="Saved setups" title="Saved setups" onClick={()=>open('saved')}><Bookmark/><span>Saved setups</span>{count>0 && <small>{count}</small>}</button>
        <button aria-label="History" title="History" onClick={()=>open('history')}><History/><span>History</span></button>
        <button aria-label="How it works" title="How it works" onClick={()=>open('help')}><CircleHelp/><span>How it works</span></button>
      </nav>
      {expanded && <div className="budget-widget">
        <div><Wallet size={16}/>Risk budget</div>
        <strong>{budget ? money(budget,setup.currency) : '—'}</strong>
        <div className="budget-meter" aria-hidden="true"><i style={{width:(used?Math.min(100,+used):0)+'%'}}/></div>
        <small>{used ? format(used,0,1)+'% used at stop' : 'Check risk settings'}</small>
      </div>}
      <div className="utilities">
        <button aria-label={themeName} title={themeName} onClick={theme}>{light ? <Moon/> : <Sun/>}<span>{light?'Dark mode':'Light mode'}</span></button>
        <button aria-label={motionName} title={motionName} onClick={()=>setMotion(!motion)}>{motion ? <Pause/> : <Play/>}<span>{motionName}</span></button>
      </div>
    </aside>
  </>
}
export type CommandItem = {name:string, detail?:string, icon:LucideIcon, run:()=>void}
export function SearchDialog({items,close}:{items:CommandItem[],close:()=>void}) {
  const [query,setQuery] = useState('')
  const [index,setIndex] = useState(0)
  const list=useRef<HTMLDivElement>(null)
  const matches = items.filter(i=>(i.name+' '+(i.detail??'')).toLowerCase().includes(query.toLowerCase().trim()))
  useEffect(()=>{list.current?.children[index]?.scrollIntoView({block:'nearest'})},[index,query])
  return <Modal title="Search" close={close}>
    <div className="input-shell search-field"><Search size={17}/><input autoFocus placeholder="Search actions and saved setups" aria-label="Search actions and saved setups" autoComplete="off" value={query}
      onChange={e=>{setQuery(e.target.value);setIndex(0)}} onKeyDown={e=>{
        if (!matches.length) return
        if (e.key==='Enter') {e.preventDefault(); matches[index]?.run()}
        if (e.key==='ArrowDown'||e.key==='ArrowUp') {
          e.preventDefault()
          setIndex((index + (e.key==='ArrowDown'?1:-1)+matches.length)%matches.length)
        }
      }}/></div>
    <div className="search-results" ref={list}>
      {matches.map(({icon:Icon, name,detail,run},i)=><button key={i} onClick={run} className={index===i?'chosen':''} onFocus={()=>setIndex(i)}>
        <Icon size={17}/><span>{name}</span><small>{detail}</small>
      </button>)}
      {!matches.length&&<p className="note">No matching actions or saved setups.</p>}
    </div>
  </Modal>
}
