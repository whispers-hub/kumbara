import { useState } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { db } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import { COLORS } from '../../defaults'
import { ICONS } from '../../icons'
import type { Category, TxType } from '../../types'
import { formatTL, kurusToRaw, parseAmount } from '../../lib/money'
import { cx, uid } from '../../lib/util'
import { CatBadge, Field, Page, Segmented, Sheet, Toggle, inputClass } from '../../components/ui'

export function CategoriesPage({ onBack }: { onBack: () => void }) {
  const { categories } = useData()
  const [type, setType] = useState<TxType>('expense')
  const [edit, setEdit] = useState<Category | 'new' | null>(null)
  const list = categories.filter((c) => c.type === type)

  return (
    <Page
      title="Kategoriler ve bütçeler"
      onBack={onBack}
      right={
        <button type="button" onClick={() => setEdit('new')} aria-label="Kategori ekle" className="grid size-10 place-items-center rounded-full text-primary active:bg-surface-2">
          <Plus />
        </button>
      }
    >
      <Segmented
        value={type}
        onChange={setType}
        options={[
          { value: 'expense', label: 'Gider' },
          { value: 'income', label: 'Gelir' },
        ]}
      />
      {type === 'expense' && (
        <p className="mt-3 text-sm text-muted">
          Bir kategoriye aylık bütçe koyarsan özet ekranında ne kadarının harcandığını görürsün: %80’i geçince sarı, aşınca kırmızı olur.
        </p>
      )}
      <div className="mt-3 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line/60 bg-surface">
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => setEdit(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
            <CatBadge cat={c} size={36} />
            <span className={cx('min-w-0 flex-1 truncate font-medium', c.hidden && 'text-muted line-through')}>{c.name}</span>
            {type === 'expense' && <span className="text-sm text-muted tabular-nums">{c.budget ? formatTL(c.budget) : 'Bütçe yok'}</span>}
            <ChevronRight size={18} className="text-muted" />
          </button>
        ))}
      </div>
      {edit && <CategorySheet cat={edit === 'new' ? undefined : edit} type={type} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function CategorySheet({ cat, type, onClose }: { cat?: Category; type: TxType; onClose: () => void }) {
  const { categories } = useData()
  const { toast } = useActions()
  const [name, setName] = useState(cat?.name ?? '')
  const [icon, setIcon] = useState(cat?.icon ?? 'other')
  const [color, setColor] = useState(cat?.color ?? COLORS[4])
  const [budget, setBudget] = useState(cat?.budget ? kurusToRaw(cat.budget) : '')
  const [hidden, setHidden] = useState(!!cat?.hidden)
  const [error, setError] = useState('')
  const t = cat?.type ?? type

  async function save() {
    const n = name.trim()
    if (!n) return setError('Bir ad yaz')
    const b = budget.trim() ? parseAmount(budget) : 0
    if (Number.isNaN(b)) return setError('Bütçe tutarı anlaşılmadı')
    await db.categories.put({
      id: cat?.id ?? uid(),
      name: n,
      type: t,
      icon,
      color,
      order: cat?.order ?? Math.max(0, ...categories.filter((c) => c.type === t).map((c) => c.order)) + 1,
      budget: t === 'expense' && b ? b : undefined,
      hidden: hidden || undefined,
    })
    toast('Kaydedildi')
    onClose()
  }

  return (
    <Sheet title={cat ? 'Kategoriyi düzenle' : 'Yeni kategori'} onClose={onClose}>
      <div className="space-y-4 pt-2">
        <div className="flex items-center gap-3">
          <CatBadge cat={{ icon, color }} size={52} solid />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kategori adı" className={inputClass} maxLength={30} />
        </div>
        {t === 'expense' && (
          <Field label="Aylık bütçe (₺)" hint="Boş bırakırsan bütçe takibi yapılmaz.">
            <input value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" placeholder="ör. 8.000" className={cx(inputClass, 'tabular-nums')} />
          </Field>
        )}
        <Field label="Simge">
          <div className="grid grid-cols-8 gap-1.5">
            {Object.entries(ICONS).map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setIcon(key)}
                aria-label={key}
                className={cx('grid aspect-square place-items-center rounded-xl transition', icon === key ? 'text-white' : 'bg-surface-2 text-muted')}
                style={icon === key ? { backgroundColor: color } : undefined}
              >
                <Icon size={19} />
              </button>
            ))}
          </div>
        </Field>
        <Field label="Renk">
          <div className="grid grid-cols-9 gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={c}
                className={cx('aspect-square rounded-full transition', color === c && 'ring-2 ring-fg ring-offset-2 ring-offset-surface')}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </Field>
        {cat && (
          <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
            <span className="text-sm">
              <span className="block font-medium">Listede gizle</span>
              <span className="text-xs text-muted">Eski kayıtlar silinmez, yalnızca seçimde çıkmaz.</span>
            </span>
            <Toggle checked={hidden} onChange={setHidden} label="Listede gizle" />
          </div>
        )}
        {error && <p className="text-sm font-medium text-expense">{error}</p>}
        <button type="button" onClick={() => void save()} className="btn btn-primary w-full">
          Kaydet
        </button>
      </div>
    </Sheet>
  )
}
