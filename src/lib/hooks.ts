import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { Account } from '../types'
import { addDays, addMonths, todayStr } from './dates'
import { buildEntries, buildRangeEntries } from './month'
import { hasStatement, lastClosedMonth, statementOf, statementTotal, type Statement } from './statement'

/** Ayın kayıtları ve o aya düşen taksitler; veri değişince kendiliğinden yenilenir. */
export function useMonthEntries(month: string) {
  return useLiveQuery(async () => {
    const txs = await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray()
    const insts = await db.installments.toArray()
    return buildEntries(month, txs, insts)
  }, [month])
}

export function useStatementEntries(accountId: string, s: Statement) {
  return useLiveQuery(async () => {
    const txs = await db.transactions.where('date').between(s.start, s.cutoff, true, true).filter((t) => t.accountId === accountId).toArray()
    const insts = (await db.installments.toArray()).filter((i) => i.accountId === accountId)
    return buildRangeEntries(s.start, s.cutoff, txs, insts)
  }, [accountId, s.start, s.cutoff])
}

export interface CardStatus {
  acc: Account
  closed: Statement
  open: Statement
  closedTotal: number
  openTotal: number
}

/** Kesim günü girilmiş her kart için son kesilen ekstre ve açık dönem toplamları. */
export function useCardStatuses(accounts: Account[], today: string) {
  const cards = accounts.filter((a) => !a.hidden && hasStatement(a))
  const key = cards.map((a) => `${a.id}:${a.name}:${a.cutoffDay}:${a.dueDay}`).join('|')
  return useLiveQuery(async (): Promise<CardStatus[]> => {
    if (!cards.length) return []
    const base = cards.map((acc) => {
      const closed = statementOf(acc, lastClosedMonth(acc, today))
      return { acc, closed, open: statementOf(acc, addMonths(closed.cutoffMonth, 1)) }
    })
    const from = base.map((b) => b.closed.start).sort()[0]
    const to = base.map((b) => b.open.cutoff).sort().at(-1)!
    const txs = await db.transactions.where('date').between(from, to, true, true).toArray()
    const insts = await db.installments.toArray()
    return base.map(({ acc, closed, open }) => {
      const t = txs.filter((x) => x.accountId === acc.id)
      const i = insts.filter((x) => x.accountId === acc.id)
      return {
        acc,
        closed,
        open,
        closedTotal: statementTotal(buildRangeEntries(closed.start, closed.cutoff, t, i)),
        openTotal: statementTotal(buildRangeEntries(open.start, open.cutoff, t, i)),
      }
    })
  }, [key, today])
}

/** Hızlı kayıt için şablonlar ve son bir yılın kayıtları (sık girilenler ve not önerileri). */
export function useQuickData() {
  return useLiveQuery(async () => {
    const templates = (await db.templates.toArray()).sort((a, b) => a.createdAt - b.createdAt)
    const recent = await db.transactions.where('date').aboveOrEqual(addDays(todayStr(), -365)).toArray()
    return { templates, recent }
  }, [])
}
