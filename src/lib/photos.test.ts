import { describe, expect, it } from 'vitest'
import { fitSize, orphanPhotoIds } from './photos'

describe('fiş fotoğrafı', () => {
  it('uzun kenarı sınıra indirir, oranı korur, küçüğe dokunmaz', () => {
    expect(fitSize(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 })
    expect(fitSize(3024, 4032, 1600)).toEqual({ w: 1200, h: 1600 })
    expect(fitSize(800, 600, 1600)).toEqual({ w: 800, h: 600 })
  })

  it('hiçbir kaydın kullanmadığı fotoğrafları bulur', () => {
    expect(orphanPhotoIds(['a', 'b', 'c'], ['b', undefined, 'x'])).toEqual(['a', 'c'])
  })
})
