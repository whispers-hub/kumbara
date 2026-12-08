import { describe, expect, it } from 'vitest'
import { addDays, addMonths, dateInMonth, daysBetween, daysInMonth, monthDiff } from './dates'

describe('tarih yardımcıları', () => {
  it('kısa aylarda son güne yuvarlar', () => {
    expect(dateInMonth('2026-02', 31)).toBe('2026-02-28')
    expect(dateInMonth('2028-02', 30)).toBe('2028-02-29')
    expect(dateInMonth('2026-04', 31)).toBe('2026-04-30')
    expect(dateInMonth('2026-05', 0)).toBe('2026-05-01')
    expect(daysInMonth('2026-12')).toBe(31)
  })

  it('ay ve gün ekler', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-06', -18)).toBe('2024-12')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })

  it('farkları hesaplar', () => {
    expect(monthDiff('2025-11', '2026-02')).toBe(3)
    expect(monthDiff('2026-02', '2025-11')).toBe(-3)
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
    // Yaz saati geçişi gün sayısını bozmaz.
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31)
  })
})
