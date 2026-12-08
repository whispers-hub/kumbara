import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Plus, Repeat } from 'lucide-react'
import { db } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import type { Person, Recurring, TxType } from '../../types'
import { formatTL, kurusToRaw, parseAmount } from '../../lib/money'
import { cx, uid } from '../../lib/util'
import { CatBadge, ConfirmButton, EmptyState, Field, Page, Segmented, Sheet, Toggle, inputClass } from '../../components/ui'

export function RecurringPage({ onBack }: { onBack: () => void }) {
  const list = useLiveQuery(() => db.recurring.toArray(), [])
  const { catMap, accMap } = useData()
  const [edit, setEdit] = useState<Recurring | 'new' | null>(null)

  const sections: { type: TxType; title: string }[] = [
    { type: 'expense', title: 'Ödemeler' },
    { type: 'income', title: 'Gelirler' },
  ]

  return (
    <Page
      title="Düzenli ödemeler"
      onBack={onBack}
      right={
        <button type="button" onClick={() => setEdit('new')} aria-label="Ekle" className="grid size-10 place-items-center rounded-full text-primary active:bg-surface-2">
          <Plus />
        </button>
      }
    >
      <p className="text-sm text-muted">
        Kira, faturalar, abonelikler ve maaş gibi her ay tekrar edenleri bir kez gir. Özet ekranında o ayın bekleyenleri olarak görünür; “Öde” deyince o
        ayın kaydı oluşur. Tutarı değişen faturalarda tahmini gir, öderken düzeltirsin.
      </p>

      {list && list.length === 0 && (
        <EmptyState
          icon={Repeat}
          title="Henüz düzenli ödeme yok"
          action={
            <button type="button" onClick={() => setEdit('new')} className="btn btn-primary">
              <Plus size={18} />
              Ekle
            </button>
          }
        />
      )}

      {list &&
        sections.map(({ type, title }) => {
          const items = list.filter((r) => r.type === type).sort((a, b) => a.day - b.day)
          if (!items.length) return null
          return (
            <section key={type} className="mt-5">
              <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{title}</h2>
              <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
                {items.map((r) => (
                  <button key={r.id} type="button" onClick={() => setEdit(r)} className={cx('flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2', !r.active && 'opacity-50')}>
                    <CatBadge cat={catMap.get(r.categoryId)} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{r.title}</div>
                      <div className="truncate text-xs text-muted">
                        Her ayın {r.day}. günü · {accMap.get(r.accountId)?.name}
                        {!r.active && ' · durduruldu'}
                      </div>
                    </div>
                    <span className={cx('font-semibold tabular-nums', type === 'income' && 'text-income')}>{formatTL(r.amount)}</span>
                    <ChevronRight size={18} className="text-muted" />
                  </button>
                ))}
              </div>
            </section>
          )
        })}

      {edit && <RecurringSheet rec={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function RecurringSheet({ rec, onClose }: { rec?: Recurring; onClose: () => void }) {
  const { categories, accounts, names } = useData()
  const { toast } = useActions()
  const [type, setType] = useState<TxType>(rec?.type ?? 'expense')
  const [title, setTitle] = useState(rec?.title ?? '')
  const [amount, setAmount] = useState(rec ? kurusToRaw(rec.amount) : '')
  const [day, setDay] = useState(rec?.day ?? 1)
  const [categoryId, setCategoryId] = useState(rec?.categoryId ?? '')
  const [accountId, setAccountId] = useState(rec?.accountId ?? accounts.find((a) => !a.hidden)?.id ?? '')
  const [person, setPerson] = useState<Person>(rec?.person ?? 'shared')
  const [active, setActive] = useState(rec?.active ?? true)
  const [error, setError] = useState('')

  const cats = categories.filter((c) => c.type === type && (!c.hidden || c.id === categoryId))

  async function save() {
    const k = parseAmount(amount)
    if (!title.trim()) return setError('Bir ad yaz (ör. Kira)')
    if (!k || Number.isNaN(k)) return setError('Tutarı yaz (ör. 12.500)')
    if (!categoryId) return setError('Kategori seç')
    await db.recurring.put({
      id: rec?.id ?? uid(),
      title: title.trim(),
      type,
      amount: k,
      day,
      categoryId,
      accountId,
      person,
      active,
      createdAt: rec?.createdAt ?? Date.now(),
    })
    toast('Kaydedildi')
    onClose()
  }

  async function remove() {
    if (rec) await db.recurring.delete(rec.id)
    toast('Silindi')
    onClose()
  }

  return (
    <Sheet title={rec ? 'Düzenli ödemeyi düzenle' : 'Yeni düzenli ödeme'} onClose={onClose}>
      <div className="space-y-4 pt-2">
        <Segmented
          value={type}
          onChange={(t) => {
            setType(t)
            setCategoryId('')
          }}
          options={[
            { value: 'expense', label: 'Ödeme' },
            { value: 'income', label: 'Gelir' },
          ]}
        />
        <Field label="Ad">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={type === 'income' ? 'ör. Maaş' : 'ör. Kira'} className={inputClass} maxLength={60} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Aylık tutar (₺)">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" className={cx(inputClass, 'tabular-nums')} />
          </Field>
          <Field label="Ayın kaçında?">
            <select value={day} onChange={(e) => setDay(Number(e.target.value))} className={inputClass}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Kategori">
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
            <option value="">Seç…</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Hesap">
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputClass}>
              {accounts
                .filter((a) => !a.hidden || a.id === accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Kişi">
            <select value={person} onChange={(e) => setPerson(e.target.value as Person)} className={inputClass}>
              {(['me', 'spouse', 'shared'] as Person[]).map((p) => (
                <option key={p} value={p}>
                  {names[p]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
          <span className="text-sm font-medium">Her ay hatırlat</span>
          <Toggle checked={active} onChange={setActive} label="Her ay hatırlat" />
        </div>
        {error && <p className="text-sm font-medium text-expense">{error}</p>}
        <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
          Kaydet
        </button>
        {rec && (
          <ConfirmButton onConfirm={remove} confirm="Silmek için tekrar dokun" className="btn btn-danger w-full" armedClassName="!bg-expense !text-white">
            Sil
          </ConfirmButton>
        )}
      </div>
    </Sheet>
  )
}
