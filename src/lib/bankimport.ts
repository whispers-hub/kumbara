import type { Transaction, TxType } from '../types'
import { addDays, daysBetween } from './dates'
import { parseAmount } from './money'
import { fold } from './text'

/** Tablodaki hücre: metin ya da (xlsx'ten gelen) sayı. */
export type Cell = string | number

/** UTF-8 değilse Türkçe Windows kodlaması (bankaların eski CSV'leri) dener. */
export function decodeText(buf: ArrayBuffer): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    text = new TextDecoder('windows-1254').decode(buf)
  }
  return text.replace(/^﻿/, '')
}

/** CSV: ayraç (; , sekme) kendiliğinden bulunur, tırnaklı alanlar desteklenir. */
export function parseCsv(text: string): string[][] {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n')
  const count = (d: string) => sample.split(d).length - 1
  const delim = [';', '\t', ','].reduce((best, d) => (count(d) > count(best) ? d : best), ';')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === delim) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''))
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "14.12.2026", "14/12/26", "2026-12-14", "14.12.2026 10:32", Excel gün sayısı → "2026-12-14" */
export function parseDateCell(v: Cell): string | undefined {
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
    const n = Math.floor(Number(v))
    if (n < 30000 || n > 80000) return undefined
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86_400_000)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)
  let y: number, mo: number, d: number
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  else {
    m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})(\D|$)/)
    if (!m) return undefined
    ;[d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (y < 100) y += 2000
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return undefined
  return `${y}-${pad(mo)}-${pad(d)}`
}

/** İşaretli tutar (kuruş): "-1.250,50", "1.250,50 TL", "(250,00)", "250,00-", "+3.000", -1250.5 */
export function parseSignedAmount(v: Cell): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : undefined
  let s = v.replace(/\s|₺|tl|try/gi, '')
  if (!s) return undefined
  let neg = false
  if (/^\(.*\)$/.test(s)) {
    neg = true
    s = s.slice(1, -1)
  }
  if (s.startsWith('-') || s.startsWith('−')) {
    neg = true
    s = s.slice(1)
  } else if (s.endsWith('-')) {
    neg = true
    s = s.slice(0, -1)
  } else if (s.startsWith('+')) s = s.slice(1)
  const k = parseAmount(s)
  if (!Number.isFinite(k) || !/\d/.test(s)) return undefined
  return neg ? -k : k
}

export interface ColumnMap {
  /** Başlık satırının sırası; veriler bir alttan başlar */
  header: number
  date: number
  desc: number
  /** Tek tutar sütunu (işaretli) */
  amount: number
  /** Ayrı borç/alacak sütunları varsa (amount −1 olur) */
  debit: number
  credit: number
}

const has = (h: string, ...words: string[]) => words.some((w) => h.includes(w))

/** Başlık satırını ve sütunları adlarından bulur ("Tarih", "Açıklama", "Tutar" ya da "Borç"/"Alacak"). */
export function detectColumns(rows: Cell[][]): ColumnMap | undefined {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const heads = rows[r].map((c) => fold(String(c)))
    const date = heads.findIndex((h) => has(h, 'tarih', 'date'))
    if (date < 0) continue
    const free = (h: string, i: number) => i !== date && !has(h, 'tarih', 'tutar', 'bakiye', 'no')
    let desc = heads.findIndex((h, i) => free(h, i) && has(h, 'aciklama', 'detay', 'description', 'isyeri', 'magaza'))
    if (desc < 0) desc = heads.findIndex((h, i) => free(h, i) && has(h, 'islem'))
    let amount = heads.findIndex((h) => has(h, 'tutar', 'miktar', 'amount'))
    const debit = heads.findIndex((h) => has(h, 'borc', 'cikis'))
    const credit = heads.findIndex((h) => has(h, 'alacak', 'giris'))
    if (amount < 0 && (debit < 0 || credit < 0)) continue
    if (debit >= 0 && credit >= 0 && amount >= 0 && has(heads[amount], 'bakiye')) amount = -1
    if (desc < 0) desc = heads.findIndex((h, i) => free(h, i) && i !== amount && i !== debit && i !== credit)
    return { header: r, date, desc, amount, debit: amount >= 0 ? -1 : debit, credit: amount >= 0 ? -1 : credit }
  }
  return undefined
}

/** minus: eksi tutarlar gider (banka hesabı dökümü); plus: artı tutarlar gider (kredi kartı ekstresi). */
export type SignMode = 'minus' | 'plus'

export interface ImportRow {
  /** Tablodaki satır sırası */
  row: number
  date: string
  desc: string
  amount: number
  type: TxType
}

/** Tarihi ve tutarı okunabilen satırlar; sıfır tutarlılar ve ara toplamlar atlanır. */
export function buildRows(rows: Cell[][], map: ColumnMap, sign: SignMode): ImportRow[] {
  const out: ImportRow[] = []
  for (let r = map.header + 1; r < rows.length; r++) {
    const cells = rows[r]
    const date = parseDateCell(cells[map.date] ?? '')
    if (!date) continue
    let signed: number | undefined
    if (map.amount >= 0) {
      const v = parseSignedAmount(cells[map.amount] ?? '')
      if (v !== undefined) signed = sign === 'minus' ? v : -v
    } else {
      const debit = parseSignedAmount(cells[map.debit] ?? '') ?? 0
      const credit = parseSignedAmount(cells[map.credit] ?? '') ?? 0
      signed = Math.abs(credit) - Math.abs(debit)
    }
    if (!signed) continue
    const desc = String(cells[map.desc] ?? '').replace(/\s+/g, ' ').trim()
    out.push({ row: r, date, desc, amount: Math.abs(signed), type: signed < 0 ? 'expense' : 'income' })
  }
  return out
}

/**
 * Zaten girilmiş olabilecek satırlar: aynı hesapta, aynı tür ve tutarda, iki gün içinde bir kayıt.
 * Her kayıt en fazla bir satırla eşleşir.
 */
export function findDuplicates(rows: ImportRow[], existing: Pick<Transaction, 'id' | 'accountId' | 'amount' | 'type' | 'date'>[], accountId: string): Set<number> {
  const pool = existing.filter((t) => t.accountId === accountId)
  const used = new Set<string>()
  const dup = new Set<number>()
  for (const r of rows) {
    const lo = addDays(r.date, -2)
    const hi = addDays(r.date, 2)
    const match = pool
      .filter((t) => !used.has(t.id) && t.amount === r.amount && t.type === r.type && t.date >= lo && t.date <= hi)
      .sort((a, b) => Math.abs(daysBetween(r.date, a.date)) - Math.abs(daysBetween(r.date, b.date)))[0]
    if (match) {
      used.add(match.id)
      dup.add(r.row)
    }
  }
  return dup
}

const TRANSFER = ['kredi karti odeme', 'kart odemesi', 'kart borcu', 'kk odeme', 'kk borc', 'virman', 'hesaplar arasi', 'kendi hesab', 'otomatik odeme talimati kart']

/** Kart borcu ödemesi ya da kendi hesapları arasında aktarım: harcama değildir, iki kez sayılmasın diye seçilmeden gelir. */
export function isTransfer(desc: string): boolean {
  const f = fold(desc)
  return TRANSFER.some((w) => f.includes(w))
}
