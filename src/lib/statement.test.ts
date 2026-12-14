import { describe, expect, it } from 'vitest'
import type { Account, Installment, Transaction } from '../types'
import { addDays, addMonths } from './dates'
import { buildRangeEntries } from './month'
import { lastClosedMonth, paidKey, statementOf, statementTotal } from './statement'

const card = (o: Partial<Account> = {}): Account => ({ id: 'k', name: 'Bonus', kind: 'credit', order: 1, cutoffDay: 25, dueDay: 5, ...o })

const tx = (date: string, amount: number, o: Partial<Transaction> = {}): Transaction => ({
  id: `${date}-${amount}`,
  type: 'expense',
  amount,
  categoryId: 'c',
  accountId: 'k',
  person: 'me',
  date,
  note: '',
  createdAt: 0,
  ...o,
})

describe('ekstre dönemi', () => {
  it('önceki kesimin ertesi gününden kesim gününe kadardır', () => {
    expect(statementOf(card(), '2026-11')).toEqual({ cutoffMonth: '2026-11', start: '2026-10-26', cutoff: '2026-11-25', due: '2026-12-05' })
  })

  it('son ödeme kesimden sonraki günse aynı aydadır', () => {
    expect(statementOf(card({ cutoffDay: 5, dueDay: 15 }), '2026-11').due).toBe('2026-11-15')
    expect(statementOf(card({ dueDay: undefined }), '2026-11').due).toBeUndefined()
  })

  it.each([25, 28, 29, 30, 31])('kesim günü %i: dönemler boşluksuz ve çakışmasız birbirini izler', (cutoffDay) => {
    const acc = card({ cutoffDay })
    for (let m = '2026-01'; m <= '2028-12'; m = addMonths(m, 1)) {
      const next = statementOf(acc, addMonths(m, 1))
      expect(next.start).toBe(addDays(statementOf(acc, m).cutoff, 1))
      expect(next.start <= next.cutoff).toBe(true)
    }
  })

  it('kesim günü dönem hâlâ açıktır', () => {
    expect(lastClosedMonth(card(), '2026-12-08')).toBe('2026-11')
    expect(lastClosedMonth(card(), '2026-12-25')).toBe('2026-11')
    expect(lastClosedMonth(card(), '2026-12-26')).toBe('2026-12')
    expect(lastClosedMonth(card(), '2027-01-03')).toBe('2026-12')
    // Şubat'ta 31 → 28; 1 Mart'ta Şubat ekstresi kesilmiştir.
    expect(lastClosedMonth(card({ cutoffDay: 31 }), '2027-03-01')).toBe('2027-02')
  })

  it('ödendi anahtarı karta ve kesim tarihine bağlıdır', () => {
    expect(paidKey(card(), statementOf(card(), '2026-11'))).toBe('stmt:k:2026-11-25')
  })
})

describe('ekstre tutarı', () => {
  const inst: Installment = {
    id: 'i',
    title: 'Telefon',
    total: 300000,
    count: 3,
    date: '2026-10-20',
    startMonth: '2026-10',
    categoryId: 'c',
    accountId: 'k',
    person: 'me',
    createdAt: 0,
  }

  it('dönemdeki harcamaları ve taksitleri toplar, iadeyi düşer', () => {
    const s = statementOf(card(), '2026-11')
    const txs = [
      tx('2026-10-25', 1000), // önceki ekstre
      tx('2026-10-26', 2000),
      tx('2026-11-25', 3000),
      tx('2026-11-26', 4000), // sonraki ekstre
      tx('2026-11-01', 500, { type: 'income' }),
    ]
    const entries = buildRangeEntries(s.start, s.cutoff, txs, [inst])
    expect(entries.map((e) => e.date)).toEqual(['2026-11-25', '2026-11-20', '2026-11-01', '2026-10-26'])
    expect(statementTotal(entries)).toBe(2000 + 3000 - 500 + 100000)
  })

  it('yıl sonunu aşan dönemde taksidi bulur', () => {
    const e = buildRangeEntries('2026-12-26', '2027-01-25', [], [{ ...inst, date: '2026-12-01', startMonth: '2027-01' }])
    expect(e).toHaveLength(1)
    expect(e[0]).toMatchObject({ date: '2027-01-01', instIndex: 1, amount: 100000 })
  })
})

describe('kartla alışverişin ödeme günü', () => {
  it('kesim günü dahil bu ayın ekstresine, sonrası bir sonrakine girer', async () => {
    const { payDateFor } = await import('./statement')
    expect(payDateFor(card(), '2026-12-25')).toBe('2027-01-05')
    expect(payDateFor(card(), '2026-12-26')).toBe('2027-02-05')
    expect(payDateFor(card({ dueDay: undefined }), '2026-12-26')).toBeUndefined()
  })
})
