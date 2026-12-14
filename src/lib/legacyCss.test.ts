import { describe, expect, it } from 'vitest'
import { legacyCss } from './legacyCss'

describe('iOS 15 için CSS', () => {
  it('saydam renkleri rgb() yapar ve @supports dışına alır', () => {
    const css =
      '.a\\/10{background-color:var(--primary)}@supports (color:color-mix(in lab, red, red)){.a\\/10{background-color:color-mix(in oklab, var(--primary) 10%, transparent)}}' +
      '.s{--tw-shadow-color:var(--color-teal-900)}@supports (color:color-mix(in lab, red, red)){.s{--tw-shadow-color:color-mix(in oklab, color-mix(in oklab, var(--color-teal-900) 20%, transparent) var(--tw-shadow-alpha), transparent)}}' +
      '@supports (color:color-mix(in lab, red, red)){::placeholder{color:color-mix(in oklab, currentcolor 50%, transparent)}}'
    expect(legacyCss(css)).toBe(
      '.a\\/10{background-color:var(--primary)}.a\\/10{background-color:rgb(var(--primary-rgb) / 10%)}' +
        '.s{--tw-shadow-color:var(--color-teal-900)}.s{--tw-shadow-color:rgb(19 78 74 / 20%)}' +
        '@supports (color:color-mix(in lab, red, red)){::placeholder{color:color-mix(in oklab, currentcolor 50%, transparent)}}',
    )
  })
})
