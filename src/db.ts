import Dexie, { type EntityTable } from 'dexie'
import type { Account, Category, Debt, Goal, Installment, Recurring, Setting, Template, Transaction, Warranty } from './types'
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

/** Fiş/fatura fotoğrafı. Yalnızca bu telefonda durur; eşitleme açıksa sunucuya ayrıca yüklenir. */
export interface PhotoRecord {
  id: string
  data: ArrayBuffer
  type: string
  w: number
  h: number
  /** 0: sunucuya gönderilecek, 1: sunucuda var */
  up: number
  createdAt: number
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
  goals!: EntityTable<Goal, 'id'>
  photos!: EntityTable<PhotoRecord, 'id'>
  warranties!: EntityTable<Warranty, 'id'>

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
    // 0.5: birikim hedefleri ve fiş fotoğrafları
    this.version(5).stores({
      goals: 'id',
      photos: 'id, up, createdAt',
    })
    // 0.6: garanti takibi
    this.version(6).stores({
      warranties: 'id',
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
