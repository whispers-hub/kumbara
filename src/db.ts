import Dexie, { type EntityTable } from 'dexie'
import type { Account, Category, Installment, Recurring, Setting, Template, Transaction } from './types'
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES } from './defaults'

class KumbaraDB extends Dexie {
  transactions!: EntityTable<Transaction, 'id'>
  installments!: EntityTable<Installment, 'id'>
  recurring!: EntityTable<Recurring, 'id'>
  categories!: EntityTable<Category, 'id'>
  accounts!: EntityTable<Account, 'id'>
  settings!: EntityTable<Setting, 'key'>
  templates!: EntityTable<Template, 'id'>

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
