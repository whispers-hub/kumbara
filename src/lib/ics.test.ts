import { describe, expect, it } from 'vitest'
import { buildIcs, escapeText, foldLine, googleCalendarUrl, nextOccurrence, rruleFor, type Reminder } from './ics'

const bytes = (s: string) => new TextEncoder().encode(s).length

describe('tekrar kuralı', () => {
  it('28 ve öncesi doğrudan o gündür', () => {
    expect(rruleFor(5)).toBe('FREQ=MONTHLY;BYMONTHDAY=5')
    expect(rruleFor(28)).toBe('FREQ=MONTHLY;BYMONTHDAY=28')
  })
  it('29-31 kısa aylarda ayın son gününe düşer', () => {
    expect(rruleFor(29)).toBe('FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1')
    expect(rruleFor(31)).toBe('FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1')
  })
  it('sıradaki tarihi bulur', () => {
    expect(nextOccurrence(10, '2026-12-08')).toBe('2026-12-10')
    expect(nextOccurrence(8, '2026-12-08')).toBe('2026-12-08')
    expect(nextOccurrence(5, '2026-12-08')).toBe('2027-01-05')
    expect(nextOccurrence(31, '2027-02-10')).toBe('2027-02-28')
  })
})

describe('metin', () => {
  it('özel karakterleri kaçırır', () => {
    expect(escapeText('a,b;c\nd\\')).toBe('a\\,b\\;c\\nd\\\\')
  })
  it('uzun satırı 75 baytta katlar, Türkçe harfi bölmez', () => {
    const line = `SUMMARY:${'Şişli’deki çiğköfteci ödemesi '.repeat(6)}`
    const folded = foldLine(line)
    const parts = folded.split('\r\n')
    expect(parts.length).toBeGreaterThan(1)
    for (const p of parts) expect(bytes(p)).toBeLessThanOrEqual(75)
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true)
    expect(folded.replace(/\r\n /g, '')).toBe(line)
  })
})

describe('takvim dosyası', () => {
  const reminders: Reminder[] = [
    { uid: 'rec-1', title: 'Kira ödemesi', description: '15.000 ₺, elden', day: 10 },
    { uid: 'card-k', title: 'Bonus son ödeme', description: 'Ekstreye bak', day: 31 },
  ]
  const ics = buildIcs(reminders, '2026-12-08', new Date('2026-12-08T10:00:00Z'))

  it('geçerli yapıdadır', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2)
    expect(ics.split('\r\n').every((l) => bytes(l) <= 75)).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n')
  })

  it('tüm gün süren, her ay tekrarlayan etkinlik yazar', () => {
    expect(ics).toContain('UID:rec-1@kumbara')
    expect(ics).toContain('DTSTAMP:20261208T100000Z')
    expect(ics).toContain('DTSTART;VALUE=DATE:20261210\r\nDTEND;VALUE=DATE:20261211')
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101')
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=10\r\n')
    expect(ics).toContain('DESCRIPTION:15.000 ₺\\, elden')
  })

  it('Google Takvim bağlantısı tarih ve tekrar içerir', () => {
    const url = new URL(googleCalendarUrl(reminders[0], '2026-12-08'))
    expect(url.hostname).toBe('calendar.google.com')
    expect(url.searchParams.get('dates')).toBe('20261210/20261211')
    expect(url.searchParams.get('recur')).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=10')
    expect(url.searchParams.get('text')).toBe('Kira ödemesi')
  })
})

describe('seyrek ödemeler', () => {
  it('aralıklı tekrar kuralı yazar ve doğru aydan başlar', () => {
    expect(rruleFor(15, 12)).toBe('FREQ=MONTHLY;INTERVAL=12;BYMONTHDAY=15')
    expect(rruleFor(31, 6)).toBe('FREQ=MONTHLY;INTERVAL=6;BYMONTHDAY=28,29,30,31;BYSETPOS=-1')
    expect(nextOccurrence(15, '2026-12-08', { every: 12, anchor: '2027-03' })).toBe('2027-03-15')
    expect(nextOccurrence(15, '2027-03-20', { every: 12, anchor: '2027-03' })).toBe('2028-03-15')
    const ics = buildIcs([{ uid: 'kasko', title: 'Kasko', description: '', day: 15, every: 12, anchor: '2027-03' }], '2026-12-08', new Date('2026-12-08T10:00:00Z'))
    expect(ics).toContain('DTSTART;VALUE=DATE:20270315\r\n')
    expect(ics).toContain('RRULE:FREQ=MONTHLY;INTERVAL=12;BYMONTHDAY=15\r\n')
  })
})
