export type TxType = 'expense' | 'income'
export type Person = 'me' | 'spouse' | 'shared'
export type AccountKind = 'cash' | 'debit' | 'credit'

/** Tutarların hepsi kuruş cinsinden tam sayıdır. */
export interface Category {
  id: string
  name: string
  type: TxType
  icon: string
  color: string
  order: number
  budget?: number
  hidden?: boolean
}

export interface Account {
  id: string
  name: string
  kind: AccountKind
  order: number
  cutoffDay?: number
  dueDay?: number
  hidden?: boolean
}

export interface Transaction {
  id: string
  type: TxType
  amount: number
  categoryId: string
  accountId: string
  person: Person
  /** YYYY-MM-DD */
  date: string
  note: string
  createdAt: number
  recurringId?: string
  /** YYYY-MM: bu kaydın karşıladığı düzenli ödeme ayı */
  recurringMonth?: string
}

/** Taksitler tek bir plan olarak saklanır; aylık tutarlar tarihten hesaplanır. */
export interface Installment {
  id: string
  title: string
  total: number
  count: number
  /** Alış tarihi, YYYY-MM-DD */
  date: string
  /** İlk taksidin ayı, YYYY-MM */
  startMonth: string
  categoryId: string
  accountId: string
  person: Person
  /** Erken kapatıldıysa kalan tutarın tek seferde düştüğü ay */
  closedMonth?: string
  createdAt: number
}

export interface Recurring {
  id: string
  title: string
  type: TxType
  amount: number
  day: number
  categoryId: string
  accountId: string
  person: Person
  active: boolean
  createdAt: number
  /** Otomatik kayıt açıksa: bu tarihten (dahil) sonra günü gelen aylar kendiliğinden kaydedilir. YYYY-MM-DD */
  autoFrom?: string
  /** Otomatik kaydın en son işlediği ay, YYYY-MM */
  lastAuto?: string
}

/** Hızlı kayıt şablonu: "Ekmek 15 ₺" gibi sık girilenler. amount 0 ise tutar boş gelir. */
export interface Template {
  id: string
  type: TxType
  title: string
  amount: number
  categoryId: string
  accountId?: string
  person?: Person
  createdAt: number
}

export interface Setting {
  key: string
  value: unknown
}
