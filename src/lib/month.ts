import type { Installment, Person, Transaction, TxType } from '../types'
import { addMonths, dateInMonth } from './dates'
import { instDay, occurrenceInMonth } from './installments'

/** Listedeki bir satır: gerçek kayıt ya da o aya düşen taksit. */
export interface Entry {
  key: string
  type: TxType
  amount: number
  categoryId: string
  accountId: string
  person: Person
  date: string
  note: string
  createdAt: number
  tx?: Transaction
  inst?: Installment
  instIndex?: number
  closing?: boolean
}

function txEntry(tx: Transaction): Entry {
  return {
    key: tx.id,
    type: tx.type,
    amount: tx.amount,
    categoryId: tx.categoryId,
    accountId: tx.accountId,
    person: tx.person,
    date: tx.date,
    note: tx.note,
    createdAt: tx.createdAt,
    tx,
  }
}

function instEntries(month: string, insts: Installment[]): Entry[] {
  const out: Entry[] = []
  for (const inst of insts) {
    const occ = occurrenceInMonth(inst, month)
    if (!occ) continue
    out.push({
      key: `${inst.id}:${month}`,
      type: 'expense',
      amount: occ.amount,
      categoryId: inst.categoryId,
      accountId: inst.accountId,
      person: inst.person,
      date: dateInMonth(month, instDay(inst)),
      note: inst.title,
      createdAt: inst.createdAt,
      inst,
      instIndex: occ.index,
      closing: occ.closing,
    })
  }
  return out
}

const sortEntries = (list: Entry[]) => list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)

export function buildEntries(month: string, txs: Transaction[], insts: Installment[]): Entry[] {
  return sortEntries([...txs.map(txEntry), ...instEntries(month, insts)])
}

/** İki tarih arasındaki (ikisi dahil) kayıtlar ve taksitler; ör. bir kart ekstresinin dönemi. */
export function buildRangeEntries(start: string, end: string, txs: Transaction[], insts: Installment[]): Entry[] {
  const inRange = (d: string) => d >= start && d <= end
  const out = txs.filter((t) => inRange(t.date)).map(txEntry)
  for (let m = start.slice(0, 7); m <= end.slice(0, 7); m = addMonths(m, 1)) {
    out.push(...instEntries(m, insts).filter((e) => inRange(e.date)))
  }
  return sortEntries(out)
}

export interface MonthSummary {
  income: number
  expense: number
  net: number
  installment: number
  installmentCount: number
  byCategory: Map<string, number>
  byPerson: Record<Person, number>
}

export function summarize(entries: Entry[]): MonthSummary {
  const s: MonthSummary = {
    income: 0,
    expense: 0,
    net: 0,
    installment: 0,
    installmentCount: 0,
    byCategory: new Map(),
    byPerson: { me: 0, spouse: 0, shared: 0 },
  }
  for (const e of entries) {
    if (e.type === 'income') {
      s.income += e.amount
      continue
    }
    s.expense += e.amount
    s.byCategory.set(e.categoryId, (s.byCategory.get(e.categoryId) ?? 0) + e.amount)
    s.byPerson[e.person] = (s.byPerson[e.person] ?? 0) + e.amount
    if (e.inst) {
      s.installment += e.amount
      s.installmentCount++
    }
  }
  s.net = s.income - s.expense
  return s
}
