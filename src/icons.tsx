import type { LucideIcon } from 'lucide-react'
import {
  Baby, Banknote, BookOpen, Briefcase, Bus, Car, CirclePlus, Coffee, Coins, CreditCard, Droplet, Dumbbell, Ellipsis,
  Film, Flame, Fuel, Gamepad2, Gem, Gift, GraduationCap, HeartPulse, House, Landmark, PawPrint, PiggyBank, Pill, Plane,
  Popcorn, Receipt, Shirt, ShoppingBag, ShoppingCart, Smartphone, Sofa, Sparkles, TrendingUp, Tv, Utensils, Wallet, Wifi,
  Wrench, Zap,
} from 'lucide-react'
import type { AccountKind } from './types'

export const ICONS: Record<string, LucideIcon> = {
  cart: ShoppingCart,
  bag: ShoppingBag,
  bolt: Zap,
  water: Droplet,
  flame: Flame,
  wifi: Wifi,
  phone: Smartphone,
  home: House,
  sofa: Sofa,
  tool: Wrench,
  car: Car,
  fuel: Fuel,
  bus: Bus,
  plane: Plane,
  food: Utensils,
  coffee: Coffee,
  shirt: Shirt,
  health: HeartPulse,
  pill: Pill,
  sparkle: Sparkles,
  fun: Popcorn,
  film: Film,
  game: Gamepad2,
  tv: Tv,
  gift: Gift,
  edu: GraduationCap,
  book: BookOpen,
  baby: Baby,
  pet: PawPrint,
  gym: Dumbbell,
  receipt: Receipt,
  briefcase: Briefcase,
  wallet: Wallet,
  trend: TrendingUp,
  coins: Coins,
  gem: Gem,
  piggy: PiggyBank,
  plus: CirclePlus,
  other: Ellipsis,
}

export function iconFor(key: string): LucideIcon {
  return ICONS[key] ?? Ellipsis
}

export const KIND_ICON: Record<AccountKind, LucideIcon> = {
  cash: Banknote,
  debit: Landmark,
  credit: CreditCard,
}

export const KIND_LABEL: Record<AccountKind, string> = {
  cash: 'Nakit',
  debit: 'Banka kartı',
  credit: 'Kredi kartı',
}
