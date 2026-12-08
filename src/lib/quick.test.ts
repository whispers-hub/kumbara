import { describe, expect, it } from 'vitest'
import type { Template, Transaction } from '../types'
import { findTemplate, noteSuggestions, quickPicks } from './quick'

let n = 0
const tx = (note: string, amount: number, date: string, o: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`,
  type: 'expense',
  amount,
  categoryId: 'market',
  accountId: 'nakit',
  person: 'me',
  date,
  note,
  createdAt: n,
  ...o,
})

const tpl = (title: string, amount: number, o: Partial<Template> = {}): Template => ({
  id: `p-${title}`,
  type: 'expense',
  title,
  amount,
  categoryId: 'market',
  createdAt: 0,
  ...o,
})

describe('hızlı seçimler', () => {
  it('önce şablonlar, sonra en az iki kez girilenler son tutarla gelir', () => {
    const txs = [
      tx('Ekmek', 1000, '2026-11-01'),
      tx('ekmek ', 1500, '2026-12-01'),
      tx('Simit', 1500, '2026-12-02'),
      tx('Simit', 2000, '2026-12-03'),
      tx('SİMİT', 2500, '2026-12-01'),
      tx('Su', 500, '2026-12-01'),
    ]
    const picks = quickPicks([tpl('Kahve', 9000)], txs, '2026-09-01')
    expect(picks.map((p) => [p.title, p.amount, p.pinned])).toEqual([
      ['Kahve', 9000, true],
      ['Simit', 2000, false],
      ['ekmek', 1500, false],
    ])
  })

  it('şablonla aynı olanı tekrar önermez, eski ve düzenli kayıtları saymaz', () => {
    const txs = [
      tx('Ekmek', 1000, '2026-11-01'),
      tx('Ekmek', 1000, '2026-11-02'),
      tx('Otobüs', 2700, '2026-01-01'),
      tx('Otobüs', 2700, '2026-01-02'),
      tx('Kira', 1500000, '2026-11-01', { recurringId: 'r' }),
      tx('Kira', 1500000, '2026-12-01', { recurringId: 'r' }),
    ]
    const picks = quickPicks([tpl('EKMEK', 1200)], txs, '2026-09-01')
    expect(picks.map((p) => p.title)).toEqual(['EKMEK'])
  })

  it('şablon kategori ve başlıkla bulunur', () => {
    const list = [tpl('Kahve', 9000)]
    expect(findTemplate(list, 'expense', 'market', ' kahve')?.id).toBe('p-Kahve')
    expect(findTemplate(list, 'expense', 'kafe', 'Kahve')).toBeUndefined()
    expect(findTemplate(list, 'income', 'market', 'Kahve')).toBeUndefined()
  })
})

describe('not önerileri', () => {
  const txs = [
    tx('Haftalık market', 50000, '2026-11-01'),
    tx('Eczane', 12000, '2026-12-01', { categoryId: 'saglik' }),
    tx('Market', 3000, '2026-12-05', { categoryId: 'saglik' }),
    tx('Maaş', 4000000, '2026-12-01', { type: 'income', categoryId: 'maas' }),
  ]

  it('seçili kategoridekiler önce, sonra en yeniler gelir', () => {
    expect(noteSuggestions(txs, 'expense', 'saglik', '').map((s) => s.note)).toEqual(['Market', 'Eczane', 'Haftalık market'])
  })

  it('yazılan metne göre süzer, aynısını önermez', () => {
    expect(noteSuggestions(txs, 'expense', '', 'mark').map((s) => s.note)).toEqual(['Market', 'Haftalık market'])
    expect(noteSuggestions(txs, 'expense', '', 'market').map((s) => s.note)).toEqual(['Haftalık market'])
    expect(noteSuggestions(txs, 'income', '', '').map((s) => s.note)).toEqual(['Maaş'])
  })
})
