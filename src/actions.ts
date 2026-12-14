import { createContext, useContext } from 'react'
import type { Installment, Recurring, Transaction, TxType } from './types'

export type AddInit =
  | { kind: 'new'; type?: TxType; installment?: boolean }
  | { kind: 'tx'; tx: Transaction }
  | { kind: 'inst'; inst: Installment }
  | { kind: 'recurring'; rec: Recurring; month: string }

export type Tab = 'summary' | 'tx' | 'inst' | 'more'
export type MoreView =
  | 'reports'
  | 'forecast'
  | 'goals'
  | 'debts'
  | 'settle'
  | 'tags'
  | 'warranties'
  | 'import'
  | 'lock'
  | 'sync'
  | 'recurring'
  | 'categories'
  | 'accounts'
  | 'templates'
  | 'calendar'
  | 'people'
  | 'backup'
  | 'install'

export interface Actions {
  openAdd: (init: AddInit) => void
  openInstallment: (id: string) => void
  openStatement: (accountId: string) => void
  toast: (message: string) => void
  goTab: (tab: Tab, view?: MoreView) => void
}

export const ActionsContext = createContext<Actions | null>(null)

export function useActions(): Actions {
  const a = useContext(ActionsContext)
  if (!a) throw new Error('ActionsContext bulunamadı')
  return a
}
