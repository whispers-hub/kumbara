/**
 * DEFLATE çözücü (RFC 1951). Excel (xlsx) dosyası zip'tir; iPhone 7'nin Safari'sinde (iOS 15) tarayıcının kendi
 * çözücüsü (DecompressionStream) olmadığı için her yerde bu kullanılır.
 */

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577]
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13]
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]

interface Huffman {
  counts: Uint16Array
  symbols: Uint16Array
}

function huffman(lengths: ArrayLike<number>): Huffman {
  const counts = new Uint16Array(16)
  for (let i = 0; i < lengths.length; i++) counts[lengths[i]]++
  counts[0] = 0
  const offs = new Uint16Array(16)
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1]
  const symbols = new Uint16Array(lengths.length)
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i
  return { counts, symbols }
}

const fixedLengths = new Uint8Array(288)
fixedLengths.fill(8, 0, 144)
fixedLengths.fill(9, 144, 256)
fixedLengths.fill(7, 256, 280)
fixedLengths.fill(8, 280, 288)
const FIXED_LIT = huffman(fixedLengths)
const FIXED_DIST = huffman(new Uint8Array(30).fill(5))

export function inflateRaw(data: Uint8Array, sizeHint = 0): Uint8Array {
  const broken = () => new Error('Excel dosyası bozuk görünüyor.')
  let pos = 0
  let bitBuf = 0
  let bitCnt = 0
  let out = new Uint8Array(Math.max(1024, sizeHint))
  let o = 0

  const bits = (n: number): number => {
    let v = bitBuf
    while (bitCnt < n) {
      if (pos >= data.length) throw broken()
      v |= data[pos++] << bitCnt
      bitCnt += 8
    }
    bitBuf = v >>> n
    bitCnt -= n
    return v & ((1 << n) - 1)
  }
  const decode = (h: Huffman): number => {
    let code = 0
    let first = 0
    let index = 0
    for (let len = 1; len < 16; len++) {
      code |= bits(1)
      const count = h.counts[len]
      if (code - count < first) return h.symbols[index + code - first]
      index += count
      first = (first + count) << 1
      code <<= 1
    }
    throw broken()
  }
  const room = (k: number) => {
    if (o + k <= out.length) return
    const next = new Uint8Array(Math.max(out.length * 2, o + k))
    next.set(out.subarray(0, o))
    out = next
  }

  let last = 0
  do {
    last = bits(1)
    const type = bits(2)
    if (type === 0) {
      bitBuf = 0
      bitCnt = 0
      if (pos + 4 > data.length) throw broken()
      const len = data[pos] | (data[pos + 1] << 8)
      if (len !== (~(data[pos + 2] | (data[pos + 3] << 8)) & 0xffff) || pos + 4 + len > data.length) throw broken()
      pos += 4
      room(len)
      out.set(data.subarray(pos, pos + len), o)
      o += len
      pos += len
      continue
    }
    if (type === 3) throw broken()
    let lit = FIXED_LIT
    let dist = FIXED_DIST
    if (type === 2) {
      const nlit = bits(5) + 257
      const ndist = bits(5) + 1
      const ncode = bits(4) + 4
      const cl = new Uint8Array(19)
      for (let i = 0; i < ncode; i++) cl[CL_ORDER[i]] = bits(3)
      const clh = huffman(cl)
      const lens = new Uint8Array(nlit + ndist)
      for (let i = 0; i < lens.length; ) {
        const sym = decode(clh)
        if (sym < 16) {
          lens[i++] = sym
          continue
        }
        let val = 0
        let rep: number
        if (sym === 16) {
          if (!i) throw broken()
          val = lens[i - 1]
          rep = 3 + bits(2)
        } else rep = sym === 17 ? 3 + bits(3) : 11 + bits(7)
        if (i + rep > lens.length) throw broken()
        lens.fill(val, i, i + rep)
        i += rep
      }
      lit = huffman(lens.subarray(0, nlit))
      dist = huffman(lens.subarray(nlit))
    }
    for (;;) {
      const sym = decode(lit)
      if (sym < 256) {
        room(1)
        out[o++] = sym
        continue
      }
      if (sym === 256) break
      const li = sym - 257
      if (li >= 29) throw broken()
      const len = LEN_BASE[li] + bits(LEN_EXTRA[li])
      const di = decode(dist)
      if (di >= 30) throw broken()
      const d = DIST_BASE[di] + bits(DIST_EXTRA[di])
      if (d > o) throw broken()
      room(len)
      for (let k = 0; k < len; k++, o++) out[o] = out[o - d]
    }
  } while (!last)
  return out.slice(0, o)
}
