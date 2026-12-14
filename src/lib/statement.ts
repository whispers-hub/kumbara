import type { Account } from '../types'
import { addDays, addMonths, dateInMonth } from './dates'
import type { Entry } from './month'
import { sum } from './util'

/** Bir kredi kartı ekstresi: önceki kesimin ertesi günü → kesim günü (ikisi dahil). */
export interface Statement {
  cutoffMonth: string
  start: string
  cutoff: string
  due?: string
}

export function hasStatement(a: Account): boolean {
  return a.kind === 'credit' && !!a.cutoffDay
}

export function statementOf(a: Account, cutoffMonth: string): Statement {
  const cd = a.cutoffDay ?? 1
  const cutoff = dateInMonth(cutoffMonth, cd)
  const start = addDays(dateInMonth(addMonths(cutoffMonth, -1), cd), 1)
  // Son ödeme günü kesimden sonraysa aynı ay, değilse ertesi ay (kesim 25, son ödeme 5 → ertesi ayın 5'i).
  const due = a.dueDay ? dateInMonth(a.dueDay > cd ? cutoffMonth : addMonths(cutoffMonth, 1), a.dueDay) : undefined
  return { cutoffMonth, start, cutoff, due }
}

/** Kesimi geçmiş en son ekstrenin ayı. Kesim günü dönem hâlâ açık sayılır. */
export function lastClosedMonth(a: Account, today: string): string {
  const m = today.slice(0, 7)
  return dateInMonth(m, a.cutoffDay ?? 1) < today ? m : addMonths(m, -1)
}

/** Harcamalar ekstreyi artırır, karta yapılan iade/gelir azaltır. */
export function statementTotal(entries: Entry[]): number {
  return sum(entries.map((e) => (e.type === 'income' ? -e.amount : e.amount)))
}

export function paidKey(a: Pick<Account, 'id'>, s: Statement): string {
  return `stmt:${a.id}:${s.cutoff}`
}

/** `date` günü bu kartla yapılan alışverişin son ödeme günü; kesim ya da son ödeme günü girilmemişse yok. */
export function payDateFor(a: Account, date: string): string | undefined {
  if (!hasStatement(a) || !a.dueDay) return undefined
  const m = date.slice(0, 7)
  return statementOf(a, date <= dateInMonth(m, a.cutoffDay!) ? m : addMonths(m, 1)).due
}
