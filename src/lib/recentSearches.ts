// 最近搜尋：只存在本機瀏覽器，不送後端
const KEY = 'ntu-bike-recent-search'

export function listRecentSearches(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function addRecentSearch(q: string): void {
  const v = q.trim()
  if (!v) return
  try {
    localStorage.setItem(KEY, JSON.stringify([v, ...listRecentSearches().filter((x) => x !== v)].slice(0, 5)))
  } catch {
    /* 無法使用本機儲存時略過 */
  }
}

export function clearRecentSearches(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 略過 */
  }
}
