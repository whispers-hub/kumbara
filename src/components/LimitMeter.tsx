import { AlertTriangle } from 'lucide-react'
import type { LimitUse } from '../lib/limit'
import { formatTL } from '../lib/money'
import { cx } from '../lib/util'
import { ProgressBar } from './ui'

const COLOR = { ok: 'var(--income)', high: 'var(--warn)', over: 'var(--expense)' }

/** Kartın kullanılabilir limiti ve doluluk çubuğu; %80'i geçince uyarı yazar. */
export function LimitMeter({ use, className }: { use: LimitUse; className?: string }) {
  const pct = Math.round(use.ratio * 100)
  const warn = use.level !== 'ok'
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted">{use.available < 0 ? 'Limit aşıldı' : 'Kullanılabilir'}</span>
        <span className={cx('font-semibold tabular-nums', use.available < 0 ? 'text-expense' : 'text-fg')}>{formatTL(Math.abs(use.available))}</span>
      </div>
      <ProgressBar value={use.used} max={use.limit} color={COLOR[use.level]} className="mt-1" />
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted">
        <span className="truncate tabular-nums">
          {formatTL(use.used)} / {formatTL(use.limit)}
        </span>
        <span className={cx('flex shrink-0 items-center gap-1', warn && 'font-semibold', use.level === 'high' && 'text-warn', use.level === 'over' && 'text-expense')}>
          {warn && <AlertTriangle size={12} />}%{pct} dolu
        </span>
      </div>
    </div>
  )
}
