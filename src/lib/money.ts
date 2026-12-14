/** Kuruşu "1.234,50 ₺" biçiminde yazar; küsurat yoksa "1.234 ₺". */
export function formatTL(kurus: number, opts: { signed?: boolean } = {}): string {
  const k = Math.round(kurus)
  const abs = Math.abs(k)
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  const body = whole.toLocaleString('tr-TR') + (frac ? `,${String(frac).padStart(2, '0')}` : '')
  const sign = k < 0 ? '−' : opts.signed && k > 0 ? '+' : ''
  return `${sign}${body} ₺`
}

/** Tahmini tutar: liraya yuvarlanır, başına ≈ konur ("≈ −22.310 ₺"). */
export function approxTL(kurus: number, opts: { signed?: boolean } = {}): string {
  return `≈ ${formatTL(Math.round(kurus / 100) * 100, opts)}`
}

/** Tuş takımındaki ham metin ("1250,5") → kuruş */
export function rawToKurus(raw: string): number {
  if (!raw) return 0
  const [w, f = ''] = raw.split(',')
  return Number(w || '0') * 100 + Number((f + '00').slice(0, 2))
}

export function kurusToRaw(kurus: number): string {
  const whole = Math.floor(kurus / 100)
  const frac = kurus % 100
  if (!frac) return String(whole)
  return `${whole},${String(frac).padStart(2, '0').replace(/0$/, '')}`
}

/** Ham metni binlik ayraçla gösterir: "1250,5" → "1.250,5" */
export function formatRaw(raw: string): string {
  if (!raw) return '0'
  const [w, f] = raw.split(',')
  const grouped = (w || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return f !== undefined ? `${grouped},${f}` : grouped
}

/**
 * Serbest yazılmış tutarı kuruşa çevirir: "1.250,50", "1250.5", "1250" hepsi olur.
 * Anlaşılmazsa NaN döner.
 */
export function parseAmount(input: string): number {
  const s = input.replace(/\s|₺|tl/gi, '')
  if (!s) return 0
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  let dec = ''
  if (lastComma >= 0 && lastDot >= 0) dec = lastComma > lastDot ? ',' : '.'
  else if (lastComma >= 0) dec = ','
  else if (lastDot >= 0) dec = /^\d{1,3}(\.\d{3})+$/.test(s) ? '' : '.'
  let whole = s
  let frac = ''
  if (dec) {
    const i = s.lastIndexOf(dec)
    whole = s.slice(0, i)
    frac = s.slice(i + 1)
  }
  whole = whole.replace(/[.,]/g, '')
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(frac) || frac.length > 2) return NaN
  return Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2))
}
