import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Inbox, X, type LucideIcon } from 'lucide-react'
import { useBackClose } from '../lib/backClose'
import { addMonths, currentMonth, monthLabel } from '../lib/dates'
import { cx } from '../lib/util'
import { iconFor } from '../icons'
import type { Category } from '../types'

export const inputClass =
  'w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-base text-fg outline-none transition placeholder:text-muted focus:border-primary'

let locks = 0
let lockedY = 0
// iOS Safari overflow:hidden'ı yok sayıp arkadaki sayfayı kaydırır; sayfa olduğu yerde sabitlenir, kapanınca geri bırakılır.
function useScrollLock() {
  useEffect(() => {
    if (locks++ === 0) {
      lockedY = window.scrollY
      document.documentElement.style.overflow = 'hidden'
      Object.assign(document.body.style, { position: 'fixed', top: `-${lockedY}px`, left: '0', right: '0' })
    }
    return () => {
      if (--locks === 0) {
        document.documentElement.style.overflow = ''
        Object.assign(document.body.style, { position: '', top: '', left: '', right: '' })
        window.scrollTo(0, lockedY)
      }
    }
  }, [])
}

/**
 * Alttan açılan pencere. Geri tuşu, Esc ve dışarı dokunma kapatır.
 * `fit`: içerik sütun olarak dizilir; ekran kısaysa (iPhone 7 gibi) önce kaydırılabilir bölümler küçülür, düğmeler görünür kalır.
 */
export function Sheet({ title, onClose, right, fit, children }: { title?: ReactNode; onClose: () => void; right?: ReactNode; fit?: boolean; children: ReactNode }) {
  useBackClose(onClose)
  useScrollLock()
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true">
      <div className="animate-fade absolute inset-0 bg-black/45" onClick={onClose} />
      <div className="animate-sheet relative mx-auto flex max-h-[94dvh] w-full max-w-md flex-col rounded-t-[28px] bg-surface shadow-2xl">
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line" />
        <div className="flex shrink-0 items-center gap-2 px-4 pb-1 pt-2">
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h2>
          {right}
          <button type="button" onClick={onClose} aria-label="Kapat" className="grid size-9 place-items-center rounded-full bg-surface-2 text-muted active:scale-95">
            <X size={18} />
          </button>
        </div>
        <div className={cx('overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]', fit && 'flex min-h-0 flex-1 flex-col')}>{children}</div>
      </div>
    </div>,
    document.body,
  )
}

/** Tam ekran alt sayfa (ayarlar gibi). */
export function Page({ title, onBack, right, children }: { title: string; onBack: () => void; right?: ReactNode; children: ReactNode }) {
  useBackClose(onBack)
  useScrollLock()
  return createPortal(
    <div className="animate-page fixed inset-0 z-40 overflow-y-auto bg-bg">
      <header className="sticky top-0 z-10 border-b border-line bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-md items-center gap-1 px-2">
          <button type="button" onClick={onBack} aria-label="Geri" className="grid size-10 place-items-center rounded-full active:bg-surface-2">
            <ChevronLeft />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
          {right}
        </div>
      </header>
      <div className="mx-auto max-w-md px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-4">{children}</div>
    </div>,
    document.body,
  )
}

export function ScreenHeader({ title, right }: { title: ReactNode; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-2 px-4">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {right}
      </div>
    </header>
  )
}

export function Card({ title, action, padded = true, className, children }: { title?: ReactNode; action?: ReactNode; padded?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={cx('overflow-hidden rounded-2xl border border-line/60 bg-surface', className)}>
      {title && (
        <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      <div className={padded ? 'px-4 pb-4 pt-1' : 'divide-y divide-line/70 pb-1'}>{children}</div>
    </section>
  )
}

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cx('flex rounded-xl bg-surface-2 p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('flex-1 rounded-lg px-2 py-1.5 text-sm font-medium transition', value === o.value ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-muted')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** İlk dokunuşta onay ister, ikinci dokunuşta çalışır. */
export function ConfirmButton({ children, confirm, onConfirm, className, armedClassName }: { children: ReactNode; confirm: ReactNode; onConfirm: () => void; className?: string; armedClassName?: string }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3500)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button type="button" onClick={() => (armed ? onConfirm() : setArmed(true))} className={cx(className, armed && armedClassName)}>
      {armed ? confirm : children}
    </button>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-primary' : 'bg-line')}
    >
      <span className={cx('absolute top-0.5 size-6 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  )
}

export function ProgressBar({ value, max, color = 'var(--primary)', className }: { value: number; max: number; color?: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div className={cx('h-2 overflow-hidden rounded-full bg-surface-2', className)}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  )
}

export function CatBadge({ cat, size = 40, solid = false }: { cat?: Pick<Category, 'icon' | 'color'>; size?: number; solid?: boolean }) {
  const Icon = iconFor(cat?.icon ?? 'other')
  const color = cat?.color ?? '#94a3b8'
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full transition"
      style={{ width: size, height: size, backgroundColor: solid ? color : `${color}24`, color: solid ? '#fff' : color }}
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  )
}

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const cur = currentMonth()
  return (
    <div className="flex items-center">
      <button type="button" onClick={() => onChange(addMonths(month, -1))} aria-label="Önceki ay" className="grid size-9 place-items-center rounded-full active:bg-surface-2">
        <ChevronLeft size={20} />
      </button>
      <button type="button" onClick={() => onChange(cur)} className="min-w-[7.25rem] text-center leading-tight" title="Bu aya dön">
        <span className="block text-[15px] font-semibold">{monthLabel(month)}</span>
        {month !== cur && <span className="block text-[10px] font-medium text-primary">bu aya dön</span>}
      </button>
      <button type="button" onClick={() => onChange(addMonths(month, 1))} aria-label="Sonraki ay" className="grid size-9 place-items-center rounded-full active:bg-surface-2">
        <ChevronRight size={20} />
      </button>
    </div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, text, action }: { icon?: LucideIcon; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-surface-2 text-muted">
        <Icon size={26} />
      </span>
      <div className="mt-3 font-semibold">{title}</div>
      {text && <p className="mt-1 text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-sm font-medium text-muted">{label}</div>
      {children}
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  )
}

export function Donut({ segments, size = 128, thickness = 16, children }: { segments: { value: number; color: string }[]; size?: number; thickness?: number; children?: ReactNode }) {
  const total = segments.reduce((a, s) => a + s.value, 0)
  const r = (size - thickness) / 2
  const c = 2 * Math.PI * r
  const gap = segments.filter((s) => s.value > 0).length > 1 ? 2 : 0
  let offset = 0
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thickness} />
        {total > 0 &&
          segments.map((s, i) => {
            const len = (s.value / total) * c
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={thickness}
                strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
                strokeDashoffset={-offset}
              />
            )
            offset += len
            return el
          })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}
