import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { useAsync } from '../lib/useAsync'
import { Button, Field, Input, PageHeader, Select } from '../components/ui'

export default function RegisterPage() {
  const { signIn } = useApp()
  const nav = useNavigate()
  const { data: depts } = useAsync(() => api.listDepartments(), [])
  const [f, setF] = useState({ userId: '', userName: '', deptId: '', password: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      signIn(await api.register(f))
      nav('/', { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-white md:shadow-[0_0_0_1px_var(--color-line)]">
      <PageHeader title="註冊" back="/login" />
      <form onSubmit={submit} className="px-5 pt-6">
        <Field label="學號">
          <Input id="reg-id" autoCapitalize="characters" value={f.userId} onChange={set('userId')} placeholder="例如 B12901001" required />
        </Field>
        <Field label="姓名">
          <Input id="reg-name" value={f.userName} onChange={set('userName')} required />
        </Field>
        <Field label="系所">
          <Select id="reg-dept" value={f.deptId} onChange={set('deptId')} required>
            <option value="">請選擇</option>
            {depts?.map((d) => (
              <option key={d.deptId} value={d.deptId}>
                {d.deptName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="密碼" hint="至少 6 個字元" error={err}>
          <Input id="reg-pw" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} required />
        </Field>
        <Button type="submit" block loading={busy} className="mt-2">
          建立帳號
        </Button>
        <p className="mt-4 text-center text-sm text-muted">
          已有帳號？
          <Link to="/login" className="ml-1 font-semibold text-ink underline underline-offset-4">
            登入
          </Link>
        </p>
      </form>
    </div>
  )
}
