import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initAnalytics } from './lib/analytics'
import { initInstall } from './lib/install'
import { startSync } from './lib/sync'
import { captureShare } from './lib/share'
import { track } from './lib/analytics'

// 다른 앱의 "공유"로 열렸으면 링크를 챙겨 새 레시피 화면으로 (라우터가 주소를 읽기 전에)
const shared = captureShare()
initAnalytics()
if (shared) track('share_received', { has_title: Boolean(shared.title) })
initInstall()
startSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
