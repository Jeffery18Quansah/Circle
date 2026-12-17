// src/lib/rounds.ts
const parseDay = (iso) => {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y, m - 1, d);
};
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
// src/lib/phone.ts
/** Country calling codes for currencies used in one country. Shared currencies (XOF, EUR) need a + number. */
const DIAL_CODE = {
	GHS: "233",
	NGN: "234",
	KES: "254",
	ZAR: "27",
	USD: "1",
	GBP: "44",
	INR: "91"
};
/**
* The full number as digits: country code first, no + or spaces.
* "024 123 4567" in a GHS circle becomes "233241234567". Returns null when it can't tell the country.
*/
function internationalNumber(phone, currency) {
	if (!phone) return null;
	const trimmed = phone.trim();
	const digits = trimmed.replace(/\D/g, "");
	if (digits.length < 7) return null;
	if (trimmed.startsWith("+")) return digits;
	if (digits.startsWith("00")) return digits.slice(2);
	const local = digits.replace(/^0/, "");
	if (local.length > 10) return local;
	const code = DIAL_CODE[currency];
	return code ? code + local : null;
}
// src/lib/sms.ts
/** "+233241234567" for a Ghanaian mobile number, otherwise null. Texts abroad cost many times more. */
function smsNumber(phone, currency) {
	const digits = internationalNumber(phone, currency);
	return digits && /^233[25]\d{8}$/.test(digits) ? `+${digits}` : null;
}
/** Everyone to text today. People whose "I've paid" is waiting for the organizer are left alone. */
function planSms(circle, everyone, payments, organizer, waiting = /* @__PURE__ */ new Set()) {
	const ledger = buildLedger(circle, everyone, payments);
	const due = dueDate(circle, circle.currentRound);
	const days = daysUntil(due);
	const planned = [];
	for (const m of everyone) {
		if (m.leftRound !== void 0 || waiting.has(m.id)) continue;
		const to = smsNumber(m.phone, circle.currency);
		if (!to) continue;
		const now = Math.max(ledger.thisRound.find((d) => d.member.id === m.id)?.balance ?? 0, 0);
		const missed = ledger.owed.filter((o) => o.member.id === m.id && daysUntil(dueDate(circle, o.round)) < 0);
		const earlier = round2(missed.reduce((sum, o) => sum + o.balance, 0));
		const message = {
			name: m.name,
			organizer,
			circle: circle.name,
			currency: circle.currency
		};
		if (now > 0 && days < 0) planned.push({
			memberId: m.id,
			round: circle.currentRound,
			kind: "late",
			to,
			text: smsText({
				...message,
				amount: round2(now + earlier)
			})
		});
		else if (now > 0 && days <= 1) planned.push({
			memberId: m.id,
			round: circle.currentRound,
			kind: "before",
			to,
			text: smsText({
				...message,
				amount: now,
				due,
				earlier
			})
		});
		else if (earlier > 0) planned.push({
			memberId: m.id,
			round: Math.max(...missed.map((o) => o.round)),
			kind: "late",
			to,
			text: smsText({
				...message,
				amount: earlier
			})
		});
	}
	return planned;
}
/**
* The text for one person when the organizer taps Send SMS: everything they owe, however far off the date is.
* Or why there isn't one.
*/
function remindSms(circle, everyone, payments, organizer, memberId) {
	const m = everyone.find((x) => x.id === memberId);
	if (!m) return "not_owing";
	const ledger = buildLedger(circle, everyone, payments);
	const now = Math.max(ledger.thisRound.find((d) => d.member.id === m.id)?.balance ?? 0, 0);
	const missed = ledger.owed.filter((o) => o.member.id === m.id);
	const earlier = round2(missed.reduce((sum, o) => sum + o.balance, 0));
	if (now + earlier <= 0) return "not_owing";
	const to = smsNumber(m.phone, circle.currency);
	if (!to) return "no_number";
	const round = now > 0 ? circle.currentRound : Math.max(...missed.map((o) => o.round));
	const due = dueDate(circle, round);
	const message = {
		name: m.name,
		organizer,
		circle: circle.name,
		currency: circle.currency
	};
	return {
		to,
		text: daysUntil(due) < 0 ? smsText({
			...message,
			amount: round2(now + earlier)
		}) : now > 0 ? smsText({
			...message,
			amount: now,
			due,
			earlier
		}) : smsText({
			...message,
			amount: earlier,
			due
		}),
		round
	};
}
/**
* Always fits one 160-character text. Letters like ɛ and signs like ₵ would cut that to 70 and double the price,
* so this is English in plain letters, with "GHS" for the currency.
*/
function smsText({ name, organizer, circle, currency, amount, due, earlier = 0 }) {
	const money = (x) => `${currency} ${Number.isInteger(x) ? x : x.toFixed(2)}`;
	const who = plain(firstName(name), 14) || "Hello";
	const group = plain(circle, 24) || "your susu";
	const from = plain(organizer, 18) || "your organizer";
	return `${due ? `${who}, please pay ${money(amount)} for ${group} by ${smsDay(due)}.${earlier > 0 ? ` You also owe ${money(earlier)} from before.` : ""}` : `${who}, your ${money(amount)} for ${group} is late. Please pay it soon.`} - ${from}, via Circle`;
}
const DAYS = [
	"Sun",
	"Mon",
	"Tue",
	"Wed",
	"Thu",
	"Fri",
	"Sat"
];
const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec"
];
const smsDay = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
const LETTERS = {
	ɛ: "e",
	Ɛ: "E",
	ɔ: "o",
	Ɔ: "O",
	ŋ: "n",
	Ŋ: "N",
	ƒ: "f",
	Ƒ: "F",
	ɖ: "d",
	Ɖ: "D",
	ɣ: "g",
	Ɣ: "G",
	ʋ: "v",
	Ʋ: "V"
};
/** Plain letters, digits and a few marks. No dots or slashes, so a name can't carry a link. */
function plain(text, max) {
	return text.replace(/[ɛƐɔƆŋŊƒƑɖƉɣƔʋƲ]/g, (l) => LETTERS[l]).normalize("NFD").replace(/[^A-Za-z0-9 '&-]/g, "").replace(/\s+/g, " ").trim().slice(0, max).trim();
}
export { planSms, remindSms, smsNumber, smsText };
