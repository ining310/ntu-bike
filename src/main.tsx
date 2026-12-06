import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import * as api from './api'
import App from './App'
import { AppProvider } from './context/App'
import { syncClock } from './lib/clock'

// 先與後端對時再顯示畫面
async function start() {
  await Promise.race([
    api.getServerTime().then(syncClock),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]).catch(() => undefined)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <AppProvider>
          <App />
        </AppProvider>
      </BrowserRouter>
    </StrictMode>,
  )
}

start()
