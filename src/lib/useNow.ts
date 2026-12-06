import { useEffect, useState } from 'react'
import { now as clockNow } from './clock'

export function useNow(intervalMs = 30000): number {
  const [now, setNow] = useState(clockNow())
  useEffect(() => {
    const t = setInterval(() => setNow(clockNow()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}
