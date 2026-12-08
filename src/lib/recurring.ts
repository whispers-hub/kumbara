import type { Installment, Recurring } from '../types'
import { addMonths, dateInMonth } from './dates'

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
    if (d >= r.autoFrom) out.push(m)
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
