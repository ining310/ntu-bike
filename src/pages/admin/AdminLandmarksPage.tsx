import { useState } from 'react'
import { MapPin, Plus } from 'lucide-react'
import * as api from '../../api'
import { errMsg, useApp } from '../../context/App'
import { useAsync } from '../../lib/useAsync'
import { CAMPUS_CENTER } from '../../lib/config'
import { MapView } from '../../components/MapView'
import { Button, EmptyState, ErrorState, Field, Input, Pill, Sheet, Skeleton } from '../../components/ui'
import type { Landmark } from '../../types'

interface Draft {
  landmarkId?: number
  landmarkName: string
  centerLat: number
  centerLng: number
}

export default function AdminLandmarksPage() {
  const { toast } = useApp()
  const { data, error, reload } = useAsync(() => api.listLandmarks(true), [])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!draft) return
    setBusy(true)
    try {
      await api.adminSaveLandmark(draft)
      toast('已儲存地標', 'good')
      setDraft(null)
      reload()
    } catch (e) {
      toast(errMsg(e), 'bad')
    } finally {
      setBusy(false)
    }
  }
  async function toggle(l: Landmark) {
    try {
      await api.adminSetLandmarkStatus(l.landmarkId, l.status === 'Active' ? 'Deleted' : 'Active')
      toast(l.status === 'Active' ? '已下架' : '已重新上架', 'good')
      reload()
    } catch (e) {
      toast(errMsg(e), 'bad')
    }
  }

  return (
    <div className="space-y-4 px-4 py-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">車主停放與淨空排程所參照的校園地標</p>
        <Button size="sm" onClick={() => setDraft({ landmarkName: '', centerLat: CAMPUS_CENTER.lat, centerLng: CAMPUS_CENTER.lng })}>
          <Plus size={16} />
          新增
        </Button>
      </div>
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : !data ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState icon={<MapPin size={26} />} title="尚無地標" />
      ) : (
        <ul className="fade-in divide-y divide-line rounded-card border border-line">
          {data.map((l) => (
            <li key={l.landmarkId} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <button onClick={() => setDraft({ ...l })} className="min-w-0 flex-1 text-left">
                <b className={`block truncate ${l.status === 'Deleted' ? 'text-muted line-through' : ''}`}>{l.landmarkName}</b>
                <span className="text-xs tabular-nums text-muted">
                  {l.centerLat.toFixed(5)}, {l.centerLng.toFixed(5)}
                </span>
              </button>
              {l.status === 'Deleted' && <Pill tone="bad">已下架</Pill>}
              <Button size="sm" variant="ghost" onClick={() => toggle(l)}>
                {l.status === 'Active' ? '下架' : '上架'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.landmarkId ? '編輯地標' : '新增地標'}>
        {draft && (
          <div className="space-y-2 pb-2">
            <Field label="地標名稱">
              <Input id="lm-name" value={draft.landmarkName} onChange={(e) => setDraft({ ...draft, landmarkName: e.target.value })} maxLength={50} />
            </Field>
            <p className="text-sm font-semibold">中心位置</p>
            <MapView className="h-52 w-full overflow-hidden rounded-card" markers={[{ id: 'c', lat: draft.centerLat, lng: draft.centerLng, label: draft.landmarkName || '地標', tone: 'landmark' }]} center={{ lat: draft.centerLat, lng: draft.centerLng }} zoom={17} onMapClick={(lat, lng) => setDraft({ ...draft, centerLat: lat, centerLng: lng })} />
            <p className="min-h-5 text-xs text-muted">點選地圖設定位置。</p>
            <Button block loading={busy} disabled={!draft.landmarkName.trim()} onClick={save}>
              儲存
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
