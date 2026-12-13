import { useLiveQuery } from 'dexie-react-hooks'
import { BellRing, CalendarPlus, CreditCard, ExternalLink, Repeat } from 'lucide-react'
import { db } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import { buildIcs, googleCalendarUrl, nextOccurrence, type Reminder } from '../../lib/ics'
import { everyText } from '../../lib/recurring'
import { shortDate, todayStr } from '../../lib/dates'
import { formatTL } from '../../lib/money'
import { isIOS } from '../../lib/install'
import { downloadBlob } from '../../lib/backup'
import { cx } from '../../lib/util'
import { EmptyState, Page } from '../../components/ui'

interface Item extends Reminder {
  card: boolean
}

export function CalendarPage({ onBack }: { onBack: () => void }) {
  const { accounts } = useData()
  const { toast } = useActions()
  const recurring = useLiveQuery(() => db.recurring.toArray(), [])
  const today = todayStr()
  const ios = isIOS()
  if (!recurring) return <Page title="Takvim hatırlatmaları" onBack={onBack}>{null}</Page>

  const items: Item[] = [
    ...recurring
      .filter((r) => r.active)
      .map((r) => ({
        uid: `rec-${r.id}`,
        title: r.type === 'income' ? `${r.title} (gelir)` : `${r.title} ödemesi`,
        description: `${formatTL(r.amount)} · Kumbara'da Bekleyenler'den işaretle.`,
        day: r.day,
        every: r.every,
        anchor: r.anchor,
        card: false,
      })),
    ...accounts
      .filter((a) => !a.hidden && a.kind === 'credit' && a.dueDay)
      .map((a) => ({
        uid: `card-${a.id}`,
        title: `${a.name} son ödeme`,
        description: "Ekstre tutarını Kumbara'da kartın ekstresinden gör.",
        day: a.dueDay!,
        card: true,
      })),
  ].sort((a, b) => a.day - b.day)

  // Paylaşım menüsünde takvim çıkmıyor; dosya indirilince telefon takvimle açmayı önerir.
  function exportAll() {
    downloadBlob(new Blob([buildIcs(items, today)], { type: 'text/calendar;charset=utf-8' }), 'kumbara-hatirlatmalar.ics')
    toast('Takvim dosyası indirildi')
  }

  return (
    <Page title="Takvim hatırlatmaları" onBack={onBack}>
      <p className="text-sm text-muted">
        Ödeme günlerini telefonunun takvimine ekle: her ay tekrar eder ve bir gün önce saat 09:00’da bildirim gelir. Uygulama kapalıyken de çalışır.
      </p>

      {items.length === 0 ? (
        <EmptyState icon={BellRing} title="Hatırlatılacak ödeme yok" text="Önce düzenli ödeme ekle ya da kredi kartına son ödeme günü gir." />
      ) : (
        <>
          <button type="button" onClick={exportAll} className="btn btn-primary mt-4 w-full">
            <CalendarPlus size={18} />
            Hepsini takvime ekle ({items.length})
          </button>

          <div className="mt-4 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
            {items.map((it) => {
              const Icon = it.card ? CreditCard : Repeat
              return (
                <div key={it.uid} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <Icon size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{it.title}</div>
                    <div className="text-xs text-muted">
                      {everyText(it) || `Her ayın ${it.day}. günü${it.day > 28 ? ' (kısa aylarda son gün)' : ''}`} · sıradaki{' '}
                      {shortDate(nextOccurrence(it.day, today, it), true)}
                    </div>
                  </div>
                  <a
                    href={googleCalendarUrl(it, today)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1.5 text-xs font-semibold text-primary"
                  >
                    Google
                    <ExternalLink size={12} />
                  </a>
                </div>
              )
            })}
          </div>

          <Help title="iPhone" active={ios} text="“Hepsini takvime ekle”ye dokun, açılan dosyada “Tümünü Ekle”yi seç." />
          <Help
            title="Android"
            active={!ios}
            text="“Hepsini takvime ekle” dosyayı indirir; çıkan bildirimden ya da İndirilenler’den dosyaya dokunup Samsung Takvim veya Takvim ile aç. Google Takvim kullanıyorsan her satırdaki “Google” düğmesiyle tek tek ekle."
          />
          <p className="mt-3 text-xs text-muted">Ödeme günü ya da tutar değişirse eski etkinliği takvimden silip yeniden ekle.</p>
        </>
      )}
    </Page>
  )
}

function Help({ title, text, active }: { title: string; text: string; active: boolean }) {
  return (
    <section className={cx('mt-3 rounded-2xl border bg-surface p-4 text-sm', active ? 'border-primary/40' : 'border-line/60')}>
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-muted">{text}</p>
    </section>
  )
}
