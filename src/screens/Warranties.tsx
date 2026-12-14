import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, ImageOff, Loader2, Paperclip, Plus, RefreshCw, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react'
import { db } from '../db'
import { useActions } from '../actions'
import type { Warranty } from '../types'
import { WARRANTY_YEARS, addYears, sortWarranties, warrantyLeftText, warrantyLevel } from '../lib/warranty'
import { shortDate, todayStr } from '../lib/dates'
import { compressImage, dropPhoto, savePhoto, usePhoto, type Compressed } from '../lib/photos'
import { cx, uid } from '../lib/util'
import { ConfirmButton, EmptyState, Field, Page, Segmented, Sheet, inputClass } from '../components/ui'
import { PhotoViewer } from '../components/PhotoViewer'

export function WarrantiesPage({ onBack }: { onBack: () => void }) {
  const list = useLiveQuery(() => db.warranties.toArray(), [])
  const [edit, setEdit] = useState<Warranty | 'new' | null>(null)
  const today = todayStr()

  const addButton = (
    <button type="button" onClick={() => setEdit('new')} aria-label="Garanti ekle" className="grid size-10 place-items-center rounded-full text-primary active:bg-surface-2">
      <Plus />
    </button>
  )

  return (
    <Page title="Garantiler" onBack={onBack} right={addButton}>
      <p className="text-sm text-muted">
        Beyaz eşya, telefon, televizyon… Garantisi bitmeden 30 gün önce Özet’te görünür; Telegram açıksa 30 ve 7 gün kala mesaj da gelir. Belgenin fotoğrafını da ekleyebilirsin.
      </p>
      {list && list.length === 0 && (
        <EmptyState
          icon={ShieldCheck}
          title="Henüz garanti yok"
          text="Yeni aldığın bir ürünü ve garanti süresini ekle."
          action={
            <button type="button" onClick={() => setEdit('new')} className="btn btn-primary">
              <Plus size={18} />
              Garanti ekle
            </button>
          }
        />
      )}
      {list && list.length > 0 && (
        <div className="mt-4 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
          {sortWarranties(list, today).map((w) => (
            <WarrantyRow key={w.id} w={w} today={today} onClick={() => setEdit(w)} />
          ))}
        </div>
      )}
      {edit && <WarrantySheet warranty={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

export function WarrantyRow({ w, today, onClick }: { w: Warranty; today: string; onClick: () => void }) {
  const level = warrantyLevel(w, today)
  const Icon = level === 'ended' ? ShieldOff : ShieldCheck
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
      <span
        className={cx(
          'grid size-10 shrink-0 place-items-center rounded-full',
          level === 'ok' && 'bg-income/10 text-income',
          level === 'soon' && 'bg-warn/15 text-warn',
          level === 'ended' && 'bg-surface-2 text-muted',
        )}
      >
        <Icon size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cx('truncate font-medium', level === 'ended' && 'text-muted')}>{w.title}</span>
          {w.photo && <Paperclip size={13} className="shrink-0 text-muted" aria-label="Belge fotoğrafı var" />}
        </span>
        <span className="block truncate text-xs text-muted">
          Alış {shortDate(w.date, true)} · bitiş {shortDate(w.until, true)}
        </span>
      </span>
      <span className={cx('shrink-0 text-right text-xs font-medium', level === 'soon' ? 'text-warn' : level === 'ended' ? 'text-muted' : 'text-income')}>
        {warrantyLeftText(w.until, today)}
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted" />
    </button>
  )
}

function WarrantySheet({ warranty, onClose }: { warranty?: Warranty; onClose: () => void }) {
  const { toast } = useActions()
  const today = todayStr()
  const [title, setTitle] = useState(warranty?.title ?? '')
  const [date, setDate] = useState(warranty?.date ?? today)
  const initialYears = warranty ? WARRANTY_YEARS.find((y) => addYears(warranty.date, y) === warranty.until) : 2
  const [years, setYears] = useState<string>(initialYears ? String(initialYears) : 'date')
  const [until, setUntil] = useState(warranty?.until ?? addYears(today, 2))
  const [note, setNote] = useState(warranty?.note ?? '')
  const [newPhoto, setNewPhoto] = useState<(Compressed & { url: string }) | null>(null)
  const [dropOld, setDropOld] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [viewing, setViewing] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const oldPhoto = dropOld ? undefined : warranty?.photo
  const oldState = usePhoto(newPhoto ? undefined : oldPhoto)
  const photoUrl = newPhoto?.url ?? (oldState.state === 'ready' ? oldState.url : undefined)
  const hasPhoto = !!newPhoto || !!oldPhoto
  const end = years === 'date' ? until : addYears(date, Number(years))

  useEffect(
    () => () => {
      if (newPhoto) URL.revokeObjectURL(newPhoto.url)
    },
    [newPhoto],
  )

  async function pick(file: File | undefined) {
    if (!file) return
    setPhotoBusy(true)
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

  async function save() {
    const t = title.trim()
    if (!t) return setError('Ürünün adını yaz (ör. Buzdolabı)')
    if (!date) return setError('Alış tarihini seç')
    if (!end || end < date) return setError('Garantinin bittiği gün alış tarihinden sonra olmalı')
    let photo = oldPhoto
    if (newPhoto) {
      photo = uid()
      await savePhoto(photo, newPhoto)
    }
    if (warranty?.photo && warranty.photo !== photo) await dropPhoto(warranty.photo)
    const data = { title: t, date, until: end, note: note.trim(), photo }
    if (warranty) await db.warranties.put({ ...warranty, ...data })
    else await db.warranties.add({ id: uid(), ...data, createdAt: Date.now() })
    toast('Kaydedildi')
    onClose()
  }

  async function remove() {
    if (!warranty) return
    await db.warranties.delete(warranty.id)
    if (warranty.photo) await dropPhoto(warranty.photo)
    toast('Silindi')
    onClose()
  }

  return (
    <Sheet title={warranty ? 'Garantiyi düzenle' : 'Yeni garanti'} onClose={onClose}>
      <div className="space-y-4 pb-2 pt-2">
        <Field label="Ürün">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ör. Buzdolabı" maxLength={60} className={inputClass} />
        </Field>
        <Field label="Alış tarihi">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Garanti süresi" hint={years !== 'date' && date ? `Bitiş: ${shortDate(end, true)}` : undefined}>
          <Segmented
            value={years}
            onChange={setYears}
            options={[...WARRANTY_YEARS.map((y) => ({ value: String(y), label: `${y} yıl` })), { value: 'date', label: 'Tarih' }]}
          />
          {years === 'date' && <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Garantinin bittiği gün" className={cx(inputClass, 'mt-2')} />}
        </Field>
        <Field label="Not">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ör. Seri no, servis telefonu" maxLength={120} className={inputClass} />
        </Field>
        <Field label="Garanti belgesi ya da fatura">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => (photoUrl ? setViewing(true) : fileRef.current?.click())}
              aria-label={photoUrl ? 'Fotoğrafı büyüt' : 'Fotoğraf seç'}
              className="grid h-24 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-surface-2 text-muted"
            >
              {photoBusy || (hasPhoto && !photoUrl && oldState.state === 'loading') ? (
                <Loader2 size={20} className="animate-spin" />
              ) : photoUrl ? (
                <img src={photoUrl} alt="Belge" className="h-full w-full object-cover" />
              ) : (
                <ImageOff size={20} />
              )}
            </button>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-soft justify-start">
                <RefreshCw size={16} />
                {hasPhoto ? 'Değiştir' : 'Fotoğraf seç'}
              </button>
              {hasPhoto && (
                <button
                  type="button"
                  onClick={() => {
                    setNewPhoto(null)
                    setDropOld(true)
                  }}
                  className="btn btn-soft justify-start text-expense"
                >
                  <Trash2 size={16} />
                  Kaldır
                </button>
              )}
            </div>
          </div>
          {hasPhoto && !newPhoto && oldState.state === 'missing' && <p className="mt-1 text-xs text-muted">{oldState.reason}</p>}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Garanti belgesi fotoğrafı seç"
            onChange={(e) => {
              void pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </Field>
        {error && <p className="text-sm font-medium text-expense">{error}</p>}
        <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
          Kaydet
        </button>
        {warranty && (
          <ConfirmButton onConfirm={() => void remove()} confirm="Emin misin? Silinecek" className="btn btn-soft w-full text-expense" armedClassName="bg-expense/10">
            <Trash2 size={16} />
            Garantiyi sil
          </ConfirmButton>
        )}
      </div>
      {viewing && photoUrl && <PhotoViewer url={photoUrl} onClose={() => setViewing(false)} />}
    </Sheet>
  )
}

