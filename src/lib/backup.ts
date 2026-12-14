import { db } from '../db'
import type { Account, Category, Debt, Goal, Installment, Recurring, Setting, Template, Transaction, Warranty } from '../types'
import { currentMonth, dateInMonth } from './dates'
import { instDay, occurrences } from './installments'

export interface BackupFile {
  app: 'kumbara'
  version: 1
  exportedAt: string
  data: {
    transactions: Transaction[]
    installments: Installment[]
    recurring: Recurring[]
    categories: Category[]
    accounts: Account[]
    settings: Setting[]
    /** 0.2 ile geldi; eski yedeklerde yok. */
    templates?: Template[]
    /** 0.4 ile geldi; eski yedeklerde yok. */
    debts?: Debt[]
    /** 0.5 ile geldi; eski yedeklerde yok. Fiş fotoğrafları yedeğe girmez. */
    goals?: Goal[]
    /** 0.6 ile geldi; eski yedeklerde yok. */
    warranties?: Warranty[]
  }
}

export async function makeBackup(): Promise<BackupFile> {
  return {
    app: 'kumbara',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      transactions: await db.transactions.toArray(),
      installments: await db.installments.toArray(),
      recurring: await db.recurring.toArray(),
      categories: await db.categories.toArray(),
      accounts: await db.accounts.toArray(),
      settings: await db.settings.toArray(),
      templates: await db.templates.toArray(),
      debts: await db.debts.toArray(),
      goals: await db.goals.toArray(),
      warranties: await db.warranties.toArray(),
    },
  }
}

export function parseBackup(text: string): BackupFile {
  let obj: unknown
  try {
    obj = JSON.parse(text)
  } catch {
    throw new Error('Dosya okunamadı: bu bir Kumbara yedeği değil.')
  }
  const b = obj as Partial<BackupFile> | null
  const d = b?.data
  const ok =
    b?.app === 'kumbara' &&
    !!d &&
    [d.transactions, d.installments, d.recurring, d.categories, d.accounts, d.settings].every(Array.isArray)
  if (!ok) throw new Error('Bu dosya bir Kumbara yedeği değil.')
  if (b.version !== 1) throw new Error('Bu yedek uygulamanın daha yeni bir sürümüyle alınmış.')
  return b as BackupFile
}

export async function restoreBackup(b: BackupFile): Promise<void> {
  // Fotoğraflar yedekte olmadığı için silinmez; aynı kayıtlar geri gelince yine görünür.
  const tables = db.tables.filter((t) => t.name !== 'photos')
  await db.transaction('rw', tables, async () => {
    for (const t of tables) await t.clear()
    await db.transactions.bulkAdd(b.data.transactions)
    await db.installments.bulkAdd(b.data.installments)
    await db.recurring.bulkAdd(b.data.recurring)
    await db.categories.bulkAdd(b.data.categories)
    await db.accounts.bulkAdd(b.data.accounts)
    await db.settings.bulkAdd(b.data.settings)
    await db.templates.bulkAdd(Array.isArray(b.data.templates) ? b.data.templates : [])
    await db.debts.bulkAdd(Array.isArray(b.data.debts) ? b.data.debts : [])
    await db.goals.bulkAdd(Array.isArray(b.data.goals) ? b.data.goals : [])
    await db.warranties.bulkAdd(Array.isArray(b.data.warranties) ? b.data.warranties : [])
  })
}

/** Excel'in Türkçe ayarlarıyla doğrudan açılan CSV (noktalı virgül, virgüllü ondalık). */
export async function makeCsv(names: Record<string, string>): Promise<string> {
  const [txs, insts, cats, accs] = [
    await db.transactions.toArray(),
    await db.installments.toArray(),
    await db.categories.toArray(),
    await db.accounts.toArray(),
  ]
  const cat = new Map(cats.map((c) => [c.id, c.name]))
  const acc = new Map(accs.map((a) => [a.id, a.name]))
  const cur = currentMonth()
  type Row = { date: string; type: string; cat: string; desc: string; amount: number; acc: string; person: string }
  const rows: Row[] = txs.map((t) => ({
    date: t.date,
    type: t.type === 'income' ? 'Gelir' : 'Gider',
    cat: cat.get(t.categoryId) ?? '',
    desc: t.note,
    amount: t.type === 'income' ? t.amount : -t.amount,
    acc: acc.get(t.accountId) ?? '',
    person: names[t.person] ?? '',
  }))
  for (const i of insts) {
    for (const o of occurrences(i)) {
      if (o.month > cur) continue
      rows.push({
        date: dateInMonth(o.month, instDay(i)),
        type: 'Gider (taksit)',
        cat: cat.get(i.categoryId) ?? '',
        desc: o.closing ? `${i.title} (erken kapama)` : `${i.title} (taksit ${o.index}/${i.count})`,
        amount: -o.amount,
        acc: acc.get(i.accountId) ?? '',
        person: names[i.person] ?? '',
      })
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date))
  const esc = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const trDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
  const num = (k: number) => (k / 100).toFixed(2).replace('.', ',')
  const lines = [
    'Tarih;Tür;Kategori;Açıklama;Tutar;Hesap;Kişi',
    ...rows.map((r) => [trDate(r.date), r.type, r.cat, r.desc, num(r.amount), r.acc, r.person].map(esc).join(';')),
  ]
  return '﻿' + lines.join('\r\n')
}

/** Telefonda paylaşım menüsünü açar (Drive, WhatsApp…); bilgisayarda dosyayı indirir. */
export async function shareOrDownload(blob: Blob, filename: string): Promise<boolean> {
  const file = new File([blob], filename, { type: blob.type })
  const touch = window.matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename })
      return true
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false
    }
  }
  downloadBlob(blob, filename)
  return true
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
