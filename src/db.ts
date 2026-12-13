import Dexie, { type EntityTable } from 'dexie'
import type { Account, Category, Debt, Installment, Recurring, Setting, Template, Transaction } from './types'
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES } from './defaults'
import { todayStr } from './lib/dates'

/** Eşitlemede bekleyen bir değişiklik: hangi kaydın değiştiği ve ne zaman. */
export interface SyncQueueItem {
  /** `${tablo}|${id}` */
  k: string
  t: string
  id: string
  at: number
}

class KumbaraDB extends Dexie {
  transactions!: EntityTable<Transaction, 'id'>
  installments!: EntityTable<Installment, 'id'>
  recurring!: EntityTable<Recurring, 'id'>
  categories!: EntityTable<Category, 'id'>
  accounts!: EntityTable<Account, 'id'>
  settings!: EntityTable<Setting, 'key'>
  templates!: EntityTable<Template, 'id'>
  debts!: EntityTable<Debt, 'id'>
  syncq!: EntityTable<SyncQueueItem, 'k'>

  constructor() {
    super('kumbara')
    this.version(1).stores({
      transactions: 'id, date, recurringMonth',
      installments: 'id',
      recurring: 'id',
      categories: 'id',
      accounts: 'id',
      settings: 'key',
    })
    this.version(2).stores({
      templates: 'id',
    })
    // 0.3: mevcut düzenli ödemeler bundan sonra gününde kendiliğinden kaydedilir; geçmiş aylar doldurulmaz.
    this.version(3)
      .stores({ recurring: 'id' })
      .upgrade((tx) =>
        tx
          .table('recurring')
          .toCollection()
          .modify((r: Recurring) => {
            if (r.active) r.autoFrom = todayStr()
          }),
      )
    // 0.4: borç-alacak defteri ve eşitleme kuyruğu (sunucuya gönderilecek değişikliklerin anahtarları)
    this.version(4).stores({
      debts: 'id',
      syncq: 'k',
    })
    this.on('populate', (tx) => {
      tx.table('categories').bulkAdd(DEFAULT_CATEGORIES)
      tx.table('accounts').bulkAdd(DEFAULT_ACCOUNTS)
    })
  }
}

export const db = new KumbaraDB()

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value })
}
