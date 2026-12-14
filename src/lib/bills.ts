import type { Category } from '../types'
import type { Entry } from './month'
import { fold, stripTags } from './text'

export function isBillCategory(c: Pick<Category, 'id' | 'name' | 'type'>): boolean {
  return c.type === 'expense' && (c.id === 'c-fatura' || fold(c.name).includes('fatura'))
}

export interface Bill {
  name: string
  /** `months` sırasıyla ay ay tutar */
  byMonth: number[]
  /** Tutarı olan en son ayın sırası */
  last: number
}

/**
 * Fatura kategorilerindeki giderler, faturaya göre: düzenli ödemeden geldiyse onun adı, değilse açıklama
 * (etiketler çıkarılır), açıklama yoksa kategori adı. Aynı ad büyük-küçük harf ve Türkçe harf farkıyla birleşir.
 */
export function billGroups(entries: Entry[], months: string[], billCats: Set<string>, recTitle: Map<string, string>, catName: Map<string, string>): Bill[] {
  const idx = new Map(months.map((m, i) => [m, i]))
  const map = new Map<string, Bill>()
  for (const e of entries) {
    const i = idx.get(e.date.slice(0, 7))
    if (e.type !== 'expense' || e.inst || i === undefined || !billCats.has(e.categoryId)) continue
    const name = (e.tx?.recurringId && recTitle.get(e.tx.recurringId)) || stripTags(e.note) || catName.get(e.categoryId) || 'Fatura'
    const key = fold(name)
    let b = map.get(key)
    if (!b) map.set(key, (b = { name, byMonth: months.map(() => 0), last: -1 }))
    b.byMonth[i] += e.amount
    b.last = Math.max(b.last, i)
  }
  return [...map.values()].sort((a, b) => b.last - a.last || b.byMonth[b.last] - a.byMonth[a.last])
}

/** Değişim yüzdesi; önceki tutar yoksa undefined. */
export function change(now: number, before: number): number | undefined {
  return before > 0 ? Math.round(((now - before) / before) * 100) : undefined
}
