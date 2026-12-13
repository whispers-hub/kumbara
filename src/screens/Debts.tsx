import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, HandCoins, Plus, Trash2 } from 'lucide-react'
import { db } from '../db'
import { useActions } from '../actions'
import type { Debt, DebtKind } from '../types'
import { debtTotals, isClosed, isOverdue, paidOf, remainingOf, sortDebts } from '../lib/debts'
import { formatTL, kurusToRaw, parseAmount } from '../lib/money'
import { shortDate, todayStr } from '../lib/dates'
import { cx, uid } from '../lib/util'
import { ConfirmButton, EmptyState, Field, Page, Segmented, Sheet, inputClass } from '../components/ui'

export function DebtsPage({ onBack }: { onBack: () => void }) {
  const debts = useLiveQuery(() => db.debts.toArray(), [])
  const [edit, setEdit] = useState<Debt | 'new' | null>(null)
  const [showClosed, setShowClosed] = useState(false)
  const today = todayStr()

  const addButton = (
    <button type="button" onClick={() => setEdit('new')} aria-label="Ekle" className="grid size-10 place-items-center rounded-full text-primary active:bg-surface-2">
      <Plus />
    </button>
  )
  if (!debts) return <Page title="Borç ve alacak" onBack={onBack} right={addButton}>{null}</Page>

  const sorted = sortDebts(debts)
  const open = sorted.filter((d) => !isClosed(d))
  const closed = sorted.filter(isClosed)
  const t = debtTotals(debts)

  return (
    <Page title="Borç ve alacak" onBack={onBack} right={addButton}>
      <p className="text-sm text-muted">Birine verdiğin ya da birinden aldığın parayı not et, geri ödemeleri parça parça işle. Aylık gelir-gideri etkilemez.</p>

      {debts.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Kayıt yok"
          text="Örneğin kardeşine verdiğin 5.000 ₺'yi ya da arkadaşından aldığın borcu buraya yaz."
          action={
            <button type="button" onClick={() => setEdit('new')} className="btn btn-primary">
              <Plus size={18} />
              Ekle
            </button>
          }
        />
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-line/60 bg-surface p-3">
              <div className="flex items-center gap-1 text-[11px] text-muted">
                <ArrowUpRight size={13} />
                Alacağım
              </div>
              <div className="mt-0.5 truncate text-lg font-bold text-income">{formatTL(t.lent)}</div>
            </div>
            <div className="rounded-2xl border border-line/60 bg-surface p-3">
              <div className="flex items-center gap-1 text-[11px] text-muted">
                <ArrowDownLeft size={13} />
                Borcum
              </div>
              <div className="mt-0.5 truncate text-lg font-bold text-expense">{formatTL(t.borrowed)}</div>
            </div>
          </div>

          {open.length > 0 && (
            <div className="mt-4 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
              {open.map((d) => (
                <DebtRow key={d.id} d={d} today={today} onClick={() => setEdit(d)} />
              ))}
            </div>
          )}

          {closed.length > 0 && (
            <>
              <button type="button" onClick={() => setShowClosed(!showClosed)} className="mt-3 flex w-full items-center justify-between px-1 py-2 text-sm font-semibold text-muted">
                Kapananlar ({closed.length})
                <ChevronDown size={18} className={cx('transition', showClosed && 'rotate-180')} />
              </button>
              {showClosed && (
                <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface opacity-75">
                  {closed.map((d) => (
                    <DebtRow key={d.id} d={d} today={today} onClick={() => setEdit(d)} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {edit && <DebtSheet debt={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function DebtRow({ d, today, onClick }: { d: Debt; today: string; onClick: () => void }) {
  const lent = d.kind === 'lent'
  const closed = isClosed(d)
  const late = isOverdue(d, today)
  const Icon = lent ? ArrowUpRight : ArrowDownLeft
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', lent ? 'bg-income/10 text-income' : 'bg-expense/10 text-expense')}>
        <Icon size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{d.who}</span>
        <span className={cx('block truncate text-xs', late ? 'font-medium text-warn' : 'text-muted')}>
          {[lent ? 'Verdim' : 'Aldım', !closed && d.due && (late ? `${shortDate(d.due)} geçti` : `son ${shortDate(d.due)}`), d.note].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-semibold tabular-nums">{formatTL(closed ? d.amount : remainingOf(d))}</span>
        <span className="block text-xs text-muted">{closed ? 'kapandı' : paidOf(d) ? `${formatTL(d.amount)} idi` : lent ? 'alacak' : 'borç'}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted" />
    </button>
  )
}

function DebtSheet({ debt, onClose }: { debt?: Debt; onClose: () => void }) {
  const { toast } = useActions()
  const [kind, setKind] = useState<DebtKind>(debt?.kind ?? 'lent')
  const [who, setWho] = useState(debt?.who ?? '')
  const [amount, setAmount] = useState(debt ? kurusToRaw(debt.amount) : '')
  const [date, setDate] = useState(debt?.date ?? todayStr())
  const [due, setDue] = useState(debt?.due ?? '')
  const [note, setNote] = useState(debt?.note ?? '')
  const [payments, setPayments] = useState(debt?.payments ?? [])
  const [payRaw, setPayRaw] = useState('')
  const [payDate, setPayDate] = useState(todayStr())
  const [error, setError] = useState('')

  const total = parseAmount(amount)
  const paid = payments.reduce((a, p) => a + p.amount, 0)
  const left = Math.max(0, (Number.isNaN(total) ? 0 : total) - paid)

  function addPayment(value: number) {
    if (!value || Number.isNaN(value)) return setError('Geri ödenen tutarı yaz')
    if (value > left) return setError(`Kalan ${formatTL(left)}; daha fazlası girilemez`)
    setError('')
    setPayments([...payments, { id: uid(), amount: value, date: payDate }].sort((a, b) => a.date.localeCompare(b.date)))
    setPayRaw('')
  }

  async function save() {
    if (!who.trim()) return setError('Kimden ya da kime? Bir ad yaz')
    if (!total || Number.isNaN(total)) return setError('Tutarı yaz (ör. 5.000)')
    if (paid > total) return setError('Geri ödemeler tutarı geçiyor')
    await db.debts.put({
      id: debt?.id ?? uid(),
      kind,
      who: who.trim(),
      amount: total,
      date,
      due: due || undefined,
      note: note.trim(),
      payments,
      createdAt: debt?.createdAt ?? Date.now(),
    })
    toast(left === 0 && payments.length ? 'Kaydedildi · kapandı' : 'Kaydedildi')
    onClose()
  }

  async function remove() {
    if (debt) await db.debts.delete(debt.id)
    toast('Silindi')
    onClose()
  }

  return (
    <Sheet title={debt ? 'Borç / alacak' : 'Yeni borç / alacak'} onClose={onClose}>
      <div className="space-y-4 pt-2">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'lent', label: 'Ben verdim (alacak)' },
            { value: 'borrowed', label: 'Ben aldım (borç)' },
          ]}
        />
        <Field label={kind === 'lent' ? 'Kime verdin?' : 'Kimden aldın?'}>
          <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="ör. Ahmet" className={inputClass} maxLength={40} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tutar (₺)">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" className={cx(inputClass, 'tabular-nums')} />
          </Field>
          <Field label="Tarih">
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Söz verilen tarih">
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Not">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ör. Araba tamiri" className={inputClass} maxLength={60} />
          </Field>
        </div>

        <section className="rounded-2xl bg-surface-2 p-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold">Geri ödemeler</h3>
            <span className="text-xs text-muted">
              Kalan <b className="text-fg tabular-nums">{formatTL(left)}</b>
            </span>
          </div>
          {payments.length > 0 && (
            <ul className="mt-2 divide-y divide-line/70">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className="flex-1">{shortDate(p.date, true)}</span>
                  <span className="font-medium tabular-nums">{formatTL(p.amount)}</span>
                  <button type="button" onClick={() => setPayments(payments.filter((x) => x.id !== p.id))} aria-label="Geri ödemeyi sil" className="grid size-8 place-items-center rounded-full text-muted active:bg-line">
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {left > 0 && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input value={payRaw} onChange={(e) => setPayRaw(e.target.value)} inputMode="decimal" placeholder="Tutar (₺)" aria-label="Geri ödenen tutar" className={cx(inputClass, 'bg-surface tabular-nums')} />
              <input type="date" value={payDate} onChange={(e) => e.target.value && setPayDate(e.target.value)} aria-label="Geri ödeme tarihi" className={cx(inputClass, 'bg-surface')} />
            </div>
          )}
          {left > 0 && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => addPayment(parseAmount(payRaw))} className="btn btn-soft bg-surface">
                Ödeme ekle
              </button>
              <button type="button" onClick={() => addPayment(left)} className="btn btn-soft bg-surface">
                Tamamı ödendi
              </button>
            </div>
          )}
        </section>

        {error && <p className="text-sm font-medium text-expense">{error}</p>}
        <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
          Kaydet
        </button>
        {debt && (
          <ConfirmButton onConfirm={remove} confirm="Silmek için tekrar dokun" className="btn btn-danger w-full" armedClassName="!bg-expense !text-white">
            Sil
          </ConfirmButton>
        )}
      </div>
    </Sheet>
  )
}
