import { useState } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { db } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import { KIND_ICON, KIND_LABEL } from '../../icons'
import type { Account, AccountKind } from '../../types'
import { cx, uid } from '../../lib/util'
import { formatTL, kurusToRaw, parseAmount } from '../../lib/money'
import { payDateFor } from '../../lib/statement'
import { daysBetween, shortDate, todayStr } from '../../lib/dates'
import { Field, Page, Segmented, Sheet, Toggle, inputClass } from '../../components/ui'

export function AccountsPage({ onBack }: { onBack: () => void }) {
  const { accounts, names } = useData()
  const { openStatement } = useActions()
  const [edit, setEdit] = useState<Account | 'new' | null>(null)
  const today = todayStr()
  const payCards = accounts
    .filter((a) => !a.hidden)
    .map((acc) => ({ acc, due: payDateFor(acc, today) }))
    .filter((c): c is { acc: Account; due: string } => !!c.due)
    .sort((a, b) => b.due.localeCompare(a.due))
  return (
    <Page
      title="Hesaplar ve kartlar"
      onBack={onBack}
      right={
        <button type="button" onClick={() => setEdit('new')} aria-label="Hesap ekle" className="grid size-10 place-items-center rounded-full text-primary active:bg-surface-2">
          <Plus />
        </button>
      }
    >
      <p className="text-sm text-muted">
        Harcamaları hangi kart ya da hesapla yaptığınızı seçersiniz. Kredi kartına hesap kesim ve son ödeme gününü girersen ekstresi hesaplanır, ödeme günü özet ekranında hatırlatılır.
      </p>
      <div className="mt-3 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
        {accounts.map((a) => {
          const Icon = KIND_ICON[a.kind]
          return (
            <div key={a.id} className="flex items-center">
              <button type="button" onClick={() => setEdit(a)} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
                <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
                  <Icon size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block truncate font-medium', a.hidden && 'text-muted line-through')}>{a.name}</span>
                  <span className="block text-xs text-muted">
                    {KIND_LABEL[a.kind]}
                    {a.kind === 'credit' && a.cutoffDay ? ` · kesim ${a.cutoffDay}` : ''}
                    {a.kind === 'credit' && a.dueDay ? ` · son ödeme ${a.dueDay}` : ''}
                    {a.kind === 'credit' && a.limit ? ` · limit ${formatTL(a.limit)}` : ''}
                    {a.owner ? ` · ${names[a.owner]}` : ''}
                  </span>
                </span>
                {!(a.kind === 'credit' && a.cutoffDay) && <ChevronRight size={18} className="text-muted" />}
              </button>
              {a.kind === 'credit' && !!a.cutoffDay && (
                <button type="button" onClick={() => openStatement(a.id)} className="mr-3 shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary active:scale-95">
                  Ekstre
                </button>
              )}
            </div>
          )
        })}
      </div>
      {payCards.length > 1 && (
        <section className="mt-4 rounded-2xl border border-line/60 bg-surface p-4">
          <h2 className="font-semibold">Bugün hangi kartla?</h2>
          <p className="text-xs text-muted">Bugünkü alışverişin hangi gün ödeneceği. En geç ödenen kart nakdi en uzun cebinde tutar.</p>
          <ul className="mt-2 space-y-1.5">
            {payCards.map((c, i) => (
              <li key={c.acc.id} className="flex items-baseline justify-between gap-3 text-sm">
                <span className={cx('min-w-0 truncate', i === 0 && 'font-semibold')}>
                  {c.acc.name}
                  {i === 0 && c.due !== payCards.at(-1)!.due && <span className="ml-1.5 rounded-md bg-income/10 px-1.5 py-px text-xs font-semibold text-income">en geç</span>}
                </span>
                <span className="shrink-0 text-xs text-muted tabular-nums">
                  {shortDate(c.due, true)} · {daysBetween(today, c.due)} gün sonra
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {edit && <AccountSheet acc={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function DaySelect({ value, onChange }: { value?: number; onChange: (v?: number) => void }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)} className={inputClass}>
      <option value="">—</option>
      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
        <option key={d} value={d}>
          {d}
        </option>
      ))}
    </select>
  )
}

function AccountSheet({ acc, onClose }: { acc?: Account; onClose: () => void }) {
  const { accounts, names } = useData()
  const { toast } = useActions()
  const [name, setName] = useState(acc?.name ?? '')
  const [kind, setKind] = useState<AccountKind>(acc?.kind ?? 'credit')
  const [cutoffDay, setCutoffDay] = useState(acc?.cutoffDay)
  const [dueDay, setDueDay] = useState(acc?.dueDay)
  const [limit, setLimit] = useState(acc?.limit ? kurusToRaw(acc.limit) : '')
  const [hidden, setHidden] = useState(!!acc?.hidden)
  const [owner, setOwner] = useState<'' | 'me' | 'spouse'>(acc?.owner ?? '')
  const [error, setError] = useState('')
  const visibleCount = accounts.filter((a) => !a.hidden).length

  async function save() {
    if (!name.trim()) return setError('Bir ad yaz (ör. Bonus Kart)')
    if (hidden && !acc?.hidden && visibleCount <= 1) return setError('En az bir hesap görünür kalmalı')
    const lim = kind === 'credit' && limit.trim() ? parseAmount(limit) : 0
    if (Number.isNaN(lim)) return setError('Limit tutarı anlaşılmadı')
    await db.accounts.put({
      id: acc?.id ?? uid(),
      name: name.trim(),
      kind,
      order: acc?.order ?? Math.max(0, ...accounts.map((a) => a.order)) + 1,
      cutoffDay: kind === 'credit' ? cutoffDay : undefined,
      dueDay: kind === 'credit' ? dueDay : undefined,
      limit: lim || undefined,
      owner: owner || undefined,
      hidden: hidden || undefined,
    })
    toast('Kaydedildi')
    onClose()
  }

  return (
    <Sheet title={acc ? 'Hesabı düzenle' : 'Yeni hesap / kart'} onClose={onClose}>
      <div className="space-y-4 pt-2">
        <Field label="Ad">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Bonus Kart" className={inputClass} maxLength={30} />
        </Field>
        <Field label="Türü">
          <Segmented
            value={kind}
            onChange={setKind}
            options={(['cash', 'debit', 'credit'] as AccountKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          />
        </Field>
        {kind === 'credit' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Hesap kesim günü">
              <DaySelect value={cutoffDay} onChange={setCutoffDay} />
            </Field>
            <Field label="Son ödeme günü">
              <DaySelect value={dueDay} onChange={setDueDay} />
            </Field>
          </div>
        )}
        {kind === 'credit' && (
          <Field
            label="Kart limiti (₺)"
            hint={
              cutoffDay
                ? 'İsteğe bağlı. Girersen kullanılabilir limit görünür; taksitli alışverişin kalanı da limitten düşer.'
                : 'İsteğe bağlı. Kullanılan limitin hesaplanması için hesap kesim günü de gerekli.'
            }
          >
            <input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" placeholder="ör. 50.000" className={cx(inputClass, 'tabular-nums')} />
          </Field>
        )}
        <Field label="Kimin?" hint="Hesaplaşmada ortak giderin kimin cebinden çıktığı buna göre bulunur.">
          <Segmented
            value={owner}
            onChange={setOwner}
            options={[
              { value: '', label: 'Ortak' },
              { value: 'me', label: names.me },
              { value: 'spouse', label: names.spouse },
            ]}
          />
        </Field>
        {acc && (
          <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
            <span className="text-sm">
              <span className="block font-medium">Listede gizle</span>
              <span className="text-xs text-muted">Eski kayıtlar silinmez.</span>
            </span>
            <Toggle checked={hidden} onChange={setHidden} label="Listede gizle" />
          </div>
        )}
        {error && <p className="text-sm font-medium text-expense">{error}</p>}
        <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
          Kaydet
        </button>
      </div>
    </Sheet>
  )
}
