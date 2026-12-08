import { describe, expect, it } from 'vitest'
import { formatTL, kurusToRaw, parseAmount, rawToKurus } from './money'

describe('formatTL', () => {
  it('Türkçe binlik ve ondalık ayracı kullanır', () => {
    expect(formatTL(123450)).toBe('1.234,50 ₺')
    expect(formatTL(100000)).toBe('1.000 ₺')
    expect(formatTL(5)).toBe('0,05 ₺')
  })
  it('işaretleri yazar', () => {
    expect(formatTL(-500)).toBe('−5 ₺')
    expect(formatTL(500, { signed: true })).toBe('+5 ₺')
    expect(formatTL(0, { signed: true })).toBe('0 ₺')
  })
})

describe('parseAmount', () => {
  it.each([
    ['1.250,50', 125050],
    ['1250.5', 125050],
    ['1250,5', 125050],
    ['1.250', 125000],
    ['1.250.000', 125000000],
    ['1,250.75', 125075],
    ['15 TL', 1500],
    ['₺ 15', 1500],
    ['', 0],
  ])('%s → %i kuruş', (input, kurus) => {
    expect(parseAmount(input)).toBe(kurus)
  })
  it.each(['abc', '12,345', '1-2'])('%s anlaşılamaz', (input) => {
    expect(parseAmount(input)).toBeNaN()
  })
})

describe('tuş takımı metni', () => {
  it('kuruşla gidip gelir', () => {
    for (const k of [0, 1, 10, 99, 100, 125050, 125005, 99999999]) {
      expect(rawToKurus(kurusToRaw(k))).toBe(k)
    }
    expect(kurusToRaw(125050)).toBe('1250,5')
    expect(rawToKurus('12,')).toBe(1200)
  })
})
