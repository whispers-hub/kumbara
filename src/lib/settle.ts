import type { Account } from '../types'
import type { Entry } from './month'

export type SplitMode = 'equal' | 'income'

export interface Settlement {
  /** "Ortak" işaretli giderlerin toplamı */
  sharedTotal: number
  /** Ortak giderlerin kimin hesabından çıktığı; `joint` ortak (sahipsiz) hesaplar */
  paid: { me: number; spouse: number; joint: number }
  /** Birinin hesabından ötekinin kişisel harcaması: `me` benim ödediğim eşimin harcaması */
  cross: { me: number; spouse: number }
  /** Artı: eşim bana borçlu, eksi: ben eşime borçluyum */
  balance: number
}

/**
 * Ay içindeki giderlerden kimin kime ne kadar borçlu olduğu. Ödeyen, hesabın sahibidir (Account.owner).
 * Ortak giderin `myShare` kadarı benim, kalanı eşimin payı; birinin hesabından ötekinin kişisel harcaması
 * tümüyle ötekinin borcu olur. Sahibi olmayan (ortak) hesaplardan çıkanlar hesaba girmez.
 */
export function settle(entries: Entry[], accMap: Map<string, Account>, myShare: number): Settlement {
  const s: Settlement = { sharedTotal: 0, paid: { me: 0, spouse: 0, joint: 0 }, cross: { me: 0, spouse: 0 }, balance: 0 }
  for (const e of entries) {
    if (e.type !== 'expense') continue
    const owner = accMap.get(e.accountId)?.owner
    if (e.person === 'shared') {
      s.sharedTotal += e.amount
      s.paid[owner ?? 'joint'] += e.amount
      if (owner === 'me') s.balance += e.amount * (1 - myShare)
      if (owner === 'spouse') s.balance -= e.amount * myShare
    } else if (owner && owner !== e.person) {
      s.cross[owner] += e.amount
      s.balance += owner === 'me' ? e.amount : -e.amount
    }
  }
  s.balance = Math.round(s.balance)
  return s
}

/** Gelire göre bölüşümde benim payım: ayın gelirlerinden benimkinin oranı; ikimizin de geliri yoksa yarı yarıya. */
export function incomeShare(entries: Entry[]): number {
  let me = 0
  let spouse = 0
  for (const e of entries) {
    if (e.type !== 'income') continue
    if (e.person === 'me') me += e.amount
    if (e.person === 'spouse') spouse += e.amount
  }
  return me + spouse > 0 ? me / (me + spouse) : 0.5
}

export function settleKey(month: string): string {
  return `settle:${month}`
}
