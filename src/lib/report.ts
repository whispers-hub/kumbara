import type { Entry } from './month'
import { addMonths } from './dates'

export type Period = 'last12' | 'thisYear' | 'lastYear'

export interface MonthTotals {
  month: string
  income: number
  expense: number
  net: number
}

/** Raporun ayları; gelecek aylar (taksitlerin ileriye düşen payı) dahil edilmez. */
export function periodMonths(period: Period, cur: string): string[] {
  const year = Number(cur.slice(0, 4))
  const first = period === 'last12' ? addMonths(cur, -11) : `${period === 'lastYear' ? year - 1 : year}-01`
  const last = period === 'lastYear' ? `${year - 1}-12` : cur
  const out: string[] = []
  for (let m = first; m <= last; m = addMonths(m, 1)) out.push(m)
  return out
}

export function monthlyTotals(entries: Entry[], months: string[]): MonthTotals[] {
  const map = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0, net: 0 }]))
  for (const e of entries) {
    const t = map.get(e.date.slice(0, 7))
    if (!t) continue
    if (e.type === 'income') t.income += e.amount
    else t.expense += e.amount
  }
  for (const t of map.values()) t.net = t.income - t.expense
  return [...map.values()]
}

export interface PeriodStats {
  income: number
  expense: number
  net: number
  /** İlk kaydın olduğu aydan itibaren sayılan ay */
  activeMonths: number
  avgExpense: number
  avgIncome: number
  /** Gelirin yüzde kaçı arttı; gelir yoksa undefined */
  savingRate?: number
}

export function periodStats(totals: MonthTotals[]): PeriodStats {
  const first = totals.findIndex((t) => t.income || t.expense)
  const activeMonths = first < 0 ? 0 : totals.length - first
  const income = totals.reduce((a, t) => a + t.income, 0)
  const expense = totals.reduce((a, t) => a + t.expense, 0)
  return {
    income,
    expense,
    net: income - expense,
    activeMonths,
    avgExpense: activeMonths ? Math.round(expense / activeMonths) : 0,
    avgIncome: activeMonths ? Math.round(income / activeMonths) : 0,
    savingRate: income > 0 ? Math.round(((income - expense) / income) * 100) : undefined,
  }
}

export interface CategoryTotal {
  categoryId: string
  total: number
  byMonth: number[]
}

/** Gider kategorileri, en çok harcanandan aza; `byMonth` ay ay tutarlar (`months` sırasıyla). */
export function categoryTotals(entries: Entry[], months: string[]): CategoryTotal[] {
  const idx = new Map(months.map((m, i) => [m, i]))
  const map = new Map<string, CategoryTotal>()
  for (const e of entries) {
    const i = idx.get(e.date.slice(0, 7))
    if (e.type !== 'expense' || i === undefined) continue
    let c = map.get(e.categoryId)
    if (!c) map.set(e.categoryId, (c = { categoryId: e.categoryId, total: 0, byMonth: months.map(() => 0) }))
    c.total += e.amount
    c.byMonth[i] += e.amount
  }
  return [...map.values()].sort((a, b) => b.total - a.total)
}

/** Eksen için 0'dan başlayan, yuvarlak 3–5 çizgi (kuruş). */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0]
  const lira = max / 100
  const raw = lira / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5, 10].find((s) => s * pow >= raw) ?? 10) * pow
  const out: number[] = []
  for (let v = 0; v < lira + step * 0.999; v += step) out.push(Math.round(v * 100))
  return out
}

const compactFmt = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 })

/** Eksen etiketi: 10.000 altı tam, üstü kısa (12 B, 1,2 Mn). */
export function axisLabel(kurus: number): string {
  const lira = Math.round(kurus / 100)
  return lira < 10_000 ? lira.toLocaleString('tr-TR') : compactFmt.format(lira)
}
