import { describe, expect, it } from 'vitest'
import { inflateRaw } from './inflate'

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

describe('inflateRaw', () => {
  it('sıkıştırılmış Excel içeriğini açar', async () => {
    const rows = Array.from({ length: 400 }, (_, i) => `<row r="${i}"><c t="s"><v>${(i * 7919) % 1000}</v></c><c><v>Şişli Migros ${i % 13}</v></c></row>`).join('')
    const short = new TextEncoder().encode('kısa metin')
    for (const raw of [new TextEncoder().encode(rows), short, new Uint8Array(0)]) {
      expect(inflateRaw(await deflate(raw))).toEqual(raw)
    }
  })

  it('sıkıştırılmamış bloğu okur, bozuk veride hata verir', () => {
    expect(new TextDecoder().decode(inflateRaw(new Uint8Array([1, 3, 0, 0xfc, 0xff, 97, 98, 99])))).toBe('abc')
    expect(() => inflateRaw(new Uint8Array([7, 255]))).toThrow('bozuk')
  })
})
