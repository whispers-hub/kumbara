import { useEffect, useRef } from 'react'

// Açık pencereler (alt sayfa, sayfa) tarayıcı geçmişine birer adım ekler; böylece
// Android'in geri tuşu uygulamadan çıkmak yerine en üstteki pencereyi kapatır.
const stack: number[] = []
const handlers = new Map<number, () => void>()
let ignorePops = 0
let nextId = 1

window.addEventListener('popstate', () => {
  if (ignorePops > 0) {
    ignorePops--
    return
  }
  const top = stack[stack.length - 1]
  if (top !== undefined) handlers.get(top)?.()
})

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) {
    e.preventDefault()
    history.back()
  }
})

export function useBackClose(onClose: () => void): void {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    const id = nextId++
    let popped = false
    handlers.set(id, () => {
      popped = true
      ref.current()
    })
    stack.push(id)
    history.pushState({ kumbara: id }, '')
    return () => {
      handlers.delete(id)
      const i = stack.indexOf(id)
      if (i >= 0) stack.splice(i, 1)
      if (!popped) {
        ignorePops++
        history.back()
      }
    }
  }, [])
}
