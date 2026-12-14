import type { Installment } from '../types'
import { dateInMonth } from './dates'
import { instDay, occurrences } from './installments'
import { sum } from './util'

/**
 * Kartın taksitlerinden `after` gününden sonra düşecek olanların toplamı.
 * Taksitli alışverişin tamamı limitten hemen düşer, taksit ödendikçe açılır.
 */
export function futureInstallments(insts: Installment[], after: string): number {
  return sum(insts.flatMap((i) => occurrences(i).filter((o) => dateInMonth(o.month, instDay(i)) > after).map((o) => o.amount)))
}

export interface LimitUse {
  limit: number
  used: number
  /** Eksiyse limit aşılmış demektir */
  available: number
  /** 0–1 arası doluluk (aşıldıysa 1'den büyük) */
  ratio: number
  level: 'ok' | 'high' | 'over'
}

/** Kullanılan = açık dönem + kesilmiş ama ödenmemiş ekstre + sonraki dönemlere düşecek taksitler. */
export function limitUse(limit: number, parts: { open: number; closedUnpaid: number; future: number }): LimitUse {
  const used = Math.max(0, parts.open + parts.closedUnpaid + parts.future)
  const ratio = limit > 0 ? used / limit : 0
  return { limit, used, available: limit - used, ratio, level: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'high' : 'ok' }
}
