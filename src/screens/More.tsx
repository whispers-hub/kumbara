import { useState } from 'react'
import { BarChart3, BellRing, CalendarRange, ChevronRight, CloudCog, CreditCard, Download, FileSpreadsheet, HandCoins, Hash, Lock, Repeat, Scale, ShieldCheck, Smartphone, Star, Tags, Target, Trash2, Users, type LucideIcon } from 'lucide-react'
import { db, setSetting } from '../db'
import { useData } from '../data'
import { useActions, type MoreView } from '../actions'
import { isIOS, isStandalone, promptInstall, useCanInstall } from '../lib/install'
import { cx } from '../lib/util'
import { ConfirmButton, Field, Page, ScreenHeader, inputClass } from '../components/ui'
import { RecurringPage } from './settings/RecurringPage'
import { CategoriesPage } from './settings/CategoriesPage'
import { AccountsPage } from './settings/AccountsPage'
import { BackupPage } from './settings/BackupPage'
import { TemplatesPage } from './settings/TemplatesPage'
import { CalendarPage } from './settings/CalendarPage'
import { ReportsPage } from './Reports'
import { DebtsPage } from './Debts'
import { GoalsPage } from './Goals'
import { SyncPage } from './settings/SyncPage'
import { ForecastPage } from './Forecast'
import { SettlePage } from './Settle'
import { TagsPage } from './Tags'
import { WarrantiesPage } from './Warranties'
import { ImportPage } from './settings/ImportPage'
import { LockPage } from './settings/LockPage'
import { getLock } from '../lib/lock'
import { getConfig, useSyncStatus } from '../lib/sync'
import { VERSION } from '../version'

export function More({ view, setView }: { view: MoreView | null; setView: (v: MoreView | null) => void }) {
  const { toast } = useActions()
  const back = () => setView(null)
  useSyncStatus()
  const syncOn = !!getConfig()

  async function wipe() {
    await db.transaction('rw', [db.transactions, db.installments, db.recurring, db.debts, db.goals, db.warranties, db.photos], async () => {
      await db.transactions.clear()
      await db.installments.clear()
      await db.recurring.clear()
      await db.debts.clear()
      await db.goals.clear()
      await db.warranties.clear()
      await db.photos.clear()
    })
    toast('Tüm kayıtlar silindi')
  }

  return (
    <>
      <ScreenHeader title="Diğer" />
      <div className="mx-auto max-w-md space-y-4 px-4 pb-32 pt-1">
        <Group>
          <Row icon={BarChart3} label="Raporlar" hint="12 aylık gelir-gider, nereye gidiyor" onClick={() => setView('reports')} />
          <Row icon={CalendarRange} label="Gelecek aylar" hint="Ay sonu tahmini, taksit yükü" onClick={() => setView('forecast')} />
          <Row icon={Target} label="Birikim hedefleri" hint="Tatil fonu gibi; ayda ne kadar ayırmalı" onClick={() => setView('goals')} />
          <Row icon={HandCoins} label="Borç ve alacak" hint="Kime ne verdin, kimden ne aldın" onClick={() => setView('debts')} />
          <Row icon={Scale} label="Hesaplaşma" hint="Ortak giderler kimin cebinden çıktı" onClick={() => setView('settle')} />
          <Row icon={Hash} label="Etiketler" hint="#balayı gibi etiketlerin toplamı" onClick={() => setView('tags')} />
          <Row icon={ShieldCheck} label="Garantiler" hint="Garantisi biten ürünü kaçırma" onClick={() => setView('warranties')} />
        </Group>
        <Group>
          <Row icon={Repeat} label="Düzenli ödemeler ve gelirler" hint="Kira, faturalar, maaş, kasko, MTV" onClick={() => setView('recurring')} />
          <Row icon={Tags} label="Kategoriler ve bütçeler" hint="Aylık harcama sınırları" onClick={() => setView('categories')} />
          <Row icon={CreditCard} label="Hesaplar ve kartlar" hint="Nakit, banka ve kredi kartları, ekstreler" onClick={() => setView('accounts')} />
          <Row icon={Star} label="Hızlı kayıt şablonları" hint="Ekmek, otobüs, kahve gibi sık girilenler" onClick={() => setView('templates')} />
          <Row icon={BellRing} label="Takvim hatırlatmaları" hint="Ödeme günlerini telefon takvimine ekle" onClick={() => setView('calendar')} />
          <Row icon={Users} label="Kişiler" hint="Senin ve eşinin adı" onClick={() => setView('people')} />
        </Group>
        <Group>
          <Row icon={CloudCog} label="Ortak kullanım (eşitleme)" hint={syncOn ? 'Açık · eşinle aynı veriler' : 'Eşinle iki telefonda aynı veriler'} onClick={() => setView('sync')} />
          <Row icon={Lock} label="Uygulama kilidi" hint={getLock() ? 'Etkin' : 'PIN ya da parmak izi'} onClick={() => setView('lock')} />
        </Group>
        <Group>
          <Row icon={Download} label="Yedekleme ve Excel" hint="Yedek al, geri yükle, dışa aktar" onClick={() => setView('backup')} />
          <Row icon={FileSpreadsheet} label="Ekstre içe aktar" hint="Bankanın Excel/CSV dosyasından kayıt" onClick={() => setView('import')} />
          <Row icon={Smartphone} label="Telefona kur" hint="Ana ekrandan uygulama gibi aç" onClick={() => setView('install')} />
        </Group>
        <Group>
          <ConfirmButton
            onConfirm={() => void wipe()}
            confirm={syncOn ? 'Emin misin? Eşinin telefonundan da silinir' : 'Emin misin? Kayıtlar, taksitler, düzenli ödemeler, borç-alacak, birikimler ve garantiler silinir'}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left font-medium text-expense"
            armedClassName="bg-expense/10"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-expense/10">
              <Trash2 size={19} />
            </span>
            Tüm kayıtları sil
          </ConfirmButton>
        </Group>
        <p className="text-center text-xs text-muted">Kumbara {VERSION} · internetsiz çalışır, veriler bu cihazda kalır</p>
      </div>

      {view === 'reports' && <ReportsPage onBack={back} />}
      {view === 'forecast' && <ForecastPage onBack={back} />}
      {view === 'settle' && <SettlePage onBack={back} />}
      {view === 'tags' && <TagsPage onBack={back} />}
      {view === 'warranties' && <WarrantiesPage onBack={back} />}
      {view === 'import' && <ImportPage onBack={back} />}
      {view === 'lock' && <LockPage onBack={back} />}
      {view === 'goals' && <GoalsPage onBack={back} />}
      {view === 'debts' && <DebtsPage onBack={back} />}
      {view === 'sync' && <SyncPage onBack={back} />}
      {view === 'recurring' && <RecurringPage onBack={back} />}
      {view === 'categories' && <CategoriesPage onBack={back} />}
      {view === 'accounts' && <AccountsPage onBack={back} />}
      {view === 'templates' && <TemplatesPage onBack={back} />}
      {view === 'calendar' && <CalendarPage onBack={back} />}
      {view === 'people' && <PeoplePage onBack={back} />}
      {view === 'backup' && <BackupPage onBack={back} />}
      {view === 'install' && <InstallPage onBack={back} />}
    </>
  )
}

function Group({ children }: { children: React.ReactNode }) {
  return <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">{children}</div>
}

function Row({ icon: Icon, label, hint, onClick }: { icon: LucideIcon; label: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
        <Icon size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {hint && <span className="block truncate text-xs text-muted">{hint}</span>}
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted" />
    </button>
  )
}

function PeoplePage({ onBack }: { onBack: () => void }) {
  const { settings } = useData()
  const { toast } = useActions()
  const [me, setMe] = useState(typeof settings.nameMe === 'string' ? settings.nameMe : '')
  const [spouse, setSpouse] = useState(typeof settings.nameSpouse === 'string' ? settings.nameSpouse : '')

  async function save() {
    await setSetting('nameMe', me.trim())
    await setSetting('nameSpouse', spouse.trim())
    toast('Kaydedildi')
    onBack()
  }

  return (
    <Page title="Kişiler" onBack={onBack}>
      <p className="text-sm text-muted">Kayıt girerken “kim harcadı” seçeneğinde bu adlar görünür. Boş bırakırsan “Ben” ve “Eşim” yazar.</p>
      <div className="mt-4 space-y-4">
        <Field label="Senin adın">
          <input value={me} onChange={(e) => setMe(e.target.value)} placeholder="Ben" className={inputClass} maxLength={20} />
        </Field>
        <Field label="Eşinin adı">
          <input value={spouse} onChange={(e) => setSpouse(e.target.value)} placeholder="Eşim" className={inputClass} maxLength={20} />
        </Field>
        <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
          Kaydet
        </button>
      </div>
    </Page>
  )
}

function InstallPage({ onBack }: { onBack: () => void }) {
  const canInstall = useCanInstall()
  const installed = isStandalone()
  const ios = isIOS()
  return (
    <Page title="Telefona kur" onBack={onBack}>
      {installed ? (
        <div className="rounded-2xl border border-income/30 bg-income/10 p-4 text-sm">
          <b>Kumbara kurulu.</b> Ana ekrandaki simgeden açıyorsun; internet olmadan da çalışır.
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">
            Kurunca ana ekranda Kumbara simgesi olur, tam ekran açılır ve internet olmadan çalışır. Mağazadan indirmen gerekmez.
          </p>
          {canInstall && (
            <button type="button" onClick={() => void promptInstall()} className="btn btn-primary mt-4 w-full">
              <Smartphone size={18} />
              Şimdi kur
            </button>
          )}
          <Steps
            title="iPhone (Safari)"
            active={ios}
            steps={['Sayfayı Safari’de aç.', 'Alttaki Paylaş düğmesine dokun (kare ve yukarı ok).', '“Ana Ekrana Ekle”yi seç, sonra “Ekle”.']}
          />
          <Steps
            title="Android (Chrome)"
            active={!ios}
            steps={['Sayfayı Chrome’da aç.', 'Sağ üstteki üç noktaya dokun.', '“Uygulamayı yükle” ya da “Ana ekrana ekle”yi seç.']}
          />
        </>
      )}
    </Page>
  )
}

function Steps({ title, steps, active }: { title: string; steps: string[]; active: boolean }) {
  return (
    <section className={cx('mt-4 rounded-2xl border bg-surface p-4', active ? 'border-primary/40' : 'border-line/60')}>
      <h2 className="font-semibold">{title}</h2>
      <ol className="mt-2 space-y-2">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">{i + 1}</span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
