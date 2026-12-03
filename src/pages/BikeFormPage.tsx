import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { FEATURE_PRESETS } from '../lib/config'
import { BikeArt } from '../components/BikeArt'
import { Button, Field, Input, PageHeader } from '../components/ui'

export default function BikeFormPage() {
  const nav = useNavigate()
  const { toast } = useApp()
  const [features, setFeatures] = useState<string[]>([])
  const [custom, setCustom] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const toggle = (f: string) => setFeatures((s) => (s.includes(f) ? s.filter((x) => x !== f) : [...s, f]))
  function addCustom() {
    const v = custom.trim()
    if (v && !features.includes(v)) setFeatures((s) => [...s, v])
    setCustom('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const b = await api.createBike({ features, lockPassword: pw })
      toast('已新增單車', 'good')
      nav(`/bikes/${b.bikeId}`, { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const all = [...FEATURE_PRESETS, ...features.filter((f) => !FEATURE_PRESETS.includes(f))]

  return (
    <div>
      <PageHeader title="新增單車" />
      <form onSubmit={submit} className="space-y-5 px-5 py-5">
        <div className="flex items-center gap-3 rounded-2xl bg-soft p-2">
          <div className="h-[62px] w-[84px] shrink-0 overflow-hidden rounded-xl">
            <BikeArt features={features} />
          </div>
          <div className="min-w-0 flex-1">
            <b className="block truncate font-semibold">{features.length ? features.join('、') : '尚未選擇特徵'}</b>
            <small className="text-[12.5px] text-muted">預覽（依顏色特徵自動產生）</small>
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-semibold">車輛特徵</p>
          <p className="mb-2 text-xs text-muted">借車者將依特徵辨識車輛，可複選。</p>
          <div className="flex flex-wrap gap-2">
            {all.map((f) => (
              <button key={f} type="button" aria-pressed={features.includes(f)} onClick={() => toggle(f)} className={`min-h-10 rounded-full border px-4 text-sm font-medium transition-colors ${features.includes(f) ? 'border-accent bg-accent text-white' : 'border-line bg-white hover:bg-soft'}`}>
                {f}
              </button>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <Input aria-label="自訂特徵" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="自訂特徵，例如「綠色坐墊」" maxLength={20} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustom())} />
            <Button type="button" variant="secondary" onClick={addCustom} className="shrink-0">
              加入
            </Button>
          </div>
        </div>
        <Field label="大鎖密碼" hint="4 至 6 位數字，借用成功後才會顯示給借車者。" error={err}>
          <Input id="lock-pw" inputMode="numeric" pattern="\d{4,6}" maxLength={6} value={pw} onChange={(e) => setPw(e.target.value.replace(/\D/g, ''))} required />
        </Field>
        <Button type="submit" block loading={busy} disabled={features.length === 0 || pw.length < 4}>
          新增單車
        </Button>
      </form>
    </div>
  )
}
