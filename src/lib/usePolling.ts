import { useEffect, useRef } from 'react'

/** 每隔 ms 毫秒呼叫 fn；分頁在背景時暫停，回到前景時立即呼叫一次。 */
export function usePolling(fn: () => void, ms: number) {
  const latest = useRef(fn)
  latest.current = fn
  useEffect(() => {
    const run = () => {
      if (!document.hidden) latest.current()
    }
    const id = setInterval(run, ms)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', run)
    }
  }, [ms])
}
