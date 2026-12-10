import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search, X } from 'lucide-react'

export interface PickerOption<T extends string | number> {
  value: T
  label: string
  sub?: string
}

interface SheetProps<T extends string | number> {
  open: boolean
  title: string
  options: PickerOption<T>[]
  value: T | null
  searchPlaceholder?: string
  onPick: (v: T) => void
  onClose: () => void
}

const norm = (s: string) => s.replace(/\s/g, '').toLowerCase()

/** 可搜尋的選項抽屜：選項多時取代原生下拉。層級高於一般抽屜，可疊在其上。 */
export function PickerSheet<T extends string | number>({ open, title, options, value, searchPlaceholder = '搜尋', onPick, onClose }: SheetProps<T>) {
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose // 父層每次重繪都會換新函式，不讓它重設搜尋字

  useEffect(() => {
    if (!open) return
    setQ('')
    const t = setTimeout(() => input.current?.focus({ preventScroll: true }), 0)
    // 以擷取階段處理 Esc，只關閉最上層，不連動下層抽屜
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      closeRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const list = useMemo(() => {
    const k = norm(q)
    return k ? options.filter((o) => norm(o.label).includes(k) || (o.sub && norm(o.sub).includes(k))) : options
  }, [options, q])

  if (!open) return null
  // 掛到 body：表單的 label 會把點擊轉給內部按鈕，抽屜不能放在它裡面
  return createPortal(
    <div className="fixed inset-0 z-[1600] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="fade-in relative flex h-[80dvh] w-full max-w-[480px] flex-col rounded-t-[24px] bg-white px-5 pt-3 shadow-sheet">
        <div className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-line" />
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button aria-label="關閉" onClick={onClose} className="grid size-10 place-items-center rounded-full hover:bg-soft">
            <X size={20} />
          </button>
        </div>
        <div className="flex h-12 shrink-0 items-center gap-2 rounded-full border border-line bg-soft px-4 focus-within:border-accent">
          <Search size={18} className="shrink-0 text-muted" />
          <input ref={input} aria-label={searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-muted" style={{ outline: "none" }} />
        </div>
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto pb-[max(20px,env(safe-area-inset-bottom))]">
          {list.length ? (
            list.map((o) => (
              <button
                key={o.value}
                onClick={() => onPick(o.value)}
                aria-pressed={o.value === value}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left hover:bg-soft ${o.value === value ? 'font-semibold' : 'font-medium'}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.label}</span>
                  {o.sub && <small className="block truncate text-xs font-normal text-muted">{o.sub}</small>}
                </span>
                {o.value === value && <Check size={18} strokeWidth={2.4} className="shrink-0" />}
              </button>
            ))
          ) : (
            <p className="px-1 py-3 text-sm text-muted">找不到符合的項目。</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

interface FieldProps<T extends string | number> extends Omit<SheetProps<T>, 'open' | 'onClose' | 'onPick'> {
  id?: string
  placeholder?: string
  onChange: (v: T) => void
}

/** 表單用的選擇欄：外觀同輸入框，點開為 PickerSheet。 */
export function PickerField<T extends string | number>({ id, value, options, title, placeholder = '請選擇', searchPlaceholder, onChange }: FieldProps<T>) {
  const [open, setOpen] = useState(false)
  const current = options.find((o) => o.value === value)
  return (
    <>
      <button
        type="button"
        id={id}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-white px-4 py-3 text-left text-[15px] focus-visible:border-2 focus-visible:border-accent focus-visible:px-[15px] focus-visible:py-[11px] focus-visible:outline-none"
      >
        <span className={`min-w-0 flex-1 truncate ${current ? '' : 'text-[#a2a4aa]'}`}>{current?.label ?? placeholder}</span>
        <ChevronDown size={18} className="shrink-0 text-muted" />
      </button>
      <PickerSheet
        open={open}
        title={title}
        options={options}
        value={value}
        searchPlaceholder={searchPlaceholder}
        onClose={() => setOpen(false)}
        onPick={(v) => {
          onChange(v)
          setOpen(false)
        }}
      />
    </>
  )
}
