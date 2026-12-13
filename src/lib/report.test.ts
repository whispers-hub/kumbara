import { describe, expect, it } from 'vitest'
import type { Entry } from './month'
import { axisLabel, categoryTotals, monthlyTotals, niceTicks, periodMonths, periodStats } from './report'

const e = (date: string, type: 'income' | 'expense', amount: number, categoryId = 'market'): Entry => ({
  key: `${date}-${amount}`,
  type,
  amount,
  categoryId,
  accountId: 'a',
  person: 'shared',
  date,
  note: '',
  createdAt: 0,
})

describe('rapor', () => {
  it('dönem aylarını gelecek ayları katmadan verir', () => {
    expect(periodMonths('last12', '2026-12')).toHaveLength(12)
    expect(periodMonths('last12', '2026-12')[0]).toBe('2026-01')
    expect(periodMonths('thisYear', '2027-03')).toEqual(['2027-01', '2027-02', '2027-03'])
    expect(periodMonths('lastYear', '2027-03').at(-1)).toBe('2026-12')
  })

  it('aylık toplamları, ortalamayı ve tasarruf oranını hesaplar', () => {
    const months = ['2026-10', '2026-11', '2026-12']
    const entries = [e('2026-11-01', 'income', 4_000_000), e('2026-11-05', 'expense', 1_000_000), e('2026-12-01', 'income', 4_000_000), e('2026-12-09', 'expense', 3_000_000)]
    const totals = monthlyTotals(entries, months)
    expect(totals.map((t) => t.net)).toEqual([0, 3_000_000, 1_000_000])
    const s = periodStats(totals)
    expect(s.activeMonths).toBe(2)
    expect(s.avgExpense).toBe(2_000_000)
    expect(s.savingRate).toBe(50)
  })

  it('kategorileri büyükten küçüğe, ay ay dağılımıyla sıralar', () => {
    const months = ['2026-11', '2026-12']
    const cats = categoryTotals([e('2026-11-02', 'expense', 500, 'fatura'), e('2026-12-02', 'expense', 900, 'market'), e('2026-12-03', 'expense', 100, 'fatura')], months)
    expect(cats.map((c) => c.categoryId)).toEqual(['market', 'fatura'])
    expect(cats[1].byMonth).toEqual([500, 100])
  })

  it('eksen çizgileri yuvarlak ve etiketleri okunur', () => {
    expect(niceTicks(4_350_000)).toEqual([0, 2_000_000, 4_000_000, 6_000_000])
    expect(niceTicks(780_000)).toEqual([0, 200_000, 400_000, 600_000, 800_000])
    expect(axisLabel(850_000)).toBe('8.500')
    expect(axisLabel(2_000_000).replace(/\s/g, ' ')).toBe('20 B')
  })
})
