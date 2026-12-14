import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { db, setSetting } from '../db'
import { useData } from '../data'
import { useActions } from '../actions'
import { useCardStatuses, useStatementEntries } from '../lib/hooks'
import { addMonths, daysBetween, monthName, shortDate, todayStr } from '../lib/dates'
import { lastClosedMonth, paidKey, statementOf, statementTotal } from '../lib/statement'
import { formatTL } from '../lib/money'
import { cx } from '../lib/util'
import { Sheet } from './ui'
import { EntryRow } from './EntryRow'
import { LimitMeter } from './LimitMeter'

/** Kredi kartının ekstresi: dönemdeki harcamalar, taksitler, son ödeme ve "ödendi" işareti. */
export function StatementSheet({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const { accMap, settings } = useData()
  const acc = accMap.get(accountId)
  const today = todayStr()
  const closedMonth = acc ? lastClosedMonth(acc, today) : today.slice(0, 7)
  const [month, setMonth] = useState(closedMonth)
  const limit = useCardStatuses(acc ? [acc] : [], today)?.[0]?.limit

  if (!acc?.cutoffDay) {
    return (
      <Sheet title="Ekstre" onClose={onClose}>
        <p className="py-6 text-center text-sm text-muted">Bu kart için hesap kesim günü girilmemiş.</p>
      </Sheet>
    )
  }
  const isOpen = month > closedMonth
  return (
    <Sheet title={`${acc.name} ekstresi`} onClose={onClose}>
      {limit && <LimitMeter use={limit} className="mb-3 rounded-2xl border border-line/60 p-3" />}
      <div className="flex items-center justify-between rounded-2xl bg-surface-2 p-1">
        <button type="button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Önceki ekstre" className="grid size-10 place-items-center rounded-xl active:bg-line">
          <ChevronLeft size={20} />
        </button>
        <div className="text-center leading-tight">
          <div className="font-semibold">{isOpen ? 'Açık dönem' : `${monthName(month)} ekstresi`}</div>
          <div className="text-xs text-muted">
            {shortDate(statementOf(acc, month).start)} – {shortDate(statementOf(acc, month).cutoff)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, 1))}
          disabled={isOpen}
          aria-label="Sonraki ekstre"
          className="grid size-10 place-items-center rounded-xl active:bg-line disabled:opacity-30"
        >
          <ChevronRight size={20} />
        </button>
      </div>
      <StatementBody key={month} accountId={acc.id} month={month} isOpen={isOpen} paid={!!settings[paidKey(acc, statementOf(acc, month))]} today={today} />
    </Sheet>
  )
}

function StatementBody({ accountId, month, isOpen, paid, today }: { accountId: string; month: string; isOpen: boolean; paid: boolean; today: string }) {
  const { accMap } = useData()
  const { toast } = useActions()
  const acc = accMap.get(accountId)!
  const s = statementOf(acc, month)
  const entries = useStatementEntries(acc.id, s)
  if (!entries) return null

  const total = statementTotal(entries)
  const key = paidKey(acc, s)
  const dueDiff = s.due ? daysBetween(today, s.due) : undefined

  async function togglePaid() {
    if (paid) {
      await db.settings.delete(key)
      toast('Ödenmedi olarak işaretlendi')
    } else {
      await setSetting(key, Date.now())
      toast('Ekstre ödendi')
    }
  }

  const days: { date: string; list: typeof entries }[] = []
  for (const e of entries) {
    const last = days.at(-1)
    if (last?.date === e.date) last.list.push(e)
    else days.push({ date: e.date, list: [e] })
  }

  return (
    <div className="pb-2">
      <div className="py-4 text-center">
        <div className="text-sm text-muted">{isOpen ? 'Şu ana kadar' : 'Ekstre tutarı'}</div>
        <div className="mt-0.5 text-[2.25rem] font-bold leading-tight tracking-tight tabular-nums">{formatTL(total)}</div>
        <div className="mt-1 text-sm text-muted">
          {isOpen ? (
            <>Kesim {shortDate(s.cutoff)}</>
          ) : s.due ? (
            <span className={cx(!paid && dueDiff !== undefined && dueDiff <= 3 && 'font-medium text-warn')}>
              Son ödeme {shortDate(s.due)}
              {!paid && dueDiff !== undefined && (dueDiff > 0 ? ` · ${dueDiff} gün kaldı` : dueDiff === 0 ? ' · bugün' : ` · ${-dueDiff} gün geçti`)}
            </span>
          ) : (
            'Son ödeme günü girilmemiş'
          )}
        </div>
      </div>

      {!isOpen && total > 0 && (
        <button
          type="button"
          onClick={() => void togglePaid()}
          className={cx('btn w-full', paid ? 'btn-soft text-income' : 'btn-primary')}
        >
          <Check size={18} />
          {paid ? 'Ödendi · geri al' : 'Ödendi olarak işaretle'}
        </button>
      )}

      <p className="mt-3 flex gap-2 rounded-xl bg-surface-2 p-3 text-xs text-muted">
        <Info size={16} className="shrink-0" />
        <span>Harcamalar zaten tek tek girildiği için kart borcunu ödediğinde ayrıca gider olarak girme; burada “ödendi” demen yeterli.</span>
      </p>

      {days.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Bu dönemde bu kartla harcama yok.</p>
      ) : (
        <div className="-mx-4 mt-2">
          {days.map((d) => (
            <div key={d.date}>
              <div className="bg-bg/60 px-4 py-1.5 text-xs font-semibold text-muted">{shortDate(d.date)}</div>
              {d.list.map((e) => (
                <EntryRow key={e.key} e={e} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
