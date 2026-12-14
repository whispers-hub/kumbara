import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Hash } from 'lucide-react'
import { db } from '../db'
import { useData } from '../data'
import { useActions } from '../actions'
import { tagGroups, type TagGroup } from '../lib/tags'
import { shortDate } from '../lib/dates'
import { formatTL } from '../lib/money'
import { cx } from '../lib/util'
import { CatBadge, EmptyState, Page, Sheet } from '../components/ui'

export function TagsPage({ onBack }: { onBack: () => void }) {
  const groups = useLiveQuery(async () => {
    const txs = await db.transactions.filter((t) => t.note.includes('#')).toArray()
    const insts = await db.installments.filter((i) => i.title.includes('#')).toArray()
    return tagGroups(txs, insts)
  }, [])
  const [open, setOpen] = useState<string | null>(null)
  const current = groups?.find((g) => g.tag === open)

  return (
    <Page title="Etiketler" onBack={onBack}>
      <p className="text-sm text-muted">
        Kayıt girerken açıklamaya <b>#balayı</b>, <b>#evtaşıma</b> gibi bir etiket yaz; farklı kategorilerdeki harcamalar burada tek toplamda görünür. Taksitli alışveriş
        toplam tutarıyla sayılır.
      </p>
      {groups && groups.length === 0 && <EmptyState icon={Hash} title="Henüz etiket yok" text="Bir kaydın açıklamasına # ile başlayan bir kelime ekle: “Otel #balayı”." />}
      {groups && groups.length > 0 && (
        <div className="mt-4 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
          {groups.map((g) => (
            <button key={g.tag} type="button" onClick={() => setOpen(g.tag)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <Hash size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">#{g.tag}</span>
                <span className="block truncate text-xs text-muted">
                  {g.items.length} kayıt · son {shortDate(g.items[0].date, true)}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-semibold tabular-nums">{formatTL(g.expense)}</span>
                {g.income > 0 && <span className="block text-xs text-income tabular-nums">+{formatTL(g.income)}</span>}
              </span>
              <ChevronRight size={18} className="shrink-0 text-muted" />
            </button>
          ))}
        </div>
      )}
      {current && <TagSheet group={current} onClose={() => setOpen(null)} />}
    </Page>
  )
}

function TagSheet({ group, onClose }: { group: TagGroup; onClose: () => void }) {
  const { catMap } = useData()
  const { openAdd, openInstallment } = useActions()
  return (
    <Sheet title={`#${group.tag}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 pt-2">
        <div className="rounded-2xl bg-surface-2 p-3">
          <div className="text-[11px] text-muted">Harcanan</div>
          <div className="truncate text-lg font-bold tabular-nums">{formatTL(group.expense)}</div>
        </div>
        <div className="rounded-2xl bg-surface-2 p-3">
          <div className="text-[11px] text-muted">Gelen</div>
          <div className="truncate text-lg font-bold tabular-nums">{formatTL(group.income)}</div>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line/70">
        {group.items.map((it) => {
          const cat = catMap.get(it.tx?.categoryId ?? it.inst?.categoryId ?? '')
          return (
            <li key={it.key}>
              <button
                type="button"
                onClick={() => (it.tx ? openAdd({ kind: 'tx', tx: it.tx }) : it.inst && openInstallment(it.inst.id))}
                className="flex w-full items-center gap-3 py-2.5 text-left active:bg-surface-2"
              >
                <CatBadge cat={cat} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{it.title}</span>
                  <span className="block truncate text-xs text-muted">
                    {shortDate(it.date, true)}
                    {it.inst && ` · ${it.inst.count} taksit`}
                  </span>
                </span>
                <span className={cx('shrink-0 text-sm font-semibold tabular-nums', it.type === 'income' && 'text-income')}>
                  {it.type === 'income' ? '+' : '−'}
                  {formatTL(it.amount)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
