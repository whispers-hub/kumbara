import { describe, expect, it } from 'vitest'
import type { Installment } from '../types'
import { futureInstallments, limitUse } from './limit'

const inst = (o: Partial<Installment> = {}): Installment => ({
  id: 'i',
  title: 'Buzdolabı',
  total: 1_200_000,
  count: 12,
  date: '2026-11-10',
  startMonth: '2026-11',
  categoryId: 'c',
  accountId: 'k',
  person: 'me',
  createdAt: 0,
  ...o,
})

describe('kart limiti', () => {
  it('taksitlerin kesimden sonra düşecek kısmı limitten düşmüş sayılır', () => {
    // 12 × 1.000 ₺; Kasım ve Aralık taksitleri 25 Aralık kesimine kadar düşer, 10 taksit sonraya kalır.
    expect(futureInstallments([inst()], '2026-12-25')).toBe(1_000_000)
    expect(futureInstallments([inst({ closedMonth: '2027-01' })], '2026-12-25')).toBe(1_000_000)
    expect(futureInstallments([inst()], '2027-10-25')).toBe(0)
  })

  it('kullanılan = açık dönem + ödenmemiş ekstre + kalan taksitler; %80 üstü uyarı verir', () => {
    expect(limitUse(5_000_000, { open: 1_000_000, closedUnpaid: 500_000, future: 1_000_000 })).toEqual({
      limit: 5_000_000,
      used: 2_500_000,
      available: 2_500_000,
      ratio: 0.5,
      level: 'ok',
    })
    expect(limitUse(5_000_000, { open: 3_000_000, closedUnpaid: 0, future: 1_000_000 }).level).toBe('high')
    const over = limitUse(5_000_000, { open: 4_000_000, closedUnpaid: 1_500_000, future: 0 })
    expect([over.level, over.available]).toEqual(['over', -500_000])
    // Karta yapılan iade kullanılanı eksiye düşürmez.
    expect(limitUse(5_000_000, { open: -20_000, closedUnpaid: 0, future: 0 }).used).toBe(0)
  })
})
