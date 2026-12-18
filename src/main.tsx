import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { keepStorage, listenForInstall } from './lib/install'
import { openPaymentReturn, startPro } from './lib/pro'
import { startProfile } from './lib/profile'
import { startReports } from './lib/reports'
import { startPush } from './lib/push'
import { startSync } from './lib/sync'
import { startOnlinePayments } from './lib/online'

listenForInstall()
keepStorage()
openPaymentReturn()
startPro()
startProfile()
startSync()
startReports()
startPush()
startOnlinePayments()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
