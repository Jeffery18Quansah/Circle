import { NavLink, Outlet } from 'react-router-dom'
import { select } from '../lib/device'
import { useLiveQuery } from 'dexie-react-hooks'
import { CircleDot, HandCoins, Settings, type LucideIcon } from 'lucide-react'
import { loadAllSnapshots } from '../lib/circle'

const TABS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Circles', icon: CircleDot },
  { to: '/unpaid', label: 'Unpaid', icon: HandCoins },
  { to: '/settings', label: 'Settings', icon: Settings },
]

/** Wraps the three main screens and keeps the tab bar at the bottom. Detail screens sit outside it. */
export function TabLayout() {
  const unpaidCount = useLiveQuery(async () =>
    (await loadAllSnapshots()).reduce((n, s) => n + s.unpaid.length + s.owed.length, 0),
  ) ?? 0

  return (
    <>
      <Outlet />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="grid h-16 grid-cols-3">
          {TABS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end
                onClick={select}
                className={({ isActive }) =>
                  `flex h-full flex-col items-center justify-center gap-1 text-[12px] font-semibold transition-colors ${
                    isActive ? 'text-(--t-text)' : 'text-ink-faint'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="relative">
                      <Icon size={23} strokeWidth={isActive ? 2.5 : 2} aria-hidden />
                      {to === '/unpaid' && unpaidCount > 0 && (
                        <span className="tnum absolute -right-3 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-late px-1 text-[11px] font-bold text-white">
                          {unpaidCount > 99 ? '99+' : unpaidCount}
                          <span className="sr-only"> unpaid</span>
                        </span>
                      )}
                    </span>
                    {label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
