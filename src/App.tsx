import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Ellipsis, House, Layers, Plus, type LucideIcon } from 'lucide-react'
import { ActionsContext, type Actions, type AddInit, type MoreView, type Tab } from './actions'
import { currentMonth } from './lib/dates'
import { useAutoRecurring } from './lib/hooks'
import { takeInviteFromUrl, useSyncLoop } from './lib/sync'
import { prunePhotos } from './lib/photos'
import { cx } from './lib/util'
import { Summary } from './screens/Summary'
import { Transactions } from './screens/Transactions'
import { Installments } from './screens/Installments'
import { More } from './screens/More'
import { AddSheet } from './components/AddSheet'
import { InstallmentSheet } from './components/InstallmentSheet'
import { StatementSheet } from './components/StatementSheet'
import { LockScreen } from './components/Lock'

const NAV: ({ id: Tab; label: string; icon: LucideIcon } | null)[] = [
  { id: 'summary', label: 'Özet', icon: House },
  { id: 'tx', label: 'Hareketler', icon: ArrowLeftRight },
  null,
  { id: 'inst', label: 'Taksitler', icon: Layers },
  { id: 'more', label: 'Diğer', icon: Ellipsis },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('summary')
  const [moreView, setMoreView] = useState<MoreView | null>(null)
  const [month, setMonth] = useState(currentMonth)
  const [add, setAdd] = useState<{ init: AddInit; key: number } | null>(null)
  const [instId, setInstId] = useState<string | null>(null)
  const [stmtId, setStmtId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null)

  const actions = useMemo<Actions>(
    () => ({
      openAdd: (init) => setAdd({ init, key: Date.now() }),
      openInstallment: (id) => setInstId(id),
      openStatement: (id) => setStmtId(id),
      toast: (text) => setToast({ text, key: Date.now() }),
      goTab: (t, view) => {
        setTab(t)
        setMoreView(view ?? null)
        // Açık bir alt sayfa kapanırken eski kaydırma yerini geri koyar; başa dönüş ondan sonra yapılır.
        requestAnimationFrame(() => window.scrollTo(0, 0))
      },
    }),
    [],
  )

  // Ana ekran kısayolu (?ac=gider) bir kez işlenir, adres temizlenir ki yenileyince tekrar açılmasın.
  useEffect(() => {
    const url = new URL(location.href)
    const ac = url.searchParams.get('ac')
    if (!ac) return
    url.searchParams.delete('ac')
    history.replaceState(history.state, '', url)
    if (ac === 'gider' || ac === 'gelir') actions.openAdd({ kind: 'new', type: ac === 'gelir' ? 'income' : 'expense' })
    else if (ac === 'taksit') actions.openAdd({ kind: 'new', installment: true })
    else if (ac === 'rapor') actions.goTab('more', 'reports')
  }, [actions])

  // Eşin gönderdiği davet bağlantısı (#esitle=...) Ortak kullanım sayfasını doldurulmuş açar.
  useEffect(() => {
    const check = () => takeInviteFromUrl() && actions.goTab('more', 'sync')
    check()
    window.addEventListener('hashchange', check)
    return () => window.removeEventListener('hashchange', check)
  }, [actions])

  useSyncLoop()

  // Silinen kayıtların (eşinin sildikleri dahil) fotoğrafları açılıştan biraz sonra temizlenir.
  useEffect(() => {
    const t = setTimeout(() => void prunePhotos(), 8000)
    return () => clearTimeout(t)
  }, [])

  useAutoRecurring((titles) =>
    actions.toast(titles.length === 1 ? `${titles[0]} otomatik kaydedildi` : `${titles.length} düzenli kayıt otomatik eklendi`),
  )

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <ActionsContext.Provider value={actions}>
      <main className="min-h-dvh">
        {tab === 'summary' && <Summary month={month} setMonth={setMonth} />}
        {tab === 'tx' && <Transactions month={month} setMonth={setMonth} />}
        {tab === 'inst' && <Installments />}
        {tab === 'more' && <More view={moreView} setView={setMoreView} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {NAV.map((it) =>
            it ? (
              <button
                key={it.id}
                type="button"
                onClick={() => actions.goTab(it.id)}
                className={cx('flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition', tab === it.id ? 'text-primary' : 'text-muted')}
              >
                <it.icon size={22} strokeWidth={tab === it.id ? 2.4 : 1.9} />
                {it.label}
              </button>
            ) : (
              <div key="add" className="flex justify-center">
                <button
                  type="button"
                  onClick={() => actions.openAdd({ kind: 'new' })}
                  aria-label="Yeni kayıt"
                  className="-mt-7 grid size-14 place-items-center rounded-full bg-primary text-primary-fg shadow-lg shadow-primary/30 ring-4 ring-bg transition active:scale-95"
                >
                  <Plus size={28} strokeWidth={2.5} />
                </button>
              </div>
            ),
          )}
        </div>
      </nav>

      {stmtId && <StatementSheet accountId={stmtId} onClose={() => setStmtId(null)} />}
      {add && <AddSheet key={add.key} init={add.init} onClose={() => setAdd(null)} />}
      {instId && <InstallmentSheet id={instId} onClose={() => setInstId(null)} />}
      <LockScreen />
      {toast && (
        <div
          key={toast.key}
          role="status"
          className="animate-toast fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-[60] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-fg px-4 py-2 text-center text-sm font-medium text-bg shadow-lg"
        >
          {toast.text}
        </div>
      )}
    </ActionsContext.Provider>
  )
}
