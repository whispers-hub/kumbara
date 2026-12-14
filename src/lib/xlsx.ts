import type { Cell } from './bankimport'
import { inflateRaw } from './inflate'

/** Excel (.xlsx) dosyasının ilk sayfasını tablo olarak okur. Ek kütüphane yok: zip + XML elle çözülür. */
export async function readXlsx(buf: ArrayBuffer): Promise<Cell[][]> {
  const files = await unzip(buf, (name) => name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
  const sheets = [...files.keys()].filter((n) => n.startsWith('xl/worksheets/')).sort((a, b) => sheetNo(a) - sheetNo(b))
  if (!sheets.length) throw new Error('Excel dosyasında sayfa bulunamadı.')
  const shared = files.has('xl/sharedStrings.xml') ? sharedStrings(files.get('xl/sharedStrings.xml')!) : []
  return sheetRows(files.get(sheets[0])!, shared)
}

const sheetNo = (n: string) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0)

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export function xmlText(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()],
  )
}

/** <t>…</t> parçalarının birleşimi (zengin metindeki <r><t> parçaları dahil). */
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => xmlText(m[1])).join('')

export function sharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]))
}

function colIndex(ref: string): number {
  let n = 0
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

export function sheetRows(xml: string, shared: string[]): Cell[][] {
  const rows: Cell[][] = []
  for (const rm of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: Cell[] = []
    for (const cm of (rm[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]
      const body = cm[2] ?? ''
      const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1]
      const t = attrs.match(/\bt="(\w+)"/)?.[1]
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      let value: Cell = ''
      if (t === 's') value = shared[Number(v)] ?? ''
      else if (t === 'inlineStr') value = texts(body)
      else if (t === 'str' || t === 'b' || t === 'e') value = xmlText(v ?? '')
      else if (v !== undefined && v !== '') value = Number(v)
      const i = ref ? colIndex(ref) : row.length
      while (row.length < i) row.push('')
      row[i] = typeof value === 'string' ? value.trim() : value
    }
    if (row.some((c) => c !== '')) rows.push(row)
  }
  return rows
}

/** Zip içinden istenen dosyaları metin olarak çıkarır (yöntem 0: saklı, 8: deflate). */
export async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, string>> {
  const view = new DataView(buf)
  const bytes = new Uint8Array(buf)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('Excel dosyası okunamadı.')
  const count = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  const out = new Map<string, string>()
  const dec = new TextDecoder()
  for (let k = 0; k < count; k++) {
    if (view.getUint32(p, true) !== 0x02014b50) break
    const method = view.getUint16(p + 10, true)
    const size = view.getUint32(p + 20, true)
    const fullSize = view.getUint32(p + 24, true)
    const nameLen = view.getUint16(p + 28, true)
    const extraLen = view.getUint16(p + 30, true)
    const commentLen = view.getUint16(p + 32, true)
    const local = view.getUint32(p + 42, true)
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen))
    p += 46 + nameLen + extraLen + commentLen
    if (!want(name)) continue
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
    const data = bytes.slice(start, start + size)
    if (method === 0) out.set(name, dec.decode(data))
    else if (method === 8) out.set(name, dec.decode(inflateRaw(data, fullSize)))
    else throw new Error('Excel dosyası desteklenmeyen biçimde sıkıştırılmış.')
  }
  return out
}

