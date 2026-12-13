import type { Installment, Recurring } from '../types'
import { MONTHS_SHORT, addMonths, dateInMonth, monthDiff } from './dates'

export const EVERY_OPTIONS = [
  { value: 1, label: 'Her ay' },
  { value: 2, label: '2 ayda bir' },
  { value: 3, label: '3 ayda bir' },
  { value: 6, label: '6 ayda bir' },
  { value: 12, label: 'Yılda bir' },
]

/** Düzenli ödeme bu aya düşüyor mu? Aylıklar her ay; yıllık, 6 aylık gibiler `anchor` ayından itibaren aralıkla. */
export function dueInMonth(r: Pick<Recurring, 'every' | 'anchor'>, month: string): boolean {
  const every = r.every ?? 1
  if (every <= 1 || !r.anchor) return true
  const d = monthDiff(r.anchor, month)
  return d >= 0 && d % every === 0
}

/** `from` ayından (dahil) sonraki ilk ödeme ayı. */
export function nextDueMonth(r: Pick<Recurring, 'every' | 'anchor'>, from: string): string {
  const every = r.every ?? 1
  if (every <= 1 || !r.anchor) return from
  if (from <= r.anchor) return r.anchor
  return addMonths(r.anchor, Math.ceil(monthDiff(r.anchor, from) / every) * every)
}

/** "Yılda bir · 15 Mar", "6 ayda bir · 15 Oca, Tem" gibi kısa sıklık metni; aylıksa boş. */
export function everyText(r: Pick<Recurring, 'every' | 'anchor' | 'day'>): string {
  const every = r.every ?? 1
  if (every <= 1 || !r.anchor) return ''
  const label = EVERY_OPTIONS.find((o) => o.value === every)?.label ?? `${every} ayda bir`
  const first = Number(r.anchor.slice(5, 7)) - 1
  const months = Array.from({ length: Math.max(1, Math.floor(12 / every)) }, (_, i) => (first + i * every) % 12).sort((a, b) => a - b)
  return `${label} · ${r.day} ${months.map((m) => MONTHS_SHORT[m]).join(', ')}`
}

/**
 * Otomatik kaydedilecek aylar: `autoFrom` tarihinden (dahil) bugüne kadar günü gelmiş,
 * daha önce işlenmemiş aylar. Açılmadan önceki aylar kendiliğinden doldurulmaz.
 */
export function autoMonths(r: Recurring, today: string): string[] {
  if (!r.active || !r.autoFrom) return []
  const out: string[] = []
  for (let m = r.lastAuto ? addMonths(r.lastAuto, 1) : r.autoFrom.slice(0, 7); m <= today.slice(0, 7); m = addMonths(m, 1)) {
    const d = dateInMonth(m, r.day)
    if (d > today) break
    if (d >= r.autoFrom && dueInMonth(r, m)) out.push(m)
  }
  return out
}

/** Düzenli ödemenin her ay aynı tutarla belli sayıda süren hali: kredi, eğitim, cihaz taksiti gibi. */
export function installmentFromRecurring(
  r: Pick<Recurring, 'title' | 'amount' | 'day' | 'categoryId' | 'accountId' | 'person'>,
  count: number,
  startMonth: string,
  id: string,
  createdAt: number,
): Installment {
  return {
    id,
    title: r.title,
    total: r.amount * count,
    count,
    date: dateInMonth(startMonth, r.day),
    startMonth,
    categoryId: r.categoryId,
    accountId: r.accountId,
    person: r.person,
    createdAt,
  }
}
