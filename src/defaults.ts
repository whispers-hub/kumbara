import type { Account, Category, Person } from './types'

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'c-market', name: 'Market', type: 'expense', icon: 'cart', color: '#22c55e', order: 1 },
  { id: 'c-fatura', name: 'Faturalar', type: 'expense', icon: 'bolt', color: '#f59e0b', order: 2 },
  { id: 'c-kira', name: 'Kira ve aidat', type: 'expense', icon: 'home', color: '#6366f1', order: 3 },
  { id: 'c-ulasim', name: 'Ulaşım ve yakıt', type: 'expense', icon: 'car', color: '#0ea5e9', order: 4 },
  { id: 'c-yemek', name: 'Dışarıda yemek', type: 'expense', icon: 'food', color: '#f97316', order: 5 },
  { id: 'c-giyim', name: 'Giyim', type: 'expense', icon: 'shirt', color: '#ec4899', order: 6 },
  { id: 'c-ev', name: 'Ev eşyası', type: 'expense', icon: 'sofa', color: '#8b5cf6', order: 7 },
  { id: 'c-saglik', name: 'Sağlık', type: 'expense', icon: 'health', color: '#ef4444', order: 8 },
  { id: 'c-eglence', name: 'Eğlence', type: 'expense', icon: 'fun', color: '#14b8a6', order: 9 },
  { id: 'c-bakim', name: 'Kişisel bakım', type: 'expense', icon: 'sparkle', color: '#d946ef', order: 10 },
  { id: 'c-abonelik', name: 'Abonelikler', type: 'expense', icon: 'tv', color: '#64748b', order: 11 },
  { id: 'c-hediye', name: 'Hediye', type: 'expense', icon: 'gift', color: '#b45309', order: 12 },
  { id: 'c-egitim', name: 'Eğitim', type: 'expense', icon: 'edu', color: '#3b82f6', order: 13 },
  { id: 'c-diger', name: 'Diğer', type: 'expense', icon: 'other', color: '#94a3b8', order: 14 },
  { id: 'i-maas', name: 'Maaş', type: 'income', icon: 'briefcase', color: '#10b981', order: 1 },
  { id: 'i-ek', name: 'Ek gelir', type: 'income', icon: 'trend', color: '#84cc16', order: 2 },
  { id: 'i-hediye', name: 'Hediye ve altın', type: 'income', icon: 'gem', color: '#eab308', order: 3 },
  { id: 'i-diger', name: 'Diğer gelir', type: 'income', icon: 'coins', color: '#06b6d4', order: 4 },
]

export const DEFAULT_ACCOUNTS: Account[] = [
  { id: 'a-nakit', name: 'Nakit', kind: 'cash', order: 1 },
  { id: 'a-banka', name: 'Banka kartı', kind: 'debit', order: 2 },
  { id: 'a-kredi', name: 'Kredi kartı', kind: 'credit', order: 3 },
]

export const COLORS = [
  '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1', '#8b5cf6',
  '#d946ef', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#b45309',
  '#64748b', '#94a3b8',
]

export const PERSON_COLORS: Record<Person, string> = {
  me: '#6366f1',
  spouse: '#f59e0b',
  shared: '#14b8a6',
}
