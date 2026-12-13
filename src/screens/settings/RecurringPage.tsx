import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Plus, Repeat } from 'lucide-react'
import { db } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import type { Person, Recurring, TxType } from '../../types'
import { formatTL, kurusToRaw, parseAmount } from '../../lib/money'
import { addMonths, currentMonth, monthLabel, todayStr } from '../../lib/dates'
import { instDay, progress } from '../../lib/installments'
import { EVERY_OPTIONS, everyText, installmentFromRecurring, nextDueMonth } from '../../lib/recurring'
import { cx, uid } from '../../lib/util'
import { CatBadge, ConfirmButton, EmptyState, Field, Page, Segmented, Sheet, Toggle, inputClass } from '../../components/ui'

export function RecurringPage({ onBack }: { onBack: () => void }) {
  const list = useLiveQuery(() => db.recurring.toArray(), [])
  const insts = useLiveQuery(() => db.installments.toArray(), [])
  const { catMap, accMap } = useData()
  const { openInstallment } = useActions()
  const [edit, setEdit] = useState<Recurring | 'new' | null>(null)
  const cur = currentMonth()
  const activeInsts = (insts ?? [])
    .map((i) => ({ i, p: progress(i, cur) }))
    .filter((x) => !x.p.finished)
    .sort((a, b) => instDay(a.i) - instDay(b.i))

  const periodic = (r: Recurring) => (r.every ?? 1) > 1
  const sections: { key: string; title: string; filter: (r: Recurring) => boolean }[] = [
    { key: 'expense', title: 'Ödemeler', filter: (r) => r.type === 'expense' && !periodic(r) },
    { key: 'income', title: 'Gelirler', filter: (r) => r.type === 'income' && !periodic(r) },
    { key: 'periodic', title: 'Yıllık ve dönemsel', filter: periodic },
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
        Kira, faturalar, abonelikler ve maaş gibi her ay tekrar edenleri bir kez gir. Gününde kendiliğinden kaydedilir ve özetteki gelir-gidere yansır;
        tutarı değişen faturada kaydı açıp düzeltirsin. Kredi gibi belli sayıda ay sürenleri “Taksitli” seçerek gir, kaç taksit kaldığını görürsün.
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
        sections.map(({ key, title, filter }) => {
          const due = (r: Recurring) => `${nextDueMonth(r, cur)}-${String(r.day).padStart(2, '0')}`
          const items = list.filter(filter).sort((a, b) => due(a).localeCompare(due(b)))
          if (!items.length) return null
          return (
            <section key={key} className="mt-5">
              <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{title}</h2>
              <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
                {items.map((r) => (
                  <button key={r.id} type="button" onClick={() => setEdit(r)} className={cx('flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2', !r.active && 'opacity-50')}>
                    <CatBadge cat={catMap.get(r.categoryId)} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{r.title}</div>
                      <div className="truncate text-xs text-muted">
                        {[!r.active ? 'Durduruldu' : r.autoFrom ? 'Otomatik' : 'Elle', everyText(r) || `ayın ${r.day}. günü`, accMap.get(r.accountId)?.name].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <span className={cx('font-semibold tabular-nums', r.type === 'income' && 'text-income')}>{formatTL(r.amount)}</span>
                    <ChevronRight size={18} className="text-muted" />
                  </button>
                ))}
              </div>
            </section>
          )
        })}

      {activeInsts.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Taksitler</h2>
          <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
            {activeInsts.map(({ i, p }) => (
              <button key={i.id} type="button" onClick={() => openInstallment(i.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
                <CatBadge cat={catMap.get(i.categoryId)} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{i.title}</div>
                  <div className="truncate text-xs text-muted">
                    {p.paidCount}/{i.count} ödendi · ayın {instDay(i)}. günü
                  </div>
                </div>
                <span className="font-semibold tabular-nums">{formatTL(p.monthly)}</span>
                <ChevronRight size={18} className="text-muted" />
              </button>
            ))}
          </div>
          <p className="mt-2 px-1 text-xs text-muted">Taksitler her ay kendiliğinden gidere yazılır. Ayrıntısı Taksitler sekmesinde.</p>
        </section>
      )}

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
  const [auto, setAuto] = useState(rec ? !!rec.autoFrom : true)
  const [plan, setPlan] = useState<'ongoing' | 'inst'>('ongoing')
  const [count, setCount] = useState('12')
  const [start, setStart] = useState<string>()
  const [every, setEvery] = useState(rec?.every ?? 1)
  const cur = currentMonth()
  const [anchor, setAnchor] = useState(rec?.anchor ? nextDueMonth(rec, cur) : cur)
  const [error, setError] = useState('')
  const paidThisMonth = useLiveQuery(
    () => (rec ? db.transactions.where('recurringMonth').equals(cur).filter((t) => t.recurringId === rec.id).count() : 0),
    [rec?.id, cur],
  )

  const cats = categories.filter((c) => c.type === type && (!c.hidden || c.id === categoryId))
  const isInst = type === 'expense' && plan === 'inst' && every === 1
  const n = Number(count)
  // Bu ayki ödeme zaten kaydedildiyse taksitler gelecek aydan başlar, aynı ay iki kez yazılmaz.
  const startMonth = start ?? (paidThisMonth ? addMonths(cur, 1) : cur)
  const monthOptions = Array.from({ length: 73 }, (_, i) => addMonths(cur, i - 60))
  const k = parseAmount(amount)

  async function save() {
    if (!title.trim()) return setError('Bir ad yaz (ör. Kira)')
    if (!k || Number.isNaN(k)) return setError('Tutarı yaz (ör. 12.500)')
    if (!categoryId) return setError('Kategori seç')
    if (isInst) {
      if (!Number.isInteger(n) || n < 2 || n > 360) return setError('Taksit sayısını yaz (2–360)')
      const inst = installmentFromRecurring({ title: title.trim(), amount: k, day, categoryId, accountId, person }, n, startMonth, uid(), Date.now())
      await db.transaction('rw', db.installments, db.recurring, async () => {
        await db.installments.add(inst)
        if (rec) await db.recurring.delete(rec.id)
      })
      toast(`${n} taksit olarak Taksitler'e eklendi`)
      onClose()
      return
    }
    await db.recurring.put({
      ...rec,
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
      every: every > 1 ? every : undefined,
      anchor: every > 1 ? anchor : undefined,
      // Yeni açılan ya da yeniden başlatılan otomatik kayıt geçmiş ayları doldurmaz.
      autoFrom: auto ? (rec?.active && rec.autoFrom) || todayStr() : undefined,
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
          <Field label={every > 1 ? 'Tutar (₺)' : 'Aylık tutar (₺)'}>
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
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sıklık">
            <select
              value={every}
              onChange={(e) => {
                setEvery(Number(e.target.value))
                setPlan('ongoing')
              }}
              className={inputClass}
            >
              {EVERY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          {every > 1 && (
            <Field label="Sıradaki ödeme ayı">
              <select value={anchor} onChange={(e) => setAnchor(e.target.value)} className={inputClass}>
                {Array.from({ length: 12 }, (_, i) => addMonths(cur, i)).map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        {every > 1 && (
          <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
            {everyText({ every, anchor, day })}. Yalnızca ödeme aylarında özete düşer; bir ay önceden “yaklaşan” olarak görünür. Kasko, sigorta, MTV, emlak vergisi gibi ödemeler için.
          </p>
        )}
        {type === 'expense' && every === 1 && (
          <Field label="Süre">
            <Segmented
              value={plan}
              onChange={setPlan}
              options={[
                { value: 'ongoing', label: 'Her ay (süresiz)' },
                { value: 'inst', label: 'Taksitli' },
              ]}
            />
          </Field>
        )}
        {isInst && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Taksit sayısı">
                <input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="12" className={cx(inputClass, 'tabular-nums')} />
              </Field>
              <Field label="İlk taksit">
                <select value={startMonth} onChange={(e) => setStart(e.target.value)} className={inputClass}>
                  {monthOptions.map((m) => (
                    <option key={m} value={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs text-muted">
              {k && n >= 2 ? (
                <>
                  Toplam <b className="text-fg">{formatTL(k * n)}</b> · son taksit <b className="text-fg">{monthLabel(addMonths(startMonth, n - 1))}</b>.{' '}
                </>
              ) : null}
              Taksitler sekmesine eklenir; her ay o ayın giderine kendiliğinden yazılır, kaç taksit kaldığı görünür.
              {rec && ' Bu düzenli ödeme taksite çevrilir; geçmiş kayıtları silinmez.'}
            </p>
          </>
        )}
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
        {!isInst && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
            <span className="text-sm">
              <span className="block font-medium">Gününde otomatik kaydet</span>
              <span className="text-xs text-muted">Kapalıysa özette bekler, “{type === 'income' ? 'Geldi' : 'Öde'}” deyince kaydolur.</span>
            </span>
            <Toggle checked={auto} onChange={setAuto} label="Gününde otomatik kaydet" />
          </div>
        )}
        {rec && !isInst && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
            <span className="text-sm">
              <span className="block font-medium">Aktif</span>
              <span className="text-xs text-muted">Kapatınca durur, eski kayıtlar silinmez.</span>
            </span>
            <Toggle checked={active} onChange={setActive} label="Aktif" />
          </div>
        )}
        {error && <p className="text-sm font-medium text-expense">{error}</p>}
        <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
          {isInst ? (Number.isInteger(n) && n >= 2 ? `${n} taksit olarak kaydet` : 'Taksit olarak kaydet') : 'Kaydet'}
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
