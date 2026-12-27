import { memo, useLayoutEffect, useRef } from 'react'

// Used only to pick the direction of the roll, never for trade calculations.
function magnitude(text:string) {
  const amount=text.slice(text.lastIndexOf(':')+1)
  return Number(amount.replace('−','-').replace(/[^0-9.e-]/g,''))
}

export const AnimatedNumber = memo(function AnimatedNumber({value}:{value:string}) {
  const ref=useRef<HTMLSpanElement>(null)
  const previous=useRef(value)
  const lastChange=useRef(-Infinity)

  useLayoutEffect(()=>{
    const element=ref.current!
    const before=previous.current
    if (before===value) return
    previous.current=value
    const now=performance.now()
    const rapid=now-lastChange.current<95
    lastChange.current=now
    if (rapid || document.documentElement.dataset.motion!=='on' || !element.getClientRects().length) return

    // A changed grouping, currency or precision moves the whole figure together.
    if (before.replace(/\d/g,'#')!==value.replace(/\d/g,'#') ||
        element.firstElementChild!.getClientRects().length>1) {
      element.dataset.roll='replace'
      return
    }
    const direction=magnitude(value)<magnitude(before)?'down':'up'
    const layer=element.lastElementChild!
    let stagger=0
    const slots=Array.from(value,(char,index)=>{
      const digit=document.createElement('i')
      digit.dataset.current=char
      if (char!==before[index]) {
        digit.dataset.previous=before[index]
        digit.style.setProperty('--delay',Math.min(stagger++,4)*12+'ms')
        digit.dataset.roll=direction
      }
      return digit
    })
    layer.replaceChildren(...slots)
    // The keyed wrapper discards a running transition on the very next update.
    const timer=window.setTimeout(()=>layer.replaceChildren(),440)
    return ()=>window.clearTimeout(timer)
  },[value])

  // The overlay contains no text nodes. Reading and copying always give the
  // complete, current figure, including during a transition.
  return <span ref={ref} className="figure" key={value}><i>{value}</i><i aria-hidden="true" className="roll-layer"/></span>
})
