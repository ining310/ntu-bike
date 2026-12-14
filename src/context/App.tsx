import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { UserProfile } from '../types'
import * as api from '../api'
import { SystemClock } from '../components/SystemClock'
import { isDevMode, setDevMode } from '../lib/dev'

interface Toast {
  id: number
  text: string
  tone: 'default' | 'good' | 'bad'
}

interface Ctx {
  user: UserProfile | null
  ready: boolean
  refreshUser: () => Promise<void>
  signIn: (u: UserProfile) => void
  signOut: () => Promise<void>
  toast: (text: string, tone?: Toast['tone']) => void
  dev: boolean
  toggleDev: () => void
}

const AppCtx = createContext<Ctx | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [ready, setReady] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dev, setDev] = useState(isDevMode())

  const refreshUser = useCallback(async () => {
    setUser(await api.getSessionUser())
  }, [])

  useEffect(() => {
    refreshUser().finally(() => setReady(true))
  }, [refreshUser])

  const toast = useCallback((text: string, tone: Toast['tone'] = 'default') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])

  const value = useMemo<Ctx>(
    () => ({
      user, ready, refreshUser,
      signIn: setUser,
      signOut: async () => {
        await api.logout()
        setUser(null)
      },
      toast, dev,
      toggleDev: () => {
        setDevMode(!dev)
        setDev(!dev)
      },
    }),
    [user, ready, refreshUser, toast, dev],
  )

  return (
    <AppCtx.Provider value={value}>
      {children}
      <SystemClock />
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[2000] flex flex-col items-center gap-2 px-4 pt-[calc(var(--clock-h)+8px)]">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`fade-in pointer-events-auto max-w-[440px] rounded-2xl px-4 py-3 text-sm font-medium shadow-[var(--shadow-sheet)] ${
              t.tone === 'bad' ? 'bg-bad text-white' : t.tone === 'good' ? 'bg-good text-white' : 'bg-accent text-white'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  )
}

export function useApp(): Ctx {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp 需在 AppProvider 內使用')
  return c
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : '發生錯誤，請稍後再試'
}
