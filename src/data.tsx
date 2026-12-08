import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { Account, Category, Person } from './types'

export interface AppData {
  categories: Category[]
  accounts: Account[]
  catMap: Map<string, Category>
  accMap: Map<string, Account>
  settings: Record<string, unknown>
  names: Record<Person, string>
}

const DataContext = createContext<AppData | null>(null)

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export function DataProvider({ children }: { children: ReactNode }) {
  const categories = useLiveQuery(() => db.categories.toArray())
  const accounts = useLiveQuery(() => db.accounts.toArray())
  const settingRows = useLiveQuery(() => db.settings.toArray())

  const value = useMemo<AppData | null>(() => {
    if (!categories || !accounts || !settingRows) return null
    const settings = Object.fromEntries(settingRows.map((s) => [s.key, s.value]))
    const cats = [...categories].sort((a, b) => a.order - b.order)
    const accs = [...accounts].sort((a, b) => a.order - b.order)
    return {
      categories: cats,
      accounts: accs,
      catMap: new Map(cats.map((c) => [c.id, c])),
      accMap: new Map(accs.map((a) => [a.id, a])),
      settings,
      names: { me: text(settings.nameMe) || 'Ben', spouse: text(settings.nameSpouse) || 'Eşim', shared: 'Ortak' },
    }
  }, [categories, accounts, settingRows])

  if (!value) return null
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData(): AppData {
  const v = useContext(DataContext)
  if (!v) throw new Error('DataProvider bulunamadı')
  return v
}
