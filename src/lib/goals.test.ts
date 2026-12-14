import { describe, expect, it } from 'vitest'
import type { Goal } from '../types'
import { goalPlan, savedOf, sortGoals } from './goals'

const goal = (o: Partial<Goal> = {}): Goal => ({ id: 'g', title: 'Tatil', target: 3_000_000, moves: [], createdAt: 0, ...o })
const mv = (amount: number, date: string) => ({ id: `${date}${amount}`, amount, date })

describe('birikim hedefi', () => {
  it('eklenen ve çekilen paralarla birikimi hesaplar', () => {
    expect(savedOf(goal({ moves: [mv(1_000_000, '2026-10-01'), mv(-200_000, '2026-11-01')] }))).toBe(800_000)
    expect(savedOf(goal({ moves: [mv(-5_000, '2026-10-01')] }))).toBe(0)
  })

  it('tarihe yetişmek için ayda ne kadar ayrılacağını söyler (bu ay dahil, tam liraya yuvarlı)', () => {
    const p = goalPlan(goal({ due: '2027-06-30', moves: [mv(1_000_000, '2026-12-01')] }), '2026-12-14')
    expect(p).toMatchObject({ saved: 1_000_000, left: 2_000_000, monthsLeft: 7, thisMonth: 1_000_000, late: false })
    // 20.000 ₺ / 7 ay = 2.857,14 ₺ → 2.858 ₺
    expect(p.perMonth).toBe(285_800)
    expect(goalPlan(goal({ due: '2026-12-01' }), '2026-12-14')).toMatchObject({ late: true, left: 3_000_000 })
  })

  it('tarih yoksa bugüne kadarki hızla kaç ayda biteceğini tahmin eder', () => {
    // Ekim–Aralık 3 ayda 9.000 ₺ → ayda 3.000 ₺; kalan 21.000 ₺ → 7 ay
    const p = goalPlan(goal({ moves: [mv(500_000, '2026-10-05'), mv(400_000, '2026-12-01')] }), '2026-12-14')
    expect(p.etaMonths).toBe(7)
    expect(goalPlan(goal({ moves: [mv(3_000_000, '2026-10-05')] }), '2026-12-14')).toMatchObject({ done: true, ratio: 1 })
  })

  it('tamamlananlar sona, tarihi yakın olanlar üste dizilir', () => {
    const list = [
      goal({ id: 'tamam', moves: [mv(3_000_000, '2026-01-01')] }),
      goal({ id: 'tarihsiz' }),
      goal({ id: 'yakin', due: '2027-01-01' }),
    ]
    expect(sortGoals(list, '2026-12-14').map((g) => g.id)).toEqual(['yakin', 'tarihsiz', 'tamam'])
  })
})
