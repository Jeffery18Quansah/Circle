// Writes the legal pages into public/legal/ from the text below: `node scripts/legal.mjs`.
// Change the words here, not in the HTML files, then run it again.
import fs from 'node:fs'

const CONTACT = 'boronlabs.world@gmail.com'
const UPDATED = '18 December 2026'
const mail = `<a href="mailto:${CONTACT}">${CONTACT}</a>`

const pages = {
  privacy: {
    title: 'Privacy policy',
    lead: 'What Circle keeps about you, where it goes, and what you can ask us to do with it.',
    body: `
<div class="summary">
  <h2>In short</h2>
  <ul>
    <li>Without an account, your circles stay on your phone. We never see them.</li>
    <li>With an account, we keep a copy online so they come back on a new phone.</li>
    <li>We don't sell your information or show you ads.</li>
    <li>Payments go through Paystack. We never see card numbers or mobile money PINs.</li>
  </ul>
</div>

<h2>Who we are</h2>
<p>Circle is made by Boron Labs in Ghana. We decide how the information described here is used, and you can reach us at ${mail}. We follow Ghana's Data Protection Act, 2012 (Act 843).</p>

<h2>What we keep, and why</h2>
<table>
  <tr><th>What</th><th>Why</th></tr>
  <tr><td>Your circles: names, amounts, members' names and phone numbers, who has paid, payouts, notes and proof you add</td><td>To run your circle. Kept only on your phone unless you sign in, then also on our servers so you can sign in on another phone.</td></tr>
  <tr><td>Your email address</td><td>To sign you in with a code, and for Pro and payment receipts.</td></tr>
  <tr><td>Phone numbers you confirm with a texted code</td><td>To show you the circles you're in, to let mobile money payouts go only to a number that's yours, and to tell you when your payment arrives.</td></tr>
  <tr><td>Your payout account: bank or network, the last 4 digits, and the account name</td><td>To send members' online payments to you. The full number is kept by Paystack.</td></tr>
  <tr><td>Online payments: who paid, for which round, how much, and the time</td><td>To record them in the organizer's books and to deal with questions or disputes.</td></tr>
  <tr><td>An email a member gives when paying (optional)</td><td>So Paystack can send them a receipt.</td></tr>
  <tr><td>Notification settings and a code for each phone that allows them</td><td>To send the reminders and payment notices you turned on.</td></tr>
  <tr><td>Texts sent from Circle: the number, the words and whether it arrived</td><td>To send reminders the organizer asked for, keep to the monthly limit and fix failed texts.</td></tr>
</table>
<p>We don't use advertising or tracking cookies. Circle saves a few settings on your phone (like whether you've seen a tip) so it remembers them.</p>

<h2>Member pages</h2>
<p>An organizer can share a link to a page for their circle. Anyone with that link can see the circle's name, the members' names, the payout order and who has paid. Phone numbers are not shown. The organizer can turn the link off at any time, and the page is kept out of search engines.</p>

<h2>Who else handles it</h2>
<p>We use these companies to run Circle. Each only gets what it needs for its part:</p>
<ul>
  <li><b>Supabase</b>: our database, sign-in and server functions.</li>
  <li><b>Vercel</b>: serves the app's pages.</li>
  <li><b>Paystack</b>: takes payments and pays organizers. Card and mobile money details go straight to Paystack. See <a href="https://paystack.com/gh/privacy">Paystack's privacy policy</a>.</li>
  <li><b>Africa's Talking</b>: sends text messages (reminders and number codes).</li>
  <li><b>Your phone's push service</b> (Google, Apple or Mozilla): delivers notifications.</li>
</ul>
<p>Some of these keep information outside Ghana. We only use providers that protect it to a standard at least as strong as this policy. We share information with authorities only when the law requires it.</p>

<h2>How long we keep it</h2>
<ul>
  <li>Your account and circles: until you delete them or ask us to.</li>
  <li>Records of payments: 6 years, because the law requires financial records to be kept.</li>
  <li>Number codes: they stop working after 10 minutes. Records of texts sent: as long as your account.</li>
</ul>

<h2>Your rights</h2>
<p>You can ask us to show you what we hold about you, correct it, delete it, or stop using it. Email ${mail} from the address you sign in with and we'll answer within 30 days. Deleting your account removes your circles from our servers; copies on your phone stay until you clear them. If you're unhappy with how we've handled your information, you can complain to Ghana's <a href="https://dataprotection.org.gh">Data Protection Commission</a>.</p>
<p>If you're a member and an organizer added your number, you can ask the organizer to remove it, or ask us.</p>

<h2>Keeping it safe</h2>
<p>Information is sent encrypted, and each organizer's data can only be read by their account. Number codes are stored scrambled and expire in 10 minutes. No system is perfect: if something goes wrong that affects you, we'll tell you and the Data Protection Commission as the law requires.</p>

<h2>Children</h2>
<p>Circle is for people aged 18 and over.</p>

<h2>Changes</h2>
<p>If we change this policy in a way that matters, we'll say so in the app before it takes effect.</p>`,
  },

  terms: {
    title: 'Terms of service',
    lead: 'The agreement between you and Circle when you use the app.',
    body: `
<div class="summary">
  <h2>In short</h2>
  <ul>
    <li>Circle is a tool to keep your susu's records and remind people. The circle itself is an agreement between its members and organizer, not with us.</li>
    <li>Circle never holds your money. Online payments go through Paystack to the organizer's own account.</li>
    <li>Be honest in what you record, and only add people who agreed to be in your circle.</li>
  </ul>
</div>

<h2>1. About these terms</h2>
<p>Circle is run by Boron Labs in Ghana ("we"). By using Circle you agree to these terms, the <a href="/legal/privacy.html">privacy policy</a> and the <a href="/legal/payments.html">payments and refunds policy</a>. You must be 18 or older.</p>

<h2>2. What Circle does</h2>
<p>Circle helps an organizer keep the records of a rotating savings group (a susu): who is in it, who has paid, and who collects when. It can send reminders, share a page for members, and let members pay online. Without an account everything stays on your phone; with an account a copy is kept online.</p>

<h2>3. Circle isn't a bank or a party to your circle</h2>
<p>We don't hold, invest, lend or guarantee anyone's money, and we're not a member of any circle. Whether members pay, and whether the organizer pays out, is between them. We can't recover money from a member or organizer who doesn't keep their word, though we'll help with the records we have.</p>

<h2>4. Your account</h2>
<p>Keep access to your email safe: anyone who can read it can sign in. Tell us at ${mail} if you think someone else has used your account.</p>

<h2>5. Organizers</h2>
<ul>
  <li>Only add people who agreed to join, and only with numbers they gave you for this.</li>
  <li>Record payments truthfully. The member page shows members what you recorded.</li>
  <li>Send reminders only to members of your circle, about the circle.</li>
  <li>If you take payments online, the payout account must be yours, in your own name or a number you confirmed with a code.</li>
</ul>

<h2>6. Things you mustn't do</h2>
<p>Don't use Circle for fraud, pyramid or Ponzi schemes, money laundering, or anything illegal; to harass people or send spam; to pretend to be someone else; or to try to break or overload the service. We may suspend or close an account that does, and report it where the law requires.</p>

<h2>7. Payments, fees and Pro</h2>
<p>Members who pay online pay a fee on top of their contribution, as shown before they pay. Circle Pro is a pass for a month or a year, paid once; it doesn't renew by itself. The details, and when money can be returned, are in the <a href="/legal/payments.html">payments and refunds policy</a>.</p>

<h2>8. Texts and notifications</h2>
<p>Texts are sent through Africa's Talking and notifications through your phone's push service. We can't promise every one arrives on time. There's a monthly limit on texts per organizer.</p>

<h2>9. Your content</h2>
<p>What you put in Circle is yours. You let us store it and show it to the people you share it with, only to run the service.</p>

<h2>10. Changes and availability</h2>
<p>We keep improving Circle and may change or stop features. We try to keep it running but can't promise it will never be down. Keep your own backup (Settings → Backup) if your records matter to you.</p>

<h2>11. Responsibility</h2>
<p>Circle is provided as it is. As far as the law allows, we're not responsible for losses from a circle's members or organizer not paying, from mistakes in what someone recorded, or from the service being unavailable. If we are responsible, our total liability is limited to what you paid us in the 12 months before the claim. Nothing here limits rights you have by law as a consumer.</p>

<h2>12. Ending</h2>
<p>You can stop using Circle at any time and ask us to delete your account. We may close accounts that break these terms; we'll tell you why unless the law stops us.</p>

<h2>13. Law and disputes</h2>
<p>These terms are governed by the laws of Ghana. Tell us first at ${mail} and we'll try to sort it out; if we can't, the courts of Ghana decide.</p>

<h2>14. Changes to these terms</h2>
<p>If we change these terms in a way that matters, we'll tell you in the app before it takes effect. Using Circle after that means you accept them.</p>`,
  },

  payments: {
    title: 'Payments and refunds',
    lead: 'How paying online works, what it costs, when organizers get the money, and when it can come back.',
    body: `
<div class="summary">
  <h2>In short</h2>
  <ul>
    <li>Members pay with mobile money or card through Paystack. The organizer gets the full contribution.</li>
    <li>The member pays a small fee on top, shown before they pay.</li>
    <li>Circle never holds the money: Paystack pays it to the organizer, usually the next working day.</li>
  </ul>
</div>

<h2>Paying a contribution online</h2>
<p>If the organizer has turned it on, the member page shows a Pay button. Payments are in Ghana cedis (GH₵), at least GH₵1, and no more than what's still owed for that round. Paystack takes the payment; Circle never sees card numbers or mobile money PINs.</p>

<h2>Fees</h2>
<p>The organizer receives exactly the contribution. On top, the member pays Paystack's fee (1.95%) and Circle's fee (2%). For example:</p>
<table>
  <tr><th>Contribution</th><th>Fees</th><th>Member pays</th></tr>
  <tr><td>GH₵50.00</td><td>GH₵2.02</td><td>GH₵52.02</td></tr>
  <tr><td>GH₵200.00</td><td>GH₵8.06</td><td>GH₵208.06</td></tr>
</table>
<p>The exact amount is always shown before you pay. Setting up online payments is free for organizers.</p>

<h2>When the organizer gets it</h2>
<p>Paystack pays the organizer's mobile money wallet or bank account, usually the next working day. The payment is added to the circle's records automatically, and both the member and organizer are notified. Paying the organizer directly and tapping "I paid the organizer directly" still works as before.</p>

<h2>Payout accounts</h2>
<p>An organizer's payout account must be theirs: a mobile money number they confirmed with a texted code, or a bank account whose name they confirmed. A change takes effect only once they confirm it.</p>

<h2>Refunds for contributions</h2>
<p>A contribution goes to the organizer, so a refund normally comes from them.</p>
<ul>
  <li><b>Paid too much, twice, or into the wrong circle:</b> ask the organizer to send it back or count it towards your next round. If that doesn't work, email ${mail} within 30 days with the payment reference and we'll help, including asking Paystack to reverse it where that's still possible.</li>
  <li><b>Charged but not shown as paid:</b> it may take a few minutes. If it still isn't shown after an hour, email us with the reference and we'll check with Paystack.</li>
  <li><b>A payment you didn't make:</b> contact your bank or mobile money provider and email us straight away.</li>
</ul>
<p>When a payment is reversed or refunded in full, the fees are returned as far as Paystack returns them; otherwise fees for a completed payment aren't refunded.</p>

<h2>Leaving a circle and payouts</h2>
<p>Whether you get your contributions back if you leave, and when you collect, is agreed within your circle. Circle records it but doesn't decide it.</p>

<h2>Circle Pro</h2>
<p>Pro is a pass for one month or one year, paid once with mobile money or card; it doesn't renew by itself. If Pro didn't start after you paid, or you were charged twice, email us and we'll fix it or refund you. If you change your mind, ask within 7 days of buying and we'll refund you in full.</p>

<h2>Disputes and chargebacks</h2>
<p>Please talk to us before disputing a payment with your bank: we can usually sort it out faster. If a payment is disputed, we may share the payment record with Paystack and the bank to resolve it.</p>

<h2>Contact</h2>
<p>${mail}. Include the payment reference (it starts with "pay-") if you have it.</p>`,
  },
}

const links = [['privacy', 'Privacy policy'], ['terms', 'Terms of service'], ['payments', 'Payments and refunds']]

const page = (key, { title, lead, body }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#2547D0" />
  <link rel="icon" href="/circle-app-icon.svg" type="image/svg+xml" />
  <title>${title} · Circle</title>
  <meta name="description" content="${lead}" />
  <meta property="og:title" content="${title} · Circle" />
  <meta property="og:description" content="${lead}" />
  <meta property="og:image" content="https://circle.boronlabs.app/og-app.png" />
  <link rel="stylesheet" href="/legal/legal.css" />
</head>
<body>
  <header><div class="wrap">
    <a class="home" href="/"><img src="/circle-app-icon.svg" alt="" />Circle</a>
    <h1>${title}</h1>
    <p>${lead}</p>
  </div></header>
  <main class="wrap">
${body.trim()}
    <p class="muted">Last updated ${UPDATED}.</p>
    <nav class="others">${links.filter(([k]) => k !== key).map(([k, t]) => `<a href="/legal/${k}.html">${t}</a>`).join('')}<a href="/">Open Circle</a></nav>
  </main>
</body>
</html>
`

fs.mkdirSync('public/legal', { recursive: true })
for (const [key, p] of Object.entries(pages)) fs.writeFileSync(`public/legal/${key}.html`, page(key, p))
console.log('wrote', Object.keys(pages).join(', '))
