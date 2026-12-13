import { describe, expect, it } from 'vitest'
import type { Installment } from '../types'
import { occurrenceInMonth, occurrences, progress, isMonthPaid, togglePaidMonth } from './installments'

const inst = (o: Partial<Installment> = {}): Installment => ({
  id: 'i1',
  title: 'Buzdolabı',
  total: 100000,
  count: 3,
  date: '2026-01-15',
  startMonth: '2026-01',
  categoryId: 'c',
  accountId: 'a',
  person: 'shared',
  createdAt: 0,
  ...o,
})

describe('taksit tutarları', () => {
  it('küsurat ilk taksitlere gider, toplam hep tutar', () => {
    const occ = occurrences(inst())
    expect(occ.map((o) => o.amount)).toEqual([33334, 33333, 33333])
    expect(occ.map((o) => o.month)).toEqual(['2026-01', '2026-02', '2026-03'])
    for (const [total, count] of [[100001, 7], [999, 12], [123456789, 36]]) {
      expect(occurrences(inst({ total, count })).reduce((s, o) => s + o.amount, 0)).toBe(total)
    }
  })

  it('ay dışında taksit yoktur', () => {
    expect(occurrenceInMonth(inst(), '2025-12')).toBeUndefined()
    expect(occurrenceInMonth(inst(), '2026-04')).toBeUndefined()
    expect(occurrenceInMonth(inst(), '2026-02')).toMatchObject({ index: 2, amount: 33333 })
  })

  it('yıl dönümünü aşar', () => {
    const occ = occurrences(inst({ startMonth: '2026-11', count: 4, total: 400000 }))
    expect(occ.map((o) => o.month)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })
})

describe('erken kapama', () => {
  const closed = inst({ total: 600000, count: 6, closedMonth: '2026-03' })

  it('kalanların hepsi kapama ayına toplanır', () => {
    const occ = occurrences(closed)
    expect(occ).toHaveLength(3)
    expect(occ[2]).toEqual({ month: '2026-03', index: 3, amount: 400000, closing: true })
    expect(occurrenceInMonth(closed, '2026-04')).toBeUndefined()
  })

  it('kapanınca borç kalmaz', () => {
    expect(progress(closed, '2026-03')).toMatchObject({ paidCount: 6, remaining: 0, finished: true, lastMonth: '2026-03' })
    expect(progress(closed, '2026-02')).toMatchObject({ paidCount: 2, remaining: 400000, finished: false })
  })
})

describe('ilerleme', () => {
  it('o ay dahil düşen taksitler ödenmiş sayılır', () => {
    const p = progress(inst({ total: 600000, count: 6 }), '2026-02')
    expect(p).toMatchObject({ paidCount: 2, paidAmount: 200000, remaining: 400000, monthly: 100000, lastMonth: '2026-06', finished: false })
    expect(progress(inst(), '2025-12').paidCount).toBe(0)
    expect(progress(inst(), '2027-01').finished).toBe(true)
  })
})

describe('ödendi işareti', () => {
  it('bu ayın taksiti işaretlenince ödenir, tekrar dokununca geri alınır', () => {
    const list = togglePaidMonth(undefined, '2027-01', '2027-01')
    expect(isMonthPaid({ paidMonths: list }, '2027-01', '2027-01')).toBe(true)
    expect(isMonthPaid({ paidMonths: togglePaidMonth(list, '2027-01', '2027-01') }, '2027-01', '2027-01')).toBe(false)
    // Geçmiş aylar ödenmiş sayılır; eski işaretler listede birikmez.
    expect(isMonthPaid({}, '2026-12', '2027-01')).toBe(true)
    expect(togglePaidMonth(['2026-11', '2027-01'], '2027-02', '2027-01')).toEqual(['2027-01', '2027-02'])
  })
})
