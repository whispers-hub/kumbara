import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Download, FileSpreadsheet, ShieldCheck, Upload } from 'lucide-react'
import { db, setSetting } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import { getConfig } from '../../lib/sync'
import { makeBackup, makeCsv, parseBackup, restoreBackup, shareOrDownload, type BackupFile } from '../../lib/backup'
import { longDate, todayStr, fmtDate } from '../../lib/dates'
import { ConfirmButton, Page } from '../../components/ui'

export function BackupPage({ onBack }: { onBack: () => void }) {
  const { settings, names } = useData()
  const { toast } = useActions()
  const counts = useLiveQuery(async () => ({ tx: await db.transactions.count(), inst: await db.installments.count(), rec: await db.recurring.count() }), [])
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const last = typeof settings.lastBackupAt === 'number' ? settings.lastBackupAt : null

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null))
  }, [])

  async function backup() {
    const data = await makeBackup()
    const ok = await shareOrDownload(new Blob([JSON.stringify(data)], { type: 'application/json' }), `kumbara-yedek-${todayStr()}.json`)
    if (ok) {
      await setSetting('lastBackupAt', Date.now())
      toast('Yedek hazır')
    }
  }

  async function exportCsv() {
    const csv = await makeCsv(names)
    await shareOrDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `kumbara-${todayStr()}.csv`)
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      setPending(parseBackup(await f.text()))
      setError('')
    } catch (err) {
      setPending(null)
      setError(err instanceof Error ? err.message : 'Dosya okunamadı.')
    }
  }

  async function restore() {
    if (!pending) return
    try {
      await restoreBackup(pending)
      setPending(null)
      toast('Yedek geri yüklendi')
    } catch (err) {
      setError(`Geri yükleme başarısız: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <Page title="Yedekleme" onBack={onBack}>
      <div className="rounded-2xl border border-line/60 bg-surface p-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
            <ShieldCheck size={20} />
          </span>
          <div className="min-w-0">
            <div className="font-semibold">{getConfig() ? 'Veriler bu telefonda ve eşitleme sunucusunda' : 'Veriler yalnızca bu telefonda'}</div>
            <div className="text-xs text-muted">Son yedek: {last ? longDate(fmtDate(new Date(last))) : 'hiç alınmadı'}</div>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted">
          Telefon değişir, kaybolur ya da tarayıcı verileri silinirse kayıtlar da gider. Ayda bir yedek alıp Google Drive’a veya kendine WhatsApp’tan
          göndermen yeterli.
        </p>
        <p className="mt-2 text-xs text-muted">
          Fiş fotoğrafları yedek dosyasına girmez (dosya küçük kalsın diye).{' '}
          {getConfig() ? 'Eşitleme açıkken sunucuda da durur.' : 'Yalnızca bu telefonda durur.'}
        </p>
        {counts && (
          <div className="mt-3 text-xs text-muted">
            {counts.tx} kayıt · {counts.inst} taksit · {counts.rec} düzenli ödeme
            {persisted !== null && ` · kalıcı depolama ${persisted ? 'açık' : 'kapalı'}`}
          </div>
        )}
      </div>

      <div className="mt-4 space-y-2">
        <button type="button" onClick={() => void backup()} className="btn btn-primary w-full">
          <Download size={18} />
          Yedek al
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-soft w-full">
          <Upload size={18} />
          Yedekten geri yükle
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e)} />
        <button type="button" onClick={() => void exportCsv()} className="btn btn-soft w-full">
          <FileSpreadsheet size={18} />
          Excel’e aktar (CSV)
        </button>
      </div>

      {error && <p className="mt-3 text-sm font-medium text-expense">{error}</p>}

      {pending && (
        <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 p-4">
          <div className="font-semibold">Yedek bulundu</div>
          <p className="mt-1 text-sm">
            {longDate(pending.exportedAt.slice(0, 10))} tarihli: {pending.data.transactions.length} kayıt, {pending.data.installments.length} taksit,{' '}
            {pending.data.recurring.length} düzenli ödeme.
          </p>
          <p className="mt-1 text-sm font-medium text-expense">Geri yüklersen bu telefondaki mevcut verilerin yerini alır{getConfig() ? '; eşitleme açık olduğu için eşinin telefonundakilerin de' : ''}.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setPending(null)} className="btn btn-soft">
              Vazgeç
            </button>
            <ConfirmButton onConfirm={() => void restore()} confirm="Emin misin?" className="btn btn-primary" armedClassName="!bg-expense !text-white">
              Geri yükle
            </ConfirmButton>
          </div>
        </div>
      )}
    </Page>
  )
}
