import { memo, useId, useLayoutEffect, useRef } from 'react'

// Red and green encode where to sample the backdrop. The centre is neutral,
// while the outer lip samples farther inward along the rounded edge normal.
function refractionMap(width:number, height:number, radius:number) {
  const canvas = document.createElement('canvas')
  const w = canvas.width = Math.ceil(width/2)
  const h = canvas.height = Math.ceil(height/2)
  const context = canvas.getContext('2d')
  if (!context) return
  const pixels = context.createImageData(w,h)
  const bytes = pixels.data
  const lip = Math.min(16, radius*.54)
  for (let j=0;j<h;j++) {
    const y = (j+.5)*height/h
    const dy = y-Math.max(radius, Math.min(height-radius,y))
    for (let i=0;i<w;i++) {
      const x = (i+.5)*width/w
      const dx = x-Math.max(radius, Math.min(width-radius,x))
      const length = Math.sqrt(dx*dx+dy*dy)
      const depth = Math.max(0,radius-length)
      const bend = depth<lip ? 126*(1-depth/lip)**2/length : 0
      const at = 4*(j*w+i)
      bytes[at]=128-dx*bend
      bytes[at+1]=128-dy*bend
      bytes[at+3]=255
    }
  }
  context.putImageData(pixels,0,0)
  return canvas.toDataURL()
}

export const LiquidGlass = memo(function LiquidGlass() {
  const surface = useRef<HTMLDivElement>(null)
  const map = useRef<SVGFEImageElement>(null)
  const id = 'lens-'+useId().replace(/[^a-zA-Z0-9_-]/g,'')
  useLayoutEffect(()=>{
    const node=surface.current!
    // WebKit accepts a filter URL but can drop the entire backdrop blur.
    // On touch-only screens the CSS rim and native blur also cost less.
    if (CSS.supports('-webkit-backdrop-filter','blur(1px)') ||
        !CSS.supports('backdrop-filter','url(#lens)') ||
        !matchMedia('(any-hover: hover)').matches) return
    const image=map.current!
    // Rebuild only on layout changes. Hovering never regenerates the map.
    const observer=new ResizeObserver(([{contentRect:{width,height}}])=>{
      const radius=parseFloat(getComputedStyle(node).borderTopLeftRadius)
      if (!width || !height || !radius) return
      const source=refractionMap(width,height,Math.min(width/2,height/2,radius))
      if (source) {
        image.setAttribute('href',source)
        node.style.setProperty('--lens','url(#'+id+')')
      }
    })
    observer.observe(node)
    return ()=>observer.disconnect()
  },[id])
  return <div className="liquid" ref={surface} aria-hidden="true">
    <svg width="0" height="0" focusable="false">
      <defs>
        <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage ref={map} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="normals"/>
          <feDisplacementMap in="SourceGraphic" in2="normals" scale="54" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
      </defs>
    </svg>
    <div className="shine"/><div className="rim-light"/>
  </div>
})
