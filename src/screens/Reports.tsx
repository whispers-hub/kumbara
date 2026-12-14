import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { BarChart3, ChevronDown, Table2 } from 'lucide-react'
import { db } from '../db'
import { billGroups, change, isBillCategory } from '../lib/bills'
import { useData } from '../data'
import { PERSON_COLORS } from '../defaults'
import type { Person } from '../types'
import { useRangeEntries } from '../lib/hooks'
import { MONTHS_SHORT, addMonths, currentMonth, monthLabel } from '../lib/dates'
import { formatTL } from '../lib/money'
import { axisLabel, categoryTotals, monthlyTotals, niceTicks, periodMonths, periodStats, type MonthTotals, type Period } from '../lib/report'
import { cx, sum } from '../lib/util'
import { Card, CatBadge, EmptyState, Page, ProgressBar, Segmented } from '../components/ui'

const pct = (v: number, total: number) => (total > 0 ? Math.round((v / total) * 100) : 0)
const shortMonth = (m: string) => MONTHS_SHORT[Number(m.slice(5, 7)) - 1]

export function ReportsPage({ onBack }: { onBack: () => void }) {
  const { catMap, names } = useData()
  const [period, setPeriod] = useState<Period>('last12')
  const [openCat, setOpenCat] = useState<string | null>(null)
  const cur = currentMonth()
  const months = periodMonths(period, cur)
  const entries = useRangeEntries(`${months[0]}-01`, `${months[months.length - 1]}-31`)

  const body = () => {
    if (!entries) return null
    const totals = monthlyTotals(entries, months)
    const st = periodStats(totals)
    if (!st.activeMonths) return <EmptyState icon={BarChart3} title="Bu dönemde kayıt yok" text="Gelir ve giderlerini girdikçe burada ay ay görünür." />
    const cats = categoryTotals(entries, months)
    const instTotal = sum(entries.filter((e) => e.inst).map((e) => e.amount))
    const byPerson: Record<Person, number> = { me: 0, spouse: 0, shared: 0 }
    for (const e of entries) if (e.type === 'expense') byPerson[e.person] += e.amount

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Toplam gelir" value={formatTL(st.income)} />
          <Stat label="Toplam gider" value={formatTL(st.expense)} />
          <Stat label={st.net >= 0 ? 'Artan (birikim)' : 'Açık'} value={formatTL(Math.abs(st.net))} tone={st.net >= 0 ? 'good' : 'bad'} />
          <Stat label="Tasarruf oranı" value={st.savingRate === undefined ? '—' : `%${st.savingRate}`} tone={st.savingRate === undefined ? undefined : st.savingRate >= 0 ? 'good' : 'bad'} />
        </div>
        <p className="px-1 text-xs text-muted">
          {st.activeMonths} ayda aylık ortalama gelir {formatTL(st.avgIncome)}, gider {formatTL(st.avgExpense)}.
          {instTotal > 0 && ` Taksitlerin giderdeki payı %${pct(instTotal, st.expense)} (${formatTL(instTotal)}).`}
        </p>

        <MonthlyChart totals={totals} />

        <Card title="Nereye gidiyor" padded={false}>
          <ul className="divide-y divide-line/70">
            {cats.map((c) => {
              const cat = catMap.get(c.categoryId)
              const open = openCat === c.categoryId
              return (
                <li key={c.categoryId}>
                  <button type="button" onClick={() => setOpenCat(open ? null : c.categoryId)} aria-expanded={open} className="w-full px-4 py-2.5 text-left active:bg-surface-2">
                    <div className="flex items-center gap-3">
                      <CatBadge cat={cat} size={34} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{cat?.name ?? 'Silinmiş kategori'}</span>
                      <span className="text-sm font-semibold tabular-nums">{formatTL(c.total)}</span>
                      <span className="w-9 text-right text-xs text-muted tabular-nums">%{pct(c.total, st.expense)}</span>
                      <ChevronDown size={16} className={cx('shrink-0 text-muted transition', open && 'rotate-180')} />
                    </div>
                    <div className="mt-1.5 pl-[46px]">
                      <ProgressBar value={c.total} max={cats[0].total} color={cat?.color} />
                    </div>
                  </button>
                  {open && <CategoryMonths months={months} values={c.byMonth} color={cat?.color ?? '#94a3b8'} active={st.activeMonths} />}
                </li>
              )
            })}
          </ul>
        </Card>

        {st.expense > 0 && (
          <Card title="Kim harcadı">
            <div className="space-y-3">
              {(['me', 'spouse', 'shared'] as Person[]).map((p) => (
                <div key={p}>
                  <div className="flex justify-between text-sm">
                    <span>{names[p]}</span>
                    <span className="font-medium tabular-nums">
                      {formatTL(byPerson[p])} <span className="text-xs text-muted">%{pct(byPerson[p], st.expense)}</span>
                    </span>
                  </div>
                  <ProgressBar value={byPerson[p]} max={st.expense} color={PERSON_COLORS[p]} className="mt-1" />
                </div>
              ))}
            </div>
          </Card>
        )}

        <BillsCard />
      </div>
    )
  }

  return (
    <Page title="Raporlar" onBack={onBack}>
      <Segmented
        value={period}
        onChange={setPeriod}
        className="mb-3"
        options={[
          { value: 'last12', label: 'Son 12 ay' },
          { value: 'thisYear', label: cur.slice(0, 4) },
          { value: 'lastYear', label: String(Number(cur.slice(0, 4)) - 1) },
        ]}
      />
      {body()}
    </Page>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line/60 bg-surface p-3">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={cx('mt-0.5 truncate text-[17px] font-bold', tone === 'good' && 'text-income', tone === 'bad' && 'text-expense')}>{value}</div>
    </div>
  )
}

const W = 340
const H = 180
const LEFT = 38
const TOP = 8
const BOTTOM = 20

/** Ay ay gelir (mavi) ve gider (turuncu) sütunları; dokununca ya da üzerine gelince o ayın ayrıntısı. */
function MonthlyChart({ totals }: { totals: MonthTotals[] }) {
  const [sel, setSel] = useState(totals.length - 1)
  const [table, setTable] = useState(false)
  const max = Math.max(...totals.map((t) => Math.max(t.income, t.expense)), 1)
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1] || 1
  const plotW = W - LEFT - 4
  const plotH = H - TOP - BOTTOM
  const slot = plotW / totals.length
  const bar = Math.min(12, Math.max(3, (slot - 8) / 2))
  const y = (v: number) => TOP + plotH - (v / top) * plotH
  const s = totals[Math.min(sel, totals.length - 1)]

  return (
    <Card
      title="Ay ay gelir ve gider"
      action={
        <button type="button" onClick={() => setTable(!table)} aria-pressed={table} className="flex items-center gap-1 text-sm font-semibold text-primary">
          {table ? <BarChart3 size={16} /> : <Table2 size={16} />}
          {table ? 'Grafik' : 'Tablo'}
        </button>
      }
    >
      <div className="mb-2 flex items-center gap-4 text-xs">
        <Key color="var(--chart-in)" label="Gelir" />
        <Key color="var(--chart-out)" label="Gider" />
      </div>
      {table ? (
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-medium">Ay</th>
              <th className="py-1 text-right font-medium">Gelir</th>
              <th className="py-1 text-right font-medium">Gider</th>
              <th className="py-1 text-right font-medium">Fark</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {totals.map((t) => (
              <tr key={t.month}>
                <td className="py-1.5">{monthLabel(t.month, true)}</td>
                <td className="py-1.5 text-right">{formatTL(t.income)}</td>
                <td className="py-1.5 text-right">{formatTL(t.expense)}</td>
                <td className={cx('py-1.5 text-right font-medium', t.net < 0 && 'text-expense')}>{formatTL(t.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-xl bg-surface-2 px-3 py-2 text-xs" aria-live="polite">
            <b className="text-sm">{monthLabel(s.month)}</b>
            <span>
              Gelir <b className="tabular-nums">{formatTL(s.income)}</b>
            </span>
            <span>
              Gider <b className="tabular-nums">{formatTL(s.expense)}</b>
            </span>
            <span className={cx(s.net < 0 && 'text-expense')}>
              Fark <b className="tabular-nums">{formatTL(s.net)}</b>
            </span>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none" role="img" aria-label="Ay ay gelir ve gider sütun grafiği" onPointerLeave={() => setSel(totals.length - 1)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={W - 2} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
                <text x={LEFT - 6} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="var(--muted)">
                  {axisLabel(t)}
                </text>
              </g>
            ))}
            {totals.map((t, i) => {
              const x0 = LEFT + i * slot
              const cx0 = x0 + slot / 2
              return (
                <g key={t.month}>
                  {i === sel && <rect x={x0 + 1} y={TOP} width={slot - 2} height={plotH} rx={6} fill="var(--surface-2)" />}
                  <path d={colPath(cx0 - bar - 1, y(t.income), bar, y(0) - y(t.income))} fill="var(--chart-in)" />
                  <path d={colPath(cx0 + 1, y(t.expense), bar, y(0) - y(t.expense))} fill="var(--chart-out)" />
                  <text x={cx0} y={H - 5} textAnchor="middle" fontSize={10} fill={i === sel ? 'var(--fg)' : 'var(--muted)'} fontWeight={i === sel ? 600 : 400}>
                    {shortMonth(t.month)}
                  </text>
                  <rect
                    x={x0}
                    y={0}
                    width={slot}
                    height={H}
                    fill="transparent"
                    onPointerEnter={() => setSel(i)}
                    onPointerDown={() => setSel(i)}
                    aria-label={`${monthLabel(t.month)}: gelir ${formatTL(t.income)}, gider ${formatTL(t.expense)}`}
                  />
                </g>
              )
            })}
          </svg>
        </>
      )}
    </Card>
  )
}

/** Faturalar: son tutar, bir önceki ay ve geçen yılın aynı ayıyla karşılaştırma. Dönem seçiminden bağımsız son 13 ay. */
function BillsCard() {
  const { categories } = useData()
  const cur = currentMonth()
  const months = Array.from({ length: 13 }, (_, i) => addMonths(cur, i - 12))
  const entries = useRangeEntries(`${months[0]}-01`, `${cur}-31`)
  const recurring = useLiveQuery(() => db.recurring.toArray(), [])
  const [open, setOpen] = useState<string | null>(null)
  if (!entries || !recurring) return null
  const billCats = categories.filter(isBillCategory)
  const bills = billGroups(
    entries,
    months,
    new Set(billCats.map((c) => c.id)),
    new Map(recurring.map((r) => [r.id, r.title])),
    new Map(categories.map((c) => [c.id, c.name])),
  )
  if (!bills.length) return null
  const color = billCats[0]?.color ?? '#f59e0b'

  return (
    <Card title="Faturalar" padded={false}>
      <ul className="divide-y divide-line/70">
        {bills.map((b) => {
          const now = b.byMonth[b.last]
          const prev = b.last > 0 ? b.byMonth[b.last - 1] : 0
          const year = b.last === 12 ? b.byMonth[0] : 0
          const isOpen = open === b.name
          const cmp = (label: string, before: number) => {
            const c = change(now, before)
            return before > 0 ? `${label} ${formatTL(before)}${c !== undefined && c !== 0 ? ` (${c > 0 ? '+' : '−'}%${Math.abs(c)})` : ''}` : ''
          }
          return (
            <li key={b.name}>
              <button type="button" onClick={() => setOpen(isOpen ? null : b.name)} aria-expanded={isOpen} className="w-full px-4 py-2.5 text-left active:bg-surface-2">
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{b.name}</span>
                  <span className="text-xs text-muted">{shortMonth(months[b.last])}</span>
                  <span className="text-sm font-semibold tabular-nums">{formatTL(now)}</span>
                  <ChevronDown size={16} className={cx('shrink-0 self-center text-muted transition', isOpen && 'rotate-180')} />
                </div>
                <div className="mt-0.5 truncate text-xs text-muted tabular-nums">
                  {[cmp('önceki ay', prev), cmp('geçen yıl', year)].filter(Boolean).join(' · ') || 'Karşılaştıracak önceki tutar yok'}
                </div>
              </button>
              {isOpen && <CategoryMonths months={months} values={b.byMonth} color={color} active={b.byMonth.filter((v) => v > 0).length} />}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/** Kategorinin ay ay tutarı: tek seri, kategori renginde küçük sütunlar. */
function CategoryMonths({ months, values, color, active }: { months: string[]; values: number[]; color: string; active: number }) {
  const max = Math.max(...values, 1)
  const total = sum(values)
  const peak = values.indexOf(Math.max(...values))
  const h = 64
  const slot = W / months.length
  const bar = Math.min(16, slot - 6)
  return (
    <div className="px-4 pb-3">
      <svg viewBox={`0 0 ${W} ${h + 16}`} className="w-full" role="img" aria-label="Kategorinin ay ay harcaması">
        <line x1={0} x2={W} y1={h} y2={h} stroke="var(--line)" strokeWidth={1} />
        {values.map((v, i) => {
          const bh = (v / max) * (h - 4)
          return (
            <g key={months[i]}>
              <path d={colPath(i * slot + (slot - bar) / 2, h - bh, bar, bh)} fill={color}>
                <title>{`${monthLabel(months[i])}: ${formatTL(v)}`}</title>
              </path>
              <text x={i * slot + slot / 2} y={h + 12} textAnchor="middle" fontSize={10} fill="var(--muted)">
                {shortMonth(months[i])}
              </text>
            </g>
          )
        })}
      </svg>
      <p className="text-xs text-muted">
        Aylık ortalama {formatTL(Math.round(total / Math.max(active, 1)))} · en yüksek {monthLabel(months[peak])} ({formatTL(values[peak])})
      </p>
    </div>
  )
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  )
}

/** Tabanı düz, ucu 4px yuvarlak sütun. */
function colPath(x: number, y: number, w: number, h: number): string {
  if (h <= 0.5) return ''
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`
}
