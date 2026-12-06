// 全站的「現在」以後端時間為準（與瀏覽器時鐘的差只在啟動時取一次）；mock 模式下兩者相同
let offset = 0

export const now = (): number => Date.now() + offset
export const nowDate = (): Date => new Date(now())

export function syncClock(serverIso: string): void {
  const t = new Date(serverIso).getTime()
  if (Number.isFinite(t)) offset = t - Date.now()
}
