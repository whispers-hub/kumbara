import type { Goal } from '../types'
import { monthDiff } from './dates'
import { sum } from './util'

export function savedOf(g: Pick<Goal, 'moves'>): number {
  return Math.max(0, sum(g.moves.map((m) => m.amount)))
}

export interface GoalPlan {
  saved: number
  left: number
  ratio: number
  done: boolean
  /** Hedef tarihi geçti ama tamamlanmadı */
  late: boolean
  /** Bu ay eklenen (çekilenler düşülmüş) */
  thisMonth: number
  /** Hedef tarihe kadar kalan ay, bu ay dahil */
  monthsLeft?: number
  /** Tarihe yetişmek için ayda ayrılması gereken; tam liraya yukarı yuvarlanır */
  perMonth?: number
  /** Tarih yoksa: bugüne kadarki hızla kaç ayda biter */
  etaMonths?: number
}

export function goalPlan(g: Goal, today: string): GoalPlan {
  const saved = savedOf(g)
  const left = Math.max(0, g.target - saved)
  const cur = today.slice(0, 7)
  const plan: GoalPlan = {
    saved,
    left,
    ratio: g.target > 0 ? saved / g.target : 0,
    done: left === 0,
    late: false,
    thisMonth: sum(g.moves.filter((m) => m.date.slice(0, 7) === cur).map((m) => m.amount)),
  }
  if (plan.done) return plan
  if (g.due) {
    if (g.due < today) return { ...plan, late: true }
    const monthsLeft = monthDiff(cur, g.due.slice(0, 7)) + 1
    return { ...plan, monthsLeft, perMonth: Math.ceil(left / monthsLeft / 100) * 100 }
  }
  const first = g.moves
    .filter((m) => m.amount > 0)
    .map((m) => m.date)
    .sort()[0]
  if (!saved || !first) return plan
  const perMonthSoFar = saved / (monthDiff(first.slice(0, 7), cur) + 1)
  return { ...plan, etaMonths: Math.ceil(left / perMonthSoFar) }
}

/** Sürenler önce (tarihi yakın olan üstte), tamamlananlar sonda. */
export function sortGoals(list: Goal[], today: string): Goal[] {
  const rank = (g: Goal) => (goalPlan(g, today).done ? 1 : 0)
  return [...list].sort((a, b) => rank(a) - rank(b) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.createdAt - b.createdAt)
}
