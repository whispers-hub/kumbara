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
  /** Kredi kartı limiti (kuruş); kullanılabilir limit ve doluluk buna göre hesaplanır */
  limit?: number
  /** Hesap kimin: hesaplaşmada ortak giderin kimden çıktığı buna göre bulunur. Yoksa ortak hesap. */
  owner?: 'me' | 'spouse'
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
  /** Fiş/fatura fotoğrafının kimliği (fotoğrafın kendisi `photos` tablosunda) */
  photo?: string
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
  /** “Ödendi” diye işaretlenen aylar (YYYY-MM); geçmiş aylar zaten ödenmiş sayılır */
  paidMonths?: string[]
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
  /** Kaç ayda bir: yok ya da 1 = her ay, 12 = yılda bir (kasko, MTV gibi) */
  every?: number
  /** `every` > 1 ise ödemenin düştüğü aylardan biri, YYYY-MM */
  anchor?: string
}

export type DebtKind = 'lent' | 'borrowed'

export interface DebtPayment {
  id: string
  amount: number
  /** YYYY-MM-DD */
  date: string
}

/** Borç-alacak defteri; aylık gelir-gideri etkilemez. */
export interface Debt {
  id: string
  /** lent: ben verdim (alacağım), borrowed: ben aldım (borcum) */
  kind: DebtKind
  who: string
  amount: number
  /** YYYY-MM-DD */
  date: string
  /** Söz verilen geri ödeme tarihi, YYYY-MM-DD */
  due?: string
  note: string
  payments: DebtPayment[]
  createdAt: number
}

export interface GoalMove {
  id: string
  /** Artı: birikime eklenen, eksi: birikimden çekilen */
  amount: number
  /** YYYY-MM-DD */
  date: string
}

/** Birikim hedefi (tatil fonu gibi); aylık gelir-gideri etkilemez. */
export interface Goal {
  id: string
  title: string
  target: number
  /** Hedef tarih, YYYY-MM-DD */
  due?: string
  moves: GoalMove[]
  createdAt: number
}

/** Garanti takibi: ürün, alış tarihi, garantinin bittiği gün; isteğe bağlı belge fotoğrafı. */
export interface Warranty {
  id: string
  title: string
  /** Alış tarihi, YYYY-MM-DD */
  date: string
  /** Garantinin son günü, YYYY-MM-DD */
  until: string
  note: string
  /** Garanti belgesi ya da fatura fotoğrafının kimliği (`photos` tablosunda) */
  photo?: string
  createdAt: number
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
