import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, Flag, Star, LogOut, MapPin, MessageSquare, Trophy, Zap } from 'lucide-react'
import { useApp } from '../context/App'
import { creditLabel } from '../lib/credit'
import { scoreText } from '../lib/format'
import { Avatar, Pill, Toggle } from '../components/ui'
import { CREDIT_THRESHOLD } from '../lib/config'
import { SimLocationSheet } from '../components/SimLocationSheet'
import { getSimPosition } from '../lib/simPosition'

function Row({ icon, label, sub, onClick, right }: { icon: React.ReactNode; label: string; sub?: string; onClick?: () => void; right?: React.ReactNode }) {
  const body = (
    <>
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-soft">{icon}</div>
      <div className="min-w-0 flex-1 text-left">
        <b className="block font-semibold leading-snug">{label}</b>
        {sub && <span className="text-[13px] text-muted">{sub}</span>}
      </div>
      {right ?? <ChevronRight size={18} className="text-muted" />}
    </>
  )
  return onClick ? (
    <button onClick={onClick} className="flex min-h-14 w-full items-center gap-3 border-b border-line py-2.5 last:border-b-0">
      {body}
    </button>
  ) : (
    <div className="flex min-h-14 w-full items-center gap-3 border-b border-line py-2.5 last:border-b-0">{body}</div>
  )
}

export default function AccountPage() {
  const nav = useNavigate()
  const { user, signOut, dev, toggleDev } = useApp()
  const [simOpen, setSimOpen] = useState(false)
  const [simPos, setSimPos] = useState(getSimPosition())
  if (!user) return null
  const s = user.stats
  const bc = creditLabel(s.avgBorrowerScore)
  const blocked = s.avgBorrowerScore != null && s.avgBorrowerScore < CREDIT_THRESHOLD

  return (
    <div>
      <header className="px-5 pb-2 pt-[max(20px,env(safe-area-inset-top))]">
        <h1 className="text-[26px] font-bold">帳號</h1>
      </header>
      <div className="space-y-5 px-4 pb-4">
        <div className="flex items-center gap-4 rounded-card border border-line p-4">
          <Avatar name={user.userName} size={56} dark />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <b className="truncate text-lg leading-tight">{user.userName}</b>
              <Pill tone={blocked ? 'bad' : 'good'}>{blocked ? '暫停借用' : bc.text === '新使用者' ? '可借用' : `可借用 · ${bc.text}`}</Pill>
            </div>
            <span className="block truncate text-[13px] text-muted">
              {user.deptName} · {user.userId}
            </span>
          </div>
        </div>

        <button onClick={() => nav(`/users/${user.userId}/reviews`)} className="grid w-full grid-cols-2 divide-x divide-line rounded-card border border-line py-4 text-left hover:bg-soft/60">
          <div className="px-4">
            <span className="text-[13px] text-muted">車主評價</span>
            <span className="mt-1 flex items-baseline gap-1">
              <b className="text-[32px] font-bold leading-none">{scoreText(s.avgOwnerScore)}</b>
              <Star size={18} className="-translate-y-0.5 fill-ink text-ink" />
              <span className="ml-1 text-xs text-muted">{s.ownerRatingCount} 則</span>
            </span>
          </div>
          <div className="px-4">
            <span className="text-[13px] text-muted">借車者評價 · 門檻 {CREDIT_THRESHOLD.toFixed(1)}</span>
            <span className="mt-1 flex items-baseline gap-1">
              <b className="text-[32px] font-bold leading-none">{scoreText(s.avgBorrowerScore)}</b>
              <Star size={18} className="-translate-y-0.5 fill-ink text-ink" />
              <span className="ml-1 text-xs text-muted">{s.borrowerRatingCount} 則</span>
            </span>
          </div>
        </button>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-card border border-line p-4">
            <span className="text-[13px] text-muted">貢獻次數</span>
            <span className="mt-1 flex items-baseline gap-1.5">
              <b className="text-[28px] font-bold leading-none">{s.contributionTimes}</b>
              <span className="text-xs text-muted">次接力借用</span>
            </span>
          </div>
          <div className="rounded-card border border-line p-4">
            <span className="text-[13px] text-muted">貢獻時數</span>
            <span className="mt-1 flex items-baseline gap-1.5">
              <b className="text-[28px] font-bold leading-none">{s.contributionHours}</b>
              <span className="text-xs text-muted">小時</span>
            </span>
          </div>
        </div>

        <div>
          <Row icon={<Trophy size={20} />} label="榮譽榜" sub="系所與個人的貢獻排行" onClick={() => nav('/leaderboard')} />
          <Row icon={<MessageSquare size={20} />} label="我的評價" onClick={() => nav(`/users/${user.userId}/reviews`)} />
          <Row icon={<Flag size={20} />} label="檢舉" sub="檢舉紀錄與處理進度" onClick={() => nav('/reports')} />
        </div>

        <button onClick={signOut} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-line font-semibold hover:bg-soft">
          <LogOut size={18} />
          登出
        </button>

        <div className="mt-[50dvh] rounded-card border border-dashed border-line px-4">
          <Row icon={<Zap size={20} />} label="展示模式" sub="可模擬目前位置與還車定位" right={<Toggle checked={dev} onChange={toggleDev} label="展示模式" />} />
          {dev && (
            <Row
              icon={<MapPin size={20} />}
              label="模擬目前位置"
              sub={simPos ? `${simPos.lat.toFixed(4)}，${simPos.lng.toFixed(4)}` : '依裝置定位'}
              onClick={() => setSimOpen(true)}
            />
          )}
        </div>
      </div>
      <SimLocationSheet open={simOpen} onClose={() => setSimOpen(false)} onChange={() => setSimPos(getSimPosition())} />
    </div>
  )
}
