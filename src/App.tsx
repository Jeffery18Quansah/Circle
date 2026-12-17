import { HashRouter, Route, Routes } from 'react-router-dom'
import Home from './screens/Home'
import Unpaid from './screens/Unpaid'
import Settings from './screens/Settings'
import NewCircle from './screens/NewCircle'
import CircleDetail from './screens/CircleDetail'
import EditCircle from './screens/EditCircle'
import Paywall from './screens/Paywall'
import BackupScreen from './screens/Backup'
import Account from './screens/Account'
import { TabLayout } from './components/TabBar'
import { UpdateBanner } from './components/UpdateBanner'

// HashRouter needs no server setup, and leaves /v/... free for the member page.
export default function App() {
  return (
    <HashRouter>
      <UpdateBanner />
      <main className="mx-auto max-w-md">
        <Routes>
          {/* The three main screens share the bottom tab bar. */}
          <Route element={<TabLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/unpaid" element={<Unpaid />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="/new" element={<NewCircle />} />
          <Route path="/c/:id" element={<CircleDetail />} />
          <Route path="/c/:id/edit" element={<EditCircle />} />
          <Route path="/pro" element={<Paywall />} />
          <Route path="/backup" element={<BackupScreen />} />
          <Route path="/account" element={<Account />} />
        </Routes>
      </main>
    </HashRouter>
  )
}
