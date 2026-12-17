import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { keepStorage, listenForInstall } from './lib/install'
import { openPaymentReturn, startPro } from './lib/pro'
import { startReports } from './lib/reports'
import { startPush } from './lib/push'
import { startSync } from './lib/sync'

listenForInstall()
keepStorage()
openPaymentReturn()
startPro()
startSync()
startReports()
startPush()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
