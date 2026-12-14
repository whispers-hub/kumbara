import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDownLeft, ArrowUpRight, Check, ChevronRight, CreditCard, HandCoins, PiggyBank, Plus, ShieldAlert, Smartphone, X } from 'lucide-react'
import { db, setSetting } from '../db'
import { useData } from '../data'
import { useActions } from '../actions'
import { PERSON_COLORS } from '../defaults'
import type { Installment, Person, TxType } from '../types'
import { useCardStatuses, useMonthEntries } from '../lib/hooks'
import { paidKey } from '../lib/statement'
import { summarize } from '../lib/month'
import { dueInMonth } from '../lib/recurring'
import { isMonthPaid, togglePaidMonth } from '../lib/installments'
import { getConfig } from '../lib/sync'
import { debtTotals, isOverdue } from '../lib/debts'
import { addMonths, currentMonth, dateInMonth, daysBetween, monthLabel, monthOfTime, shortDate, todayStr } from '../lib/dates'
import { approxTL, formatTL } from '../lib/money'
import { cx, sum } from '../lib/util'
import { isStandalone } from '../lib/install'
import { Card, CatBadge, Donut, EmptyState, MonthSwitcher, ProgressBar, ScreenHeader } from '../components/ui'
import { EntryRow } from '../components/EntryRow'
import { LimitMeter } from '../components/LimitMeter'
import { GoalRow } from './Goals'
import { goalPlan, sortGoals } from '../lib/goals'
import { sortWarranties, warrantyLevel } from '../lib/warranty'
import { monthEndParts, useForecast } from './Forecast'
import { WarrantyRow } from './Warranties'

const DAY_MS = 86_400_000

function budgetColor(spent: number, budget: number) {
  const r = spent / budget
  return r >= 1 ? 'var(--expense)' : r >= 0.8 ? 'var(--warn)' : 'var(--income)'
}

const pct = (v: number, total: number) => (total > 0 ? Math.round((v / total) * 100) : 0)

export function Summary({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { categories, accounts, catMap, names, settings } = useData()
  const { openAdd, goTab, openStatement, openInstallment, toast } = useActions()
  const entries = useMonthEntries(month)
  const prevEntries = useMonthEntries(addMonths(month, -1))
  const recurring = useLiveQuery(() => db.recurring.toArray(), [])
  const paid = useLiveQuery(() => db.transactions.where('recurringMonth').equals(month).toArray(), [month])
  const paidNext = useLiveQuery(() => db.transactions.where('recurringMonth').equals(addMonths(month, 1)).toArray(), [month])
  const debts = useLiveQuery(() => db.debts.toArray(), [])
  const goals = useLiveQuery(() => db.goals.toArray(), [])
  const recordCount = useLiveQuery(async () => (await db.transactions.count()) + (await db.installments.count()), [])
  const cardStatuses = useCardStatuses(accounts, todayStr())
  const forecast = useForecast(0)
  const warranties = useLiveQuery(() => db.warranties.toArray(), [])

  const header = (
    <ScreenHeader
      title={
        <span className="flex items-center gap-2">
          <PiggyBank size={24} className="text-primary" />
          Kumbara
        </span>
      }
      right={<MonthSwitcher month={month} onChange={setMonth} />}
    />
  )
  if (!entries || !prevEntries || !recurring || !paid || !paidNext || !debts || !goals || recordCount === undefined || !cardStatuses) return header

  const s = summarize(entries)
  const prev = summarize(prevEntries)
  const today = todayStr()
  const cur = currentMonth()
  const paidIds = new Set(paid.map((t) => t.recurringId))
  const pending = recurring
    .filter((r) => r.active && !paidIds.has(r.id) && monthOfTime(r.createdAt) <= month && dueInMonth(r, month))
    .sort((a, b) => a.day - b.day)
  const projected = s.net + sum(pending.map((r) => (r.type === 'income' ? r.amount : -r.amount)))
  // Yıllık, 6 aylık gibi seyrek ödemeler bir ay önceden haber verilir; bu ayın bakiyesine katılmaz.
  const nextMonth = addMonths(month, 1)
  const paidNextIds = new Set(paidNext.map((t) => t.recurringId))
  const upcoming = (month === cur ? recurring : [])
    .filter((r) => r.active && (r.every ?? 1) > 1 && dueInMonth(r, nextMonth) && !paidNextIds.has(r.id))
    .sort((a, b) => a.day - b.day)
  // Bu ay ödenen düzenli ödemeler ve taksitler listeden kaybolmaz; tikle altta durur.
  const recById = new Map(recurring.map((r) => [r.id, r]))
  const paidRecs = paid
    .filter((t) => t.recurringId && recById.has(t.recurringId))
    .map((t) => ({ tx: t, rec: recById.get(t.recurringId!)! }))
    .sort((a, b) => a.tx.date.localeCompare(b.tx.date))
  const instRows = entries.filter((e) => e.inst).map((e) => ({ e, inst: e.inst!, done: isMonthPaid(e.inst!, month, cur) }))
  const instTodo = instRows.filter((r) => !r.done)
  const instDone = instRows.filter((r) => r.done)
  const checkTotal = pending.length + paidRecs.length + instRows.length
  const checkDone = paidRecs.length + instDone.length
  const todayDay = Number(today.slice(8))
  // Kesim günü girilmemiş kartlarda eskisi gibi yalnızca son ödeme günü hatırlatılır.
  const dueCards = month === cur ? accounts.filter((a) => !a.hidden && a.kind === 'credit' && !a.cutoffDay && a.dueDay && a.dueDay >= todayDay) : []
  const cardRows = (month === cur ? cardStatuses : [])
    .map((c) => ({ ...c, unpaid: c.closedTotal > 0 && !settings[paidKey(c.acc, c.closed)] }))
    .filter((c) => c.unpaid || c.openTotal > 0)
  const limitCards = month === cur ? cardStatuses.filter((c) => c.limit) : []
  const cardSpend = (id: string) => sum(entries.filter((e) => e.accountId === id && e.type === 'expense').map((e) => e.amount))

  const catRows = categories
    .filter((c) => c.type === 'expense')
    .map((c) => ({ cat: c, spent: s.byCategory.get(c.id) ?? 0 }))
    .filter((r) => r.spent > 0 || (!!r.cat.budget && !r.cat.hidden))
    .sort((a, b) => b.spent - a.spent || a.cat.order - b.cat.order)
  const top = catRows.filter((r) => r.spent > 0).slice(0, 5)
  const rest = s.expense - sum(top.map((r) => r.spent))
  const segments = [...top.map((r) => ({ value: r.spent, color: r.cat.color })), { value: Math.max(rest, 0), color: '#94a3b8' }]

  const debtSum = debtTotals(debts)
  const debtLate = debts.some((d) => isOverdue(d, today))
  const fc = month === cur && forecast && (forecast.rate || forecast.pendingCount) ? forecast : undefined
  const endingWarranties = month === cur && warranties ? sortWarranties(warranties, today).filter((w) => warrantyLevel(w, today) === 'soon') : []
  const activeGoals = month === cur ? sortGoals(goals, today).filter((g) => !goalPlan(g, today).done) : []

  const lastBackup = typeof settings.lastBackupAt === 'number' ? settings.lastBackupAt : 0
  const showBackup = recordCount >= 15 && Date.now() - lastBackup > 30 * DAY_MS
  const showInstall = !isStandalone() && !settings.installHintDismissed

  async function toggleInst(inst: Installment) {
    const was = isMonthPaid(inst, month, cur)
    await db.installments.update(inst.id, { paidMonths: togglePaidMonth(inst.paidMonths, month, cur) })
    toast(was ? `${inst.title}: ödenmedi olarak işaretlendi` : `${inst.title} ödendi ✓`)
  }

  function dueText(day: number, type: TxType = 'expense') {
    const date = dateInMonth(month, day)
    if (month < cur) return { text: type === 'income' ? 'Alınmadı' : 'Ödenmedi', warn: true }
    if (month > cur) return { text: shortDate(date), warn: false }
    const diff = daysBetween(today, date)
    if (diff === 0) return { text: 'Bugün', warn: true }
    if (diff > 0) return { text: `${shortDate(date)} · ${diff} gün kaldı`, warn: diff <= 3 }
    return { text: `${shortDate(date)} · ${-diff} gün geçti`, warn: true }
  }

  function statementDue(date?: string) {
    if (!date) return { text: 'Ekstre kesildi', warn: true }
    const diff = daysBetween(today, date)
    if (diff === 0) return { text: 'Ekstre · son gün bugün', warn: true }
    if (diff > 0) return { text: `Ekstre · ${diff} gün kaldı`, warn: diff <= 3 }
    return { text: `Ekstre · ${-diff} gün gecikti`, warn: true }
  }

  async function markPaid(c: (typeof cardRows)[number]) {
    await setSetting(paidKey(c.acc, c.closed), Date.now())
    toast(`${c.acc.name} ekstresi ödendi`)
  }

  return (
    <>
      {header}
      <div className="mx-auto max-w-md space-y-3 px-4 pb-32 pt-1">
        <section
          className="relative overflow-hidden rounded-3xl p-5 text-white shadow-lg shadow-teal-900/20"
          style={{ background: 'linear-gradient(140deg, #0f766e 0%, #115e59 55%, #134e4a 100%)' }}
        >
          <div className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-16 right-10 size-32 rounded-full bg-white/5" />
          <div className="relative">
            <div className="text-sm text-white/75">{month === cur ? 'Bu ay kalan' : `${monthLabel(month)} bakiyesi`}</div>
            <div className="mt-1 text-[2.5rem] font-bold leading-tight tracking-tight tabular-nums">{formatTL(s.net)}</div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-white/10 p-3">
                <div className="flex items-center gap-1 text-xs text-white/75">
                  <ArrowDownLeft size={14} />
                  Gelir
                </div>
                <div className="mt-0.5 truncate text-lg font-semibold tabular-nums">{formatTL(s.income)}</div>
              </div>
              <div className="rounded-2xl bg-white/10 p-3">
                <div className="flex items-center gap-1 text-xs text-white/75">
                  <ArrowUpRight size={14} />
                  Gider
                </div>
                <div className="mt-0.5 truncate text-lg font-semibold tabular-nums">{formatTL(s.expense)}</div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-white/75">
              <span>Geçen ay gider: {formatTL(prev.expense)}</span>
              {pending.length > 0 && (
                <span>
                  Bekleyenlerle: <b className="text-white">{formatTL(projected)}</b>
                </span>
              )}
            </div>
          </div>
        </section>

        {showInstall && (
          <div className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-3">
            <Smartphone size={22} className="shrink-0 text-primary" />
            <button type="button" className="min-w-0 flex-1 text-left text-sm" onClick={() => goTab('more', 'install')}>
              <b>Telefona kur:</b> ana ekrandan uygulama gibi açılsın, internetsiz çalışsın.
            </button>
            <button type="button" aria-label="Gizle" onClick={() => setSetting('installHintDismissed', true)} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
              <X size={16} />
            </button>
          </div>
        )}

        {showBackup && (
          <button type="button" onClick={() => goTab('more', 'backup')} className="flex w-full items-center gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-3 text-left">
            <ShieldAlert size={22} className="shrink-0 text-warn" />
            <span className="min-w-0 flex-1 text-sm">
              <b>Yedek al:</b> {getConfig() ? 'eşitleme bir yedek sayılmaz.' : 'veriler yalnızca bu telefonda.'}{' '}
              {lastBackup ? `Son yedek ${Math.floor((Date.now() - lastBackup) / DAY_MS)} gün önce.` : 'Henüz hiç yedek alınmadı.'}
            </span>
            <ChevronRight size={18} className="shrink-0 text-muted" />
          </button>
        )}

        {(checkTotal > 0 || upcoming.length > 0 || dueCards.length > 0 || cardRows.length > 0) && (
          <Card
            title="Bu ayın ödemeleri"
            padded={false}
            action={
              checkTotal > 0 && (
                <span className={cx('text-xs font-semibold', checkDone === checkTotal ? 'text-income' : 'text-muted')}>
                  {checkDone}/{checkTotal} ödendi
                </span>
              )
            }
          >
            {pending.map((r) => {
              const date = dateInMonth(month, r.day)
              const auto = !!r.autoFrom && date >= today && date >= r.autoFrom && !(r.lastAuto && r.lastAuto >= month)
              const d = auto ? { text: `${shortDate(date)} · otomatik`, warn: false } : dueText(r.day, r.type)
              return (
                <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <CatBadge cat={catMap.get(r.categoryId)} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{r.title}</div>
                    <div className={cx('truncate text-xs', d.warn ? 'font-medium text-warn' : 'text-muted')}>
                      {d.text}
                    </div>
                  </div>
                  <div className={cx('text-sm font-semibold tabular-nums', r.type === 'income' && 'text-income')}>{formatTL(r.amount)}</div>
                  <button
                    type="button"
                    onClick={() => openAdd({ kind: 'recurring', rec: r, month })}
                    className={cx('rounded-full px-3 py-1.5 text-xs font-semibold active:scale-95', r.type === 'income' ? 'bg-income text-white' : 'bg-primary text-primary-fg')}
                  >
                    {r.type === 'income' ? 'Geldi' : 'Öde'}
                  </button>
                </div>
              )
            })}
            {instTodo.map(({ e, inst }) => (
              <div key={e.key} className="flex items-center gap-3 px-4 py-3">
                <button type="button" onClick={() => openInstallment(inst.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <CatBadge cat={catMap.get(inst.categoryId)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{inst.title}</span>
                    <span className="block truncate text-xs text-muted">
                      {e.closing ? 'Erken kapama' : `Taksit ${e.instIndex}/${inst.count}`} · gidere eklendi
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{formatTL(e.amount)}</span>
                </button>
                <button type="button" onClick={() => void toggleInst(inst)} className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-fg active:scale-95">
                  Öde
                </button>
              </div>
            ))}
            {upcoming.map((r) => (
              <div key={`next-${r.id}`} className="flex items-center gap-3 px-4 py-3">
                <CatBadge cat={catMap.get(r.categoryId)} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.title}</div>
                  <div className="truncate text-xs text-muted">Yaklaşıyor · {shortDate(dateInMonth(nextMonth, r.day))}</div>
                </div>
                <div className={cx('text-sm font-semibold tabular-nums', r.type === 'income' && 'text-income')}>{formatTL(r.amount)}</div>
                <button
                  type="button"
                  onClick={() => openAdd({ kind: 'recurring', rec: r, month: nextMonth })}
                  className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-primary active:scale-95"
                >
                  {r.type === 'income' ? 'Geldi' : 'Öde'}
                </button>
              </div>
            ))}
            {cardRows.map((c) => {
              const d = c.unpaid ? statementDue(c.closed.due) : { text: `Dönem içi · kesim ${shortDate(c.open.cutoff)}`, warn: false }
              return (
                <div key={c.acc.id} className="flex items-center gap-3 px-4 py-3">
                  <button type="button" onClick={() => openStatement(c.acc.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', c.unpaid ? 'bg-primary/10 text-primary' : 'bg-surface-2 text-muted')}>
                      <CreditCard size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.acc.name}</span>
                      <span className={cx('block truncate text-xs', d.warn ? 'font-medium text-warn' : 'text-muted')}>{d.text}</span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{formatTL(c.unpaid ? c.closedTotal : c.openTotal)}</span>
                  </button>
                  {c.unpaid ? (
                    <button type="button" onClick={() => void markPaid(c)} className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-fg active:scale-95">
                      Ödendi
                    </button>
                  ) : (
                    <ChevronRight size={18} className="shrink-0 text-muted" />
                  )}
                </div>
              )
            })}
            {dueCards.map((a) => (
              <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
                  <CreditCard size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{a.name} son ödeme</div>
                  <div className={cx('text-xs', dueText(a.dueDay!).warn ? 'font-medium text-warn' : 'text-muted')}>{dueText(a.dueDay!).text}</div>
                </div>
                <div className="text-right text-[11px] text-muted">
                  bu ay harcanan
                  <div className="text-sm font-semibold text-fg tabular-nums">{formatTL(cardSpend(a.id))}</div>
                </div>
              </div>
            ))}
            {instDone.map(({ e, inst }) => (
              <div key={e.key} className="flex items-center gap-3 px-4 py-3">
                <button type="button" onClick={() => openInstallment(inst.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <CatBadge cat={catMap.get(inst.categoryId)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-muted">{inst.title}</span>
                    <span className="block truncate text-xs text-muted">
                      {e.closing ? 'Erken kapama' : `Taksit ${e.instIndex}/${inst.count}`} · {formatTL(e.amount)}
                    </span>
                  </span>
                </button>
                <PaidMark label="Ödendi" onClick={month < cur ? undefined : () => void toggleInst(inst)} />
              </div>
            ))}
            {paidRecs.map(({ tx, rec }) => (
              <button key={tx.id} type="button" onClick={() => openAdd({ kind: 'tx', tx })} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
                <CatBadge cat={catMap.get(tx.categoryId)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-muted">{rec.title}</span>
                  <span className="block truncate text-xs text-muted">
                    {shortDate(tx.date)} · {formatTL(tx.amount)}
                    {tx.id.startsWith('auto-') && ' · otomatik'}
                  </span>
                </span>
                <PaidMark label={tx.type === 'income' ? 'Geldi' : 'Ödendi'} />
              </button>
            ))}
          </Card>
        )}

        {fc && (
          <Card
            title="Ay sonu tahmini"
            action={
              <button type="button" onClick={() => goTab('more', 'forecast')} className="text-sm font-semibold text-primary">
                Gelecek aylar
              </button>
            }
          >
            <div className={cx('text-2xl font-bold tabular-nums', fc.end.end < 0 ? 'text-expense' : 'text-income')}>{approxTL(fc.end.end)}</div>
            <div className="mt-0.5 text-xs text-muted">{monthEndParts(fc).join(' · ')}</div>
          </Card>
        )}

        {limitCards.length > 0 && (
          <Card title="Kart limitleri" padded={false}>
            {limitCards.map((c) => (
              <button key={c.acc.id} type="button" onClick={() => openStatement(c.acc.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
                  <CreditCard size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.acc.name}</span>
                  <LimitMeter use={c.limit!} className="mt-1" />
                </span>
                <ChevronRight size={18} className="shrink-0 text-muted" />
              </button>
            ))}
          </Card>
        )}

        {month === cur && (debtSum.lent > 0 || debtSum.borrowed > 0) && (
          <button type="button" onClick={() => goTab('more', 'debts')} className="flex w-full items-center gap-3 rounded-2xl border border-line/60 bg-surface p-4 text-left transition active:scale-[.99]">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
              <HandCoins size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Borç ve alacak</span>
              <span className={cx('block truncate text-xs', debtLate ? 'font-medium text-warn' : 'text-muted')}>
                {debtLate ? 'Tarihi geçen var' : 'Gelir-gideri etkilemez'}
              </span>
            </span>
            <span className="text-right text-xs tabular-nums">
              {debtSum.lent > 0 && (
                <span className="block">
                  Alacak <b className="text-income">{formatTL(debtSum.lent)}</b>
                </span>
              )}
              {debtSum.borrowed > 0 && (
                <span className="block">
                  Borç <b className="text-expense">{formatTL(debtSum.borrowed)}</b>
                </span>
              )}
            </span>
            <ChevronRight size={18} className="shrink-0 text-muted" />
          </button>
        )}

        {activeGoals.length > 0 && (
          <Card
            title="Birikim hedefleri"
            padded={false}
            action={
              <button type="button" onClick={() => goTab('more', 'goals')} className="text-sm font-semibold text-primary">
                Tümü
              </button>
            }
          >
            {activeGoals.slice(0, 3).map((g) => (
              <GoalRow key={g.id} goal={g} plan={goalPlan(g, today)} onClick={() => goTab('more', 'goals')} />
            ))}
          </Card>
        )}

        {endingWarranties.length > 0 && (
          <Card
            title="Garantisi bitiyor"
            padded={false}
            action={
              <button type="button" onClick={() => goTab('more', 'warranties')} className="text-sm font-semibold text-primary">
                Tümü
              </button>
            }
          >
            {endingWarranties.map((w) => (
              <WarrantyRow key={w.id} w={w} today={today} onClick={() => goTab('more', 'warranties')} />
            ))}
          </Card>
        )}

        <Card
          title="Harcamalar"
          action={
            <button type="button" onClick={() => goTab('more', 'reports')} className="text-sm font-semibold text-primary">
              Raporlar
            </button>
          }
        >
          {catRows.length === 0 ? (
            <EmptyState
              title={month === cur ? 'Bu ay henüz gider yok' : 'Bu ayda gider yok'}
              text="Ortadaki + düğmesiyle ilk harcamanı ekle."
              action={
                <button type="button" onClick={() => openAdd({ kind: 'new' })} className="btn btn-primary">
                  <Plus size={18} />
                  Harcama ekle
                </button>
              }
            />
          ) : (
            <>
              {s.expense > 0 && (
                <div className="flex items-center gap-4 pb-3">
                  <Donut segments={segments}>
                    <div>
                      <div className="text-[11px] text-muted">Toplam</div>
                      <div className="text-sm font-bold tabular-nums">{formatTL(s.expense)}</div>
                    </div>
                  </Donut>
                  <ul className="min-w-0 flex-1 space-y-1.5">
                    {top.map((r) => (
                      <li key={r.cat.id} className="flex items-center gap-2 text-sm">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.cat.color }} />
                        <span className="min-w-0 flex-1 truncate">{r.cat.name}</span>
                        <span className="tabular-nums text-muted">%{pct(r.spent, s.expense)}</span>
                      </li>
                    ))}
                    {rest > 0 && (
                      <li className="flex items-center gap-2 text-sm">
                        <span className="size-2.5 shrink-0 rounded-full bg-[#94a3b8]" />
                        <span className="min-w-0 flex-1 truncate">Diğerleri</span>
                        <span className="tabular-nums text-muted">%{pct(rest, s.expense)}</span>
                      </li>
                    )}
                  </ul>
                </div>
              )}
              <ul className="divide-y divide-line/70">
                {catRows.map((r) => {
                  const budget = r.cat.budget
                  return (
                    <li key={r.cat.id} className="py-2.5">
                      <div className="flex items-center gap-3">
                        <CatBadge cat={r.cat} size={34} />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.cat.name}</span>
                        <span className="text-sm font-semibold tabular-nums">{formatTL(r.spent)}</span>
                      </div>
                      {budget ? (
                        <div className="mt-1.5 pl-[46px]">
                          <ProgressBar value={r.spent} max={budget} color={budgetColor(r.spent, budget)} />
                          <div className="mt-1 flex justify-between text-[11px] text-muted">
                            <span>Bütçe {formatTL(budget)}</span>
                            <span className={cx(r.spent > budget && 'font-semibold text-expense')}>
                              {r.spent > budget ? `${formatTL(r.spent - budget)} aşıldı` : `${formatTL(budget - r.spent)} kaldı`}
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </Card>

        {s.expense > 0 && (
          <Card title="Kim harcadı">
            <div className="space-y-3">
              {(['me', 'spouse', 'shared'] as Person[]).map((p) => (
                <div key={p}>
                  <div className="flex justify-between text-sm">
                    <span>{names[p]}</span>
                    <span className="font-medium tabular-nums">
                      {formatTL(s.byPerson[p])} <span className="text-xs text-muted">%{pct(s.byPerson[p], s.expense)}</span>
                    </span>
                  </div>
                  <ProgressBar value={s.byPerson[p]} max={s.expense} color={PERSON_COLORS[p]} className="mt-1" />
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card
          title="Son hareketler"
          padded={false}
          action={
            entries.length > 5 ? (
              <button type="button" onClick={() => goTab('tx')} className="text-sm font-semibold text-primary">
                Tümü
              </button>
            ) : undefined
          }
        >
          {entries.length === 0 ? <p className="px-4 pb-3 text-sm text-muted">Bu ay kayıt yok.</p> : entries.slice(0, 5).map((e) => <EntryRow key={e.key} e={e} />)}
        </Card>
      </div>
    </>
  )
}

/** Ödenen kalemin sağındaki tik; dokunulabiliyorsa işareti geri alır. */
function PaidMark({ label, onClick }: { label: string; onClick?: () => void }) {
  const body = (
    <>
      <Check size={14} strokeWidth={3} />
      {label}
    </>
  )
  const cls = 'flex shrink-0 items-center gap-1 rounded-full bg-income/12 px-2.5 py-1.5 text-xs font-semibold text-income'
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={`${label}; geri almak için dokun`} className={cx(cls, 'active:scale-95')}>
      {body}
    </button>
  ) : (
    <span className={cls}>{body}</span>
  )
}
