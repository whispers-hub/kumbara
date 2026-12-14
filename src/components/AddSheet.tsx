import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Calendar, Camera, Check, ChevronLeft, Delete, ImageOff, Layers, Loader2, Paperclip, RefreshCw, Star, StickyNote, Trash2, User, type LucideIcon } from 'lucide-react'
import { db } from '../db'
import { useData } from '../data'
import { useActions, type AddInit } from '../actions'
import { KIND_ICON } from '../icons'
import type { Person, TxType } from '../types'
import { formatRaw, formatTL, kurusToRaw, rawToKurus } from '../lib/money'
import { addDays, addMonths, currentMonth, dateInMonth, monthDiff, monthLabel, monthName, relativeDay, todayStr } from '../lib/dates'
import { useQuickData } from '../lib/hooks'
import { findTemplate, noteSuggestions, quickPicks, type QuickPick } from '../lib/quick'
import { cx, requestPersist, uid } from '../lib/util'
import { compressImage, dropPhoto, savePhoto, usePhoto, type Compressed } from '../lib/photos'
import { getConfig } from '../lib/sync'
import { payDateFor } from '../lib/statement'
import { recentTags } from '../lib/tags'
import { tagsOf } from '../lib/text'
import { CatBadge, ConfirmButton, Segmented, Sheet } from './ui'
import { PhotoViewer } from './PhotoViewer'

const INST_COUNTS = [2, 3, 4, 5, 6, 8, 9, 10, 12, 18, 24, 36]
type Panel = 'cat' | 'account' | 'person' | 'note' | 'inst' | 'photo'

/** Hızlı kayıt: tutar → kategori → kaydet. Taksitli alışveriş de buradan girilir. */
export function AddSheet({ init, onClose }: { init: AddInit; onClose: () => void }) {
  const { categories, accounts, catMap, accMap, names, settings } = useData()
  const { toast } = useActions()

  const tx = init.kind === 'tx' ? init.tx : undefined
  const inst = init.kind === 'inst' ? init.inst : undefined
  const rec = init.kind === 'recurring' ? init.rec : undefined
  const recMonth = init.kind === 'recurring' ? init.month : undefined
  const startsAsInstallment = init.kind === 'new' && !!init.installment
  const isNew = init.kind === 'new'
  const quick = useQuickData()

  const visibleAccounts = accounts.filter((a) => !a.hidden)
  const lastAccount = typeof settings.lastAccountId === 'string' ? accMap.get(settings.lastAccountId) : undefined
  const defaultAccountId = lastAccount && !lastAccount.hidden ? lastAccount.id : (visibleAccounts[0]?.id ?? '')
  const lp = settings.lastPerson
  const defaultPerson: Person = lp === 'me' || lp === 'spouse' || lp === 'shared' ? lp : 'shared'

  const [type, setType] = useState<TxType>(tx?.type ?? rec?.type ?? (init.kind === 'new' ? (init.type ?? 'expense') : 'expense'))
  const [raw, setRaw] = useState(() => {
    const k = tx?.amount ?? inst?.total ?? rec?.amount
    return k ? kurusToRaw(k) : ''
  })
  const [categoryId, setCategoryId] = useState(tx?.categoryId ?? inst?.categoryId ?? rec?.categoryId ?? '')
  const [date, setDate] = useState(() => {
    if (tx) return tx.date
    if (inst) return inst.date
    if (rec && recMonth) return recMonth === currentMonth() ? todayStr() : dateInMonth(recMonth, rec.day)
    return todayStr()
  })
  const [accountId, setAccountId] = useState(tx?.accountId ?? inst?.accountId ?? rec?.accountId ?? defaultAccountId)
  const [person, setPerson] = useState<Person>(tx?.person ?? inst?.person ?? rec?.person ?? defaultPerson)
  const [note, setNote] = useState(tx?.note ?? inst?.title ?? rec?.title ?? '')
  const [count, setCount] = useState(inst?.count ?? (startsAsInstallment ? 6 : 1))
  const [firstNext, setFirstNext] = useState(inst ? inst.startMonth > inst.date.slice(0, 7) : false)
  const [panel, setPanel] = useState<Panel>(startsAsInstallment ? 'inst' : 'cat')
  const [error, setError] = useState('')
  const [asTemplate, setAsTemplate] = useState(false)
  const [newPhoto, setNewPhoto] = useState<(Compressed & { url: string }) | null>(null)
  const [dropOld, setDropOld] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [viewing, setViewing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const oldPhoto = dropOld ? undefined : tx?.photo
  const oldPhotoState = usePhoto(newPhoto ? undefined : oldPhoto)
  const photoUrl = newPhoto?.url ?? (oldPhotoState.state === 'ready' ? oldPhotoState.url : undefined)
  const hasPhoto = !!newPhoto || !!oldPhoto
  const busy = useRef(false)

  useEffect(
    () => () => {
      if (newPhoto) URL.revokeObjectURL(newPhoto.url)
    },
    [newPhoto],
  )

  async function pickPhoto(file: File | undefined) {
    if (!file) return
    setPhotoBusy(true)
    setPanel('photo')
    try {
      const c = await compressImage(file)
      setNewPhoto({ ...c, url: URL.createObjectURL(new Blob([c.data], { type: c.type })) })
      setError('')
    } catch {
      setError('Fotoğraf okunamadı')
    } finally {
      setPhotoBusy(false)
    }
  }

  function removePhoto() {
    setNewPhoto(null)
    setDropOld(true)
    setPanel('cat')
  }
  // Hazır gelen tutar (düzenli ödeme, şablon) ilk tuşla silinip yerine yazılır.
  const fresh = useRef(init.kind === 'recurring')

  const canInstallment = !tx && !rec && type === 'expense'
  const isInstallment = canInstallment && count > 1
  const amount = rawToKurus(raw)
  const cats = categories.filter((c) => c.type === type && (!c.hidden || c.id === categoryId))
  const account = accMap.get(accountId)
  const startMonth = addMonths(date.slice(0, 7), firstNext ? 1 : 0)
  const picks =
    isNew && !isInstallment && quick
      ? quickPicks(quick.templates, quick.recent, addDays(todayStr(), -90)).filter((p) => p.type === type && catMap.has(p.categoryId))
      : []
  const suggestions = !isInstallment && quick ? noteSuggestions(quick.recent, type, categoryId, note) : []
  const noteTags = tagsOf(note)
  const tagChips = quick ? recentTags(quick.recent).filter((t) => !noteTags.includes(t)) : []
  // Kredi kartlarında bu tarihteki alışverişin ne zaman ödeneceği; en geç ödenen kart öne çıkar.
  const payDates = new Map(visibleAccounts.map((a) => [a.id, type === 'expense' ? payDateFor(a, date) : undefined]))
  const dues = [...payDates.values()].filter((d): d is string => !!d).sort()
  const latestPay = dues.length > 1 && dues[0] !== dues.at(-1) ? dues.at(-1) : undefined

  function applyPick(p: QuickPick) {
    setError('')
    setCategoryId(p.categoryId)
    setNote(p.title)
    if (p.amount && (!raw || fresh.current)) {
      setRaw(kurusToRaw(p.amount))
      fresh.current = true
    }
    const acc = p.accountId ? accMap.get(p.accountId) : undefined
    if (acc && !acc.hidden) setAccountId(acc.id)
    if (p.person) setPerson(p.person)
  }

  function changeType(t: TxType) {
    setType(t)
    if (catMap.get(categoryId)?.type !== t) setCategoryId('')
    if (t === 'income') {
      setCount(1)
      if (panel === 'inst') setPanel('cat')
    }
  }

  function press(k: string) {
    setError('')
    const replace = fresh.current && k !== 'back'
    fresh.current = false
    setRaw((prev) => {
      const r = replace ? '' : prev
      if (k === 'clear') return ''
      if (k === 'back') return r.slice(0, -1)
      if (k === ',') return r.includes(',') ? r : `${r || '0'},`
      const [w, f] = r.split(',')
      if (f !== undefined) return f.length >= 2 ? r : r + k
      if (w === '0') return k
      if (w.length >= 9) return r
      return r + k
    })
  }

  async function save() {
    if (busy.current) return
    if (!amount) return setError('Tutarı gir')
    if (!catMap.has(categoryId)) {
      setPanel('cat')
      return setError('Kategori seç')
    }
    if (!accMap.has(accountId)) {
      setPanel('account')
      return setError('Hesap seç')
    }
    busy.current = true
    const cleanNote = note.trim()
    if (isInstallment) {
      const data = { title: cleanNote || catMap.get(categoryId)!.name, total: amount, count, date, startMonth, categoryId, accountId, person }
      if (inst) {
        const c = inst.closedMonth
        const keepClose = c && c >= startMonth && monthDiff(startMonth, c) < count ? c : undefined
        await db.installments.put({ ...inst, ...data, closedMonth: keepClose })
      } else {
        await db.installments.add({ id: uid(), ...data, createdAt: Date.now() })
      }
    } else {
      let photo = oldPhoto
      if (newPhoto) {
        photo = uid()
        await savePhoto(photo, newPhoto)
      }
      if (tx?.photo && tx.photo !== photo) await dropPhoto(tx.photo)
      const data = { type, amount, categoryId, accountId, person, date, note: cleanNote, photo }
      if (tx) await db.transactions.put({ ...tx, ...data })
      else
        await db.transactions.add({
          id: uid(),
          ...data,
          createdAt: Date.now(),
          ...(rec && recMonth ? { recurringId: rec.id, recurringMonth: recMonth } : {}),
        })
      if (isNew && asTemplate) {
        const title = cleanNote || catMap.get(categoryId)!.name
        const old = findTemplate(quick?.templates ?? [], type, categoryId, title)
        await db.templates.put({ id: old?.id ?? uid(), type, title, amount, categoryId, accountId, person, createdAt: old?.createdAt ?? Date.now() })
      }
    }
    await db.settings.bulkPut([
      { key: 'lastAccountId', value: accountId },
      { key: 'lastPerson', value: person },
    ])
    requestPersist()
    toast(tx || inst ? 'Güncellendi' : isInstallment ? `${count} taksit eklendi` : asTemplate ? 'Kaydedildi · şablonlara eklendi' : 'Kaydedildi')
    onClose()
  }

  async function remove() {
    if (tx) await db.transactions.delete(tx.id)
    if (tx?.photo) await dropPhoto(tx.photo)
    if (inst) await db.installments.delete(inst.id)
    toast('Silindi')
    onClose()
  }

  // Bilgisayarda klavyeyle de tutar girilebilsin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || e.ctrlKey || e.metaKey || e.altKey) return
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === ',' || e.key === '.') press(',')
      else if (e.key === 'Backspace') press('back')
      else if (e.key === 'Enter') void save()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const title = tx ? 'Kaydı düzenle' : inst ? 'Taksiti düzenle' : rec && recMonth ? `${rec.title} · ${monthName(recMonth)}` : isInstallment ? 'Taksitli alışveriş' : type === 'income' ? 'Yeni gelir' : 'Yeni gider'

  const AccIcon = account ? KIND_ICON[account.kind] : KIND_ICON.cash
  const lastInstMonth = addMonths(startMonth, count - 1)

  return (
    <Sheet
      fit
      title={title}
      onClose={onClose}
      right={
        isNew && !isInstallment ? (
          <button
            type="button"
            onClick={() => setAsTemplate(!asTemplate)}
            aria-pressed={asTemplate}
            title="Bu kaydı şablon olarak da sakla; bir dahakine tek dokunuşla girilsin"
            className={cx('flex h-9 items-center gap-1 rounded-full px-3 text-sm font-semibold transition', asTemplate ? 'bg-warn/15 text-warn' : 'bg-surface-2 text-muted')}
          >
            <Star size={16} fill={asTemplate ? 'currentColor' : 'none'} />
            Şablon
          </button>
        ) : (
          (tx || inst) && (
            <ConfirmButton
              onConfirm={remove}
              confirm="Sil?"
              className="grid h-9 min-w-9 place-items-center rounded-full bg-surface-2 px-2 text-sm font-semibold text-expense"
              armedClassName="!bg-expense !px-3 !text-white"
            >
              <Trash2 size={17} />
            </ConfirmButton>
          )
        )
      }
    >
      {!inst && (
        <Segmented
          value={type}
          onChange={changeType}
          options={[
            { value: 'expense', label: 'Gider' },
            { value: 'income', label: 'Gelir' },
          ]}
        />
      )}

      <div className="py-3 text-center short:py-1">
        <div className={cx('text-[2.6rem] font-bold short:text-[2.2rem] leading-none tracking-tight tabular-nums', type === 'income' ? 'text-income' : 'text-fg', !raw && 'text-muted/60')}>
          {formatRaw(raw)}
          <span className="ml-1 text-2xl font-semibold text-muted">₺</span>
        </div>
        <div className={cx('mt-1.5 h-5 text-sm', error ? 'font-medium text-expense' : 'text-muted')}>
          {error || (isInstallment ? (amount ? `${count} taksit × ${formatTL(Math.round(amount / count))}` : 'Toplam tutarı gir') : catMap.get(categoryId)?.name ?? '')}
        </div>
      </div>

      {isInstallment && (
        <input
          value={note}
          maxLength={80}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label="Taksit adı"
          placeholder="Taksit adı: ör. Buzdolabı, Tatil"
          className="mb-2.5 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-base font-medium outline-none focus:border-primary"
        />
      )}

      <div className="no-scrollbar -mx-4 flex shrink-0 gap-2 overflow-x-auto px-4 pb-3 short:pb-2">
        <label className="relative flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-medium">
          <Calendar size={15} />
          {relativeDay(date)}
          <input
            type="date"
            value={date}
            aria-label="Tarih"
            onChange={(e) => e.target.value && setDate(e.target.value)}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker()
              } catch {
                /* eski tarayıcı: kendi seçicisi açılır */
              }
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <Chip icon={AccIcon} active={panel === 'account'} onClick={() => setPanel(panel === 'account' ? 'cat' : 'account')}>
          {account?.name ?? 'Hesap'}
        </Chip>
        <Chip icon={User} active={panel === 'person'} onClick={() => setPanel(panel === 'person' ? 'cat' : 'person')}>
          {names[person]}
        </Chip>
        {canInstallment && (
          <Chip icon={Layers} active={panel === 'inst' || isInstallment} onClick={() => setPanel(panel === 'inst' ? 'cat' : 'inst')}>
            {isInstallment ? `${count} taksit` : 'Peşin'}
          </Chip>
        )}
        {!isInstallment && (
          <Chip icon={StickyNote} active={panel === 'note' || !!note} onClick={() => setPanel(panel === 'note' ? 'cat' : 'note')}>
            <span className="max-w-28 truncate">{note || 'Not'}</span>
          </Chip>
        )}
        {!isInstallment && (
          <Chip
            icon={hasPhoto ? Paperclip : Camera}
            active={panel === 'photo' || hasPhoto}
            onClick={() => (hasPhoto || photoBusy ? setPanel(panel === 'photo' ? 'cat' : 'photo') : fileRef.current?.click())}
          >
            {hasPhoto ? 'Fiş var' : 'Fiş ekle'}
          </Chip>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Fiş fotoğrafı seç"
          onChange={(e) => {
            void pickPhoto(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>

      <div className={cx('min-h-[84px] overflow-y-auto overscroll-contain', isInstallment ? 'h-[clamp(120px,20dvh,180px)]' : 'h-[clamp(150px,27dvh,224px)]')}>
        {panel === 'cat' && picks.length > 0 && (
          <div className="no-scrollbar -mx-4 mb-1 flex gap-1.5 overflow-x-auto px-4 pb-1">
            {picks.map((p) => {
              const sel = p.categoryId === categoryId && p.title === note
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPick(p)}
                  className={cx(
                    'flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition active:scale-95',
                    sel ? 'border-primary bg-primary/10 text-primary' : 'border-line bg-surface-2',
                  )}
                >
                  {p.pinned && <Star size={13} className="text-warn" fill="currentColor" />}
                  <span className="max-w-32 truncate font-medium">{p.title}</span>
                  {p.amount > 0 && <span className="text-xs text-muted tabular-nums">{formatTL(p.amount)}</span>}
                </button>
              )
            })}
          </div>
        )}
        {panel === 'cat' && (
          <div className="grid grid-cols-4 gap-x-1 gap-y-1.5 pb-1">
            {cats.map((c) => {
              const sel = c.id === categoryId
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategoryId(c.id)
                    setError('')
                  }}
                  className={cx('flex flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 transition', sel && 'bg-surface-2')}
                >
                  <CatBadge cat={c} size={44} solid={sel} />
                  <span className={cx('line-clamp-2 text-center text-[11px] leading-tight', sel ? 'font-semibold' : 'text-muted')}>{c.name}</span>
                </button>
              )
            })}
          </div>
        )}

        {panel === 'account' && (
          <PanelList title="Ödeme şekli" onBack={() => setPanel('cat')}>
            {visibleAccounts.map((a) => {
              const Icon = KIND_ICON[a.kind]
              return (
                <Option
                  key={a.id}
                  selected={a.id === accountId}
                  onClick={() => {
                    setAccountId(a.id)
                    setPanel('cat')
                  }}
                >
                  <Icon size={18} className="text-muted" />
                  <span className="min-w-0 flex-1 truncate">{a.name}</span>
                  {payDates.get(a.id) && (
                    <span className={cx('shrink-0 text-xs', payDates.get(a.id) === latestPay ? 'font-semibold text-income' : 'font-normal text-muted')}>
                      {payDates.get(a.id) === latestPay && 'En geç · '}
                      ödeme {relativeDay(payDates.get(a.id)!)}
                    </span>
                  )}
                </Option>
              )
            })}
          </PanelList>
        )}

        {panel === 'person' && (
          <PanelList title="Kim harcadı / kazandı?" onBack={() => setPanel('cat')}>
            {(['me', 'spouse', 'shared'] as Person[]).map((p) => (
              <Option
                key={p}
                selected={p === person}
                onClick={() => {
                  setPerson(p)
                  setPanel('cat')
                }}
              >
                <User size={18} className="text-muted" />
                {names[p]}
              </Option>
            ))}
          </PanelList>
        )}

        {panel === 'note' && (
          <PanelList title={isInstallment ? 'Ne aldınız?' : 'Açıklama'} onBack={() => setPanel('cat')}>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                setPanel('cat')
              }}
            >
              <input
                autoFocus
                value={note}
                maxLength={80}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isInstallment ? 'ör. Buzdolabı' : 'ör. Haftalık market'}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-base outline-none focus:border-primary"
              />
              <button type="submit" className="btn btn-primary px-3" aria-label="Tamam">
                <Check size={20} />
              </button>
            </form>
            {tagChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tagChips.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNote((n) => `${n.trim()} #${t}`.trim())}
                    className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary active:scale-95"
                  >
                    #{t}
                  </button>
                ))}
              </div>
            )}
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((sg) => (
                  <button
                    key={sg.note}
                    type="button"
                    onClick={() => {
                      setNote(sg.note)
                      if (!catMap.has(categoryId)) setCategoryId(sg.categoryId)
                      setPanel('cat')
                    }}
                    className="max-w-full truncate rounded-full bg-surface-2 px-3 py-1.5 text-sm active:scale-95"
                  >
                    {sg.note}
                  </button>
                ))}
              </div>
            )}
            <p className="text-xs text-muted">Etiket için # yaz: “Otel #balayı”. Toplamı Diğer › Etiketler’de görünür.</p>
          </PanelList>
        )}

        {panel === 'photo' && (
          <PanelList title="Fiş / fatura fotoğrafı" onBack={() => setPanel('cat')}>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => photoUrl && setViewing(true)}
                aria-label="Fotoğrafı büyüt"
                className="grid h-28 w-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-surface-2 text-muted"
              >
                {photoBusy || (!photoUrl && oldPhotoState.state === 'loading' && hasPhoto) ? (
                  <Loader2 size={22} className="animate-spin" />
                ) : photoUrl ? (
                  <img src={photoUrl} alt="Fiş" className="h-full w-full object-cover" />
                ) : (
                  <ImageOff size={22} />
                )}
              </button>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-soft justify-start">
                  <RefreshCw size={16} />
                  {hasPhoto ? 'Değiştir' : 'Fotoğraf seç'}
                </button>
                {hasPhoto && (
                  <button type="button" onClick={removePhoto} className="btn btn-soft justify-start text-expense">
                    <Trash2 size={16} />
                    Kaldır
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs text-muted">
              {oldPhotoState.state === 'missing' && !newPhoto
                ? oldPhotoState.reason
                : getConfig()
                  ? 'Eşitleme açık: fotoğraf sunucuya da yüklenir, eşin de görür. Yedek dosyasına girmez.'
                  : 'Fotoğraf yalnızca bu telefonda durur ve yedek dosyasına girmez.'}
            </p>
          </PanelList>
        )}

        {panel === 'inst' && (
          <PanelList title="Taksit sayısı" onBack={() => setPanel('cat')}>
            <div className="grid grid-cols-7 gap-1.5">
              {(inst ? INST_COUNTS : [1, ...INST_COUNTS]).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={cx('rounded-lg py-2 text-sm font-semibold transition', count === n ? 'bg-primary text-primary-fg' : 'bg-surface-2')}
                >
                  {n === 1 ? <span className="text-xs">Peşin</span> : n}
                </button>
              ))}
            </div>
            {count > 1 && (
              <>
                <div className="pt-1 text-sm font-medium text-muted">İlk taksit</div>
                <Segmented
                  value={firstNext ? 'next' : 'this'}
                  onChange={(v) => setFirstNext(v === 'next')}
                  options={[
                    { value: 'this', label: `Bu ay (${monthName(date.slice(0, 7))})` },
                    { value: 'next', label: `Gelecek ay (${monthName(addMonths(date.slice(0, 7), 1))})` },
                  ]}
                />
                <p className="rounded-xl bg-primary/10 px-3 py-2 text-xs text-primary">
                  {monthName(startMonth)}–{monthLabel(lastInstMonth)} arası her ay
                  {amount > 0 && <b> {formatTL(Math.round(amount / count))}</b>} o ayın giderine kendiliğinden eklenir; ayrıca kayıt girmen gerekmez. Ödeyince Özet'te “Öde”ye dokunup tikleyebilirsin.
                </p>
              </>
            )}
          </PanelList>
        )}
      </div>

      <Keypad onPress={press} />
      {viewing && photoUrl && <PhotoViewer url={photoUrl} onClose={() => setViewing(false)} />}

      <button type="button" onClick={() => void save()} className={cx('btn mt-3 w-full shrink-0 text-base short:mt-2 short:py-2.5', type === 'income' ? 'bg-income text-white' : 'btn-primary')}>
        <Check size={20} />
        {tx || inst ? 'Güncelle' : 'Kaydet'}
      </button>
    </Sheet>
  )
}

function Chip({ icon: Icon, active, onClick, children }: { icon: LucideIcon; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition',
        active ? 'border-primary bg-primary/10 text-primary' : 'border-line',
      )}
    >
      <Icon size={15} />
      {children}
    </button>
  )
}

function PanelList({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="space-y-2 pb-1">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm font-medium text-muted">
        <ChevronLeft size={16} />
        {title}
      </button>
      {children}
    </div>
  )
}

function Option({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx('flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left font-medium transition', selected ? 'border-primary bg-primary/10' : 'border-line')}
    >
      {children}
      {selected && <Check size={18} className="ml-auto text-primary" />}
    </button>
  )
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back']

function Keypad({ onPress }: { onPress: (k: string) => void }) {
  const hold = useRef<{ timer?: number; fired: boolean }>({ fired: false })
  return (
    <div className="grid grid-cols-3 gap-1.5 pt-2">
      {KEYS.map((k) =>
        k === 'back' ? (
          <button
            key={k}
            type="button"
            aria-label="Sil (basılı tut: tümünü sil)"
            onPointerDown={() => {
              hold.current.fired = false
              hold.current.timer = window.setTimeout(() => {
                hold.current.fired = true
                onPress('clear')
              }, 450)
            }}
            onPointerUp={() => clearTimeout(hold.current.timer)}
            onPointerLeave={() => clearTimeout(hold.current.timer)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (!hold.current.fired) onPress('back')
            }}
            className="grid h-12 select-none place-items-center rounded-xl bg-surface-2 text-muted transition active:scale-95 active:bg-line short:h-11"
          >
            <Delete size={22} />
          </button>
        ) : (
          <button
            key={k}
            type="button"
            onClick={() => onPress(k)}
            className="h-12 select-none rounded-xl bg-surface-2 text-xl font-medium tabular-nums transition active:scale-95 active:bg-line short:h-11"
          >
            {k}
          </button>
        ),
      )}
    </div>
  )
}
