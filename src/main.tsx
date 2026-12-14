import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { listenForBackButton } from './lib/native'
import { initPurchases } from './lib/pro'
import { startSync } from './lib/sync'

listenForBackButton()
initPurchases()
startSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
