// 借車搜尋紀錄：存在瀏覽器（localStorage），依登入使用者分開；mock 與真後端共用。
const RECENT_KEY = 'ntu-bike-recent-search'

export function createRecent(userKey: () => string | null) {
  const recentKey = () => `${RECENT_KEY}:${userKey() ?? 'guest'}`

  function readRecent(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(recentKey()) ?? '[]')
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
    } catch {
      return []
    }
  }

  /** 最近的搜尋關鍵字（新到舊，最多 5 筆）。 */
  async function listRecentSearches(): Promise<string[]> {
    return readRecent()
  }

  async function addRecentSearch(q: string): Promise<void> {
    const v = q.trim()
    if (!v) return
    try {
      localStorage.setItem(recentKey(), JSON.stringify([v, ...readRecent().filter((x) => x !== v)].slice(0, 5)))
    } catch {
      /* ignore */
    }
  }

  async function clearRecentSearches(): Promise<void> {
    try {
      localStorage.removeItem(recentKey())
    } catch {
      /* ignore */
    }
  }

  return { listRecentSearches, addRecentSearch, clearRecentSearches }
}
