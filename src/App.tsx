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
import Notifications from './screens/Notifications'
import Help from './screens/Help'
import Groups from './screens/Groups'
import Admin from './screens/Admin'
import { TabLayout } from './components/TabBar'
import { InstallPrompt } from './components/InstallPrompt'
import { UpdateBanner } from './components/UpdateBanner'

// HashRouter needs no server setup, and leaves /v/... free for the member page.
export default function App() {
  return (
    <HashRouter>
      <UpdateBanner />
      <InstallPrompt />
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
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/help" element={<Help />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/admin" element={<Admin />} />
        </Routes>
      </main>
    </HashRouter>
  )
}
