import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ImageOff, Loader2, X } from 'lucide-react'
import { useBackClose } from '../lib/backClose'
import { usePhoto, type PhotoState } from '../lib/photos'
import { cx } from '../lib/util'

/** Fişi tam ekran gösterir; dokununca yakınlaşır, kaydırarak gezilir. */
export function PhotoViewer({ url, onClose }: { url: string; onClose: () => void }) {
  return <PhotoOverlay photo={{ state: 'ready', url }} onClose={onClose} />
}

/** Kayıttaki fotoğrafı kimliğinden açar; bu telefonda yoksa sunucudan indirmeyi dener. */
export function PhotoById({ id, onClose }: { id: string; onClose: () => void }) {
  return <PhotoOverlay photo={usePhoto(id)} onClose={onClose} />
}

function PhotoOverlay({ photo, onClose }: { photo: PhotoState; onClose: () => void }) {
  useBackClose(onClose)
  const [zoom, setZoom] = useState(false)
  return createPortal(
    <div className="animate-fade fixed inset-0 z-[70] bg-black" role="dialog" aria-modal="true" aria-label="Fiş fotoğrafı">
      {photo.state === 'ready' ? (
        <>
          <div className={cx('h-full w-full overflow-auto', !zoom && 'grid place-items-center p-2')} onClick={() => setZoom(!zoom)}>
            <img src={photo.url} alt="Fiş / fatura fotoğrafı" className={zoom ? 'w-[220%] max-w-none' : 'max-h-full max-w-full object-contain'} />
          </div>
          <p className="pointer-events-none absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs text-white/70">
            {zoom ? 'Küçültmek için dokun' : 'Yakınlaştırmak için dokun'}
          </p>
        </>
      ) : (
        <div className="grid h-full place-items-center p-8 text-center text-white" onClick={onClose}>
          <div>
            {photo.state === 'missing' ? <ImageOff size={36} className="mx-auto opacity-70" /> : <Loader2 size={36} className="mx-auto animate-spin opacity-70" />}
            <p className="mt-3 text-sm">{photo.state === 'missing' ? photo.reason : 'Fotoğraf yükleniyor…'}</p>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Kapat"
        className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] grid size-10 place-items-center rounded-full bg-white/15 text-white"
      >
        <X size={22} />
      </button>
    </div>,
    document.body,
  )
}
