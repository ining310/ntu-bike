import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, ChevronLeft, Star, X } from 'lucide-react'
import { fileToDataUrl } from '../lib/photo'

/* ---------- 按鈕 ---------- */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant
  size?: 'md' | 'sm'
  loading?: boolean
  block?: boolean
}
const BTN: Record<BtnVariant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover disabled:bg-[#c9c9cc]',
  secondary: 'bg-white text-ink border border-ink hover:bg-soft disabled:border-line disabled:text-muted',
  ghost: 'bg-soft text-ink hover:bg-[#ebebed] disabled:text-muted',
  danger: 'bg-bad text-white hover:opacity-90 disabled:opacity-50',
}
export function Button({ variant = 'primary', size = 'md', loading, block, className = '', children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed ${
        size === 'md' ? 'min-h-12 px-6 text-[15px]' : 'min-h-10 px-4 text-sm'
      } ${block ? 'w-full' : ''} ${BTN[variant]} ${className}`}
    >
      {loading ? '處理中…' : children}
    </button>
  )
}

export function IconButton({ label, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      {...rest}
      className={`grid size-11 place-items-center rounded-full bg-white text-ink shadow-float transition-colors hover:bg-soft ${className}`}
    >
      {children}
    </button>
  )
}

/* ---------- 標籤 ---------- */
const TONES = {
  neutral: 'bg-soft text-muted',
  good: 'bg-good-bg text-good',
  warn: 'bg-warn-bg text-warn',
  bad: 'bg-bad-bg text-bad',
  dark: 'bg-accent text-white',
} as const
export function Pill({ tone = 'neutral', children, className = '' }: { tone?: keyof typeof TONES; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]} ${className}`}>{children}</span>
}

export function Avatar({ name, size = 40, dark = false }: { name: string; size?: number; dark?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-semibold ${dark ? 'bg-accent text-white' : 'bg-soft text-ink'}`}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {name.slice(0, 1)}
    </span>
  )
}

export function Stars({ value, size = 12 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-px" aria-label={`${value} 顆星`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={i <= Math.round(value) ? 'fill-ink text-ink' : 'text-line'} strokeWidth={1.5} />
      ))}
    </span>
  )
}

/* ---------- 載入 ---------- */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />
}

export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4 p-4" aria-busy="true" aria-label="載入中">
      <Skeleton className="h-8 w-1/2" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-24 w-full" />
      ))}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="fade-in flex min-h-60 flex-col items-center justify-center gap-3 p-8 text-center">
      <p className="text-muted">{message}</p>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          重新載入
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="fade-in flex flex-col items-center gap-2 px-8 py-14 text-center">
      {icon && <div className="mb-1 grid size-14 place-items-center rounded-full bg-soft text-muted">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

/* ---------- 版面 ---------- */
export function PageHeader({ title, back = true, right, sub }: { title?: string; back?: boolean | string; right?: ReactNode; sub?: string }) {
  const nav = useNavigate()
  return (
    <header className="sticky top-[var(--clock-h)] z-30 border-b border-line bg-white/95 backdrop-blur">
      <div className="flex h-14 items-center gap-1 px-2">
        {back ? (
          <button
            aria-label="返回"
            onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))}
            className="grid size-11 place-items-center rounded-full hover:bg-soft"
          >
            <ChevronLeft size={22} />
          </button>
        ) : (
          <span className="w-2" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-bold leading-tight">{title}</h1>
          {sub && <p className="truncate text-xs text-muted">{sub}</p>}
        </div>
        <div className="flex items-center gap-1 pr-2">{right}</div>
      </div>
    </header>
  )
}

export function Section({ title, right, children, className = '' }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`px-4 py-4 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between">
          {title && <h2 className="text-[17px] font-bold">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  const cls = `rounded-card border border-line bg-white ${className}`
  return onClick ? (
    <button onClick={onClick} className={`${cls} block w-full text-left transition-colors hover:bg-soft/60`}>
      {children}
    </button>
  ) : (
    <div className={cls}>{children}</div>
  )
}

export function InfoRow({ icon, title, sub, right }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-line py-3.5 last:border-b-0">
      {icon && <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-soft text-ink">{icon}</div>}
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-snug">{title}</div>
        {sub && <div className="text-[13px] text-muted">{sub}</div>}
      </div>
      {right}
    </div>
  )
}

/* ---------- 表單 ---------- */
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      <span className={`mt-1 block min-h-5 text-xs ${error ? 'text-bad' : 'text-muted'}`}>{error ?? hint}</span>
    </label>
  )
}
const INPUT = 'w-full rounded-xl border border-line bg-white px-4 py-3 text-[15px] placeholder:text-[#a2a4aa] focus:border-2 focus:border-accent focus:px-[15px] focus:py-[11px] focus:outline-none'
export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${INPUT} ${props.className ?? ''}`} />
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${INPUT} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%236b6d73%22 stroke-width=%222%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10 ${props.className ?? ''}`} />
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${INPUT} min-h-24 resize-none ${props.className ?? ''}`} />
}

export function Segmented<T extends string>({ value, onChange, options, className = '', small = false }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; disabled?: boolean }[]; className?: string; small?: boolean }) {
  return (
    <div role="tablist" className={`grid auto-cols-fr grid-flow-col rounded-xl bg-soft p-1 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`${small ? 'min-h-8 px-2.5 text-[13px]' : 'min-h-10 px-3 text-sm'} rounded-lg font-semibold transition-colors disabled:opacity-40 ${value === o.value ? 'bg-white text-ink shadow-sm' : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-[#c9c9cc]'}`}>
      <span className={`absolute top-0.5 size-6 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  )
}

export function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex justify-center gap-2" role="radiogroup" aria-label="評分">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} role="radio" aria-checked={value === i} aria-label={`${i} 顆星`} onClick={() => onChange(i)} className="grid size-11 place-items-center">
          <Star size={32} strokeWidth={1.5} className={i <= value ? 'fill-ink text-ink' : 'text-[#c9c9cc]'} />
        </button>
      ))}
    </div>
  )
}

/* ---------- 底部彈出面板 ---------- */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[1500] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="fade-in relative max-h-[88dvh] w-full max-w-[480px] overflow-y-auto rounded-t-[24px] bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 shadow-sheet">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button aria-label="關閉" onClick={onClose} className="grid size-10 place-items-center rounded-full hover:bg-soft">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/* ---------- 照片 ---------- */
export function PhotoPicker({ value, onChange, label = '拍攝或選擇照片', capture = true, hint, compact = false }: { value: string | null; onChange: (v: string | null) => void; label?: string; capture?: boolean; hint?: string; compact?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function pick(f?: File) {
    if (!f) return
    setBusy(true)
    setErr('')
    try {
      onChange(await fileToDataUrl(f))
    } catch (e) {
      setErr(e instanceof Error ? e.message : '無法讀取照片，請重試')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <input ref={ref} type="file" accept="image/*" capture={capture ? 'environment' : undefined} hidden onChange={(e) => pick(e.target.files?.[0])} />
      {compact && (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className={`flex h-[60px] w-full items-center gap-3 rounded-2xl border px-3 text-left text-[13px] ${value ? 'border-good bg-good-bg text-good' : 'border-dashed border-[#bdbdc2] text-muted'}`}
        >
          {value ? (
            <>
              <img src={value} alt="已選擇的照片" className="size-11 shrink-0 rounded-lg object-cover" />
              <b className="flex-1 font-semibold">已上傳照片，點一下重拍</b>
            </>
          ) : (
            <>
              <Camera size={24} className="shrink-0" />
              <span className="min-w-0 flex-1">
                <b className="block text-sm font-semibold text-ink">{busy ? '處理中…' : label}</b>
                {hint}
              </span>
            </>
          )}
        </button>
      )}
      {!compact && <button
        type="button"
        onClick={() => ref.current?.click()}
        className="relative block aspect-[4/3] w-full overflow-hidden rounded-card border border-dashed border-[#bdbdc2] bg-soft text-muted transition-colors hover:bg-[#ebebed]"
      >
        {value ? (
          <>
            <img src={value} alt="已選擇的照片" className="size-full object-cover" />
            <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white">重新拍攝</span>
          </>
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-2">
            <Camera size={28} />
            <span className="text-sm font-semibold text-ink">{busy ? '處理中…' : label}</span>
            {hint && <span className="px-6 text-xs">{hint}</span>}
          </span>
        )}
      </button>}
      {err && <p className="mt-1 text-xs text-bad">{err}</p>}
    </div>
  )
}

/** caption：疊在照片左上角的說明（例如拍攝者與時間），讓示意照片也能表達它代表的資訊。 */
export function Photo({ src, alt, className = '', caption, captionClass = 'left-3 top-3 px-3 py-1 text-xs' }: { src: string; alt: string; className?: string; caption?: string; captionClass?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <div className={`relative overflow-hidden bg-[#e4e4e6] ${className}`}>
      <img src={src} alt={alt} onLoad={() => setOk(true)} className={`size-full object-cover transition-opacity duration-150 ${ok ? 'opacity-100' : 'opacity-0'}`} />
      {caption && <span className={`absolute w-max max-w-[calc(100%-24px)] rounded-full bg-black/60 font-semibold text-white ${captionClass}`}>{caption}</span>}
    </div>
  )
}
