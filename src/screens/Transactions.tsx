import { useMemo, useState } from 'react'
import { Search, SearchX } from 'lucide-react'
import { useData } from '../data'
import { useMonthEntries } from '../lib/hooks'
import { summarize, type Entry } from '../lib/month'
import { dayHeader } from '../lib/dates'
import { formatTL } from '../lib/money'
import { cx, sum } from '../lib/util'
import { EmptyState, MonthSwitcher, ScreenHeader, inputClass } from '../components/ui'
import { EntryRow } from '../components/EntryRow'

type Filter = 'all' | 'expense' | 'income' | 'inst'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'expense', label: 'Gider' },
  { value: 'income', label: 'Gelir' },
  { value: 'inst', label: 'Taksit' },
]

export function Transactions({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { catMap, accMap, names } = useData()
  const entries = useMonthEntries(month)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const list = useMemo(() => {
    if (!entries) return []
    const needle = q.trim().toLocaleLowerCase('tr-TR')
    return entries.filter((e) => {
      if (filter === 'expense' && e.type !== 'expense') return false
      if (filter === 'income' && e.type !== 'income') return false
      if (filter === 'inst' && !e.inst) return false
      if (!needle) return true
      const hay = [e.note, catMap.get(e.categoryId)?.name, accMap.get(e.accountId)?.name, names[e.person], formatTL(e.amount), String(e.amount / 100)]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
      return hay.includes(needle)
    })
  }, [entries, q, filter, catMap, accMap, names])

  const groups = useMemo(() => {
    const out: [string, Entry[]][] = []
    for (const e of list) {
      const g = out[out.length - 1]
      if (g && g[0] === e.date) g[1].push(e)
      else out.push([e.date, [e]])
    }
    return out
  }, [list])

  const t = summarize(list)

  return (
    <>
      <ScreenHeader title="Hareketler" right={<MonthSwitcher month={month} onChange={setMonth} />} />
      <div className="mx-auto max-w-md space-y-3 px-4 pb-32 pt-1">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara: not, kategori, tutar…" className={cx(inputClass, 'bg-surface pl-10')} />
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={cx('shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition', filter === f.value ? 'bg-fg text-bg' : 'border border-line bg-surface')}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex justify-between gap-2 px-1 text-xs text-muted">
          <span>{list.length} kayıt</span>
          <span className="tabular-nums">
            Gelir {formatTL(t.income)} · Gider {formatTL(t.expense)}
          </span>
        </div>

        {!entries ? null : groups.length === 0 ? (
          <EmptyState
            icon={q || filter !== 'all' ? SearchX : undefined}
            title={q || filter !== 'all' ? 'Eşleşen kayıt yok' : 'Bu ay kayıt yok'}
            text={q || filter !== 'all' ? 'Aramayı ya da filtreyi değiştir.' : 'Ortadaki + ile ekleyebilirsin.'}
          />
        ) : (
          groups.map(([date, items]) => {
            const net = sum(items.map((e) => (e.type === 'income' ? e.amount : -e.amount)))
            return (
              <section key={date} className="overflow-hidden rounded-2xl border border-line/60 bg-surface">
                <div className="flex justify-between px-4 pt-3 text-xs font-semibold text-muted">
                  <span>{dayHeader(date)}</span>
                  <span className="tabular-nums">{formatTL(net, { signed: true })}</span>
                </div>
                <div className="divide-y divide-line/70">
                  {items.map((e) => (
                    <EntryRow key={e.key} e={e} />
                  ))}
                </div>
              </section>
            )
          })
        )}
      </div>
    </>
  )
}
