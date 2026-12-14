import type { Warranty } from '../types'
import { daysBetween, fmtDate, monthDiff, parseDate } from './dates'

export const WARRANTY_YEARS = [1, 2, 3, 5]

/** `date` + `years` yıl (29 Şubat → 28 Şubat). */
export function addYears(date: string, years: number): string {
  const d = parseDate(date)
  const t = new Date(d.getFullYear() + years, d.getMonth(), d.getDate())
  if (t.getMonth() !== d.getMonth()) t.setDate(0)
  return fmtDate(t)
}

export type WarrantyLevel = 'ok' | 'soon' | 'ended'

export function warrantyLevel(w: Pick<Warranty, 'until'>, today: string): WarrantyLevel {
  const left = daysBetween(today, w.until)
  return left < 0 ? 'ended' : left <= 30 ? 'soon' : 'ok'
}

/** "1 yıl 4 ay kaldı", "45 gün kaldı", "Bugün bitiyor", "Bitti" */
export function warrantyLeftText(until: string, today: string): string {
  const left = daysBetween(today, until)
  if (left < 0) return 'Bitti'
  if (left === 0) return 'Bugün bitiyor'
  if (left <= 60) return `${left} gün kaldı`
  const months = monthDiff(today.slice(0, 7), until.slice(0, 7)) - (until.slice(8) < today.slice(8) ? 1 : 0)
  const y = Math.floor(months / 12)
  const m = months % 12
  return `${[y ? `${y} yıl` : '', m ? `${m} ay` : ''].filter(Boolean).join(' ')} kaldı`
}

/** Süresi devam edenler bitişe göre önce, bitenler en sonda (en yeni biten önce). */
export function sortWarranties(list: Warranty[], today: string): Warranty[] {
  const active = list.filter((w) => w.until >= today).sort((a, b) => a.until.localeCompare(b.until))
  const ended = list.filter((w) => w.until < today).sort((a, b) => b.until.localeCompare(a.until))
  return [...active, ...ended]
}
