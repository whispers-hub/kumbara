import { useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import { useActions } from '../../actions'
import { LOCK_DELAYS, bioAvailable, checkPin, disableBio, enrollBio, getLock, removeLock, setLockDelay, setPin, validPin } from '../../lib/lock'
import { Page, Segmented, Sheet, Toggle } from '../../components/ui'
import { PinDots, PinPad } from '../../components/Lock'

type Step = { kind: 'new' } | { kind: 'repeat'; first: string } | { kind: 'check'; then: 'change' | 'remove' }

export function LockPage({ onBack }: { onBack: () => void }) {
  const { toast } = useActions()
  const [cfg, setCfg] = useState(getLock)
  const [step, setStep] = useState<Step | null>(null)
  const [bioOk, setBioOk] = useState(false)
  useEffect(() => {
    void bioAvailable().then(setBioOk)
    const on = () => setCfg(getLock())
    window.addEventListener('kumbara-lock', on)
    return () => window.removeEventListener('kumbara-lock', on)
  }, [])

  async function done(pin: string) {
    if (!step) return
    if (step.kind === 'new') return setStep({ kind: 'repeat', first: pin })
    if (step.kind === 'repeat') {
      if (pin !== step.first) {
        toast('PIN’ler aynı değil, yeniden dene')
        return setStep({ kind: 'new' })
      }
      await setPin(pin)
      toast('PIN kaydedildi, kilit etkin')
      return setStep(null)
    }
    if (!(await checkPin(pin))) return toast('PIN yanlış')
    if (step.then === 'remove') {
      removeLock()
      toast('Kilit kaldırıldı')
      return setStep(null)
    }
    setStep({ kind: 'new' })
  }

  return (
    <Page title="Uygulama kilidi" onBack={onBack}>
      <p className="text-sm text-muted">
        Kumbara açılırken PIN (ya da parmak izi/yüz) sorar. PIN yalnızca bu telefonda saklanır; eşinin telefonunda ayrıca kurulur. Kilit, telefonu eline alan birinin
        uygulamayı açmasını engeller; verileri şifrelemez.
      </p>
      {!cfg ? (
        <button type="button" onClick={() => setStep({ kind: 'new' })} className="btn btn-primary mt-4 w-full">
          <Lock size={18} />
          PIN belirle
        </button>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl border border-income/30 bg-income/10 p-3 text-sm font-medium">Kilit etkin ✓</div>
          <div>
            <div className="mb-1.5 text-sm font-medium">Arka planda kalınca kilitlensin</div>
            <Segmented value={String(cfg.delay)} onChange={(v) => setLockDelay(Number(v))} options={LOCK_DELAYS.map((d) => ({ value: String(d.value), label: d.label }))} />
          </div>
          {bioOk && (
            <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
              <span className="text-sm font-medium">Parmak izi / yüz tanıma</span>
              <Toggle
                checked={!!cfg.bio}
                onChange={(on) => {
                  if (!on) return disableBio()
                  void enrollBio()
                    .then((ok) => toast(ok ? 'Parmak izi/yüz tanıma açıldı' : 'Açılamadı'))
                    .catch(() => toast('Açılamadı'))
                }}
                label="Parmak izi / yüz tanıma"
              />
            </div>
          )}
          <button type="button" onClick={() => setStep({ kind: 'check', then: 'change' })} className="btn btn-soft w-full">
            PIN’i değiştir
          </button>
          <button type="button" onClick={() => setStep({ kind: 'check', then: 'remove' })} className="btn btn-soft w-full text-expense">
            Kilidi kaldır
          </button>
        </div>
      )}
      {step && <PinSheet key={JSON.stringify(step)} title={step.kind === 'new' ? 'Yeni PIN (4–6 rakam)' : step.kind === 'repeat' ? 'PIN’i tekrar gir' : 'Şu anki PIN'} fixed={step.kind === 'check' ? cfg?.len : step.kind === 'repeat' ? step.first.length : undefined} onDone={(p) => void done(p)} onClose={() => setStep(null)} />}
    </Page>
  )
}

function PinSheet({ title, fixed, onDone, onClose }: { title: string; fixed?: number; onDone: (pin: string) => void; onClose: () => void }) {
  const [pin, setPin] = useState('')
  const max = fixed ?? 6
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="space-y-5 py-4">
        <PinDots length={fixed ?? Math.max(4, pin.length)} filled={pin.length} />
        <PinPad
          onDigit={(d) => {
            if (pin.length >= max) return
            const next = pin + d
            setPin(next)
            if (fixed && next.length === fixed) onDone(next)
          }}
          onBack={() => setPin((p) => p.slice(0, -1))}
        />
        {!fixed && (
          <button type="button" disabled={!validPin(pin)} onClick={() => onDone(pin)} className="btn btn-primary w-full disabled:opacity-50">
            Devam
          </button>
        )}
      </div>
    </Sheet>
  )
}
