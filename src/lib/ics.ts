import { addDays, addMonths, dateInMonth } from './dates'
import { nextDueMonth } from './recurring'

/** Belirli bir günde, her ay ya da birkaç ayda bir tekrar eden, tüm gün süren takvim hatırlatması. */
export interface Reminder {
  uid: string
  title: string
  description: string
  day: number
  /** Kaç ayda bir (yok = her ay) ve ödemenin düştüğü aylardan biri */
  every?: number
  anchor?: string
}

type Cycle = Pick<Reminder, 'every' | 'anchor'>

/** 29–31 gibi her ayda olmayan günlerde ayın son gününe düşer (31 → 28 Şubat). */
export function rruleFor(day: number, every = 1): string {
  const freq = every > 1 ? `FREQ=MONTHLY;INTERVAL=${every}` : 'FREQ=MONTHLY'
  if (day <= 28) return `${freq};BYMONTHDAY=${day}`
  const days = Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')
  return `${freq};BYMONTHDAY=${days};BYSETPOS=-1`
}

export function nextOccurrence(day: number, today: string, cycle: Cycle = {}): string {
  const m = nextDueMonth(cycle, today.slice(0, 7))
  const d = dateInMonth(m, day)
  return d >= today ? d : dateInMonth(nextDueMonth(cycle, addMonths(m, 1)), day)
}

const compact = (d: string) => d.replace(/-/g, '')

export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** RFC 5545: satırlar 75 baytı geçmez, devam satırı bir boşlukla başlar (Türkçe harfler 2 bayt). */
export function foldLine(line: string): string {
  const enc = new TextEncoder()
  let out = ''
  let cur = ''
  let bytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    if (bytes + b > 74) {
      out += `${cur}\r\n `
      cur = ''
      bytes = 1
    }
    cur += ch
    bytes += b
  }
  return out + cur
}

function stamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function buildIcs(reminders: Reminder[], today: string, now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kumbara//Ev Butcesi//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Kumbara']
  for (const r of reminders) {
    const start = nextOccurrence(r.day, today, r)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.uid}@kumbara`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${compact(start)}`,
      `DTEND;VALUE=DATE:${compact(addDays(start, 1))}`,
      `RRULE:${rruleFor(r.day, r.every)}`,
      `SUMMARY:${escapeText(r.title)}`,
      `DESCRIPTION:${escapeText(r.description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(r.title)}`,
      // Tüm gün süren etkinlik gece yarısı başlar: 15 saat önce = bir gün önce 09:00.
      'TRIGGER:-PT15H',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

export function googleCalendarUrl(r: Reminder, today: string): string {
  const start = nextOccurrence(r.day, today, r)
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: r.title,
    details: r.description,
    dates: `${compact(start)}/${compact(addDays(start, 1))}`,
    recur: `RRULE:${rruleFor(r.day, r.every)}`,
  })
  return `https://calendar.google.com/calendar/render?${p}`
}
