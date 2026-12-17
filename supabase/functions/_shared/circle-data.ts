import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

/** A circle's online copy, in the shape src/lib/sms.ts works with. Null when it's deleted or not saved online. */
// deno-lint-ignore no-explicit-any
export async function loadCircle(db: SupabaseClient<any, any, any>, owner: string, circleId: string) {
  const mine = (table: string, columns: string) =>
    db.from(table).select(columns).eq('owner_id', owner).eq('circle_id', circleId).eq('deleted', false)
  const [circle, members, payments] = await Promise.all([
    db.from('circles').select('name, amount, currency, frequency, start_date, current_round, status')
      .eq('owner_id', owner).eq('id', circleId).eq('deleted', false).maybeSingle(),
    mine('members', 'id, circle_id, name, phone, position, joined_round, left_round, turns'),
    mine('payments', 'round, member_id, amount, fine'),
  ])
  for (const r of [circle, members, payments]) if (r.error) throw r.error
  if (!circle.data) return null

  const c = circle.data
  const optional = (x: unknown) => (x === null ? undefined : Number(x))
  // deno-lint-ignore no-explicit-any
  const rows = (r: { data: unknown }) => r.data as any[]
  return {
    circle: {
      name: c.name, amount: Number(c.amount), currency: c.currency, frequency: c.frequency,
      startDate: c.start_date, currentRound: c.current_round, status: c.status,
    },
    members: rows(members).map((m) => ({
      id: m.id, circleId: m.circle_id, name: m.name, phone: m.phone ?? undefined, position: m.position,
      joinedRound: m.joined_round ?? undefined, leftRound: m.left_round ?? undefined, turns: m.turns ?? undefined,
    })),
    payments: rows(payments).map((p) => ({ round: p.round, memberId: p.member_id, amount: optional(p.amount), fine: optional(p.fine) })),
  }
}
