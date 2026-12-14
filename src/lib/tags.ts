import type { Installment, Transaction, TxType } from '../types'
import { tagsOf } from './text'

export interface TagItem {
  key: string
  date: string
  title: string
  amount: number
  type: TxType
  tx?: Transaction
  inst?: Installment
}

export interface TagGroup {
  tag: string
  expense: number
  income: number
  /** En yeniden eskiye */
  items: TagItem[]
}

/** Açıklamasında #etiket geçen kayıtlar, etiket etiket. Taksitli alışveriş toplam tutarıyla bir kez sayılır. */
export function tagGroups(txs: Transaction[], insts: Installment[]): TagGroup[] {
  const map = new Map<string, TagGroup>()
  const add = (tags: string[], item: TagItem) => {
    for (const tag of tags) {
      let g = map.get(tag)
      if (!g) map.set(tag, (g = { tag, expense: 0, income: 0, items: [] }))
      g.items.push(item)
      if (item.type === 'income') g.income += item.amount
      else g.expense += item.amount
    }
  }
  for (const t of txs) add(tagsOf(t.note), { key: t.id, date: t.date, title: t.note, amount: t.amount, type: t.type, tx: t })
  for (const i of insts) add(tagsOf(i.title), { key: i.id, date: i.date, title: i.title, amount: i.total, type: 'expense', inst: i })
  const groups = [...map.values()]
  for (const g of groups) g.items.sort((a, b) => b.date.localeCompare(a.date))
  return groups.sort((a, b) => b.items[0].date.localeCompare(a.items[0].date) || a.tag.localeCompare(b.tag, 'tr'))
}

/** Önceden kullanılmış etiketler, en son kullanılan önce. */
export function recentTags(txs: Transaction[], limit = 8): string[] {
  const seen: { tag: string; at: string }[] = []
  for (const t of txs) for (const tag of tagsOf(t.note)) seen.push({ tag, at: `${t.date}|${t.createdAt}` })
  seen.sort((a, b) => b.at.localeCompare(a.at))
  return [...new Set(seen.map((s) => s.tag))].slice(0, limit)
}
