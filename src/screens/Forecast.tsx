import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, Info } from 'lucide-react'
import { db } from '../db'
import { useMonthEntries, useRangeEntries } from '../lib/hooks'
import { dailyRate, futureMonths, monthEnd, type DailyRate, type FutureMonth, type MonthEnd } from '../lib/forecast'
import { summarize } from '../lib/month'
import { dueInMonth } from '../lib/recurring'
import { addMonths, currentMonth, monthLabel, monthOfTime, todayStr } from '../lib/dates'
import { approxTL, formatTL } from '../lib/money'
import { cx, sum } from '../lib/util'
import { Card, Page } from '../components/ui'

const AVG_MONTH_DAYS = 30.4

export interface ForecastData {
  end: MonthEnd
  rate?: DailyRate
  pendingCount: number
  future: FutureMonth[]
  hasIncomeRecurring: boolean
}

/** Bu ayın sonu ve önümüzdeki `months` ay için tahmin; veriler değişince yenilenir. */
export function useForecast(months = 6): ForecastData | undefined {
  const today = todayStr()
  const cur = currentMonth()
  const entries = useMonthEntries(cur)
  const past = useRangeEntries(`${addMonths(cur, -3)}-01`, `${addMonths(cur, -1)}-31`)
  const recurring = useLiveQuery(() => db.recurring.toArray(), [])
  const paid = useLiveQuery(() => db.transactions.where('recurringMonth').equals(cur).toArray(), [cur])
  const insts = useLiveQuery(() => db.installments.toArray(), [])
  if (!entries || !past || !recurring || !paid || !insts) return undefined

  const paidIds = new Set(paid.map((t) => t.recurringId))
  const pending = recurring.filter((r) => r.active && !paidIds.has(r.id) && monthOfTime(r.createdAt) <= cur && dueInMonth(r, cur))
  const pendingNet = sum(pending.map((r) => (r.type === 'income' ? r.amount : -r.amount)))
  const rate = dailyRate(past, entries, today)
  return {
    end: monthEnd(summarize(entries).net, pendingNet, rate, today),
    rate,
    pendingCount: pending.length,
    future: futureMonths(recurring, insts, rate ? rate.daily * AVG_MONTH_DAYS : 0, cur, months),
    hasIncomeRecurring: recurring.some((r) => r.active && r.type === 'income'),
  }
}

/** "Şu an 20.000 ₺ · bekleyenler −5.000 ₺ · günlük ≈ 400 ₺ × 17 gün" */
export function monthEndParts(f: ForecastData): string[] {
  const parts = [`Şu an ${formatTL(f.end.now)}`]
  if (f.pendingCount) parts.push(`bekleyen düzenli ${formatTL(f.end.pending, { signed: true })}`)
  if (f.rate && f.end.daysLeft) parts.push(`günlük ${approxTL(f.rate.daily)} × ${f.end.daysLeft} gün`)
  return parts
}

export function ForecastPage({ onBack }: { onBack: () => void }) {
  const f = useForecast()
  const cur = currentMonth()

  return (
    <Page title="Gelecek aylar" onBack={onBack}>
      {f && (
        <div className="space-y-3">
          <Card title={`${monthLabel(cur)} sonu tahmini`}>
            <div className={cx('text-3xl font-bold tabular-nums', f.end.end < 0 ? 'text-expense' : 'text-income')}>{approxTL(f.end.end)}</div>
            <ul className="mt-3 space-y-1.5 text-sm">
              <Line label="Bugün kalan" value={f.end.now} />
              {f.pendingCount > 0 && <Line label={`Bekleyen düzenli ödemeler ve gelirler (${f.pendingCount})`} value={f.end.pending} />}
              {f.rate && f.end.daysLeft > 0 && (
                <Line label={`Kalan ${f.end.daysLeft} günün tahmini harcaması`} value={-f.end.variable} />
              )}
            </ul>
            <p className="mt-3 flex gap-2 text-xs text-muted">
              <Info size={14} className="mt-px shrink-0" />
              {f.rate
                ? f.rate.basis === 'history'
                  ? `Günlük harcama son aylardaki market, yemek, yakıt gibi düzensiz giderlerden hesaplandı: günde ortalama ${formatTL(Math.round(f.rate.daily))}.`
                  : `Geçmiş ay olmadığı için bu ayın gidişatı kullanıldı: günde ortalama ${formatTL(Math.round(f.rate.daily))}.`
                : 'Günlük harcama tahmini için en az bir haftalık kayıt gerekiyor; şimdilik yalnızca düzenli ödemeler hesaba katıldı.'}
            </p>
          </Card>

          <Card title="Önümüzdeki aylar" padded={false}>
            <ul className="divide-y divide-line/70">
              {f.future.map((m) => (
                <li key={m.month} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{monthLabel(m.month)}</span>
                    <span className={cx('font-semibold tabular-nums', m.net < 0 ? 'text-expense' : 'text-income')}>{approxTL(m.net, { signed: true })}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted tabular-nums">
                    {[
                      `Gelir ${formatTL(m.income)}`,
                      m.fixed ? `düzenli ${formatTL(m.fixed)}` : '',
                      m.installment ? `taksit ${formatTL(m.installment)}` : '',
                      m.variable ? `harcama ${approxTL(m.variable)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  {m.lastInstallments.length > 0 && (
                    <div className="mt-1 flex items-center gap-1 text-xs font-medium text-income">
                      <CalendarClock size={13} />
                      Son taksit: {m.lastInstallments.join(', ')}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          <p className="px-1 text-xs text-muted">
            Tahmin; düzenli gelir ve giderlerden, taksitlerden ve günlük harcama ortalamasından hesaplanır.
            {!f.hasIncomeRecurring && ' Maaşını Diğer › Düzenli ödemeler ve gelirler’e eklersen gelir de hesaba katılır.'}
          </p>
        </div>
      )}
    </Page>
  )
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 text-muted">{label}</span>
      <span className="shrink-0 font-medium tabular-nums">{formatTL(value, { signed: true })}</span>
    </li>
  )
}
