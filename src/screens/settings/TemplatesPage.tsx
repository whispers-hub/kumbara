import { useLiveQuery } from 'dexie-react-hooks'
import { Star, Trash2 } from 'lucide-react'
import { db } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import { formatTL } from '../../lib/money'
import { cx } from '../../lib/util'
import { CatBadge, ConfirmButton, EmptyState, Page } from '../../components/ui'

export function TemplatesPage({ onBack }: { onBack: () => void }) {
  const { catMap, accMap } = useData()
  const { toast } = useActions()
  const templates = useLiveQuery(async () => (await db.templates.toArray()).sort((a, b) => a.createdAt - b.createdAt), [])

  async function remove(id: string) {
    await db.templates.delete(id)
    toast('Şablon silindi')
  }

  return (
    <Page title="Hızlı kayıt şablonları" onBack={onBack}>
      <p className="text-sm text-muted">
        Şablonlar yeni kayıt ekranında kategorilerin üstünde çıkar; tek dokunuşla tutar, kategori ve açıklama dolar. Yeni kayıt girerken sağ üstteki{' '}
        <b>☆ Şablon</b> düğmesine dokunursan o kayıt buraya eklenir. Sık girdiğin kayıtlar da şablon eklemeden kendiliğinden önerilir.
      </p>
      {templates && templates.length === 0 && (
        <EmptyState icon={Star} title="Henüz şablon yok" text="ör. Ekmek 15 ₺, Otobüs 27 ₺, Kahve 90 ₺" />
      )}
      {templates && templates.length > 0 && (
        <div className="mt-3 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
          {templates.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-4 py-3">
              <CatBadge cat={catMap.get(t.categoryId)} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{t.title}</div>
                <div className="truncate text-xs text-muted">
                  {[catMap.get(t.categoryId)?.name, t.accountId ? accMap.get(t.accountId)?.name : undefined].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className={cx('text-sm font-semibold tabular-nums', t.type === 'income' && 'text-income')}>{t.amount ? formatTL(t.amount) : '—'}</div>
              <ConfirmButton
                onConfirm={() => void remove(t.id)}
                confirm="Sil?"
                className="grid h-9 min-w-9 place-items-center rounded-full bg-surface-2 px-2 text-sm font-semibold text-expense"
                armedClassName="!bg-expense !px-3 !text-white"
              >
                <Trash2 size={16} />
              </ConfirmButton>
            </div>
          ))}
        </div>
      )}
    </Page>
  )
}
