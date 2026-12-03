/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 設為 http 時連線真實後端；未設定則使用 mock。 */
  readonly VITE_API?: 'http' | 'mock'
  /** 後端 API 前綴，預設 /api（由 Vite proxy 轉到後端）。 */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
