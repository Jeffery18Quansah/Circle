// src/lib/rounds.ts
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
// src/lib/collect.ts
const DEFAULT_FEES = {
	circlePercent: 2,
	paystackPercent: 1.95,
	capMinor: null
};
/** Only circles in cedis: the organizer's Paystack payout is in Ghana. */
const COLLECT_CURRENCY = "GHS";
/** The smallest payment online, in pesewas (GH₵1). */
const MIN_PAYMENT_MINOR = 100;
/**
* The member pays the contribution plus fees, so the organizer gets exactly the contribution.
* Paystack takes its percentage from the whole payment, so the total is grossed up to cover it.
*/
function feesFor(amountMinor, fees) {
	const share = Math.round(amountMinor * fees.circlePercent / 100);
	const circleMinor = fees.capMinor === null ? share : Math.min(share, fees.capMinor);
	const totalMinor = Math.ceil((amountMinor + circleMinor) / (1 - fees.paystackPercent / 100) - 1e-9);
	return {
		amountMinor,
		circleMinor,
		totalMinor,
		feeMinor: totalMinor - amountMinor
	};
}
const toMinor = (x) => Math.round(x * 100);
/**
* What someone can still pay online for a round, in pesewas: what they owe, less online payments
* not recorded yet. 0 when they owe nothing, or the round isn't one they can pay for.
*/
function payable(c, everyone, payments, online, memberId, round) {
	const member = everyone.find((m) => m.id === memberId);
	if (!member || !Number.isInteger(round) || round < 0 || round > c.currentRound) return 0;
	if (round === c.currentRound && (c.status === "complete" || member.leftRound !== void 0)) return 0;
	if (!takesPartIn(member, round)) return 0;
	const balance = buildLedger(c, everyone, payments).due(member, round).balance;
	const pending = online.filter((o) => o.memberId === memberId && o.round === round).reduce((sum, o) => sum + toMinor(o.amount), 0);
	return Math.max(0, toMinor(balance) - pending);
}
/** Every round this person can pay for, oldest first. */
function payableRounds(c, everyone, payments, online, memberId) {
	const rounds = [];
	for (let round = 0; round <= c.currentRound; round++) {
		const minor = payable(c, everyone, payments, online, memberId, round);
		if (minor > 0) rounds.push({
			round,
			minor
		});
	}
	return rounds;
}
/** A plain check that an address could receive mail. Paystack checks it properly. */
const validEmail = (email) => {
	const e = email.trim();
	return e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
};
export { COLLECT_CURRENCY, DEFAULT_FEES, MIN_PAYMENT_MINOR, feesFor, internationalNumber, payable, payableRounds, validEmail };
