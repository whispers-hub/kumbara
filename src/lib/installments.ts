import type { Installment } from '../types'
import { addMonths, monthDiff } from './dates'
import { sum } from './util'

export interface Occurrence {
  month: string
  /** 1'den başlar */
  index: number
  amount: number
  /** Erken kapamada kalan tüm taksitleri tek seferde karşılayan satır */
  closing: boolean
}

export function instDay(inst: Installment): number {
  return Number(inst.date.slice(8, 10))
}

/** Küsurat ilk taksitlere birer kuruş olarak dağıtılır, toplam hep tutar. */
function amountAt(total: number, count: number, i: number): number {
  const base = Math.floor(total / count)
  return base + (i < total - base * count ? 1 : 0)
}

export function occurrences(inst: Installment): Occurrence[] {
  const close = inst.closedMonth
  const k = close ? monthDiff(inst.startMonth, close) : inst.count
  if (close && k < 0) return [{ month: close, index: 1, amount: inst.total, closing: true }]
  const list: Occurrence[] = []
  for (let i = 0; i < Math.min(k, inst.count); i++) {
    list.push({ month: addMonths(inst.startMonth, i), index: i + 1, amount: amountAt(inst.total, inst.count, i), closing: false })
  }
  if (close && k < inst.count) {
    const rest = Array.from({ length: inst.count - k }, (_, j) => amountAt(inst.total, inst.count, k + j))
    list.push({ month: close, index: k + 1, amount: sum(rest), closing: true })
  }
  return list
}

export function occurrenceInMonth(inst: Installment, month: string): Occurrence | undefined {
  if (!inst.closedMonth) {
    const i = monthDiff(inst.startMonth, month)
    if (i < 0 || i >= inst.count) return undefined
    return { month, index: i + 1, amount: amountAt(inst.total, inst.count, i), closing: false }
  }
  return occurrences(inst).find((o) => o.month === month)
}

/** Taksit o ay ödendi mi: geçmiş aylar ödenmiş sayılır, bu ay ve sonrası işaretlenince ödenir. */
export function isMonthPaid(inst: Pick<Installment, 'paidMonths'>, month: string, cur: string): boolean {
  return month < cur || !!inst.paidMonths?.includes(month)
}

/** İşaretliyse kaldırır, değilse ekler; geçmişte kalan işaretler atılır. */
export function togglePaidMonth(list: string[] | undefined, month: string, cur: string): string[] {
  const keep = (list ?? []).filter((m) => m >= cur && m !== month)
  return list?.includes(month) ? keep : [...keep, month].sort()
}

export interface Progress {
  paidCount: number
  paidAmount: number
  remaining: number
  monthly: number
  lastMonth: string
  finished: boolean
}

/** `ref` ayına kadar (o ay dahil) düşen taksitler ödenmiş sayılır. */
export function progress(inst: Installment, ref: string): Progress {
  const occ = occurrences(inst)
  const done = occ.filter((o) => o.month <= ref)
  const paidAmount = sum(done.map((o) => o.amount))
  return {
    paidCount: done.some((o) => o.closing) ? inst.count : done.length,
    paidAmount,
    remaining: inst.total - paidAmount,
    monthly: Math.round(inst.total / inst.count),
    lastMonth: occ[occ.length - 1].month,
    finished: paidAmount >= inst.total,
  }
}
