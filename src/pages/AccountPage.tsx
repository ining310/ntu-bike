import { useNavigate } from 'react-router-dom'
import { ChevronRight, Flag, LogOut, MessageSquare, RotateCcw, Trophy, Wrench, Zap } from 'lucide-react'
import * as api from '../api'
import { useApp } from '../context/App'
import { creditLabel } from '../lib/credit'
import { scoreText } from '../lib/format'
import { Avatar, Pill, Toggle } from '../components/ui'
import { CREDIT_THRESHOLD } from '../lib/config'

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
  const { user, signOut, dev, toggleDev, toast, refreshUser } = useApp()
  if (!user) return null
  const s = user.stats
  const bc = creditLabel(s.avgBorrowerScore)

  return (
    <div>
      <header className="px-5 pb-2 pt-[max(20px,env(safe-area-inset-top))]">
        <h1 className="text-[26px] font-bold">帳號</h1>
      </header>
      <div className="space-y-5 px-4 pb-4">
        <div className="flex items-center gap-4 rounded-card border border-line p-4">
          <Avatar name={user.userName} size={56} dark />
          <div className="min-w-0">
            <b className="block truncate text-lg leading-tight">{user.userName}</b>
            <span className="text-[13px] text-muted">
              {user.deptName} · {user.userId}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => nav(`/users/${user.userId}/reviews`)} className="rounded-card border border-line p-4 text-left hover:bg-soft/60">
            <span className="text-xs text-muted">車主評價</span>
            <b className="block text-2xl leading-tight">{scoreText(s.avgOwnerScore)}</b>
            <span className="text-xs text-muted">{s.ownerRatingCount} 則</span>
          </button>
          <button onClick={() => nav(`/users/${user.userId}/reviews`)} className="rounded-card border border-line p-4 text-left hover:bg-soft/60">
            <span className="text-xs text-muted">借車者評價</span>
            <b className="block text-2xl leading-tight">{scoreText(s.avgBorrowerScore)}</b>
            <span className="text-xs text-muted">{s.borrowerRatingCount} 則</span>
          </button>
          <div className="rounded-card border border-line p-4">
            <span className="text-xs text-muted">貢獻次數</span>
            <b className="block text-2xl leading-tight">{s.contributionTimes}</b>
            <span className="text-xs text-muted">單車被接力借用</span>
          </div>
          <div className="rounded-card border border-line p-4">
            <span className="text-xs text-muted">貢獻時數</span>
            <b className="block text-2xl leading-tight">{s.contributionHours}</b>
            <span className="text-xs text-muted">小時</span>
          </div>
        </div>

        <div className="flex min-h-[52px] items-center justify-between rounded-card bg-soft px-4 py-3 text-sm">
          <span>借車資格（門檻 {CREDIT_THRESHOLD.toFixed(1)}）</span>
          <Pill tone={s.avgBorrowerScore != null && s.avgBorrowerScore < CREDIT_THRESHOLD ? 'bad' : 'good'}>
            {s.avgBorrowerScore != null && s.avgBorrowerScore < CREDIT_THRESHOLD ? '暫停' : bc.text === '新使用者' ? '可借用' : `可借用 · ${bc.text}`}
          </Pill>
        </div>

        <div>
          <Row icon={<Trophy size={20} />} label="榮譽榜" sub="系所與個人的貢獻排行" onClick={() => nav('/leaderboard')} />
          <Row icon={<MessageSquare size={20} />} label="我的評價" onClick={() => nav(`/users/${user.userId}/reviews`)} />
          <Row icon={<Flag size={20} />} label="檢舉" sub="檢舉紀錄與處理進度" onClick={() => nav('/reports')} />
        </div>

        <div className="rounded-card border border-dashed border-line px-4">
          <Row icon={<Zap size={20} />} label="展示模式" sub="略過營運時間限制，並可模擬還車定位" right={<Toggle checked={dev} onChange={toggleDev} label="展示模式" />} />
          <Row
            icon={<RotateCcw size={20} />}
            label="重設示範資料"
            onClick={async () => {
              await api.devResetData()
              await refreshUser()
              toast('已重設示範資料')
            }}
            right={<Wrench size={16} className="text-muted" />}
          />
        </div>

        <button onClick={signOut} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-line font-semibold hover:bg-soft">
          <LogOut size={18} />
          登出
        </button>
      </div>
    </div>
  )
}
