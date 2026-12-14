import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { Account } from '../types'
import { addDays, addMonths, dateInMonth, todayStr } from './dates'
import { buildEntries, buildRangeEntries } from './month'
import { autoMonths } from './recurring'
import { hasStatement, lastClosedMonth, paidKey, statementOf, statementTotal, type Statement } from './statement'
import { futureInstallments, limitUse, type LimitUse } from './limit'

/** Ayın kayıtları ve o aya düşen taksitler; veri değişince kendiliğinden yenilenir. */
export function useMonthEntries(month: string) {
  return useLiveQuery(async () => {
    const txs = await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray()
    const insts = await db.installments.toArray()
    return buildEntries(month, txs, insts)
  }, [month])
}

/** İki tarih arasındaki (ikisi dahil) kayıtlar ve o günlere düşen taksitler; raporlar için. */
export function useRangeEntries(start: string, end: string) {
  return useLiveQuery(async () => {
    const txs = await db.transactions.where('date').between(start, end, true, true).toArray()
    const insts = await db.installments.toArray()
    return buildRangeEntries(start, end, txs, insts)
  }, [start, end])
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
  /** Kartın limiti girilmişse kullanılan ve kullanılabilir limit */
  limit?: LimitUse
}

/** Kesim günü girilmiş her kart için son kesilen ekstre ve açık dönem toplamları. */
export function useCardStatuses(accounts: Account[], today: string) {
  const cards = accounts.filter((a) => !a.hidden && hasStatement(a))
  const key = cards.map((a) => `${a.id}:${a.name}:${a.cutoffDay}:${a.dueDay}:${a.limit}`).join('|')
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
    const paid = new Set((await db.settings.where('key').startsWith('stmt:').toArray()).map((x) => x.key))
    return base.map(({ acc, closed, open }) => {
      const t = txs.filter((x) => x.accountId === acc.id)
      const i = insts.filter((x) => x.accountId === acc.id)
      const closedTotal = statementTotal(buildRangeEntries(closed.start, closed.cutoff, t, i))
      const openTotal = statementTotal(buildRangeEntries(open.start, open.cutoff, t, i))
      const limit = acc.limit
        ? limitUse(acc.limit, {
            open: openTotal,
            closedUnpaid: paid.has(paidKey(acc, closed)) ? 0 : closedTotal,
            future: futureInstallments(i, open.cutoff),
          })
        : undefined
      return { acc, closed, open, closedTotal, openTotal, limit }
    })
  }, [key, today])
}

/** Günü gelen otomatik düzenli ödemeleri kayda geçirir; kaydedilenlerin adlarını döner. */
export async function runAutoRecurring(today: string): Promise<string[]> {
  return db.transaction('rw', db.recurring, db.transactions, async () => {
    const titles: string[] = []
    for (const r of await db.recurring.toArray()) {
      const months = autoMonths(r, today)
      if (!months.length) continue
      for (const m of months) {
        const done = await db.transactions.where('recurringMonth').equals(m).filter((t) => t.recurringId === r.id).count()
        if (done) continue
        // Sabit kimlik: iki telefon aynı ayı birlikte kaydederse eşitlemede tek kayıt kalır.
        await db.transactions.put({
          id: `auto-${r.id}-${m}`,
          type: r.type,
          amount: r.amount,
          categoryId: r.categoryId,
          accountId: r.accountId,
          person: r.person,
          date: dateInMonth(m, r.day),
          note: r.title,
          createdAt: Date.now(),
          recurringId: r.id,
          recurringMonth: m,
        })
        titles.push(r.title)
      }
      await db.recurring.update(r.id, { lastAuto: months[months.length - 1] })
    }
    return titles
  })
}

/** Uygulama açıldığında, öne geldiğinde ve düzenli ödemeler değiştiğinde otomatik kayıtları işler. */
export function useAutoRecurring(notify: (titles: string[]) => void) {
  const recs = useLiveQuery(() => db.recurring.toArray(), [])
  const [today, setToday] = useState(todayStr)
  const notifyRef = useRef(notify)
  notifyRef.current = notify

  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && setToday(todayStr())
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    if (!recs?.some((r) => autoMonths(r, today).length)) return
    void runAutoRecurring(today).then((titles) => titles.length && notifyRef.current(titles))
  }, [recs, today])
}

/** Hızlı kayıt için şablonlar ve son bir yılın kayıtları (sık girilenler ve not önerileri). */
export function useQuickData() {
  return useLiveQuery(async () => {
    const templates = (await db.templates.toArray()).sort((a, b) => a.createdAt - b.createdAt)
    const recent = await db.transactions.where('date').aboveOrEqual(addDays(todayStr(), -365)).toArray()
    return { templates, recent }
  }, [])
}
