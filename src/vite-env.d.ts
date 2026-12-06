/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 設為 mock 時使用前端內建的假資料；未設定則連線真實後端。 */
  readonly VITE_API?: 'http' | 'mock'
  /** 後端 API 前綴，預設 /api（由 Vite proxy 轉到後端）。 */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
