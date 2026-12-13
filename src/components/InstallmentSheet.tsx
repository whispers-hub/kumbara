import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Pencil, Trash2, Undo2 } from 'lucide-react'
import { db } from '../db'
import { useData } from '../data'
import { useActions } from '../actions'
import { isMonthPaid, occurrences, progress, togglePaidMonth } from '../lib/installments'
import { currentMonth, longDate, monthLabel } from '../lib/dates'
import { formatTL } from '../lib/money'
import { cx } from '../lib/util'
import { CatBadge, ConfirmButton, ProgressBar, Sheet } from './ui'

export function InstallmentSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const inst = useLiveQuery(() => db.installments.get(id).then((x) => x ?? null), [id])
  const { catMap, accMap, names } = useData()
  const { openAdd, toast } = useActions()
  if (!inst) return null

  const cur = currentMonth()
  const p = progress(inst, cur)
  const occ = occurrences(inst)
  const cat = catMap.get(inst.categoryId)

  async function closeEarly() {
    if (!inst) return
    await db.installments.put({ ...inst, closedMonth: cur })
    toast('Kalan taksitler bu aya yazıldı')
  }

  async function togglePaid(month: string) {
    if (!inst) return
    const was = isMonthPaid(inst, month, cur)
    await db.installments.update(inst.id, { paidMonths: togglePaidMonth(inst.paidMonths, month, cur) })
    toast(was ? 'Ödenmedi olarak işaretlendi' : `${monthLabel(month)} taksiti ödendi ✓`)
  }

  async function undoClose() {
    if (!inst) return
    await db.installments.put({ ...inst, closedMonth: undefined })
    toast('Erken kapama geri alındı')
  }

  async function remove() {
    await db.installments.delete(id)
    toast('Taksit silindi')
    onClose()
  }

  function edit() {
    if (!inst) return
    onClose()
    openAdd({ kind: 'inst', inst })
  }

  return (
    <Sheet title="Taksit" onClose={onClose}>
      <div className="flex items-center gap-3 py-2">
        <CatBadge cat={cat} size={48} />
        <div className="min-w-0">
          <div className="truncate text-lg font-semibold">{inst.title}</div>
          <div className="truncate text-sm text-muted">{[cat?.name, accMap.get(inst.accountId)?.name, names[inst.person]].filter(Boolean).join(' · ')}</div>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 rounded-2xl bg-surface-2 p-3 text-center">
        <Stat label="Toplam" value={formatTL(inst.total)} />
        <Stat label="Aylık" value={formatTL(p.monthly)} />
        <Stat label="Kalan" value={formatTL(p.remaining)} strong />
      </div>

      <div className="mt-4">
        <ProgressBar value={p.paidCount} max={inst.count} color={cat?.color} />
        <div className="mt-1.5 flex justify-between text-xs text-muted">
          <span>
            {p.paidCount}/{inst.count} taksit ödendi
          </span>
          <span>Alış: {longDate(inst.date)}</span>
        </div>
        {inst.closedMonth && (
          <div className="mt-2 rounded-lg bg-primary/10 px-3 py-2 text-xs font-medium text-primary">
            {monthLabel(inst.closedMonth)} ayında erken kapatıldı
          </div>
        )}
      </div>

      <ol className="mt-3 divide-y divide-line/70">
        {occ.map((o) => {
          const past = o.month < cur
          const now = o.month === cur
          const done = isMonthPaid(inst, o.month, cur)
          const mark = (
            <span
              className={cx(
                'grid size-6 shrink-0 place-items-center rounded-full border-2',
                done ? 'border-income bg-income text-white' : now ? 'border-primary bg-primary/10 text-primary' : 'border-line',
              )}
            >
              {done && <Check size={13} strokeWidth={3} />}
              {now && !done && <span className="size-2 rounded-full bg-primary" />}
            </span>
          )
          return (
            <li key={o.index} className="flex items-center gap-3 py-2.5">
              {past ? (
                mark
              ) : (
                <button type="button" onClick={() => void togglePaid(o.month)} aria-label={done ? 'Ödenmedi olarak işaretle' : 'Ödendi olarak işaretle'} className="-m-2 p-2 active:scale-90">
                  {mark}
                </button>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{o.closing ? `Erken kapama (${o.index}–${inst.count}. taksitler)` : `${o.index}. taksit`}</div>
                <div className={cx('text-xs', done && !past ? 'font-medium text-income' : 'text-muted')}>
                  {monthLabel(o.month)}
                  {now && ' · bu ay'}
                  {done && !past && ' · ödendi'}
                </div>
              </div>
              <div className={cx('text-sm tabular-nums', past ? 'text-muted' : 'font-semibold')}>{formatTL(o.amount)}</div>
            </li>
          )
        })}
      </ol>

      <div className="grid grid-cols-2 gap-2 pt-3">
        <button type="button" onClick={edit} className="btn btn-soft">
          <Pencil size={17} />
          Düzenle
        </button>
        {!p.finished ? (
          <ConfirmButton onConfirm={closeEarly} confirm="Kalanı bu ay öde?" className="btn btn-soft" armedClassName="!bg-primary !text-primary-fg">
            Erken kapat
          </ConfirmButton>
        ) : inst.closedMonth ? (
          <button type="button" onClick={undoClose} className="btn btn-soft">
            <Undo2 size={17} />
            Kapamayı geri al
          </button>
        ) : (
          <div className="btn bg-income/10 text-income">
            <Check size={17} />
            Bitti
          </div>
        )}
        <ConfirmButton onConfirm={remove} confirm="Silmek için tekrar dokun" className="btn btn-danger col-span-2" armedClassName="!bg-expense !text-white">
          <Trash2 size={17} />
          Taksiti sil
        </ConfirmButton>
      </div>
    </Sheet>
  )
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={cx('truncate text-sm tabular-nums', strong ? 'font-bold' : 'font-semibold')}>{value}</div>
    </div>
  )
}
