import type { Debt } from '../types'

export function paidOf(d: Debt): number {
  return d.payments.reduce((a, p) => a + p.amount, 0)
}

export function remainingOf(d: Debt): number {
  return Math.max(0, d.amount - paidOf(d))
}

export function isClosed(d: Debt): boolean {
  return remainingOf(d) === 0
}

/** Açık borç-alacakların toplamı: alacağım (ben verdim) ve borcum (ben aldım). */
export function debtTotals(debts: Debt[]): { lent: number; borrowed: number } {
  let lent = 0
  let borrowed = 0
  for (const d of debts) {
    const r = remainingOf(d)
    if (d.kind === 'lent') lent += r
    else borrowed += r
  }
  return { lent, borrowed }
}

/** Söz verilen tarihi geçmiş, kapanmamış kayıt mı? */
export function isOverdue(d: Debt, today: string): boolean {
  return !!d.due && d.due < today && !isClosed(d)
}

/** Açıklar önce (vadesi yakın olan önce), kapananlar sonra (yeni kapanan önce). */
export function sortDebts(debts: Debt[]): Debt[] {
  const key = (d: Debt) => d.due ?? '9999'
  return [...debts].sort((a, b) => {
    const ca = isClosed(a)
    const cb = isClosed(b)
    if (ca !== cb) return ca ? 1 : -1
    if (!ca) return key(a).localeCompare(key(b)) || b.createdAt - a.createdAt
    return b.createdAt - a.createdAt
  })
}
