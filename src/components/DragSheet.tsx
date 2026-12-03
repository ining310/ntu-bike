import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export type SnapKey = 'peek' | 'half' | 'full'

interface Props {
  snap: SnapKey
  onSnapChange: (s: SnapKey) => void
  /** 固定顯示在抽屜頂部（把手下方）的內容；拖曳可從這裡開始 */
  header: ReactNode
  children: ReactNode
  peekHeight?: number
}

/** 可拖曳的底部抽屜：收合／半開／全開三段。放在 position:relative 的容器內。 */
export function DragSheet({ snap, onSnapChange, header, children, peekHeight = 132 }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [parentH, setParentH] = useState(700)
  const [drag, setDrag] = useState<number | null>(null) // 拖曳中的即時高度
  const start = useRef<{ y: number; h: number; t: number } | null>(null)

  useLayoutEffect(() => {
    const p = box.current?.parentElement
    if (!p) return
    const read = () => setParentH(p.clientHeight)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(p)
    return () => ro.disconnect()
  }, [])

  const heights: Record<SnapKey, number> = { peek: peekHeight, half: Math.round(parentH * 0.54), full: Math.round(parentH * 0.9) }
  const h = drag ?? heights[snap]

  // 讓地圖的版權標示跟著抽屜上緣移動，避免被抽屜蓋住或壓在卡片上
  useLayoutEffect(() => {
    const p = box.current?.parentElement
    p?.style.setProperty('--sheet-h', `${h}px`)
  }, [h])

  const onDown = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    start.current = { y: e.clientY, h: heights[snap], t: Date.now() }
    setDrag(heights[snap])
  }
  const onMove = (e: React.PointerEvent) => {
    if (!start.current) return
    const next = start.current.h + (start.current.y - e.clientY)
    setDrag(Math.min(heights.full, Math.max(peekHeight, next)))
  }
  const onUp = (e: React.PointerEvent) => {
    const s = start.current
    start.current = null
    if (!s) return
    const dy = s.y - e.clientY
    const v = dy / Math.max(1, Date.now() - s.t) // px/ms，向上為正
    let cur = s.h + dy
    if (Math.abs(v) > 0.5) cur += v * 160 // 快速甩動時多走一段
    const order: SnapKey[] = ['peek', 'half', 'full']
    let best: SnapKey = snap
    let bd = Infinity
    for (const k of order) {
      const d = Math.abs(heights[k] - cur)
      if (d < bd) {
        bd = d
        best = k
      }
    }
    // 輕點（幾乎沒移動）：在收合與半開之間切換
    if (Math.abs(dy) < 6) best = snap === 'peek' ? 'half' : snap === 'half' ? 'peek' : 'half'
    setDrag(null)
    onSnapChange(best)
  }

  // 內容區在收合時不可捲動；拖曳只從把手區開始，不與內容捲動衝突
  const scrollable = snap !== 'peek' && drag == null
  const inner = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (snap !== 'full' && inner.current) inner.current.scrollTop = 0
  }, [snap])

  return (
    <div
      ref={box}
      className={`absolute inset-x-0 bottom-0 z-[600] flex flex-col rounded-t-[24px] bg-white shadow-[0_-6px_24px_rgba(0,0,0,0.14)] ${drag == null ? 'transition-[height] duration-200 ease-out' : ''}`}
      style={{ height: h }}
    >
      <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className="shrink-0 cursor-grab touch-none select-none">
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#d4d4d8]" aria-hidden="true" />
        {header}
      </div>
      <div ref={inner} className={`min-h-0 flex-1 px-4 pb-4 ${scrollable ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden'}`}>
        {children}
      </div>
    </div>
  )
}
