import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { REPORT_TYPE_LABEL } from '../lib/config'
import type { ReportType } from '../types'
import { Button, Field, Input, PageHeader, PhotoPicker } from '../components/ui'

export default function ReportFormPage() {
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { toast } = useApp()
  const rentalId = sp.get('rentalId') ? Number(sp.get('rentalId')) : null
  const [targetId, setTargetId] = useState(sp.get('targetId') ?? '')
  const [type, setType] = useState<ReportType>('Abandoned')
  const [photo, setPhoto] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await api.createReport({ targetId, rentalId, reportType: type, evidencePhoto: photo })
      toast('已送出檢舉，將由業務經營團隊處理', 'good')
      nav('/reports', { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pb-8">
      <PageHeader title="新增檢舉" />
      <form onSubmit={submit} className="space-y-2 px-5 py-5">
        <Field label="被檢舉者學號" hint={rentalId ? `關聯租借紀錄 #${rentalId}` : '檢舉對象不一定與特定租借有關。'} error={err}>
          <Input id="target" autoCapitalize="characters" value={targetId} onChange={(e) => setTargetId(e.target.value)} required />
        </Field>
        <fieldset className="pb-2">
          <legend className="mb-1.5 text-sm font-semibold">檢舉類型</legend>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(REPORT_TYPE_LABEL) as ReportType[]).map((t) => (
              <label key={t} className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold ${type === t ? 'border-accent bg-accent text-white' : 'border-line hover:bg-soft'}`}>
                <input type="radio" name="type" className="sr-only" checked={type === t} onChange={() => setType(t)} />
                {REPORT_TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="pb-3">
          <p className="mb-1.5 text-sm font-semibold">佐證照片（選填）</p>
          <PhotoPicker value={photo} onChange={setPhoto} capture={false} label="上傳照片" />
        </div>
        <Button type="submit" block loading={busy} disabled={!targetId.trim()}>
          送出檢舉
        </Button>
      </form>
    </div>
  )
}
