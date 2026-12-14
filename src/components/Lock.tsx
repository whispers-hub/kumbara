import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Delete, Fingerprint, Lock, PiggyBank } from 'lucide-react'
import { db } from '../db'
import { checkPin, getLock, removeLock, verifyBio } from '../lib/lock'
import { forgetSyncProgress, getConfig } from '../lib/sync'
import { cx } from '../lib/util'
import { ConfirmButton } from './ui'

const WAIT_KEY = 'kumbara-lock-wait'
const MAX_TRIES = 5

/** Rakam tuşları; `extra` sol alttaki boş yere konur (parmak izi düğmesi gibi). */
export function PinPad({ onDigit, onBack, extra }: { onDigit: (d: string) => void; onBack: () => void; extra?: React.ReactNode }) {
  const key = 'grid h-14 place-items-center rounded-2xl text-2xl font-medium active:bg-surface-2 active:scale-95 transition'
  return (
    <div className="mx-auto grid w-full max-w-[18rem] grid-cols-3 gap-2">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} type="button" onClick={() => onDigit(d)} className={key}>
          {d}
        </button>
      ))}
      <div className="grid place-items-center">{extra}</div>
      <button type="button" onClick={() => onDigit('0')} className={key}>
        0
      </button>
      <button type="button" onClick={onBack} aria-label="Sil" className={cx(key, 'text-muted')}>
        <Delete size={24} />
      </button>
    </div>
  )
}

export function PinDots({ length, filled, error }: { length: number; filled: number; error?: boolean }) {
  return (
    <div className={cx('flex justify-center gap-3', error && 'animate-shake')}>
      {Array.from({ length }, (_, i) => (
        <span key={i} className={cx('size-3.5 rounded-full border-2 transition', error ? 'border-expense bg-expense' : i < filled ? 'border-primary bg-primary' : 'border-line')} />
      ))}
    </div>
  )
}

/** Kilit açıksa uygulama açılınca ve belirlenen süre arka planda kalınca ekranı kapatır. Arkadaki ekran durumunu korur. */
export function LockScreen() {
  const [locked, setLocked] = useState(() => !!getLock())
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let hiddenAt = 0
    const onVisible = () => {
      const c = getLock()
      if (!c) return
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt >= c.delay * 60_000) setLocked(true)
    }
    const onChange = () => !getLock() && setLocked(false)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('kumbara-lock', onChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('kumbara-lock', onChange)
    }
  }, [])

  // Arkadaki ekrana klavyeyle ya da ekran okuyucuyla ulaşılmasın.
  useEffect(() => {
    if (!locked) return
    const others = [...document.body.children].filter((el) => el !== ref.current) as HTMLElement[]
    for (const el of others) el.inert = true
    return () => {
      for (const el of others) el.inert = false
    }
  }, [locked])

  if (!locked) return null
  return createPortal(
    <div ref={ref} className="fixed inset-0 z-[100] overflow-y-auto bg-bg">
      <Unlock onUnlock={() => setLocked(false)} />
    </div>,
    document.body,
  )
}

function Unlock({ onUnlock }: { onUnlock: () => void }) {
  const cfg = getLock()
  const len = cfg?.len ?? 4
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)
  const [tries, setTries] = useState(0)
  const [waitUntil, setWaitUntil] = useState(() => Number(localStorage.getItem(WAIT_KEY)) || 0)
  const [now, setNow] = useState(Date.now())
  const [forgot, setForgot] = useState(false)
  const checking = useRef(false)
  const waiting = waitUntil > now

  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [waiting])

  async function digit(d: string) {
    if (waiting || checking.current || pin.length >= len) return
    const next = pin + d
    setPin(next)
    setError(false)
    if (next.length < len) return
    checking.current = true
    const ok = await checkPin(next)
    checking.current = false
    if (ok) {
      localStorage.removeItem(WAIT_KEY)
      return onUnlock()
    }
    setError(true)
    setTimeout(() => setPin(''), 350)
    const t = tries + 1
    setTries(t)
    if (t >= MAX_TRIES) {
      const until = Date.now() + 30_000
      localStorage.setItem(WAIT_KEY, String(until))
      setWaitUntil(until)
      setNow(Date.now())
      setTries(0)
    }
  }

  async function bio() {
    if (await verifyBio()) {
      localStorage.removeItem(WAIT_KEY)
      onUnlock()
    }
  }

  async function reset() {
    removeLock()
    localStorage.removeItem(WAIT_KEY)
    forgetSyncProgress()
    db.close()
    await new Promise<void>((res) => {
      const r = indexedDB.deleteDatabase('kumbara')
      r.onsuccess = r.onerror = r.onblocked = () => res()
    })
    location.reload()
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center gap-6 px-6 py-[max(2rem,env(safe-area-inset-top))]">
      <div className="flex flex-col items-center gap-2">
        <span className="grid size-16 place-items-center rounded-3xl bg-primary/10 text-primary">
          <PiggyBank size={34} />
        </span>
        <h1 className="flex items-center gap-1.5 text-lg font-semibold">
          <Lock size={16} />
          Kumbara kilitli
        </h1>
        <p className="h-5 text-sm text-muted">
          {waiting ? `Çok fazla yanlış deneme. ${Math.ceil((waitUntil - now) / 1000)} sn bekle.` : error ? 'PIN yanlış' : 'PIN’ini gir'}
        </p>
      </div>
      <PinDots length={len} filled={pin.length} error={error} />
      <PinPad
        onDigit={(d) => void digit(d)}
        onBack={() => setPin((p) => p.slice(0, -1))}
        extra={
          cfg?.bio ? (
            <button type="button" onClick={() => void bio()} aria-label="Parmak izi ya da yüz tanıma ile aç" className="grid size-14 place-items-center rounded-2xl text-primary active:bg-surface-2">
              <Fingerprint size={28} />
            </button>
          ) : undefined
        }
      />
      {!forgot ? (
        <button type="button" onClick={() => setForgot(true)} className="text-sm font-medium text-muted underline-offset-2 hover:underline">
          PIN’i unuttum
        </button>
      ) : (
        <div className="w-full rounded-2xl border border-line/60 bg-surface p-4 text-sm">
          <p>
            PIN yalnızca bu telefonda saklanır; geri getirilemez. Kilidi kaldırmak için bu telefondaki Kumbara verileri silinir.{' '}
            {getConfig()
              ? 'Eşitleme açık olduğu için kayıtlar sunucuya ulaşılınca yeniden iner.'
              : 'Eşitleme kapalı: kayıtlar kalıcı olarak silinir; yedek dosyan varsa Yedekleme’den geri yükleyebilirsin.'}
          </p>
          <ConfirmButton onConfirm={() => void reset()} confirm="Emin misin? Bu telefondaki veriler silinecek" className="btn btn-soft mt-3 w-full text-expense" armedClassName="bg-expense/10">
            Verileri sil ve kilidi kaldır
          </ConfirmButton>
        </div>
      )}
    </div>
  )
}
