import { decodeText, parseCsv, type Cell } from './bankimport'
import { readXlsx } from './xlsx'

/** Bankadan indirilen dosyayı tabloya çevirir: .xlsx, .csv ve bankaların "xls" diye verdiği HTML tablolar. */
export async function readTable(file: File): Promise<Cell[][]> {
  const buf = await file.arrayBuffer()
  const head = new Uint8Array(buf.slice(0, 4))
  const magic = String.fromCharCode(...head)
  if (magic === '%PDF') throw new Error('PDF ekstre okunamıyor. Bankanın internet şubesinden ya da uygulamasından Excel veya CSV olarak indir.')
  if (magic === 'PK\u0003\u0004') return readXlsx(buf)
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0)
    throw new Error('Bu dosya eski Excel biçiminde (.xls). Excel ya da Google E-Tablolar ile açıp “xlsx” veya “CSV” olarak kaydet, sonra onu seç.')
  const text = decodeText(buf)
  if (/<table/i.test(text)) return htmlTable(text)
  return parseCsv(text)
}

function htmlTable(html: string): Cell[][] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const tables = [...doc.querySelectorAll('table')]
  const rowsOf = (t: HTMLTableElement) =>
    [...t.rows].map((r) => [...r.cells].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())).filter((r) => r.some(Boolean))
  return tables.map(rowsOf).sort((a, b) => b.length - a.length)[0] ?? []
}
