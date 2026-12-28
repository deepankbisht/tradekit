import {useRef,useState} from 'react'
import {ArrowUpRight,LockKeyhole,Radio} from 'lucide-react'
import {Modal} from './controls.tsx'
import {changeConnection,type BrokerConfig} from './useQuote.ts'

export function Upstox({config,close,changed}:{
  config:BrokerConfig,close:()=>void,changed:(next:BrokerConfig)=>void
}){
  const input=useRef<HTMLInputElement>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function submit(disconnect:boolean){
    setBusy(true)
    setError('')
    try {
      const next=await changeConnection(disconnect?'disconnect':'connect',input.current?.value.trim()||'')
      changed(next)
    } catch(e) {
      setError((e as Error).message)
    } finally {
      if(input.current)input.current.value=''
      setBusy(false)
    }
  }
  return <Modal title={config.broker?'Upstox connection':'Connect Upstox'} close={()=>{if(!busy)close()}}>
    <div className="upstox-box">
      <div className="feed-format"><Radio size={16}/>NSE &amp; BSE <span>·</span> Equities, indices and F&amp;O</div>
      {config.session?<p className="note">TradeKit verified market data access for this session. Disconnect to remove the token from this local server. Your trade plan stays unchanged.</p>:<>
        {config.broker&&<p className="note">A server token is configured. You can override it for this session.</p>}
        <p className="note">Open <a target="_blank" rel="noreferrer" href="https://account.upstox.com/developer/apps">Upstox Developer Apps <ArrowUpRight size={13}/></a> and choose <strong>Analytics</strong>. Copy your read-only token, or generate one if you don’t have one.</p>
        <form id="broker-form" autoComplete="off" onSubmit={e=>{e.preventDefault();if(!busy)void submit(false)}}>
          <label className="field-label" htmlFor="analytics-token">Analytics Token</label>
          <div className="input-shell">
            <LockKeyhole size={15}/>
            <input ref={input} id="analytics-token" type="password" required autoComplete="off" maxLength={8192}
              placeholder="Paste token here" disabled={busy} spellCheck={false}/>
          </div>
        </form>
        <p className="provider-note">Kept in local server memory for up to 8 hours. TradeKit only reads market data and cannot place orders.</p>
      </>}
      {error&&<p className="note negative" role="alert">{error}</p>}
      <div className="actions">
          <button className="button secondary" disabled={busy} onClick={close}>{config.session?'Done':'Cancel'}</button>
        {config.session?<button className="button primary" disabled={busy} onClick={()=>void submit(true)}>Disconnect</button>:
          <button form="broker-form" className="button primary" disabled={busy}>{busy?'Verifying…':'Connect'}</button>}
      </div>
    </div>
  </Modal>
}
