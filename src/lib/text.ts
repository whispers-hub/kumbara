const FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' }

/** Türkçe küçük harf: "I" → "ı", "İ" → "i". */
export function trLower(s: string): string {
  return s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase()
}

/** Eşleştirme için sadeleştirilmiş metin: küçük harf, Türkçe harfler Latin karşılığı, tek boşluk. */
export function fold(s: string): string {
  return trLower(s)
    .normalize('NFC')
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c])
    .replace(/\s+/g, ' ')
    .trim()
}

const TAG_RE = /#([\p{L}\p{N}_-]+)/gu

/** Açıklamadaki etiketler: "Otel #Balayı #2027" → ["balayı", "2027"] (küçük harf, tekrarsız). */
export function tagsOf(note: string): string[] {
  const out = new Set<string>()
  for (const m of note.matchAll(TAG_RE)) {
    const t = trLower(m[1]).replace(/^-+|-+$/g, '')
    if (t) out.add(t)
  }
  return [...out]
}

/** Etiketleri çıkarılmış açıklama: "Otel #balayı" → "Otel". */
export function stripTags(note: string): string {
  return note.replace(TAG_RE, '').replace(/\s+/g, ' ').trim()
}
