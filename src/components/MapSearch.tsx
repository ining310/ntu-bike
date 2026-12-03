import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, History, MapPin, Search } from 'lucide-react'
import * as api from '../api'
import { useAsync } from '../lib/useAsync'

interface Props {
  open: boolean
  initial: string
  /** 地標與其目前可借單車數 */
  landmarks: { name: string; count: number }[]
  onClose: () => void
  onPick: (q: string) => void
}

/** 全螢幕搜尋：最近搜尋（NoSQL 搜尋紀錄）與附近地標 */
export function MapSearch({ open, initial, landmarks, onClose, onPick }: Props) {
  const [q, setQ] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  const recent = useAsync(() => api.listRecentSearches(), [open])

  useEffect(() => {
    if (open) {
      setQ(initial)
      setTimeout(() => input.current?.focus({ preventScroll: true }), 0)
    }
  }, [open, initial])
  if (!open) return null

  const k = q.trim()
  const list = landmarks.filter((l) => !k || l.name.includes(k))
  const pick = (v: string) => {
    void api.addRecentSearch(v)
    onPick(v)
  }

  const Row = ({ icon, text, sub, onClick }: { icon: React.ReactNode; text: string; sub?: string; onClick: () => void }) => (
    <button onClick={onClick} className="flex w-full items-center gap-3.5 rounded-xl px-1 py-2.5 text-left hover:bg-soft">
      <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-soft text-muted">{icon}</span>
      <span className="flex-1 font-medium">{text}</span>
      {sub && <small className="text-xs text-muted">{sub}</small>}
    </button>
  )

  return (
    <div className="fade-in absolute inset-0 z-[1300] flex flex-col bg-white px-3.5 pt-[max(12px,env(safe-area-inset-top))]" role="dialog" aria-label="搜尋">
      <div className="flex items-center gap-1.5">
        <button aria-label="返回" onClick={onClose} className="grid size-11 place-items-center rounded-full hover:bg-soft">
          <ArrowLeft size={22} />
        </button>
        <form
          className="flex h-12 flex-1 items-center gap-2 rounded-full border border-line bg-soft px-4"
          onSubmit={(e) => {
            e.preventDefault()
            pick(k)
          }}
        >
          <Search size={18} className="shrink-0 text-muted" />
          <input ref={input} aria-label="搜尋" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋地標、車輛特徵" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none focus-visible:outline-none placeholder:text-muted" />
        </form>
      </div>
      <div className="mt-2 flex-1 overflow-y-auto pb-6">
        {!k && (recent.data?.length ?? 0) > 0 && (
          <>
            <div className="mb-1 mt-4 flex items-center justify-between">
              <b className="text-[13px] font-semibold">最近搜尋</b>
              <button
                onClick={async () => {
                  await api.clearRecentSearches()
                  recent.reload()
                }}
                className="text-[13px] text-muted"
              >
                清除
              </button>
            </div>
            {recent.data!.map((t) => (
              <Row key={t} icon={<History size={18} />} text={t} onClick={() => pick(t)} />
            ))}
          </>
        )}
        <b className="mb-1 mt-4 block text-[13px] font-semibold">{k ? '符合的地標' : '附近地標'}</b>
        {list.length ? (
          list.map((l) => <Row key={l.name} icon={<MapPin size={18} />} text={l.name} sub={l.count ? `${l.count} 台可借` : undefined} onClick={() => pick(l.name)} />)
        ) : (
          <p className="px-1 py-2 text-sm text-muted">找不到符合的地標，請試試車輛特徵，例如「黑色」。</p>
        )}
      </div>
    </div>
  )
}
