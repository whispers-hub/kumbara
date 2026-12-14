import { describe, expect, it } from 'vitest'
import type { Account, Category, Installment, Recurring, Transaction } from '../types'
import type { Entry } from './month'
import { stripTags, tagsOf, fold } from './text'
import { tagGroups } from './tags'
import { addYears, warrantyLeftText, warrantyLevel } from './warranty'
import { incomeShare, settle } from './settle'
import { dailyRate, futureMonths, monthEnd } from './forecast'
import { billGroups, change } from './bills'
import { suggestCategory, learnCategories } from './categorize'
import { DEFAULT_CATEGORIES } from '../defaults'

const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36),
  type: 'expense',
  amount: 10_000,
  categoryId: 'c-market',
  accountId: 'nakit',
  person: 'shared',
  date: '2026-12-01',
  note: '',
  createdAt: 0,
  ...o,
})
const entry = (o: Partial<Transaction>): Entry => {
  const t = tx(o)
  return { key: t.id, type: t.type, amount: t.amount, categoryId: t.categoryId, accountId: t.accountId, person: t.person, date: t.date, note: t.note, createdAt: 0, tx: t }
}
const inst = (o: Partial<Installment> = {}): Installment => ({
  id: 'tv', title: 'Televizyon', total: 1_200_000, count: 12, date: '2026-12-12', startMonth: '2026-12',
  categoryId: 'c-ev', accountId: 'kart', person: 'shared', createdAt: 0, ...o,
})

describe('etiketler', () => {
  it('açıklamadaki #etiketleri Türkçe küçük harfle toplar', () => {
    expect(tagsOf('Otel #Balayı #İzmir #balayı')).toEqual(['balayı', 'izmir'])
    expect(stripTags('Otel #balayı gecesi')).toBe('Otel gecesi')
    expect(fold('  ŞOK  Market ')).toBe('sok market')
  })

  it('etikette gider, gelir ve taksitli alışverişin toplamı', () => {
    const g = tagGroups(
      [tx({ note: 'Otel #balayı', amount: 500_000, date: '2026-11-02' }), tx({ note: 'Takı #balayı', type: 'income', amount: 200_000 })],
      [inst({ title: 'Valiz #Balayı', total: 300_000 })],
    )
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ tag: 'balayı', expense: 800_000, income: 200_000 })
    expect(g[0].items.map((i) => i.date)).toEqual(['2026-12-12', '2026-12-01', '2026-11-02'])
  })
})

describe('garanti', () => {
  it('yıl ekler, kalan süreyi ve durumu yazar', () => {
    expect(addYears('2026-12-14', 2)).toBe('2028-12-14')
    expect(addYears('2028-02-29', 1)).toBe('2029-02-28')
    expect(warrantyLeftText('2028-12-14', '2026-12-14')).toBe('2 yıl kaldı')
    expect(warrantyLeftText('2028-04-14', '2026-12-14')).toBe('1 yıl 4 ay kaldı')
    expect(warrantyLeftText('2027-01-13', '2026-12-14')).toBe('30 gün kaldı')
    expect(warrantyLevel({ until: '2027-01-13' }, '2026-12-14')).toBe('soon')
    expect(warrantyLevel({ until: '2026-12-13' }, '2026-12-14')).toBe('ended')
  })
})

describe('hesaplaşma', () => {
  const accMap = new Map<string, Account>([
    ['benim', { id: 'benim', name: 'Benim kart', kind: 'credit', order: 1, owner: 'me' }],
    ['esim', { id: 'esim', name: 'Eşimin kart', kind: 'credit', order: 2, owner: 'spouse' }],
    ['ortak', { id: 'ortak', name: 'Ortak hesap', kind: 'debit', order: 3 }],
  ])

  it('ortak gider payı ve ötekinin kişisel harcaması borç olur', () => {
    const s = settle(
      [
        entry({ accountId: 'benim', amount: 600_000 }),
        entry({ accountId: 'esim', amount: 200_000 }),
        entry({ accountId: 'ortak', amount: 900_000 }),
        entry({ accountId: 'benim', amount: 50_000, person: 'spouse' }),
        entry({ accountId: 'esim', amount: 30_000, person: 'spouse' }),
      ],
      accMap,
      0.5,
    )
    expect(s.paid).toEqual({ me: 600_000, spouse: 200_000, joint: 900_000 })
    expect(s.cross).toEqual({ me: 50_000, spouse: 0 })
    // eşim: 600/2 − 200/2 + 50 = 250 bin borçlu
    expect(s.balance).toBe(250_000)
  })

  it('gelire göre pay', () => {
    expect(incomeShare([entry({ type: 'income', person: 'me', amount: 3 }), entry({ type: 'income', person: 'spouse', amount: 1 })])).toBe(0.75)
    expect(incomeShare([])).toBe(0.5)
  })
})

describe('ay sonu tahmini', () => {
  it('geçmiş ayların günlük değişken harcamasıyla kalan günleri tahmin eder', () => {
    const past = [
      entry({ date: '2026-10-01', amount: 920_000 }),
      entry({ date: '2026-11-15', amount: 300_000 }),
      entry({ date: '2026-11-01', amount: 1_000_000, recurringId: 'kira' }),
    ]
    const rate = dailyRate(past, [], '2026-12-14')!
    expect(rate.basis).toBe('history')
    expect(Math.round(rate.daily)).toBe(20_000) // 1.220.000 / 61 gün
    expect(monthEnd(1_000_000, -300_000, rate, '2026-12-14')).toMatchObject({ daysLeft: 17, variable: 340_000, end: 360_000 })
  })

  it('geçmiş yoksa bu ayın en az bir haftalık gidişatı kullanılır', () => {
    expect(dailyRate([], [entry({ date: '2026-12-10' })], '2026-12-14')).toBeUndefined()
    expect(dailyRate([], [entry({ date: '2026-12-01', amount: 140_000 })], '2026-12-14')).toEqual({ daily: 10_000, basis: 'thisMonth' })
  })

  it('gelecek aylar: düzenli gelir-gider, taksitler ve son taksit', () => {
    const rec = (o: Partial<Recurring>): Recurring => ({ id: 'r', title: 'Kira', type: 'expense', amount: 1_500_000, day: 1, categoryId: 'c-kira', accountId: 'a', person: 'shared', active: true, createdAt: 0, ...o })
    const f = futureMonths(
      [rec({}), rec({ id: 'm', type: 'income', amount: 6_000_000 }), rec({ id: 'k', amount: 1_200_000, every: 12, anchor: '2027-03' })],
      [inst({ total: 300_000, count: 3, startMonth: '2026-12' })],
      1_000_000,
      '2026-12',
      3,
    )
    expect(f.map((m) => m.net)).toEqual([3_400_000, 3_400_000, 2_300_000])
    expect(f[1].lastInstallments).toEqual(['Televizyon'])
    expect(f[2].installment).toBe(0)
  })
})

describe('fatura karşılaştırma', () => {
  it('faturaları adına göre ay ay toplar', () => {
    const months = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']
    const bills = billGroups(
      [
        entry({ categoryId: 'c-fatura', note: 'Elektrik', amount: 70_000, date: '2025-11-10' }),
        entry({ categoryId: 'c-fatura', note: 'elektrik #ev', amount: 62_000, date: '2026-10-10' }),
        entry({ categoryId: 'c-fatura', note: 'ELEKTRİK', amount: 85_000, date: '2026-11-10' }),
        entry({ categoryId: 'c-fatura', recurringId: 'r1', note: 'x', amount: 40_000, date: '2026-11-03' }),
        entry({ categoryId: 'c-market', note: 'Elektrik', amount: 1, date: '2026-11-03' }),
      ],
      months,
      new Set(['c-fatura']),
      new Map([['r1', 'İnternet']]),
      new Map(),
    )
    expect(bills.map((b) => b.name)).toEqual(['Elektrik', 'İnternet'])
    const el = bills[0]
    expect([el.byMonth[12], el.byMonth[11], el.byMonth[0]]).toEqual([85_000, 62_000, 70_000])
    expect(change(85_000, 62_000)).toBe(37)
    expect(change(1, 0)).toBeUndefined()
  })
})

describe('kategori önerisi', () => {
  const cats = DEFAULT_CATEGORIES as Category[]
  it('önceki kayıt, bilinen adlar, kategori adı, yoksa Diğer', () => {
    const learned = learnCategories([{ note: 'Kahveci Ahmet', categoryId: 'c-eglence', date: '2026-01-01' }])
    expect(suggestCategory('KAHVECİ AHMET', 'expense', cats, learned)).toBe('c-eglence')
    expect(suggestCategory('MİGROS SANAL MARKET İSTANBUL', 'expense', cats, learned)).toBe('c-market')
    expect(suggestCategory('SHELL PETROL A.Ş.', 'expense', cats, learned)).toBe('c-ulasim')
    expect(suggestCategory('ECZANE NURAY', 'expense', cats, learned)).toBe('c-saglik')
    expect(suggestCategory('ARALIK MAAŞ ÖDEMESİ', 'income', cats, learned)).toBe('i-maas')
    expect(suggestCategory('XYZ LTD', 'expense', cats, learned)).toBe('c-diger')
  })
})
