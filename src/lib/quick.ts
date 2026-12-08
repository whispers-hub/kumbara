import type { Person, Template, Transaction, TxType } from '../types'

export interface QuickPick {
  key: string
  type: TxType
  title: string
  amount: number
  categoryId: string
  accountId?: string
  person?: Person
  pinned: boolean
}

const norm = (s: string) => s.trim().toLocaleLowerCase('tr-TR')
const pickKey = (type: TxType, categoryId: string, title: string) => `${type}|${categoryId}|${norm(title)}`
export function findTemplate(templates: Template[], type: TxType, categoryId: string, title: string): Template | undefined {
  const k = pickKey(type, categoryId, title)
  return templates.find((t) => pickKey(t.type, t.categoryId, t.title) === k)
}

const newer = (a: Transaction, b: Transaction) => a.date > b.date || (a.date === b.date && a.createdAt > b.createdAt)

/**
 * Önce kullanıcının şablonları, sonra `since` tarihinden beri en az iki kez aynı açıklamayla
 * girilmiş kayıtlar (son girilen tutarla). Düzenli ödeme kayıtları sayılmaz.
 */
export function quickPicks(templates: Template[], txs: Transaction[], since: string, maxFrequent = 6): QuickPick[] {
  const pinned: QuickPick[] = templates.map((t) => ({
    key: pickKey(t.type, t.categoryId, t.title),
    type: t.type,
    title: t.title,
    amount: t.amount,
    categoryId: t.categoryId,
    accountId: t.accountId,
    person: t.person,
    pinned: true,
  }))
  const taken = new Set(pinned.map((p) => p.key))
  const groups = new Map<string, { count: number; last: Transaction }>()
  for (const t of txs) {
    if (t.date < since || t.recurringId || !t.note.trim()) continue
    const k = pickKey(t.type, t.categoryId, t.note)
    const g = groups.get(k)
    if (!g) groups.set(k, { count: 1, last: t })
    else {
      g.count++
      if (newer(t, g.last)) g.last = t
    }
  }
  const frequent = [...groups.entries()]
    .filter(([k, g]) => g.count >= 2 && !taken.has(k))
    .sort((a, b) => b[1].count - a[1].count || (newer(a[1].last, b[1].last) ? -1 : 1))
    .slice(0, maxFrequent)
    .map(([key, { last }]) => ({
      key,
      type: last.type,
      title: last.note.trim(),
      amount: last.amount,
      categoryId: last.categoryId,
      accountId: last.accountId,
      person: last.person,
      pinned: false,
    }))
  return [...pinned, ...frequent]
}

export interface NoteSuggestion {
  note: string
  categoryId: string
}

/** Daha önce yazılmış açıklamalar: seçili kategoridekiler önce, sonra en yeniler. */
export function noteSuggestions(txs: Transaction[], type: TxType, categoryId: string, typed: string, limit = 6): NoteSuggestion[] {
  const needle = norm(typed)
  const best = new Map<string, { note: string; sameCat: boolean; last: Transaction }>()
  for (const t of txs) {
    const note = t.note.trim()
    if (t.type !== type || !note) continue
    const k = norm(note)
    if (needle && (!k.includes(needle) || k === needle)) continue
    const cur = best.get(k)
    const sameCat = t.categoryId === categoryId
    if (!cur) best.set(k, { note, sameCat, last: t })
    else {
      if (sameCat) cur.sameCat = true
      if (newer(t, cur.last)) {
        cur.last = t
        cur.note = note
      }
    }
  }
  return [...best.values()]
    .sort((a, b) => Number(b.sameCat) - Number(a.sameCat) || (newer(a.last, b.last) ? -1 : 1))
    .slice(0, limit)
    .map((x) => ({ note: x.note, categoryId: x.last.categoryId }))
}
