import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronRight, Minus, Pencil, Plus, Target, Trash2, X } from 'lucide-react'
import { db } from '../db'
import { useActions } from '../actions'
import type { Goal } from '../types'
import { goalPlan, sortGoals, type GoalPlan } from '../lib/goals'
import { formatTL, kurusToRaw, parseAmount } from '../lib/money'
import { shortDate, todayStr } from '../lib/dates'
import { cx, sum, uid } from '../lib/util'
import { ConfirmButton, EmptyState, Field, Page, ProgressBar, Segmented, Sheet, inputClass } from '../components/ui'

/** Hedefin durumu: ayda ne kadar ayırmalı, ne zaman biter. `long` pencere için uzun hâli. */
export function planText(p: GoalPlan, due?: string, long = false): { text: string; warn: boolean } {
  if (p.done) return { text: 'Tamamlandı', warn: false }
  if (p.late) return { text: `Tarih geçti · ${formatTL(p.left)} kaldı`, warn: true }
  if (p.perMonth && p.monthsLeft && due)
    return {
      text: long
        ? `Hedef tarihe (${shortDate(due, true)}) yetişmek için ayda ${formatTL(p.perMonth)} ayırmalısın.`
        : `Ayda ${formatTL(p.perMonth)} ayır · ${p.monthsLeft} ay kaldı`,
      warn: false,
    }
  if (p.etaMonths) return { text: `Bu hızla yaklaşık ${p.etaMonths} ayda tamamlanır`, warn: false }
  return { text: `${formatTL(p.left)} kaldı`, warn: false }
}

export function GoalsPage({ onBack }: { onBack: () => void }) {
  const goals = useLiveQuery(() => db.goals.toArray(), [])
  const [edit, setEdit] = useState<Goal | 'new' | null>(null)
  const today = todayStr()

  const addButton = (
    <button type="button" onClick={() => setEdit('new')} aria-label="Hedef ekle" className="grid size-10 place-items-center rounded-full text-primary active:bg-surface-2">
      <Plus />
    </button>
  )
  if (!goals) return <Page title="Birikim hedefleri" onBack={onBack} right={addButton}>{null}</Page>

  const sorted = sortGoals(goals, today)
  const plans = new Map(goals.map((g) => [g.id, goalPlan(g, today)]))
  const total = sum([...plans.values()].map((p) => p.saved))
  const thisMonth = sum([...plans.values()].map((p) => p.thisMonth))

  return (
    <Page title="Birikim hedefleri" onBack={onBack} right={addButton}>
      <p className="text-sm text-muted">Tatil, eşya, araba… Bir hedef koy, biriktirdikçe ekle. Birikime ayırdığın para gider sayılmaz; aylık bakiye değişmez.</p>

      {goals.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Henüz hedef yok"
          text="Örneğin “Yaz tatili: 40.000 ₺, Haziran'a kadar” yaz; ayda ne kadar ayırman gerektiğini söyleyeyim."
          action={
            <button type="button" onClick={() => setEdit('new')} className="btn btn-primary">
              <Plus size={18} />
              Hedef ekle
            </button>
          }
        />
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-line/60 bg-surface p-3">
              <div className="text-[11px] text-muted">Toplam birikim</div>
              <div className="mt-0.5 truncate text-lg font-bold tabular-nums">{formatTL(total)}</div>
            </div>
            <div className="rounded-2xl border border-line/60 bg-surface p-3">
              <div className="text-[11px] text-muted">Bu ay ayrılan</div>
              <div className="mt-0.5 truncate text-lg font-bold tabular-nums">{formatTL(thisMonth)}</div>
            </div>
          </div>
          <div className="mt-4 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
            {sorted.map((g) => (
              <GoalRow key={g.id} goal={g} plan={plans.get(g.id)!} onClick={() => setEdit(g)} />
            ))}
          </div>
        </>
      )}

      {edit && <GoalSheet goalId={edit === 'new' ? undefined : edit.id} onClose={() => setEdit(null)} />}
    </Page>
  )
}

export function GoalRow({ goal, plan, onClick }: { goal: Goal; plan: GoalPlan; onClick: () => void }) {
  const t = planText(plan, goal.due)
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', plan.done ? 'bg-income/10 text-income' : 'bg-primary/10 text-primary')}>
        {plan.done ? <Check size={20} /> : <Target size={20} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{goal.title}</span>
          <span className="shrink-0 text-xs text-muted tabular-nums">%{Math.min(100, Math.floor(plan.ratio * 100))}</span>
        </span>
        <ProgressBar value={plan.saved} max={goal.target} color={plan.done ? 'var(--income)' : 'var(--primary)'} className="mt-1.5" />
        <span className="mt-1 block text-[11px] text-muted tabular-nums">
          {formatTL(plan.saved)} / {formatTL(goal.target)}
        </span>
        <span className={cx('block truncate text-xs', t.warn ? 'font-medium text-warn' : plan.done ? 'font-medium text-income' : 'text-muted')}>{t.text}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted" />
    </button>
  )
}

function GoalSheet({ goalId, onClose }: { goalId?: string; onClose: () => void }) {
  const goal = useLiveQuery(() => (goalId ? db.goals.get(goalId) : undefined), [goalId])
  if (goalId && !goal) return null
  return goal ? <GoalDetail goal={goal} onClose={onClose} /> : <GoalForm onClose={onClose} />
}

function GoalForm({ goal, onClose, onSaved }: { goal?: Goal; onClose: () => void; onSaved?: () => void }) {
  const { toast } = useActions()
  const [title, setTitle] = useState(goal?.title ?? '')
  const [target, setTarget] = useState(goal ? kurusToRaw(goal.target) : '')
  const [due, setDue] = useState(goal?.due ?? '')
  const [start, setStart] = useState('')
  const [error, setError] = useState('')

  async function save() {
    const t = title.trim()
    const amount = parseAmount(target)
    const first = start.trim() ? parseAmount(start) : 0
    if (!t) return setError('Hedefe bir ad ver (ör. Yaz tatili)')
    if (!amount || Number.isNaN(amount)) return setError('Hedef tutarı yaz')
    if (Number.isNaN(first)) return setError('Biriken tutar anlaşılmadı')
    if (goal) {
      await db.goals.update(goal.id, { title: t, target: amount, due: due || undefined })
      toast('Kaydedildi')
      onSaved?.()
      return
    }
    await db.goals.add({
      id: uid(),
      title: t,
      target: amount,
      due: due || undefined,
      moves: first ? [{ id: uid(), amount: first, date: todayStr() }] : [],
      createdAt: Date.now(),
    })
    toast('Hedef eklendi')
    onClose()
  }

  const body = (
    <div className="space-y-4 pt-2">
      <Field label="Ne için biriktiriyorsun?">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ör. Yaz tatili" className={inputClass} maxLength={40} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Hedef tutar (₺)">
          <input value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" placeholder="ör. 40.000" className={cx(inputClass, 'tabular-nums')} />
        </Field>
        <Field label="Hedef tarih">
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputClass} />
        </Field>
      </div>
      {!goal && (
        <Field label="Şu ana kadar biriken (₺)" hint="İsteğe bağlı. Tarih girersen ayda ne kadar ayırman gerektiği hesaplanır.">
          <input value={start} onChange={(e) => setStart(e.target.value)} inputMode="decimal" placeholder="0" className={cx(inputClass, 'tabular-nums')} />
        </Field>
      )}
      {error && <p className="text-sm font-medium text-expense">{error}</p>}
      <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
        {goal ? 'Kaydet' : 'Hedefi ekle'}
      </button>
    </div>
  )
  return goal ? body : (
    <Sheet title="Yeni birikim hedefi" onClose={onClose}>
      {body}
    </Sheet>
  )
}

function GoalDetail({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { toast } = useActions()
  const today = todayStr()
  const plan = goalPlan(goal, today)
  const t = planText(plan, goal.due, true)
  const [dir, setDir] = useState<'in' | 'out'>('in')
  const [raw, setRaw] = useState('')
  const [date, setDate] = useState(today)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const moves = [...goal.moves].sort((a, b) => b.date.localeCompare(a.date))

  async function addMove() {
    const v = parseAmount(raw)
    if (!v || Number.isNaN(v)) return setError('Tutarı yaz')
    if (dir === 'out' && v > plan.saved) return setError(`En fazla ${formatTL(plan.saved)} çekebilirsin`)
    setError('')
    const next = [...goal.moves, { id: uid(), amount: dir === 'in' ? v : -v, date }]
    await db.goals.update(goal.id, { moves: next })
    setRaw('')
    const after = goalPlan({ ...goal, moves: next }, today)
    toast(dir === 'out' ? `${formatTL(v)} çekildi` : after.done ? `${goal.title} hedefi tamamlandı 🎉` : `${formatTL(v)} eklendi`)
  }

  async function removeMove(id: string) {
    await db.goals.update(goal.id, { moves: goal.moves.filter((m) => m.id !== id) })
  }

  async function remove() {
    await db.goals.delete(goal.id)
    toast('Hedef silindi')
    onClose()
  }

  return (
    <Sheet
      title={goal.title}
      onClose={onClose}
      right={
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          aria-label="Hedefi düzenle"
          aria-pressed={editing}
          className={cx('grid size-9 place-items-center rounded-full', editing ? 'bg-primary/10 text-primary' : 'bg-surface-2 text-muted')}
        >
          <Pencil size={16} />
        </button>
      }
    >
      {editing ? (
        <GoalForm goal={goal} onClose={onClose} onSaved={() => setEditing(false)} />
      ) : (
        <div className="space-y-4 pb-2 pt-2">
          <div className="text-center">
            <div className="text-[2.1rem] font-bold leading-tight tracking-tight tabular-nums">{formatTL(plan.saved)}</div>
            <div className="text-sm text-muted tabular-nums">
              hedef {formatTL(goal.target)}
              {goal.due && ` · ${shortDate(goal.due, true)}`}
            </div>
            <ProgressBar value={plan.saved} max={goal.target} color={plan.done ? 'var(--income)' : 'var(--primary)'} className="mt-3" />
            <div className={cx('mt-2 text-sm', t.warn ? 'font-medium text-warn' : plan.done ? 'font-semibold text-income' : 'text-muted')}>{t.text}</div>
          </div>

          <div className="space-y-2 rounded-2xl bg-surface-2 p-3">
            <Segmented
              value={dir}
              onChange={setDir}
              className="bg-surface"
              options={[
                { value: 'in', label: 'Para ekle' },
                { value: 'out', label: 'Para çek' },
              ]}
            />
            <div className="grid grid-cols-2 gap-2">
              <input value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" placeholder="Tutar (₺)" aria-label="Tutar" className={cx(inputClass, 'bg-surface tabular-nums')} />
              <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Tarih" className={cx(inputClass, 'bg-surface')} />
            </div>
            {error && <p className="text-sm font-medium text-expense">{error}</p>}
            <button type="button" onClick={() => void addMove()} className={cx('btn w-full', dir === 'in' ? 'btn-primary' : 'btn-soft bg-surface')}>
              {dir === 'in' ? <Plus size={18} /> : <Minus size={18} />}
              {dir === 'in' ? 'Ekle' : 'Çek'}
            </button>
          </div>

          {moves.length > 0 && (
            <div>
              <div className="mb-1 px-1 text-sm font-semibold text-muted">Hareketler</div>
              <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60">
                {moves.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block">{m.amount >= 0 ? 'Eklendi' : 'Çekildi'}</span>
                      <span className="block text-xs text-muted">{shortDate(m.date, true)}</span>
                    </span>
                    <span className={cx('font-semibold tabular-nums', m.amount >= 0 ? 'text-income' : 'text-fg')}>
                      {m.amount >= 0 ? '+' : '−'}
                      {formatTL(Math.abs(m.amount))}
                    </span>
                    <ConfirmButton
                      onConfirm={() => void removeMove(m.id)}
                      confirm="Sil?"
                      className="grid h-8 min-w-8 place-items-center rounded-full text-muted"
                      armedClassName="!bg-expense !px-2.5 !text-xs !font-semibold !text-white"
                    >
                      <X size={16} />
                    </ConfirmButton>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ConfirmButton
            onConfirm={() => void remove()}
            confirm="Emin misin? Hedef ve hareketleri silinir"
            className="btn btn-danger w-full"
            armedClassName="!bg-expense !text-white"
          >
            <Trash2 size={17} />
            Hedefi sil
          </ConfirmButton>
        </div>
      )}
    </Sheet>
  )
}
