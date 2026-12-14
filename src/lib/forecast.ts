import type { Installment, Recurring } from '../types'
import type { Entry } from './month'
import { addMonths, daysBetween, daysInMonth } from './dates'
import { occurrenceInMonth, occurrences } from './installments'
import { dueInMonth } from './recurring'

/** Düzenli ödeme ve taksit dışındaki giderler: market, yemek, yakıt gibi günden güne değişenler. */
const isVariable = (e: Entry) => e.type === 'expense' && !e.inst && !e.tx?.recurringId

export interface DailyRate {
  daily: number
  /** history: geçmiş aylardan, thisMonth: geçmiş yoksa bu ayın gidişatından */
  basis: 'history' | 'thisMonth'
}

/**
 * Günlük değişken harcama. Bu aydan önceki son `n` ayın kayıtlarından hesaplanır; ilk kaydın günü
 * başlangıç sayılır (ay ortasında başlanmışsa eksik gün sayılmaz). Geçmiş yoksa bu ayın ilk kaydından
 * bugüne en az 7 gün geçmişse bu ayın hızı kullanılır.
 */
export function dailyRate(past: Entry[], thisMonth: Entry[], today: string, n = 3): DailyRate | undefined {
  const cur = today.slice(0, 7)
  const from = `${addMonths(cur, -n)}-01`
  const prior = past.filter((e) => e.date >= from && e.date < `${cur}-01`)
  if (prior.length) {
    const first = prior.reduce((a, e) => (e.date < a ? e.date : a), prior[0].date)
    const days = daysBetween(first, `${cur}-01`)
    if (days >= 7) {
      const total = prior.filter(isVariable).reduce((a, e) => a + e.amount, 0)
      return { daily: total / days, basis: 'history' }
    }
  }
  const mine = thisMonth.filter((e) => e.date <= today)
  if (!mine.length) return undefined
  const first = mine.reduce((a, e) => (e.date < a ? e.date : a), mine[0].date)
  const days = daysBetween(first, today) + 1
  if (days < 7) return undefined
  return { daily: mine.filter(isVariable).reduce((a, e) => a + e.amount, 0) / days, basis: 'thisMonth' }
}

export interface MonthEnd {
  /** Bugünkü kalan (gelir − gider) */
  now: number
  /** Ödenmemiş düzenli ödemeler ve alınmamış gelirler (gelir artı) */
  pending: number
  /** Ayın kalan günleri için tahmini değişken harcama */
  variable: number
  daysLeft: number
  end: number
}

export function monthEnd(now: number, pending: number, rate: DailyRate | undefined, today: string): MonthEnd {
  const daysLeft = daysInMonth(today.slice(0, 7)) - Number(today.slice(8, 10))
  const variable = rate ? Math.round(rate.daily * daysLeft) : 0
  return { now, pending, variable, daysLeft, end: now + pending - variable }
}

export interface FutureMonth {
  month: string
  income: number
  /** Düzenli giderler (kira, faturalar…) */
  fixed: number
  installment: number
  /** Tahmini değişken harcama */
  variable: number
  net: number
  /** Son taksidi bu aya düşenler */
  lastInstallments: string[]
}

/** `from` ayından sonraki `count` ay: düzenli gelir-giderler, taksitler ve aylık değişken harcama tahmini. */
export function futureMonths(recurring: Recurring[], insts: Installment[], variableMonthly: number, from: string, count: number): FutureMonth[] {
  const out: FutureMonth[] = []
  for (let k = 1; k <= count; k++) {
    const month = addMonths(from, k)
    let income = 0
    let fixed = 0
    for (const r of recurring) {
      if (!r.active || !dueInMonth(r, month)) continue
      if (r.type === 'income') income += r.amount
      else fixed += r.amount
    }
    let installment = 0
    const lastInstallments: string[] = []
    for (const i of insts) {
      const occ = occurrenceInMonth(i, month)
      if (!occ) continue
      installment += occ.amount
      if (occurrences(i).at(-1)?.month === month) lastInstallments.push(i.title)
    }
    const variable = Math.round(variableMonthly)
    out.push({ month, income, fixed, installment, variable, net: income - fixed - installment - variable, lastInstallments })
  }
  return out
}
