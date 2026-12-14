import type { Category, TxType } from '../types'
import { fold } from './text'

/** Banka açıklamalarında sık geçen adlar → varsayılan kategoriler. Sunucudaki Telegram kaydı da aynı listeyi kullanır. */
export const KEYWORDS: [string, string[]][] = [
  ['c-market', ['migros', 'a101', 'bim', 'sok', 'carrefour', 'carrefoursa', 'file', 'macrocenter', 'hakmar', 'onur market', 'getir', 'istegelsin', 'bakkal', 'market', 'manav', 'kasap', 'firin', 'tarim kredi', 'happy center']],
  ['c-yemek', ['yemeksepeti', 'trendyol yemek', 'getiryemek', 'restoran', 'restaurant', 'cafe', 'kafe', 'kahve', 'starbucks', 'burger', 'pizza', 'doner', 'kebap', 'lokanta', 'simit', 'pastane', 'baklava']],
  ['c-ulasim', ['shell', 'opet', 'bp', 'petrol ofisi', 'total', 'aytemiz', 'akaryakit', 'benzin', 'otopark', 'istanbulkart', 'ankarakart', 'kentkart', 'hgs', 'ogs', 'taksi', 'uber', 'bitaksi', 'thy', 'turk hava yollari', 'pegasus', 'ajet', 'obilet', 'otobus', 'marti', 'tcdd']],
  ['c-fatura', ['enerjisa', 'ck enerji', 'elektrik', 'dogalgaz', 'igdas', 'baskentgaz', 'aksa', 'iski', 'aski', 'izsu', 'su idaresi', 'turkcell', 'vodafone', 'turk telekom', 'ttnet', 'superonline', 'turknet', 'internet', 'fatura']],
  ['c-kira', ['kira', 'aidat', 'site yonetim', 'apartman yonetim']],
  ['c-giyim', ['lc waikiki', 'lcw', 'defacto', 'koton', 'zara', 'h&m', 'mavi', 'boyner', 'flo', 'mango', 'pull&bear', 'bershka', 'colins', 'ayakkabi', 'giyim']],
  ['c-ev', ['ikea', 'koctas', 'bauhaus', 'english home', 'madame coco', 'karaca', 'vivense', 'mobilya', 'arcelik', 'vestel', 'beko', 'bosch', 'teknosa', 'mediamarkt', 'vatan bilgisayar', 'hepsiburada', 'trendyol', 'amazon']],
  ['c-saglik', ['eczane', 'hastane', 'klinik', 'saglik', 'doktor', 'dis hekimi', 'optik', 'laboratuvar']],
  ['c-eglence', ['sinema', 'cinemaximum', 'biletix', 'passo', 'steam', 'playstation', 'konser', 'tiyatro']],
  ['c-bakim', ['kuafor', 'berber', 'gratis', 'watsons', 'rossmann', 'sephora', 'eve shop', 'kozmetik']],
  ['c-abonelik', ['netflix', 'spotify', 'youtube', 'disney', 'exxen', 'blutv', 'prime video', 'apple.com', 'icloud', 'google one', 'tod', 'gain', 'abonelik']],
  ['c-egitim', ['kitap', 'd&r', 'kirtasiye', 'udemy', 'kurs', 'okul', 'universite']],
  ['c-hediye', ['cicek', 'ciceksepeti', 'hediye']],
  ['i-maas', ['maas', 'ucret', 'bordro', 'salary']],
  ['i-ek', ['faiz', 'prim', 'ikramiye', 'kira geliri']],
]

const boundary = (word: string) => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`)
const KEYWORD_RE: [string, RegExp[]][] = KEYWORDS.map(([id, words]) => [id, words.map(boundary)])

/**
 * Açıklamaya göre kategori önerisi: önce aynı açıklamayla daha önce girilen kaydın kategorisi,
 * sonra bilinen mağaza/kurum adları, sonra kategori adının geçmesi; bulunamazsa "Diğer".
 */
export function suggestCategory(desc: string, type: TxType, categories: Category[], learned: Map<string, string>): string {
  const usable = categories.filter((c) => c.type === type && !c.hidden)
  const has = (id: string) => usable.some((c) => c.id === id)
  const f = fold(desc)
  const prev = learned.get(f)
  if (prev && has(prev)) return prev
  for (const [id, res] of KEYWORD_RE) if (has(id) && res.some((r) => r.test(f))) return id
  for (const c of usable) {
    const words = fold(c.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4)
    if (words.some((w) => boundary(w).test(f))) return c.id
  }
  const other = type === 'income' ? 'i-diger' : 'c-diger'
  return has(other) ? other : (usable.at(-1)?.id ?? '')
}

/** Önceki kayıtlardan "açıklama → kategori" eşlemesi; aynı açıklamanın en son kaydı geçerli. */
export function learnCategories(txs: { note: string; categoryId: string; date: string }[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const t of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    const f = fold(t.note)
    if (f) map.set(f, t.categoryId)
  }
  return map
}
