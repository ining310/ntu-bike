/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 後端 API 前綴，預設 /api（由 Vite proxy 轉到後端）。 */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
