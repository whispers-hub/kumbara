/**
 * Derlemede (vite.config.ts) CSS'e uygulanır. Tailwind saydam renkleri (bg-primary/10 gibi) color-mix() ile yazar;
 * iOS 15 Safari (iPhone 7'nin son sürümü) bunu bilmez ve rengi saydamsız, koyu gösterir. Burada bu renkler
 * her tarayıcının anladığı rgb(r g b / %10) biçimine çevrilir; renk kanalları index.css'teki --x-rgb
 * değişkenlerinden gelir.
 */

/** Uygulamanın kendi renkleri: index.css'te her biri için --ad-rgb tanımlı. */
export const APP_COLORS = ['bg', 'surface', 'surface-2', 'fg', 'muted', 'line', 'primary', 'primary-fg', 'income', 'expense', 'warn']

/** Tailwind'in hazır renklerinden kullanılanlar. */
const FIXED: Record<string, string> = { 'color-black': '0 0 0', 'color-white': '255 255 255', 'color-teal-900': '19 78 74' }

const MIX =
  /color-mix\(in oklab, ?(?:color-mix\(in oklab, ?var\(--([\w-]+)\) ([\d.]+%), ?transparent\) var\(--tw-shadow-alpha\)|var\(--([\w-]+)\) ([\d.]+%)), ?transparent\)/g
const SUPPORTS = '@supports (color:color-mix(in lab, red, red)){'

function channels(name: string): string | undefined {
  if (FIXED[name]) return FIXED[name]
  if (APP_COLORS.includes(name)) return `var(--${name}-rgb)`
  return undefined
}

export function legacyCss(css: string): string {
  const mixed = css.replace(MIX, (all, n1?: string, p1?: string, n2?: string, p2?: string) => {
    const ch = channels((n1 ?? n2)!)
    return ch ? `rgb(${ch} / ${p1 ?? p2})` : all
  })
  // Çevrilen kurallar @supports dışına alınır: eski tarayıcıda da önceki saydamsız yedek kuralı ezerler.
  let out = ''
  let i = 0
  for (;;) {
    const j = mixed.indexOf(SUPPORTS, i)
    if (j < 0) return out + mixed.slice(i)
    let depth = 1
    let k = j + SUPPORTS.length
    for (; k < mixed.length && depth; k++) {
      if (mixed[k] === '{') depth++
      else if (mixed[k] === '}') depth--
    }
    const inner = mixed.slice(j + SUPPORTS.length, k - 1)
    out += mixed.slice(i, j) + (inner.includes('color-mix(') ? mixed.slice(j, k) : inner)
    i = k
  }
}
