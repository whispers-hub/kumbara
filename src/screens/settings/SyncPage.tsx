import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Cloud, CloudAlert, Link2, RefreshCw } from 'lucide-react'
import { db, setSetting } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import type { Person } from '../../types'
import { makeBackup, shareOrDownload } from '../../lib/backup'
import { todayStr } from '../../lib/dates'
import { cx } from '../../lib/util'
import {
  clearInvite,
  connectAndDownload,
  connectAndUpload,
  disconnect,
  getConfig,
  invite,
  inviteLink,
  normalizeUrl,
  probe,
  syncNow,
  useSyncStatus,
} from '../../lib/sync'
import { ConfirmButton, Field, Page, Segmented, inputClass } from '../../components/ui'

type Phase =
  | { kind: 'form' }
  | { kind: 'empty'; url: string; token: string }
  | { kind: 'hasData'; url: string; token: string; records: number }
  | { kind: 'who' }

function ago(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60_000)
  if (min < 1) return 'az önce'
  if (min < 60) return `${min} dk önce`
  const d = new Date(ms)
  const hm = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? `bugün ${hm}` : `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${hm}`
}

export function SyncPage({ onBack }: { onBack: () => void }) {
  useSyncStatus()
  const cfg = getConfig()
  const [phase, setPhase] = useState<Phase | null>(cfg ? null : { kind: 'form' })
  const show = phase ?? (cfg ? null : { kind: 'form' as const })

  return (
    <Page title="Ortak kullanım" onBack={onBack}>
      {show?.kind === 'form' && <ConnectForm onNext={setPhase} />}
      {show?.kind === 'empty' && <UploadStep url={show.url} token={show.token} onDone={() => setPhase(null)} onCancel={() => setPhase({ kind: 'form' })} />}
      {show?.kind === 'hasData' && (
        <DownloadStep url={show.url} token={show.token} records={show.records} onDone={() => setPhase({ kind: 'who' })} onCancel={() => setPhase({ kind: 'form' })} />
      )}
      {show?.kind === 'who' && <WhoStep onDone={() => setPhase(null)} />}
      {!show && cfg && <Connected />}
    </Page>
  )
}

function ConnectForm({ onNext }: { onNext: (p: Phase) => void }) {
  const [url, setUrl] = useState(invite?.url ?? '')
  const [token, setToken] = useState(invite?.token ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => clearInvite(), [])

  async function check() {
    const u = normalizeUrl(url)
    if (!u || !token.trim()) return setError('Sunucu adresini ve erişim kodunu yaz')
    setBusy(true)
    setError('')
    try {
      const info = await probe(u, token.trim())
      onNext(info.records > 0 ? { kind: 'hasData', url: u, token: token.trim(), records: info.records } : { kind: 'empty', url: u, token: token.trim() })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        İkiniz de aynı gelir, gider ve taksitleri görürsünüz; biriniz kaydedince diğerinin telefonuna da gelir. Bunun için VDS'nde Kumbara eşitleme sunucusu çalışmalı.
      </p>
      {invite && <p className="rounded-xl bg-primary/10 p-3 text-sm text-primary">Davet bağlantısındaki bilgiler dolduruldu. Bağlan'a dokun.</p>}
      <Field label="Sunucu adresi">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://sunucu.xxxx.ts.net" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={inputClass} />
      </Field>
      <Field label="Erişim kodu" hint="Sunucu klasöründeki data\erisim_kodu.txt dosyasında yazar.">
        <input value={token} onChange={(e) => setToken(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} className={cx(inputClass, 'font-mono')} />
      </Field>
      {error && <p className="text-sm font-medium text-expense">{error}</p>}
      <button type="button" disabled={busy} onClick={() => void check()} className="btn btn-primary w-full">
        {busy ? 'Bağlanıyor…' : 'Bağlan'}
      </button>
    </div>
  )
}

function UploadStep({ url, token, onDone, onCancel }: { url: string; token: string; onDone: () => void; onCancel: () => void }) {
  const { settings } = useData()
  const { toast } = useActions()
  const [me, setMe] = useState(typeof settings.nameMe === 'string' ? settings.nameMe : '')
  const [spouse, setSpouse] = useState(typeof settings.nameSpouse === 'string' ? settings.nameSpouse : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function go() {
    if (!me.trim() || !spouse.trim()) return setError('İki adı da yaz')
    setBusy(true)
    setError('')
    try {
      await setSetting('nameMe', me.trim())
      await setSetting('nameSpouse', spouse.trim())
      await setSetting('lastPerson', 'me')
      await connectAndUpload(url, token)
      toast('Eşitleme açık')
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line/60 bg-surface p-4 text-sm">
        <b>Sunucu boş.</b> Bu telefondaki kayıtlar sunucuya yüklenecek; eşin bağlanınca aynılarını görecek.
      </div>
      <p className="text-sm text-muted">İki telefonda da “kim harcadı” doğru görünsün diye adlarınız gerekli.</p>
      <Field label="Senin adın">
        <input value={me} onChange={(e) => setMe(e.target.value)} className={inputClass} maxLength={20} />
      </Field>
      <Field label="Eşinin adı">
        <input value={spouse} onChange={(e) => setSpouse(e.target.value)} className={inputClass} maxLength={20} />
      </Field>
      {error && <p className="text-sm font-medium text-expense">{error}</p>}
      <button type="button" disabled={busy} onClick={() => void go()} className="btn btn-primary w-full">
        {busy ? 'Yükleniyor…' : 'Yükle ve eşitlemeyi aç'}
      </button>
      <button type="button" onClick={onCancel} className="btn btn-soft w-full">
        Vazgeç
      </button>
    </div>
  )
}

function DownloadStep({ url, token, records, onDone, onCancel }: { url: string; token: string; records: number; onDone: () => void; onCancel: () => void }) {
  const { toast } = useActions()
  const local = useLiveQuery(async () => (await db.transactions.count()) + (await db.installments.count()) + (await db.recurring.count()), [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function backup() {
    const ok = await shareOrDownload(new Blob([JSON.stringify(await makeBackup())], { type: 'application/json' }), `kumbara-yedek-${todayStr()}.json`)
    if (ok) toast('Yedek hazır')
  }

  async function go() {
    setBusy(true)
    setError('')
    try {
      await connectAndDownload(url, token)
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line/60 bg-surface p-4 text-sm">
        <b>Sunucuda {records} kayıt var.</b> Bu telefondaki kayıtlar silinip sunucudakiler indirilecek; ondan sonra ikiniz aynı verileri görürsünüz.
      </div>
      {!!local && (
        <>
          <p className="text-sm font-medium text-warn">Bu telefonda {local} kayıt var ve silinecek. İstersen önce yedek al.</p>
          <button type="button" onClick={() => void backup()} className="btn btn-soft w-full">
            Önce yedek al
          </button>
        </>
      )}
      {error && <p className="text-sm font-medium text-expense">{error}</p>}
      {local ? (
        <ConfirmButton onConfirm={() => void go()} confirm="Emin misin? Bu telefondakiler silinecek" className="btn btn-primary w-full" armedClassName="!bg-expense !text-white">
          {busy ? 'İndiriliyor…' : 'Sunucudakileri indir'}
        </ConfirmButton>
      ) : (
        <button type="button" disabled={busy} onClick={() => void go()} className="btn btn-primary w-full">
          {busy ? 'İndiriliyor…' : 'Sunucudakileri indir'}
        </button>
      )}
      <button type="button" onClick={onCancel} className="btn btn-soft w-full">
        Vazgeç
      </button>
    </div>
  )
}

function WhoStep({ onDone }: { onDone: () => void }) {
  const { names } = useData()
  const { toast } = useActions()
  async function pick(p: Person) {
    await setSetting('lastPerson', p)
    toast('Eşitleme açık')
    onDone()
  }
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-income/30 bg-income/10 p-4 text-sm">
        <b>Veriler indirildi.</b> Bundan sonra ikinizin kayıtları iki telefonda da görünür.
      </div>
      <h2 className="text-lg font-semibold">Bu telefon kimin?</h2>
      <p className="-mt-2 text-sm text-muted">Yeni kayıtta “kim harcadı” buna göre seçili gelir.</p>
      <div className="grid grid-cols-2 gap-3">
        {(['me', 'spouse'] as Person[]).map((p) => (
          <button key={p} type="button" onClick={() => void pick(p)} className="btn btn-soft h-14 text-base">
            {names[p]}
          </button>
        ))}
      </div>
    </div>
  )
}

function Connected() {
  const st = useSyncStatus()
  const cfg = getConfig()
  const { settings, names } = useData()
  const { toast } = useActions()
  const waiting = useLiveQuery(() => db.syncq.count(), [])
  const [, tick] = useState(0)
  useEffect(() => {
    const iv = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(iv)
  }, [])
  if (!cfg) return null
  const me = (settings.lastPerson === 'spouse' ? 'spouse' : 'me') as Person
  const link = inviteLink(cfg)

  async function share() {
    const text = `Kumbara'da ortak hesabımıza katıl: ${link}`
    try {
      if (navigator.share) return await navigator.share({ title: 'Kumbara', text })
    } catch {
      return
    }
    await navigator.clipboard?.writeText(link)
    toast('Bağlantı kopyalandı')
  }

  const Icon = st.state === 'error' ? CloudAlert : Cloud
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line/60 bg-surface p-4">
        <div className="flex items-center gap-3">
          <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', st.state === 'error' ? 'bg-warn/15 text-warn' : 'bg-income/10 text-income')}>
            <Icon size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">Eşitleme açık</div>
            <div className={cx('text-xs', st.state === 'error' ? 'font-medium text-warn' : 'text-muted')}>
              {st.state === 'syncing' ? 'Eşitleniyor…' : st.state === 'error' ? st.error : st.lastAt ? `Son eşitleme ${ago(st.lastAt)}` : 'Henüz eşitlenmedi'}
              {!!waiting && st.state !== 'syncing' && ` · ${waiting} değişiklik gönderilmeyi bekliyor`}
            </div>
          </div>
          <button type="button" onClick={() => void syncNow()} aria-label="Şimdi eşitle" className="grid size-10 place-items-center rounded-full text-primary active:bg-surface-2">
            <RefreshCw size={19} className={cx(st.state === 'syncing' && 'animate-spin')} />
          </button>
        </div>
        <p className="mt-3 truncate text-xs text-muted">{cfg.url}</p>
      </div>

      <section className="rounded-2xl border border-line/60 bg-surface p-4">
        <h3 className="font-semibold">Eşini ekle</h3>
        <p className="mt-1 text-sm text-muted">Eşinin telefonunda bu bağlantıyı aç. Bağlantı erişim kodunu içerir; yalnızca eşinle paylaş.</p>
        <button type="button" onClick={() => void share()} className="btn btn-primary mt-3 w-full">
          <Link2 size={18} />
          Davet bağlantısını paylaş
        </button>
        <p className="mt-3 text-xs text-muted">
          iPhone'da ana ekrana eklenmiş uygulama, Safari'de açılan bağlantıyı görmez. O zaman uygulamada Diğer &gt; Ortak kullanım bölümüne şunları elle yaz:
        </p>
        <dl className="mt-2 space-y-1 rounded-xl bg-surface-2 p-3 text-xs">
          <div className="flex gap-2">
            <dt className="w-12 shrink-0 text-muted">Adres</dt>
            <dd className="min-w-0 select-all break-all font-mono">{cfg.url}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-12 shrink-0 text-muted">Kod</dt>
            <dd className="min-w-0 select-all break-all font-mono">{cfg.token}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-line/60 bg-surface p-4">
        <h3 className="font-semibold">Bu telefon kimin?</h3>
        <p className="mb-3 mt-1 text-sm text-muted">Yeni kayıtta “kim harcadı” buna göre seçili gelir.</p>
        <Segmented
          value={me}
          onChange={(p) => void setSetting('lastPerson', p)}
          options={[
            { value: 'me', label: names.me },
            { value: 'spouse', label: names.spouse },
          ]}
        />
      </section>

      <p className="px-1 text-xs text-muted">Aynı kaydı ikiniz de değiştirirseniz en son kaydedilen geçerli olur. İnternet yokken girdiğin kayıtlar bağlantı gelince gönderilir.</p>

      <ConfirmButton
        onConfirm={() => void disconnect().then(() => toast('Eşitleme kapatıldı'))}
        confirm="Emin misin? Bu telefondaki veriler kalır, eşitleme durur"
        className="btn btn-danger w-full"
        armedClassName="!bg-expense !text-white"
      >
        Bağlantıyı kes
      </ConfirmButton>
    </div>
  )
}
