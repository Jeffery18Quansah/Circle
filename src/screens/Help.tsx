import type { ReactNode } from 'react'
import { LegalLinks } from '../components/Legal'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronDown, CircleCheck, HandCoins, ListOrdered, Plus, UserPlus, type LucideIcon } from 'lucide-react'
import { BRAND } from '../lib/theme'
import { goBack } from '../lib/nav'
import { pushConfigured } from '../lib/push'
import { PatternBand } from '../components/Art'
import { IconButton, PageTitle } from '../components/ui'

// Plain text kept inside the app, so it works offline and stays in step with each version.

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Plus, title: 'Create a circle', body: 'Give it a name, say how much each person pays, how often (weekly, every two weeks or monthly), and the day of the first collection.' },
  { icon: UserPlus, title: 'Add the members', body: 'Add everyone’s name. A phone number is optional, but lets you remind them by SMS or WhatsApp.' },
  { icon: ListOrdered, title: 'Set the payout order', body: 'Drag names into order, or tap Draw to pick at random. The person at the top of the ring collects this round.' },
  { icon: CircleCheck, title: 'Tick people as they pay', body: 'Open the circle and tap a name when that person pays. Tap again if you made a mistake.' },
  { icon: HandCoins, title: 'Pay out', body: 'Once everyone has paid, tap Pay out to record who collected. Circle moves on to the next round and the next person.' },
]

const TOPICS: { title: string; body: ReactNode }[] = [
  {
    title: 'Someone paid only part',
    body: <>Swipe their name left and tap <b>Part pay</b>. Enter what they gave you, and Circle keeps track of what’s left. When they pay the rest, tap their name as usual.</>,
  },
  {
    title: 'Two turns, or sharing one turn',
    body: <>When setting the order, tap <b>⋯</b> next to a name. <b>Two slots</b>: that person pays twice each round and collects twice. <b>Shared slot</b>: two people share one turn, each pays half and gets half of that payout.</>,
  },
  {
    title: 'Late fines and the organizer’s cut',
    body: <>When you create a circle you can set an organizer’s cut, as an amount or a percentage of the pot. It comes out of each payout. To fine someone who paid late, swipe their name left, tap <b>Part pay</b>, and add a <b>Late fine</b>. Fines go to the organizer.</>,
  },
  {
    title: 'Who still owes',
    body: <>The <b>Unpaid</b> tab lists everyone who owes, across all your circles. People who have already collected their payout come first, because they’re the ones most worth chasing.</>,
  },
  {
    title: 'Reminding people',
    body: <>Tap the bell, or swipe a name left and tap <b>Remind</b>. You can send an <b>SMS</b> straight from Circle, signed with your name; open <b>WhatsApp</b> with the message already typed; or post one message in the group chat. SMS needs Pro and works with Ghana mobile numbers. Nobody gets more than one SMS an hour.</>,
  },
  {
    title: 'Automatic SMS',
    body: <>With Pro, open a circle, tap <b>⋯</b> and turn on <b>Automatic SMS</b>. Circle then texts people who still owe on the day before collection, and once more if they’re late. Texts go out in the morning.</>,
  },
  {
    title: 'Member links and “I’ve paid”',
    body: <>When you’re signed in, updates you share include a link. Members open it to see who has paid, whose turn it is and what changed. Nobody can change anything from it. A member who has paid can tap their name to tell you; you’ll see it in the circle and confirm it. To stop a link working, open the circle, tap <b>⋯</b>, then <b>Member link</b>.</>,
  },
  {
    title: 'Members paying in the app',
    body: <>New, and free for you. Open a circle in GH₵, tap <b>⋯</b>, then <b>Payments online</b>. Choose your mobile money number (we text it a code first, so money can’t go to a mistyped number) or your bank account, and check the name Paystack shows is yours. Members then see a <b>Pay</b> button when they tap their name on the member link. They pay by mobile money or card, Circle records it for you, and the money goes to your account, usually the next working day. You get the full contribution; members pay a small fee on top.</>,
  },
  {
    title: 'Seeing the groups you’re in',
    body: <>In someone else’s circle? Sign in, go to <b>Settings</b>, then <b>My groups</b>, and confirm your phone number with a texted code. Every circle where an organizer saved that number shows up there and on your Home screen. Turn on notifications to hear when a payment you make goes through.</>,
  },
  {
    title: 'Quick actions',
    body: <>Swipe a circle or a name to the left to see quick actions, like Share, Remind, Part pay and Paid. Tap anywhere else to close them.</>,
  },
  {
    title: 'Statements, history and spreadsheets',
    body: <>In a circle, tap <b>⋯</b>. <b>History</b> shows every change. <b>Statements</b> (Pro) sends one person their own record. <b>Export spreadsheet</b> gives you every payment in a file. You can also change the reminder language there.</>,
  },
  {
    title: 'Free and Pro',
    body: <>Circle is free for one circle at a time. <b>Pro</b> adds unlimited circles, member statements and SMS reminders. You pay once, by mobile money or card, for a month or a year. It doesn’t renew by itself.</>,
  },
  {
    title: 'Where your records are kept',
    body: <>Your circles are saved on this phone and work without a connection. <b>Sign in</b> under Settings to also save them online, so they’re safe if you lose your phone and you can use another one. You can also save a <b>Backup</b> file and keep it somewhere safe, like your own WhatsApp chat.</>,
  },
  ...(!pushConfigured ? [] : [{
    title: 'Notifications',
    body: <>Sign in, then go to <b>Settings › Notifications</b> to get alerts when a collection is coming, when a member says they’ve paid, and when a round is ready to pay out. On an iPhone, add Circle to your home screen first.</>,
  }]),
  {
    title: 'Adding Circle to your home screen',
    body: <>Circle opens like an app from your home screen. On Android, open your browser’s menu and tap <b>Add to Home screen</b> or <b>Install app</b>. On an iPhone, tap <b>Share</b> in Safari, then <b>Add to Home Screen</b>.</>,
  },
]

export default function Help() {
  const navigate = useNavigate()
  return (
    <div className="pb-safe flex min-h-dvh flex-col">
      <PatternBand theme={BRAND}>
        <div className="pt-safe px-5 pb-8">
          <header className="flex h-12 items-center">
            <IconButton label="Back" onClick={() => goBack(navigate, '/settings')} className="-ml-2">
              <ArrowLeft size={22} />
            </IconButton>
          </header>
          <div className="mt-3">
            <PageTitle title="How Circle works" subtitle="Run your susu without the notebook." />
          </div>
        </div>
      </PatternBand>

      <div className="px-5 pt-8 pb-10">
        <h2 className="font-display text-[20px] font-semibold">In five steps</h2>
        <ol className="mt-4 space-y-5">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="flex gap-3.5">
              <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-(--t-soft) text-(--t-text)">
                <Icon size={20} aria-hidden />
                <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-(--t) text-[12px] font-bold text-(--t-on)">{i + 1}</span>
              </span>
              <span className="min-w-0 pt-0.5">
                <span className="block text-[17px] font-semibold">{title}</span>
                <span className="mt-0.5 block text-[15px] leading-snug text-ink-soft">{body}</span>
              </span>
            </li>
          ))}
        </ol>

        <h2 className="mt-10 font-display text-[20px] font-semibold">More about…</h2>
        <div className="mt-3 overflow-hidden rounded-[22px] bg-surface">
          {TOPICS.map(({ title, body }) => (
            <details key={title} className="group border-b-2 border-page last:border-0">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 text-[17px] font-medium active:bg-line [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{title}</span>
                <ChevronDown size={18} className="shrink-0 text-ink-faint transition group-open:rotate-180" aria-hidden />
              </summary>
              <p className="px-4 pb-4 text-[15px] leading-relaxed text-ink-soft [&_b]:font-semibold [&_b]:text-ink">{body}</p>
            </details>
          ))}
        </div>
        <div className="mt-8"><LegalLinks /></div>
      </div>
    </div>
  )
}
