import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// 連線真實後端時，/api 轉到後端（預設 127.0.0.1:3001，可用 NTUBIKE_API_PORT 調整）
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
// 保留瀏覽器的 Host，後端才能以 Origin 與 Host 比對來擋跨站請求
const proxy = {
  '/api': {
    target: `http://127.0.0.1:${env.NTUBIKE_API_PORT ?? 3001}`,
    configure: (p: { on: (event: 'proxyReq', fn: (req: { setHeader: (k: string, v: string) => void }, orig: { headers: { host?: string } }) => void) => void }) =>
      p.on('proxyReq', (req, orig) => orig.headers.host && req.setHeader('host', orig.headers.host)),
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy },
  preview: { proxy },
})
