import { useState } from 'react'
import { CalendarClock, Plus } from 'lucide-react'
import * as api from '../../api'
import { errMsg, useApp } from '../../context/App'
import { useAsync } from '../../lib/useAsync'
import { nowDate } from '../../lib/clock'
import { formatDate, toDateInput } from '../../lib/format'
import { Button, EmptyState, ErrorState, Field, Input, Pill, Sheet, Skeleton } from '../../components/ui'
import { PickerField } from '../../components/PickerSheet'

interface Draft {
  scheduleId?: number
  landmarkId: number
  scheduledDate: string
  startTime: string
  endTime: string
}
const ST = { Planned: { t: '預定', tone: 'warn' }, Completed: { t: '已完成', tone: 'good' }, Cancelled: { t: '已取消', tone: 'neutral' } } as const

export default function AdminSchedulesPage() {
  const { toast } = useApp()
  const { data, error, reload } = useAsync(() => api.adminListSchedules(), [])
  const lms = useAsync(() => api.listLandmarks(), [])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!draft) return
    setBusy(true)
    try {
      await api.adminSaveSchedule(draft)
      toast('已儲存排程', 'good')
      setDraft(null)
      reload()
    } catch (e) {
      toast(errMsg(e), 'bad')
    } finally {
      setBusy(false)
    }
  }
  async function setStatus(id: number, s: 'Completed' | 'Cancelled') {
    try {
      await api.adminSetScheduleStatus(id, s)
      reload()
    } catch (e) {
      toast(errMsg(e), 'bad')
    }
  }

  return (
    <div className="space-y-4 px-4 py-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">依校方公告維護停放區淨空／拖吊排程</p>
        <Button size="sm" disabled={!lms.data?.length} onClick={() => setDraft({ landmarkId: lms.data![0].landmarkId, scheduledDate: toDateInput(nowDate()), startTime: '08:00', endTime: '12:00' })}>
          <Plus size={16} />
          新增
        </Button>
      </div>
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : !data ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState icon={<CalendarClock size={26} />} title="尚無淨空排程" />
      ) : (
        <ul className="fade-in space-y-3">
          {data.map((s) => (
            <li key={s.scheduleId} className="rounded-card border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <button onClick={() => s.status === 'Planned' && setDraft({ scheduleId: s.scheduleId, landmarkId: s.landmarkId, scheduledDate: s.scheduledDate, startTime: s.startTime, endTime: s.endTime })} className="min-w-0 text-left">
                  <b className="block">{s.landmarkName}</b>
                  <span className="text-[13px] text-muted">
                    {formatDate(s.scheduledDate)} {s.startTime}–{s.endTime}
                  </span>
                </button>
                <Pill tone={ST[s.status].tone}>{ST[s.status].t}</Pill>
              </div>
              {s.status === 'Planned' && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setStatus(s.scheduleId, 'Completed')}>
                    標示完成
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setStatus(s.scheduleId, 'Cancelled')}>
                    取消排程
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.scheduleId ? '編輯排程' : '新增排程'}>
        {draft && (
          <div className="space-y-1 pb-2">
            <Field label="地標">
              <PickerField
                id="sc-lm"
                title="選擇地標"
                searchPlaceholder="搜尋地標"
                value={draft.landmarkId}
                options={(lms.data ?? []).map((l) => ({ value: l.landmarkId, label: l.landmarkName }))}
                onChange={(v) => setDraft({ ...draft, landmarkId: v })}
              />
            </Field>
            <Field label="日期">
              <Input id="sc-date" type="date" value={draft.scheduledDate} onChange={(e) => setDraft({ ...draft, scheduledDate: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="開始時間">
                <Input id="sc-start" type="time" value={draft.startTime} onChange={(e) => setDraft({ ...draft, startTime: e.target.value })} />
              </Field>
              <Field label="結束時間">
                <Input id="sc-end" type="time" value={draft.endTime} onChange={(e) => setDraft({ ...draft, endTime: e.target.value })} />
              </Field>
            </div>
            <Button block loading={busy} onClick={save}>
              儲存
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
