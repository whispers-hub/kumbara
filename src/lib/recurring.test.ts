import { describe, expect, it } from 'vitest'
import type { Recurring } from '../types'
import { autoMonths, installmentFromRecurring } from './recurring'
import { occurrences, progress } from './installments'

const rec = (over: Partial<Recurring> = {}): Recurring => ({
  id: 'r1',
  title: 'Kira',
  type: 'expense',
  amount: 1_500_000,
  day: 5,
  categoryId: 'c',
  accountId: 'a',
  person: 'shared',
  active: true,
  createdAt: 0,
  autoFrom: '2026-12-08',
  ...over,
})

describe('otomatik kayıt', () => {
  it('açıldığı günden önceki ödemeyi doldurmaz, sonrakini günü gelince kaydeder', () => {
    expect(autoMonths(rec(), '2026-12-08')).toEqual([])
    expect(autoMonths(rec(), '2027-01-04')).toEqual([])
    expect(autoMonths(rec(), '2027-01-05')).toEqual(['2027-01'])
  })
  it('aynı gün açıldıysa o günün ödemesi kaydedilir', () => {
    expect(autoMonths(rec({ day: 8 }), '2026-12-08')).toEqual(['2026-12'])
  })
  it('uygulama uzun süre açılmazsa kaçan ayları toplu kaydeder', () => {
    expect(autoMonths(rec(), '2027-03-20')).toEqual(['2027-01', '2027-02', '2027-03'])
  })
  it('işlenmiş ayı bir daha kaydetmez; silinen kayıt geri gelmez', () => {
    expect(autoMonths(rec({ lastAuto: '2027-01' }), '2027-01-20')).toEqual([])
    expect(autoMonths(rec({ lastAuto: '2027-01' }), '2027-02-05')).toEqual(['2027-02'])
  })
  it('kısa aylarda son güne düşer', () => {
    expect(autoMonths(rec({ day: 31, lastAuto: '2027-01' }), '2027-02-28')).toEqual(['2027-02'])
  })
  it('kapalı ya da durdurulmuş ödeme kaydedilmez', () => {
    expect(autoMonths(rec({ autoFrom: undefined }), '2027-05-01')).toEqual([])
    expect(autoMonths(rec({ active: false }), '2027-05-01')).toEqual([])
  })
})

describe('taksitli düzenli ödeme', () => {
  const inst = installmentFromRecurring(rec({ title: 'Kredi', amount: 412_345, day: 15 }), 24, '2026-08', 'i1', 0)

  it('her ay aynı tutarı, belirtilen ay sayısı kadar yazar', () => {
    const occ = occurrences(inst)
    expect(occ).toHaveLength(24)
    expect(occ.every((o) => o.amount === 412_345)).toBe(true)
    expect(occ[0].month).toBe('2026-08')
    expect(occ[23].month).toBe('2028-07')
    expect(inst.date).toBe('2026-08-15')
  })
  it('geçmişte başlayan kredide ödenen ve kalanı doğru gösterir', () => {
    const p = progress(inst, '2026-12')
    expect(p.paidCount).toBe(5)
    expect(p.remaining).toBe(19 * 412_345)
  })
})
