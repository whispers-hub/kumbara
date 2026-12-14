import { describe, expect, it } from 'vitest'
import { buildRows, detectColumns, findDuplicates, isTransfer, parseCsv, parseDateCell, parseSignedAmount } from './bankimport'
import { readXlsx } from './xlsx'

describe('banka dosyası', () => {
  it('tarih ve tutar biçimleri', () => {
    expect(parseDateCell('14.12.2026')).toBe('2026-12-14')
    expect(parseDateCell('14/12/26 10:32')).toBe('2026-12-14')
    expect(parseDateCell('2026-12-14')).toBe('2026-12-14')
    expect(parseDateCell(46370)).toBe('2026-12-14')
    expect(parseDateCell('Toplam')).toBeUndefined()
    expect(parseSignedAmount('-1.250,50 TL')).toBe(-125_050)
    expect(parseSignedAmount('(250,00)')).toBe(-25_000)
    expect(parseSignedAmount('250,00-')).toBe(-25_000)
    expect(parseSignedAmount('+3.000')).toBe(300_000)
    expect(parseSignedAmount(-1250.5)).toBe(-125_050)
    expect(parseSignedAmount('')).toBeUndefined()
  })

  it('noktalı virgüllü CSV: başlığı bulur, eksi tutarları gider yapar', () => {
    const csv = 'Hesap Hareketleri\n\nTarih;Açıklama;Tutar;Bakiye\n12.12.2026;"MİGROS; KADIKÖY";-450,75;10.000,00\n13.12.2026;MAAŞ ÖDEMESİ;45.000,00;55.000,00\n;Toplam;44.549,25;\n'
    const rows = parseCsv(csv)
    const map = detectColumns(rows)!
    expect(map).toMatchObject({ header: 1, date: 0, desc: 1, amount: 2 })
    const out = buildRows(rows, map, 'minus')
    expect(out).toEqual([
      { row: 2, date: '2026-12-12', desc: 'MİGROS; KADIKÖY', amount: 45_075, type: 'expense' },
      { row: 3, date: '2026-12-13', desc: 'MAAŞ ÖDEMESİ', amount: 4_500_000, type: 'income' },
    ])
    expect(buildRows(rows, map, 'plus')[0].type).toBe('income')
  })

  it('ayrı borç/alacak sütunları ve zaten girilmiş kayıtlar', () => {
    const rows = [['İşlem Tarihi', 'İşlem Tutarı', 'Borç', 'Alacak', 'Açıklama'].slice(0, 1).concat(['Açıklama', 'Borç', 'Alacak']), ['01.12.2026', 'Kira', '15.000,00', ''], ['02.12.2026', 'İade', '', '120,00']]
    const map = detectColumns(rows)!
    expect(map).toMatchObject({ date: 0, desc: 1, amount: -1, debit: 2, credit: 3 })
    const out = buildRows(rows, map, 'minus')
    expect(out.map((r) => [r.type, r.amount])).toEqual([['expense', 1_500_000], ['income', 12_000]])
    const dup = findDuplicates(out, [{ id: 'x', accountId: 'a', amount: 1_500_000, type: 'expense', date: '2026-12-02' }], 'a')
    expect([...dup]).toEqual([1])
    expect(findDuplicates(out, [{ id: 'x', accountId: 'b', amount: 1_500_000, type: 'expense', date: '2026-12-02' }], 'a').size).toBe(0)
    expect(isTransfer('KREDİ KARTI ÖDEMESİ 5412****')).toBe(true)
    expect(isTransfer('MİGROS')).toBe(false)
  })

  it('xlsx dosyasının ilk sayfasını okur', async () => {
    const shared = '<sst><si><t>Tarih</t></si><si><t>Açıklama</t></si><si><r><t>Tu</t></r><r><t>tar</t></r></si><si><t>A101 &amp; Co</t></si></sst>'
    const sheet =
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
      '<row r="2"><c r="A2" s="1"><v>46370</v></c><c r="B2" t="s"><v>3</v></c><c r="D2"><v>-99.9</v></c></row></sheetData></worksheet>'
    const rows = await readXlsx(zip({ 'xl/sharedStrings.xml': shared, 'xl/worksheets/sheet1.xml': sheet }))
    expect(rows).toEqual([['Tarih', 'Açıklama', 'Tutar'], [46370, 'A101 & Co', '', -99.9]])
  })
})

/** Sıkıştırmasız (yöntem 0) en basit zip. */
function zip(files: Record<string, string>): ArrayBuffer {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  const u16 = (v: DataView, o: number, n: number) => v.setUint16(o, n, true)
  const u32 = (v: DataView, o: number, n: number) => v.setUint32(o, n, true)
  for (const [name, text] of Object.entries(files)) {
    const nb = enc.encode(name)
    const data = enc.encode(text)
    const local = new Uint8Array(30 + nb.length)
    const lv = new DataView(local.buffer)
    u32(lv, 0, 0x04034b50)
    u32(lv, 18, data.length)
    u32(lv, 22, data.length)
    u16(lv, 26, nb.length)
    local.set(nb, 30)
    const c = new Uint8Array(46 + nb.length)
    const cv = new DataView(c.buffer)
    u32(cv, 0, 0x02014b50)
    u32(cv, 20, data.length)
    u32(cv, 24, data.length)
    u16(cv, 28, nb.length)
    u32(cv, 42, offset)
    c.set(nb, 46)
    parts.push(local, data)
    central.push(c)
    offset += local.length + data.length
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  u32(ev, 0, 0x06054b50)
  u16(ev, 8, central.length)
  u16(ev, 10, central.length)
  u32(ev, 12, cdSize)
  u32(ev, 16, offset)
  const all = [...parts, ...central, end]
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0))
  let p = 0
  for (const a of all) {
    out.set(a, p)
    p += a.length
  }
  return out.buffer
}
