import { LiquidGlass } from './LiquidGlass.tsx'
import { AnimatedNumber } from './AnimatedNumber.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, CircleHelp, Info, RotateCcw, Settings2, SlidersHorizontal, TrendingDown, TrendingUp, X } from 'lucide-react'
import { currencies, changeSide, format, money, type Setup, type Calculation, type Field } from './calculator.ts'
import { brokeragePlans, contracts, defaultContract, derivatives, exchangeRate, manualMargin, segments, type Segment, type Exchange, type India, type IndiaField } from './india.ts'

export type Update = (patch: Partial<Setup>) => void
export function Hint({ children }: { children: string }) {
  const [open, show] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState({left: 0, top: 0})
  function display() {
    const b = ref.current!.getBoundingClientRect()
    setPos({left: Math.max(12, Math.min(innerWidth - 246, b.left - 110)), top: b.top < 116 ? b.bottom + 8 : b.top - 8})
    show(true)
  }
  useEffect(() => {
    if (!open) return
    const hide = () => show(false)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide) }
  }, [open])
  return <button type="button" ref={ref} className="hint" onMouseEnter={display} onMouseLeave={() => show(false)}
    onFocus={display} onBlur={() => show(false)} onClick={display} onKeyDown={e => e.key === 'Escape' && show(false)}
    aria-label={children}>
    <Info size={14} />
    {open && <span role="tooltip" style={{ ...pos, transform: pos.top <= 145 && ref.current!.getBoundingClientRect().top < 116 ? '' : 'translateY(-100%)' }}>{children}</span>}
  </button>
}

export function Modal({title, children, close, wide = false}: {
  title: string, children: ReactNode, close: () => void, wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { el.close(); document.body.style.overflow = prev }
  }, [])
  return <dialog ref={dialog} className={wide ? 'wide' : ''} onCancel={close} aria-labelledby="modal-heading"
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="modal-inner">
      <header className="row"><h2 id="modal-heading">{title}</h2>
        <button aria-label="Close" className="icon-button" onClick={close}><X size={20}/></button>
      </header>
      {children}
    </div>
  </dialog>
}

type FormProps = {setup: Setup, update: Update, calc: Calculation, reset: () => void, switchSegment:(segment:Segment)=>void, currencyPicker:ReactNode}
type Inputs = Pick<FormProps,'setup'|'update'|'calc'>

function Amount({ field, label, setup, update, calc, note, extra, suffix, placeholder, dot }: Inputs & {
  field: Field, label: string, note?: string, extra?: ReactNode, suffix?: ReactNode, placeholder?: string, dot?: string
}) {
  const [focused, focus] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (focused) input.current?.select()
  }, [focused])
  const local = setup.india && field in setup.india ? setup.india : null
  const raw = local ? local[field as IndiaField] : setup[field as Exclude<Field,IndiaField>]
  const cash = !['fee', 'risk', 'leverage','lotSize','brokerRate'].includes(field)
  const err = calc.errors[field]
  const value = focused || err || !raw ? raw : format(raw, cash && setup.currency !== 'JPY' ? 2 : 0,8,setup.currency==='INR')
  const id = 'field-' + field
  return <div className={'amount ' + field}>
    <div className="field-label">
      <label htmlFor={id}>{dot && <i className={'dot ' + dot} />}{label}</label>
      {note && <Hint>{note}</Hint>}
      {extra}
    </div>
    <div className={'input-shell' + (err ? ' invalid' : '')}
      onClick={e => {if (!(e.target as HTMLElement).closest('button')) e.currentTarget.querySelector('input')?.focus()}}>
      {cash && <span className="symbol">{currencies[setup.currency][0]}</span>}
      <input ref={input} id={id} inputMode="decimal" autoComplete="off" spellCheck={false} value={value}
        style={field === 'leverage' ? {width: Math.min(9,Math.max(1,value.length)) + 'ch'} : undefined}
        placeholder={placeholder || '0'} aria-invalid={!!err} aria-describedby={err ? id+'-error' : undefined}
        onMouseDown={e => {
          if (!focused && e.button === 0) {
            e.preventDefault()
            e.currentTarget.focus()
          }
        }}
        onFocus={() => focus(true)}
        onBlur={() => {
          focus(false)
          if (field === 'fee' && !raw) update({fee:'0'})
        }}
        onChange={event => {
          const next = event.target.value.trim().replace(/[$€£₹¥\s]/g, '').replace(/^(?:C|A|Fr)/, '')
          if (next.includes(',') && !/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(next)
            && !/^-?\d{1,2}(,\d{2})+,\d{3}(\.\d*)?$/.test(next)) return
          const clean = next.replace(/,/g, '')
          if (/^-?\d{0,12}(\.\d{0,8})?$/.test(clean))
            update(local ? {india:{...local,...(field==='lotSize' ? {marginLot:''} : {}),[field]:clean}} : {[field]:clean})
        }} />
      {typeof suffix === 'string' ? <span className="suffix">{suffix}</span> : suffix}
    </div>
    {err && <p className="error" role="alert" id={id+'-error'}>{err}</p>}
  </div>
}

const globalTicks = [1, 5, 10, 25, 50, 100]
function rangePosition(value: number) {
  const ticks = globalTicks
  const v = Math.max(1, Math.min(100, value || 1))
  const i = ticks.findIndex(t => t >= v)
  return i === 0 ? 0 : (i - 1 + (v - ticks[i-1]) / (ticks[i] - ticks[i-1])) * 20
}
function leverageAt(position: number) {
  const ticks = globalTicks
  const i = Math.min(4, Math.floor(position / 20))
  return Math.round(ticks[i] + (position / 20 - i) * (ticks[i+1] - ticks[i]))
}

export function TradeForm({setup, update, calc, reset, switchSegment, currencyPicker}: FormProps) {
  const props = {setup, update, calc}
  const m = setup.india
  const patchIndia = (p:Partial<India>) => update({india:{...m!,...p}})
  const ticks = m ? [1,2,3,4,5] : globalTicks
  const spacing = 100/(ticks.length-1)
  const position = m ? Math.min(100,Math.max(0,((+setup.leverage || 1)-1)*25)) : rangePosition(+setup.leverage)
  const [settingsOpen, expand] = useState(false)
  useEffect(()=>expand(false),[m?.segment])
  const advanced = settingsOpen || !!(calc.errors.brokerRate || calc.errors.brokerFee || calc.errors.dp || calc.errors.fee)
  return <section aria-labelledby="setup-title" className={'panel setup'+(m ? ' india-setup' : '')}>
    <LiquidGlass/>
    <div className="row panel-heading">
      <h2 id="setup-title"><SlidersHorizontal/>Trade setup</h2>
      <button className="text-button" onClick={() => { reset(); expand(false) }}><RotateCcw size={15}/>Reset</button>
    </div>
    {m && <div className="segments" role="group" aria-label="Market segment">
      {(Object.keys(segments) as Segment[]).map(seg => <button key={seg} aria-pressed={seg === m.segment}
        onClick={() => {if (seg !== m.segment) {expand(false); switchSegment(seg)}}}>{segments[seg]}</button>)}
    </div>}
    <div className="fields" key={m?.segment}>
      <div className="direction-row">
      {m && <div className="input-shell select exchange-select">
        <select aria-label="Exchange" value={m.exchange} onChange={e => {
          const exchange=e.target.value as Exchange
          patchIndia({exchange,...defaultContract(exchange,m.revisedBse)})
        }}><option>NSE</option><option>BSE</option></select><ChevronDown size={16}/>
      </div>}
      {m?.segment === 'delivery' ? <div className="delivery-buy"><TrendingUp size={17}/>Buy for delivery</div> :
      <div className="side-switch" role="group" aria-label="Trade direction">
        {(['long','short'] as const).map(side => <button key={side} className={side}
          aria-pressed={setup.side === side} onClick={() => update(changeSide(setup, side))}>
          {side === 'long' ? <><TrendingUp/>Long</> : <><TrendingDown/>Short</>}
        </button>)}
      </div>}
      </div>
      {m && derivatives(m) && <div className="split contract">
        <div>
          <label className="field-label" htmlFor="contract">Contract</label>
          <div className="input-shell select">
            <select id="contract" value={m.contract} onChange={e => {
              const contract=e.target.value, lot=(contracts[m.exchange] as Record<string,number>)[contract]
              patchIndia({contract,lotSize:lot ? String(lot) : '',marginLot:''})
            }}>
              {Object.keys(contracts[m.exchange]).map(c => <option key={c}>{c}</option>)}
            </select><ChevronDown size={16}/>
          </div>
        </div>
        <Amount {...props} field="lotSize" label="Lot size" note="Units per lot. Check this against your expiry in the broker’s contract list. Edit the preset if needed."/>
      </div>}
      <Amount {...props} field="balance" label="Account balance" suffix={m ? 'INR' : currencyPicker}/>
      <div className="risk-line">
        <Amount {...props} field="risk" label="Risk per trade" suffix="%"
          note="The share of your balance you plan to risk if the stop is filled. The amount includes estimated trading fees."
          extra={calc.budget && <span className="risk-budget"><AnimatedNumber value={money(calc.budget,setup.currency)}/></span>} />
        <div className="presets" role="group" aria-label="Risk presets">
          {[0.5, 1, 2, 5].map(n => <button key={n} aria-pressed={+setup.risk === n}
            onClick={() => update({risk:String(n)})}>{n}%</button>)}
        </div>
      </div>
      <Amount {...props} field="entry" label={m?.segment==='options' ? 'Entry premium' : 'Entry price'}
        note={m?.segment==='options' ? 'Enter the option premium per unit for entry, stop and target. Use the same prices for calls or puts.' : undefined}/>
      <div className="split">
        <Amount {...props} field="stop" label="Stop loss" dot="negative"/>
        <Amount {...props} field="target" label="Take profit" placeholder="Optional" dot="positive"/>
      </div>
      {m && manualMargin(m,setup.side) && <Amount {...props} field="marginLot" label="Broker margin per lot" placeholder="Enter margin from broker"
        note="Use the current total margin quoted by your broker for one lot of this contract. Exclude trading charges."/>}
      {(!m || m.segment === 'intraday') && <div className="leverage-block">
        <Amount {...props} field="leverage" label="Leverage" suffix="x"
          note={m ? 'Use the multiple available for this stock. The intraday limit can be lower than 5× depending on the stock and broker.' : 'A higher multiple lowers the required margin. It only increases position size if available margin is the limiting factor.'}/>
        <div className="slider">
          <div className="track">
            <div className="track-fill" style={{width:position+'%'}} />
            {ticks.map((v,i) => <i key={v} className={position >= i*spacing ? 'active' : ''} style={{left:i*spacing+'%'}}/>)}
          </div>
          <input type="range" min={0} max={100} step="0.1" value={position} aria-label="Leverage slider"
            aria-valuetext={setup.leverage + ' times'} onChange={e => update({leverage:String(m ? Math.round(+e.target.value/25)+1 : leverageAt(+e.target.value))})}
            onKeyDown={e => {
              if (!['ArrowRight','ArrowUp','ArrowDown','ArrowLeft'].includes(e.key)) return
              e.preventDefault()
              const step = ['ArrowRight','ArrowUp'].includes(e.key) ? 1 : -1
              update({leverage:String(Math.max(1, Math.min(m ? 5 : 100, Math.round(+setup.leverage)+step)))})
            }} />
        </div>
        <div className="slider-labels">
          {ticks.map((v,i) => <button key={v} className={v===+setup.leverage?'current':''} style={{left:i*spacing+'%'}} onClick={() => update({leverage:String(v)})}>{v}x</button>)}
        </div>
      </div>}
    </div>
    <div className="advanced">
      <button className="row" aria-expanded={advanced} onClick={() => expand(!advanced)}>
        <Settings2 size={17}/>
        {m ? 'Brokerage & charges' : 'Advanced settings'}
        {m ? <span className="broker-caption">{brokerCaption(m)}</span> : (+setup.fee > 0 || setup.precision !== 4) && <i className="dot accent"/>}
        <ChevronDown size={18}/>
      </button>
      {advanced && (m ? <BrokerSettings {...props} m={m} change={patchIndia}/> : <div className="advanced-fields">
        <div className="split">
          <Amount {...props} field="fee" label="Fee per side" suffix="%" note="Percentage charged on the value of each fill, at entry and again at the exit price."/>
          <div>
            <label className="field-label" htmlFor="precision">Unit increment</label>
            <div className="input-shell select">
              <select id="precision" value={setup.precision} onChange={e => update({precision:+e.target.value})}>
                {[0,1,2,3,4,5,6,7,8].map(n => <option key={n} value={n}>{n ? (10**-n).toFixed(n) : '1 (whole)'}</option>)}
              </select><ChevronDown size={16}/>
            </div>
          </div>
        </div>
        <p>Sizes round down to this increment. Choose 1 for whole shares.</p>
      </div>)}
    </div>
  </section>
}

export function Help() {
  return <div className="help">
    <p>Use TradeKit for shares or other assets priced per unit in a single currency. Enter prices manually or use a market quote in the web app.</p>
    <h3>1. Set your risk</h3>
    <p>Enter your balance and the percentage you’re willing to lose at the stop. For example, 1% of $10,000 gives you a $100 risk budget.</p>
    <h3>2. Choose your prices</h3>
    <p>For a long trade, place the stop below entry and the target above it. For a short trade, reverse them. Switching direction mirrors the distances. Leave the target blank for sizing alone.</p>
    <h3>3. Check the position</h3>
    <p>Size equals the risk budget divided by the loss per unit at the stop, including fees. We cap it at what your balance can cover in initial margin and opening fees, then round down to your unit increment.</p>
    <p>Margin equals entry value divided by leverage. The risk/reward ratio compares the loss at the stop with the net gain at the target. Percentages in the summary are relative to your balance.</p>
    <h3>Assumptions and privacy</h3>
    <p>These estimates assume exact fills. Gaps, slippage, funding, borrowing costs, taxes and liquidation can change actual results. Options and inverse contracts require different calculations.</p>
    <p>Saved setups and the last 30 edited plans stay in this browser. The trade preview uses sample prices. In the web app, choose Market to check a quote and Use price to preview a new entry. TradeKit never places orders.</p>
    <div className="references"><CircleHelp size={15}/> Formula references
      <a href="https://www.cmegroup.com/education/courses/trade-and-risk-management/proper-position-size" target="_blank" rel="noreferrer">CME Group</a>
      <a href="https://www.bybit.com/en/help-center/article/Profit-Loss-Calculations-USDC-Contract" target="_blank" rel="noreferrer">Bybit</a>
    </div>
  </div>
}

function brokerCaption(m:India) {
  switch (m.brokerage) {
    case 'free': return '₹0 brokerage'
    case 'flat': return '₹'+m.brokerFee+' / order'
    case 'capped': return 'Up to ₹'+m.brokerFee
    case 'percent': return m.brokerRate+'% / order'
  }
}

function BrokerSettings({m,change,...props}: Inputs & {m:India, change:(patch:Partial<India>)=>void}) {
  return <div className="advanced-fields broker-settings">
    <label htmlFor="brokerage" className="field-label">Brokerage per executed order</label>
    <div className="input-shell select">
      <select id="brokerage" value={m.brokerage} onChange={e => change({brokerage:e.target.value as India['brokerage']})}>
        {Object.entries(brokeragePlans).map(([key,val]) => <option key={key} value={key}>{val}</option>)}
      </select><ChevronDown size={16}/>
    </div>
    <div className="split">
      {['percent','capped'].includes(m.brokerage) && <Amount {...props} field="brokerRate" label="Brokerage rate" suffix="%"/>}
      {['flat','capped'].includes(m.brokerage) && <Amount {...props} field="brokerFee" label={m.brokerage==='flat' ? 'Flat fee' : 'Cap per order'}/>}
      {m.segment === 'delivery' && <Amount {...props} field="dp" label="DP charge" note="One charge on sale of shares from your demat account. Enter the amount including GST."/>}
    </div>
    {m.exchange==='BSE' && <label className="rate-check"><input type="checkbox" checked={m.revisedBse}
      onChange={e => change({revisedBse:e.target.checked})}/>Use BSE rates from 1 Jan 2027</label>}
    <p>{m.exchange} fee of {exchangeRate(m)}% on both sides. {m.exchange === 'BSE' && !derivatives(m) && 'Assumes standard group A/B rates. '}{m.exchange==='BSE' && m.segment==='options' && m.contract==='Custom' && 'Assumes standard stock options. '}STT, GST, stamp duty and SEBI fees are included in the results.</p>
    <p>Defaults follow <a href="https://zerodha.com/charges/" target="_blank" rel="noreferrer">Zerodha’s retail pricing</a>. Adjust them to match your broker.</p>
  </div>
}

export function IndiaHelp() {
  return <div className="help">
    <p>Use India for single trades on NSE or BSE. Switch to Global for the original calculator and other currencies. Amounts are entered manually and won’t be converted.</p>
    <h3>Equity intraday and delivery</h3>
    <p>Intraday covers a buy and sell on the same day in either order. Enter the leverage your broker allows for the stock. Delivery uses fully funded purchases and includes one DP charge at sale.</p>
    <h3>Futures and options</h3>
    <p>Check the contract’s lot size for your expiry. Use futures prices for futures and premium per unit for options. Long options use the full premium. Futures and short options use your broker’s margin per lot, which can change during the day.</p>
    <p>Only single positions closed before expiry are modelled. Exercise, assignment, physical settlement, spreads, extra margin near expiry and daily mark-to-market cash flows are excluded.</p>
    <h3>Size and charges</h3>
    <p>For a ₹1,00,000 balance, a 1% budget allows ₹1,000 of estimated loss including charges. TradeKit finds the largest whole number of shares or lots within that budget and your available funds. Ratios and P&amp;L include estimated charges. Chart percentages show price changes.</p>
    <p>Brokerage defaults use Zerodha’s resident retail schedule. Edit them under Brokerage &amp; charges. Estimates assume one order each way, with standard BSE cash rates. STT and stamp duty round to rupees. For intraday equity we estimate STT using the average of both prices. Broker rounding and daily aggregation may differ.</p>
    <h3>Assumptions and privacy</h3>
    <p>Rates and presets were checked on 27 Dec 2026. Verify lot size, margin and permitted price increments with your broker. Gaps and slippage can increase losses. Income tax is excluded. Saved setups and the last 30 edits stay in this browser.</p>
    <p>In the web app, Market shows the source and time of each quote. Public NSE prices are delayed. Check the timestamp before choosing Use price. The trade preview uses sample prices. TradeKit never places orders.</p>
    <div className="references">
      <CircleHelp size={15}/> Sources
      <a href="https://www.nseindia.com/static/invest/first-time-investor-sebi-turnover-fees-stt-other-levies" target="_blank" rel="noreferrer">NSE levies</a>
      <a href="https://www.nseindia.com/products-services/equity-derivatives-contract-information" target="_blank" rel="noreferrer">Lot sizes</a>
      <a href="https://zerodha.com/charges/" target="_blank" rel="noreferrer">Brokerage</a>
      <a href="https://support.zerodha.com/category/account-opening/resident-individual/ri-charges/articles/exchange-transaction-charges" target="_blank" rel="noreferrer">Exchange fees</a>
    </div>
  </div>
}
