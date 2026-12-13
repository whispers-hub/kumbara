import { describe, expect, it } from 'vitest'
import type { Debt } from '../types'
import { debtTotals, isClosed, isOverdue, remainingOf, sortDebts } from './debts'

const debt = (over: Partial<Debt>): Debt => ({
  id: 'd',
  kind: 'lent',
  who: 'Ahmet',
  amount: 500_000,
  date: '2026-12-01',
  note: '',
  payments: [],
  createdAt: 0,
  ...over,
})

describe('borç-alacak', () => {
  it('kısmi ödemelerden kalanı bulur, tamamı ödenince kapanır', () => {
    const d = debt({ payments: [{ id: 'p1', amount: 200_000, date: '2026-12-05' }] })
    expect(remainingOf(d)).toBe(300_000)
    expect(isClosed(d)).toBe(false)
    expect(isClosed({ ...d, payments: [...d.payments, { id: 'p2', amount: 300_000, date: '2026-12-10' }] })).toBe(true)
  })

  it('alacak ve borcu ayrı toplar', () => {
    const list = [debt({ amount: 500_000 }), debt({ kind: 'borrowed', amount: 120_000 }), debt({ amount: 100_000, payments: [{ id: 'p', amount: 100_000, date: '2026-12-02' }] })]
    expect(debtTotals(list)).toEqual({ lent: 500_000, borrowed: 120_000 })
  })

  it('vadesi geçen açık kaydı işaretler, açıkları vadeye göre öne alır', () => {
    expect(isOverdue(debt({ due: '2026-12-10' }), '2026-12-13')).toBe(true)
    expect(isOverdue(debt({ due: '2026-12-20' }), '2026-12-13')).toBe(false)
    const closed = debt({ id: 'c', payments: [{ id: 'p', amount: 500_000, date: '2026-12-02' }] })
    const later = debt({ id: 'l', due: '2027-02-01' })
    const sooner = debt({ id: 's', due: '2026-12-20' })
    expect(sortDebts([closed, later, sooner]).map((d) => d.id)).toEqual(['s', 'l', 'c'])
  })
})
