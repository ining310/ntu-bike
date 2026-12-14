import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Bike } from 'lucide-react'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { Button, Field, Input } from '../components/ui'

export default function LoginPage() {
  const { user, signIn } = useApp()
  const nav = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={user.role === 'Admin' ? '/admin' : from} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const u = await api.login(id, pw)
      signIn(u)
      nav(u.role === 'Admin' ? '/admin' : from, { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-white px-6 pb-8 pt-[max(48px,env(safe-area-inset-top))] md:shadow-[0_0_0_1px_var(--color-line)]">
      <div className="mt-6 grid size-14 place-items-center rounded-2xl bg-accent text-white">
        <Bike size={28} />
      </div>
      <h1 className="mt-5 text-[28px] font-bold leading-tight">台大單車互助</h1>
      <p className="mt-1 text-muted">把閒置的單車，借給此刻需要的同學。</p>

      <form onSubmit={submit} className="mt-8">
        <Field label="學號">
          <Input id="userId" autoComplete="username" autoCapitalize="characters" value={id} onChange={(e) => setId(e.target.value)} placeholder="例如 B12901001" required />
        </Field>
        <Field label="密碼" error={err}>
          <Input id="password" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
        </Field>
        <Button type="submit" block loading={busy} className="mt-2">
          登入
        </Button>
      </form>

      <div className="mt-5 flex flex-col gap-1 text-center text-sm">
        <p className="text-muted">
          尚無帳號？
          <Link to="/register" className="ml-1 font-semibold text-ink underline underline-offset-4">
            註冊
          </Link>
        </p>
        <Link to="/" className="mt-1 inline-block min-h-11 py-2.5 font-semibold text-ink underline underline-offset-4">
          不登入，先逛逛地圖
        </Link>
      </div>

      <div className="mt-[100dvh] pt-10">
        <div className="rounded-card bg-soft p-4 text-[13px]">
          <p className="mb-2 font-semibold">示範帳號（密碼 demo1234），點選即可填入</p>
          <div className="grid gap-2">
            {[
              ['B11502208', '車主', '魏冠筑：有單車，可上架'],
              ['B14509202', '借車者', '丁恆昕：沒有單車，可借車'],
              ['B15703014', '借車者', '徐恆蘭：沒有單車，可借車（併行對照）'],
              ['B15701299', '信用偏低', '陳婉蘭：借車者評分低於 3.5，不可借車；可上架'],
              ['B11611044', '業務經營者', '黃亮諭：後台檢舉、停權、地標與排程'],
            ].map(([u, role, note]) => (
              <button
                key={u}
                type="button"
                onClick={() => {
                  setId(u)
                  setPw('demo1234')
                }}
                className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-line bg-white px-3 py-2 text-left hover:bg-white/70"
              >
                <span>
                  <span className="block font-medium">{role}</span>
                  <span className="block text-xs text-muted">{note}</span>
                </span>
                <span className="shrink-0 text-xs text-muted">{u}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
