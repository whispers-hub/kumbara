export const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
export const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']

const pad = (n: number) => String(n).padStart(2, '0')

export function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function todayStr(): string {
  return fmtDate(new Date())
}

export function currentMonth(): string {
  return todayStr().slice(0, 7)
}

export function monthOfTime(ts: number): string {
  return fmtDate(new Date(ts)).slice(0, 7)
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s)
  d.setDate(d.getDate() + n)
  return fmtDate(d)
}

export function addMonths(m: string, n: number): string {
  const [y, mo] = m.split('-').map(Number)
  const t = y * 12 + (mo - 1) + n
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`
}

/** `to` ayının `from` ayından kaç ay sonra olduğu */
export function monthDiff(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number)
  const [y2, m2] = to.split('-').map(Number)
  return (y2 - y1) * 12 + (m2 - m1)
}

export function daysInMonth(m: string): number {
  const [y, mo] = m.split('-').map(Number)
  return new Date(y, mo, 0).getDate()
}

/** Ayın belirtilen günü; ay daha kısaysa son güne yuvarlanır (31 → 28 Şubat). */
export function dateInMonth(m: string, day: number): string {
  return `${m}-${pad(Math.min(Math.max(day, 1), daysInMonth(m)))}`
}

export function monthName(m: string): string {
  return MONTHS[Number(m.slice(5, 7)) - 1]
}

export function monthLabel(m: string, short = false): string {
  const i = Number(m.slice(5, 7)) - 1
  return `${short ? MONTHS_SHORT[i] : MONTHS[i]} ${m.slice(0, 4)}`
}

export function shortDate(s: string, withYear = false): string {
  const d = parseDate(s)
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ''}`
}

export function longDate(s: string): string {
  const d = parseDate(s)
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

export function dayHeader(s: string): string {
  const t = todayStr()
  const d = parseDate(s)
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  if (s === t) return `Bugün · ${base}`
  if (s === addDays(t, -1)) return `Dün · ${base}`
  return `${base}, ${DAYS[d.getDay()]}`
}

export function relativeDay(s: string): string {
  const t = todayStr()
  if (s === t) return 'Bugün'
  if (s === addDays(t, -1)) return 'Dün'
  if (s === addDays(t, 1)) return 'Yarın'
  return shortDate(s, s.slice(0, 4) !== t.slice(0, 4))
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000)
}
