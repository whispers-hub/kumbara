import { describe, expect, it } from 'vitest'
import { decide, inviteLink, normalizeUrl, parseInvite } from './sync'

describe('eşitleme', () => {
  it('aynı kayıtta sonra değişen kazanır, burada bekleyen yeni değişiklik ezilmez', () => {
    expect(decide(undefined, undefined, 100)).toBe('apply')
    expect(decide(100, undefined, 200)).toBe('apply')
    expect(decide(200, undefined, 200)).toBe('keep')
    expect(decide(300, 300, 200)).toBe('keep')
    expect(decide(100, 100, 200)).toBe('apply')
    // Burada silinmiş (kayıt yok) ama sunucuya gitmemişse silme anı sayılır.
    expect(decide(undefined, 300, 200)).toBe('keep')
  })

  it('davet bağlantısı adresi ve kodu taşır', () => {
    const link = inviteLink({ url: 'https://vds.tail1234.ts.net', token: 'a-b_c' }, 'https://whispers-hub.github.io/kumbara/')
    expect(link.startsWith('https://whispers-hub.github.io/kumbara/#esitle=')).toBe(true)
    expect(parseInvite(link.slice(link.indexOf('#')))).toEqual({ url: 'https://vds.tail1234.ts.net', token: 'a-b_c' })
    expect(parseInvite('#esitle=bozuk!')).toBeNull()
    expect(normalizeUrl(' vds.tail1234.ts.net/ ')).toBe('https://vds.tail1234.ts.net')
  })
})
