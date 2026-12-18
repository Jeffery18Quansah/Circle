// src/lib/rounds.ts
function formatMoney(amount, currency) {
	const whole = Number.isInteger(amount);
	try {
		return new Intl.NumberFormat("en", {
			style: "currency",
			currency,
			currencyDisplay: "narrowSymbol",
			minimumFractionDigits: whole ? 0 : 2,
			maximumFractionDigits: whole ? 0 : 2
		}).format(amount);
	} catch {
		return `${currency} ${amount.toLocaleString()}`;
	}
}
const parseDay = (iso) => {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y, m - 1, d);
};
const toISODay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function addPeriods(iso, freq, n) {
	const d = parseDay(iso);
	if (freq === "weekly") d.setDate(d.getDate() + 7 * n);
	else if (freq === "biweekly") d.setDate(d.getDate() + 14 * n);
	else {
		const day = d.getDate();
		d.setDate(1);
		d.setMonth(d.getMonth() + n);
		const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
		d.setDate(Math.min(day, lastDay));
	}
	return d;
}
const dueDate = (c, round) => addPeriods(c.startDate, c.frequency, round);
/** Whole days from today until d (negative = in the past). */
function daysUntil(d) {
	const today = /* @__PURE__ */ new Date();
	today.setHours(0, 0, 0, 0);
	const t = new Date(d);
	t.setHours(0, 0, 0, 0);
	return Math.round((t.getTime() - today.getTime()) / 864e5);
}
const firstName = (name) => name.trim().split(/\s+/)[0];
/** Was this member part of the circle in that round? */
const takesPartIn = (m, round) => (m.joinedRound ?? 0) <= round && (m.leftRound === void 0 || round < m.leftRound);
// src/lib/ledger.ts
const round2 = (x) => Math.round(x * 100) / 100;
/** The rounds this person collects in. Older records only have `position`. */
const turnsOf = (m) => m.turns?.length ? m.turns : [m.position];
/** Still holds this turn: removed people keep their old turns on record, but someone else has them now. */
const holds = (m, round) => turnsOf(m).includes(round) && (m.leftRound === void 0 || round < m.leftRound);
/** Every turn in payout order, with the people who collect in it. */
function buildTurns(everyone) {
	return [...new Set(everyone.flatMap((m) => turnsOf(m).filter((t) => holds(m, t))))].sort((a, b) => a - b).map((round) => ({
		round,
		holders: everyone.filter((m) => holds(m, round))
	}));
}
/** How many slots' worth someone pays each round: 1, 2 for two slots, ½ for a shared slot. */
function shareOf(memberId, turns) {
	let share = 0;
	for (const t of turns) if (t.holders.some((h) => h.id === memberId)) share += 1 / t.holders.length;
	return share;
}
/**
* Share for someone who has left: worked out from the turns they held, counting only people who left with them
* (a shared pair removed together still pays half each for the rounds they were in).
*/
function leftShare(m, everyone) {
	let share = 0;
	for (const t of turnsOf(m)) {
		const together = everyone.filter((o) => o.leftRound === m.leftRound && turnsOf(o).includes(t)).length;
		share += 1 / Math.max(together, 1);
	}
	return share;
}
function buildLedger(c, everyone, payments) {
	const turns = buildTurns(everyone);
	const shares = new Map(everyone.map((m) => [m.id, m.leftRound === void 0 ? shareOf(m.id, turns) : leftShare(m, everyone)]));
	const byKey = new Map(payments.map((p) => [`${p.round}:${p.memberId}`, p]));
	const due = (member, round) => {
		const base = takesPartIn(member, round) ? round2(c.amount * (shares.get(member.id) ?? 1)) : 0;
		const p = byKey.get(`${round}:${member.id}`);
		const fine = p?.fine ?? 0;
		const paid = p ? p.amount ?? base : 0;
		return {
			member,
			round,
			base,
			fine,
			due: round2(base + fine),
			paid,
			balance: round2(base + fine - paid)
		};
	};
	const owed = [];
	for (let round = 0; round < c.currentRound; round++) for (const m of everyone) {
		if (!takesPartIn(m, round)) continue;
		const d = due(m, round);
		if (d.balance > 0) owed.push(d);
	}
	const current = everyone.filter((m) => m.leftRound === void 0);
	const thisRound = c.status === "complete" ? [] : current.filter((m) => takesPartIn(m, c.currentRound)).map((m) => due(m, c.currentRound));
	return {
		turns,
		rounds: turns.length,
		pot: round2(c.amount * turns.length),
		shares,
		due,
		thisRound,
		owed
	};
}
/** "Ama", "Ama & Kofi" */
const turnName = (t, short = (n) => n) => t ? t.holders.map((h) => short(h.name)).join(" & ") : "-";
// src/lib/push-plan.ts
/** Today's date ('YYYY-MM-DD') in a time zone such as 'Africa/Accra'. Falls back to the runtime's own date. */
function todayIn(timezone, now = /* @__PURE__ */ new Date()) {
	if (timezone) try {
		return new Intl.DateTimeFormat("en-CA", {
			timeZone: timezone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit"
		}).format(now);
	} catch {}
	return toISODay(now);
}
const dayNumber = (iso) => {
	const [y, m, d] = iso.split("-").map(Number);
	return Date.UTC(y, m - 1, d) / 864e5;
};
/** Planned scheduled notifications for one circle. `today` is the organizer's date (see todayIn). */
function planPushNotifications(circle, everyone, payments, payoutRounds, prefs, today) {
	if (circle.status !== "active" || circle.sample) return [];
	const ledger = buildLedger(circle, everyone, payments);
	const round = circle.currentRound;
	const unpaidCount = ledger.thisRound.filter((d) => d.balance > 0).length;
	const totalMembers = ledger.thisRound.length;
	const due = dueDate(circle, round);
	const days = today ? dayNumber(toISODay(due)) - dayNumber(today) : daysUntil(due);
	const url = `/#/c/${circle.id}`;
	const planned = [];
	if (prefs.payouts && totalMembers > 0 && unpaidCount === 0 && days <= 0 && !payoutRounds.has(round)) {
		const recipient = turnName(ledger.turns[round], firstName) || "the recipient";
		planned.push({
			circleId: circle.id,
			round,
			kind: "payout_ready",
			title: `${circle.name}: time to pay out`,
			body: `Everyone has paid. Give ${recipient} ${formatMoney(ledger.pot, circle.currency)}, then record the payout.`,
			url,
			tag: `payout:${circle.id}:${round}`
		});
	}
	if (prefs.reminders && unpaidCount > 0) {
		const people = unpaidCount === 1 ? "1 person" : `${unpaidCount} people`;
		if (days === 1) planned.push({
			circleId: circle.id,
			round,
			kind: "due_soon",
			title: `${circle.name} due tomorrow`,
			body: `${people} still to pay for round ${round + 1}.`,
			url,
			tag: `due:${circle.id}:${round}:soon`
		});
		else if (days === 0) planned.push({
			circleId: circle.id,
			round,
			kind: "due_today",
			title: `${circle.name} due today`,
			body: `${people} still to pay for round ${round + 1}.`,
			url,
			tag: `due:${circle.id}:${round}:today`
		});
		else if (days < 0) planned.push({
			circleId: circle.id,
			round,
			kind: "overdue",
			title: `${circle.name} is overdue`,
			body: `${people} haven’t paid yet for round ${round + 1}.`,
			url,
			tag: `due:${circle.id}:${round}:overdue`
		});
	}
	return planned;
}
/** Notification copy when a member submits "I've paid" on the shared member page. */
function formatReportPush(opts) {
	return {
		title: `${firstName(opts.memberName) || "A member"} reported a payment`,
		body: `${formatMoney(opts.amount, opts.currency)} for ${opts.circleName} — tap to confirm.`,
		url: `/#/c/${opts.circleId}`,
		tag: `report:${opts.reportId}`
	};
}
/** To the organizer: a member paid online, and it's on its way to their account. */
function formatOnlinePaidPush(opts) {
	return {
		title: `${firstName(opts.memberName) || "A member"} paid online`,
		body: `${formatMoney(opts.amount, opts.currency)} for ${opts.circleName}. It's recorded for you, and paid to your account.`,
		url: `/#/c/${opts.circleId}`,
		tag: `online:${opts.reference}`
	};
}
/** To the member who paid, when they've signed in and proved their number. */
function formatPaymentReceiptPush(opts) {
	return {
		title: "Payment received",
		body: `Your ${formatMoney(opts.amount, opts.currency)} for ${opts.circleName} went through.`,
		url: "/#/groups",
		tag: `receipt:${opts.reference}`
	};
}
export { formatOnlinePaidPush, formatPaymentReceiptPush, formatReportPush, planPushNotifications, todayIn };
