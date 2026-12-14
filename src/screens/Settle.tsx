import { useState } from 'react'
import { ArrowRight, Check, Scale, Undo2 } from 'lucide-react'
import { db, setSetting } from '../db'
import { useData } from '../data'
import { useActions } from '../actions'
import { useMonthEntries } from '../lib/hooks'
import { incomeShare, settle, settleKey, type SplitMode } from '../lib/settle'
import { currentMonth, fmtDate, monthLabel, shortDate } from '../lib/dates'
import { formatTL } from '../lib/money'
import { Card, EmptyState, MonthSwitcher, Page, Segmented } from '../components/ui'

export function SettlePage({ onBack }: { onBack: () => void }) {
  const { accounts, accMap, names, settings } = useData()
  const { goTab, toast } = useActions()
  const [month, setMonth] = useState(currentMonth)
  const entries = useMonthEntries(month)
  const mode: SplitMode = settings.splitMode === 'income' ? 'income' : 'equal'
  const owned = accounts.some((a) => a.owner)
  const done = settings[settleKey(month)] as { at: number; amount: number } | undefined

  const body = () => {
    if (!owned)
      return (
        <EmptyState
          icon={Scale}
          title="Önce hesaplara sahip ata"
          text="Hesaplar ve kartlar’da her kartın kimin olduğunu seç (ortak hesaplar boş kalır). Ortak giderlerin kimin cebinden çıktığı buna göre bulunur."
          action={
            <button type="button" onClick={() => goTab('more', 'accounts')} className="btn btn-primary">
              Hesaplara git
            </button>
          }
        />
      )
    if (!entries) return null
    const share = mode === 'income' ? incomeShare(entries) : 0.5
    const s = settle(entries, accMap, share)
    const from = s.balance > 0 ? names.spouse : names.me
    const to = s.balance > 0 ? names.me : names.spouse
    const pct = (v: number) => `%${Math.round(v * 100)}`

    return (
      <div className="space-y-3">
        <Segmented
          value={mode}
          onChange={(v) => void setSetting('splitMode', v)}
          options={[
            { value: 'equal', label: 'Yarı yarıya' },
            { value: 'income', label: 'Gelire göre' },
          ]}
        />
        <Card>
          {s.balance === 0 ? (
            <div className="flex items-center gap-2 text-lg font-semibold text-income">
              <Check size={22} />
              {monthLabel(month)} için denksiniz
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-sm text-muted">
                {from} <ArrowRight size={15} /> {to}
              </div>
              <div className="mt-0.5 text-3xl font-bold tabular-nums">{formatTL(Math.abs(s.balance))}</div>
            </>
          )}
          <p className="mt-2 text-xs text-muted">
            Ortak giderde pay: {names.me} {pct(share)} · {names.spouse} {pct(1 - share)}
            {mode === 'income' && ' (bu ayın gelirlerine göre)'}
          </p>
          {s.balance !== 0 &&
            (done ? (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-income/10 px-3 py-2 text-sm">
                <span className="font-medium text-income">
                  ✓ Hesaplaşıldı · {shortDate(fmtDate(new Date(done.at)))}
                  {done.amount !== s.balance && ` (o gün ${formatTL(Math.abs(done.amount))})`}
                </span>
                <button type="button" onClick={() => void db.settings.delete(settleKey(month))} className="flex items-center gap-1 text-xs font-semibold text-muted">
                  <Undo2 size={14} />
                  Geri al
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void setSetting(settleKey(month), { at: Date.now(), amount: s.balance })
                  toast('Hesaplaşıldı olarak işaretlendi')
                }}
                className="btn btn-soft mt-3 w-full"
              >
                <Check size={18} />
                Hesaplaştık
              </button>
            ))}
        </Card>

        <Card title="Ortak giderler">
          <div className="text-xl font-semibold tabular-nums">{formatTL(s.sharedTotal)}</div>
          <ul className="mt-2 space-y-1 text-sm">
            <Row label={`${names.me} ödedi`} value={s.paid.me} />
            <Row label={`${names.spouse} ödedi`} value={s.paid.spouse} />
            {s.paid.joint > 0 && <Row label="Ortak hesaplardan" value={s.paid.joint} />}
          </ul>
        </Card>

        {(s.cross.me > 0 || s.cross.spouse > 0) && (
          <Card title="Birbirinin harcaması">
            <ul className="space-y-1 text-sm">
              {s.cross.me > 0 && <Row label={`${names.me}, ${names.spouse}’in harcamasını ödedi`} value={s.cross.me} />}
              {s.cross.spouse > 0 && <Row label={`${names.spouse}, ${names.me}’in harcamasını ödedi`} value={s.cross.spouse} />}
            </ul>
          </Card>
        )}
        <p className="px-1 text-xs text-muted">
          Ödeyen, harcamanın yapıldığı hesabın sahibidir. Ortak hesaplardan çıkanlar zaten ortak sayılır. “Hesaplaştık” yeni bir kayıt oluşturmaz.
        </p>
      </div>
    )
  }

  return (
    <Page title="Hesaplaşma" onBack={onBack} right={owned ? <MonthSwitcher month={month} onChange={setMonth} /> : undefined}>
      {body()}
    </Page>
  )
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 text-muted">{label}</span>
      <span className="shrink-0 font-medium tabular-nums">{formatTL(value)}</span>
    </li>
  )
}
