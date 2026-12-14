import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { downloadPhoto, getConfig } from './sync'

/** Sunucu 2 MB'a kadar kabul eder; telefonda bunun çok altında tutulur. */
export const PHOTO_MAX_BYTES = 700 * 1024
const STEPS: [side: number, quality: number][] = [
  [1600, 0.72],
  [1280, 0.6],
  [960, 0.5],
]

export interface Compressed {
  data: ArrayBuffer
  type: string
  w: number
  h: number
}

/** Uzun kenarı `max`'ı geçmeyecek şekilde orantılı küçültür; küçük fotoğrafa dokunmaz. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  if (w <= max && h <= max) return { w, h }
  const k = max / Math.max(w, h)
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

// <img> önce: iPhone'un eski Safari'si (iOS 15) createImageBitmap'te fotoğrafın yönünü (EXIF) uygulamayabiliyor,
// <img> ise her güncel tarayıcıda fotoğrafı doğru yönde çizer.
async function loadImage(file: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; done: () => void }> {
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.src = url
  try {
    await img.decode()
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
  }
  if (typeof createImageBitmap === 'function') {
    try {
      const b = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { src: b, w: b.width, h: b.height, done: () => b.close() }
    } catch {
      /* aşağıda hata verilir */
    }
  }
  throw new Error('Fotoğraf açılamadı')
}

/** Kameradan/galeriden gelen fotoğrafı küçültüp JPEG yapar (genelde 150–500 KB). */
export async function compressImage(file: Blob): Promise<Compressed> {
  const img = await loadImage(file)
  try {
    let last: Blob | null = null
    let size = { w: img.w, h: img.h }
    for (const [side, q] of STEPS) {
      size = fitSize(img.w, img.h, side)
      const canvas = document.createElement('canvas')
      canvas.width = size.w
      canvas.height = size.h
      const ctx = canvas.getContext('2d')
      if (!ctx) break
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, size.w, size.h)
      ctx.drawImage(img.src, 0, 0, size.w, size.h)
      last = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q))
      if (last && last.size <= PHOTO_MAX_BYTES) break
    }
    if (!last) throw new Error('Fotoğraf hazırlanamadı')
    return { data: await last.arrayBuffer(), type: 'image/jpeg', ...size }
  } finally {
    img.done()
  }
}

export async function savePhoto(id: string, p: Compressed): Promise<void> {
  await db.photos.put({ id, ...p, up: 0, createdAt: Date.now() })
}

/** Bu telefondan siler; sunucudaki kopyayı sunucu, kayıt silinince kendisi temizler. */
export async function dropPhoto(id: string): Promise<void> {
  await db.photos.delete(id)
}

/** Hiçbir kaydın kullanmadığı fotoğraflar (silinen kayıtlarınkiler gibi). */
export function orphanPhotoIds(photoIds: string[], usedIds: (string | undefined)[]): string[] {
  const used = new Set(usedIds.filter(Boolean))
  return photoIds.filter((id) => !used.has(id))
}

/** Eşin sildiği kayıtların fotoğraflarını da temizler; yeni çekilenlere bir saat dokunmaz. */
export async function prunePhotos(): Promise<void> {
  const ids = (await db.photos.where('createdAt').below(Date.now() - 3_600_000).primaryKeys()).map(String)
  if (!ids.length) return
  const used = [...(await db.transactions.toArray()).map((t) => t.photo), ...(await db.warranties.toArray()).map((w) => w.photo)]
  const orphans = orphanPhotoIds(ids, used)
  if (orphans.length) await db.photos.bulkDelete(orphans)
}

export type PhotoState = { state: 'loading' } | { state: 'ready'; url: string } | { state: 'missing'; reason: string }

/** Fotoğrafın gösterilecek adresi. Bu telefonda yoksa ve eşitleme açıksa sunucudan indirir. */
export function usePhoto(id: string | undefined): PhotoState {
  const rec = useLiveQuery(() => (id ? db.photos.get(id) : undefined), [id], null)
  const [url, setUrl] = useState<string>()
  const [missing, setMissing] = useState('')

  useEffect(() => {
    if (!rec) return setUrl(undefined)
    const u = URL.createObjectURL(new Blob([rec.data], { type: rec.type }))
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [rec])

  useEffect(() => {
    setMissing('')
    if (!id || rec !== undefined) return
    if (!getConfig()) return setMissing('Fotoğraf bu telefonda yok.')
    let off = false
    void downloadPhoto(id).then((r) => {
      if (!off && r !== 'ok') setMissing(r === 'absent' ? 'Fotoğraf sunucuda henüz yok; eşinin telefonu internete bağlanınca gelir.' : 'Fotoğraf indirilemedi. İnterneti kontrol et.')
    })
    return () => {
      off = true
    }
  }, [id, rec])

  if (url) return { state: 'ready', url }
  if (missing) return { state: 'missing', reason: missing }
  return { state: 'loading' }
}
