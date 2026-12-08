import { useData } from '../data'
import { useActions } from '../actions'
import type { Entry } from '../lib/month'
import { formatTL } from '../lib/money'
import { cx } from '../lib/util'
import { CatBadge } from './ui'

export function EntryRow({ e }: { e: Entry }) {
  const { catMap, accMap, names } = useData()
  const { openAdd, openInstallment } = useActions()
  const cat = catMap.get(e.categoryId)
  const title = e.note || cat?.name || 'Kayıt'
  const meta = [e.note ? cat?.name : undefined, accMap.get(e.accountId)?.name, names[e.person]].filter(Boolean).join(' · ')

  function open() {
    if (e.tx) openAdd({ kind: 'tx', tx: e.tx })
    else if (e.inst) openInstallment(e.inst.id)
  }

  return (
    <button type="button" onClick={open} className="flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-surface-2">
      <CatBadge cat={cat} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        <div className="flex items-center gap-1.5 text-xs text-muted">
          {e.inst && (
            <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-px font-semibold text-primary">
              {e.closing ? 'Erken kapama' : `Taksit ${e.instIndex}/${e.inst.count}`}
            </span>
          )}
          {e.tx?.recurringId && <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-px font-semibold">Düzenli</span>}
          <span className="truncate">{meta}</span>
        </div>
      </div>
      <div className={cx('shrink-0 font-semibold tabular-nums', e.type === 'income' && 'text-income')}>
        {e.type === 'income' ? '+' : '−'}
        {formatTL(e.amount)}
      </div>
    </button>
  )
}
