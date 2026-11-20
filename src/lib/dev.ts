// 展示模式：略過營運時間限制，並可模擬還車定位。僅供展示與開發使用。
const KEY = 'ntu-bike-dev'

export function isDevMode(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function setDevMode(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}
