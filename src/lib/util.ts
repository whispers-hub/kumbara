export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12)
}

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0)
}

let persistAsked = false

/** Tarayıcıdan verileri yer açmak için silmemesini ister. */
export function requestPersist(): void {
  if (persistAsked) return
  persistAsked = true
  navigator.storage?.persist?.().catch(() => undefined)
}
