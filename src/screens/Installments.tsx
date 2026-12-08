import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Layers, Plus } from 'lucide-react'
import { db } from '../db'
import { useData } from '../data'
import { useActions } from '../actions'
import type { Installment } from '../types'
import { occurrenceInMonth, progress, type Progress } from '../lib/installments'
import { addMonths, currentMonth, monthLabel } from '../lib/dates'
import { formatTL } from '../lib/money'
import { cx, sum } from '../lib/util'
import { Card, CatBadge, EmptyState, ProgressBar, ScreenHeader } from '../components/ui'

export function Installments() {
  const insts = useLiveQuery(() => db.installments.toArray(), [])
  const { openAdd } = useActions()
  const [showDone, setShowDone] = useState(false)

  const addButton = (
    <button type="button" onClick={() => openAdd({ kind: 'new', installment: true })} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-sm font-semibold text-primary-fg active:scale-95">
      <Plus size={16} strokeWidth={2.5} />
      Taksit ekle
    </button>
  )
  const header = <ScreenHeader title="Taksitler" right={addButton} />
  if (!insts) return header

  const cur = currentMonth()
  const rows = insts.map((inst) => ({ inst, p: progress(inst, cur) }))
  const active = rows.filter((r) => !r.p.finished).sort((a, b) => a.p.lastMonth.localeCompare(b.p.lastMonth) || b.inst.createdAt - a.inst.createdAt)
  const done = rows.filter((r) => r.p.finished).sort((a, b) => b.p.lastMonth.localeCompare(a.p.lastMonth))
  const remaining = sum(active.map((r) => r.p.remaining))
  const thisMonth = sum(insts.map((i) => occurrenceInMonth(i, cur)?.amount ?? 0))
  const upcoming = Array.from({ length: 6 }, (_, i) => {
    const m = addMonths(cur, i + 1)
    return { m, amount: sum(insts.map((x) => occurrenceInMonth(x, m)?.amount ?? 0)) }
  })
  const maxUp = Math.max(...upcoming.map((u) => u.amount), 1)

  return (
    <>
      {header}
      <div className="mx-auto max-w-md space-y-3 px-4 pb-32 pt-1">
        {insts.length === 0 ? (
          <Card>
            <EmptyState
              icon={Layers}
              title="Henüz taksit yok"
              text="Taksitli bir alışverişi bir kez gir; her ay o ayın taksiti giderlere kendiliğinden eklenir, kaç taksit kaldığını buradan izlersin."
              action={addButton}
            />
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Tile label="Kalan borç" value={formatTL(remaining)} strong />
              <Tile label="Bu ay" value={formatTL(thisMonth)} />
              <Tile label="Aktif" value={`${active.length} taksit`} />
            </div>

            {upcoming.some((u) => u.amount > 0) && (
              <Card title="Önümüzdeki aylar">
                <div className="space-y-2">
                  {upcoming.map((u) => (
                    <div key={u.m} className="flex items-center gap-3">
                      <span className="w-16 shrink-0 text-sm text-muted">{monthLabel(u.m, true)}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(u.amount / maxUp) * 100}%` }} />
                      </div>
                      <span className={cx('w-24 shrink-0 text-right text-sm tabular-nums', !u.amount && 'text-muted')}>{formatTL(u.amount)}</span>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {active.map((r) => (
              <InstallmentCard key={r.inst.id} inst={r.inst} p={r.p} />
            ))}

            {done.length > 0 && (
              <>
                <button type="button" onClick={() => setShowDone(!showDone)} className="flex w-full items-center justify-between px-1 py-2 text-sm font-semibold text-muted">
                  Bitenler ({done.length})
                  <ChevronDown size={18} className={cx('transition', showDone && 'rotate-180')} />
                </button>
                {showDone && done.map((r) => <InstallmentCard key={r.inst.id} inst={r.inst} p={r.p} />)}
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}

function Tile({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cx('min-w-0 rounded-2xl border p-3', strong ? 'col-span-2 border-transparent bg-primary text-primary-fg' : 'border-line/60 bg-surface')}>
      <div className={cx('text-[11px]', strong ? 'opacity-80' : 'text-muted')}>{label}</div>
      <div className={cx('mt-0.5 truncate font-bold tabular-nums', strong ? 'text-2xl' : 'text-[15px]')}>{value}</div>
    </div>
  )
}

function InstallmentCard({ inst, p }: { inst: Installment; p: Progress }) {
  const { catMap, accMap } = useData()
  const { openInstallment } = useActions()
  const cat = catMap.get(inst.categoryId)
  return (
    <button
      type="button"
      onClick={() => openInstallment(inst.id)}
      className={cx('w-full rounded-2xl border border-line/60 bg-surface p-4 text-left transition active:scale-[.99]', p.finished && 'opacity-70')}
    >
      <div className="flex items-center gap-3">
        <CatBadge cat={cat} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{inst.title}</div>
          <div className="truncate text-xs text-muted">
            {accMap.get(inst.accountId)?.name} · aylık {formatTL(p.monthly)}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-semibold tabular-nums">{p.finished ? formatTL(inst.total) : formatTL(p.remaining)}</div>
          <div className="text-xs text-muted">{p.finished ? 'ödendi' : 'kalan'}</div>
        </div>
      </div>
      <ProgressBar value={p.paidCount} max={inst.count} color={cat?.color} className="mt-3" />
      <div className="mt-1.5 flex justify-between gap-2 text-xs text-muted">
        <span>
          {p.paidCount}/{inst.count} ödendi
        </span>
        <span>{p.paidCount === 0 ? `İlk taksit: ${monthLabel(inst.startMonth)}` : p.finished ? `Bitti: ${monthLabel(p.lastMonth)}` : `Son taksit: ${monthLabel(p.lastMonth)}`}</span>
      </div>
    </button>
  )
}
