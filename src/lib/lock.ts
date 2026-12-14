/** Uygulama kilidi: PIN ve isteğe bağlı parmak izi/yüz tanıma. Yalnızca bu telefonda saklanır, eşitlenmez. */
const KEY = 'kumbara-lock'
const ITER = 150_000

export interface LockConfig {
  salt: string
  hash: string
  len: number
  /** Kaç dakika arka planda kalınca kilitlensin (0: hemen) */
  delay: number
  /** Parmak izi/yüz tanıma için bu telefonda oluşturulan anahtarın kimliği */
  bio?: string
}

export const LOCK_DELAYS = [
  { value: 0, label: 'Hemen' },
  { value: 1, label: '1 dakika' },
  { value: 5, label: '5 dakika' },
  { value: 15, label: '15 dakika' },
]

export function getLock(): LockConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null') as LockConfig | null
    return c && typeof c.hash === 'string' && typeof c.salt === 'string' ? c : null
  } catch {
    return null
  }
}

function saveLock(c: LockConfig | null) {
  if (c) localStorage.setItem(KEY, JSON.stringify(c))
  else localStorage.removeItem(KEY)
  window.dispatchEvent(new Event('kumbara-lock'))
}

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function derive(pin: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITER }, key, 256)
  return b64(bits)
}

export const validPin = (pin: string) => /^\d{4,6}$/.test(pin)

export async function setPin(pin: string, delay = getLock()?.delay ?? 1): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  saveLock({ salt: b64(salt), hash: await derive(pin, salt), len: pin.length, delay, bio: getLock()?.bio })
}

export async function checkPin(pin: string): Promise<boolean> {
  const c = getLock()
  if (!c) return true
  return (await derive(pin, unb64(c.salt))) === c.hash
}

export function setLockDelay(delay: number): void {
  const c = getLock()
  if (c) saveLock({ ...c, delay })
}

export function removeLock(): void {
  saveLock(null)
}

export async function bioAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
  } catch {
    return false
  }
}

/** Telefonun parmak izi/yüz tanımasıyla açılacak bir anahtar oluşturur. Sunucu yok: yalnızca doğrulamanın başarısına bakılır. */
export async function enrollBio(): Promise<boolean> {
  const c = getLock()
  if (!c) return false
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Kumbara', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'kumbara', displayName: 'Kumbara' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cred) return false
  saveLock({ ...c, bio: b64(cred.rawId) })
  return true
}

export function disableBio(): void {
  const c = getLock()
  if (c) saveLock({ ...c, bio: undefined })
}

export async function verifyBio(): Promise<boolean> {
  const c = getLock()
  if (!c?.bio) return false
  try {
    const cred = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: unb64(c.bio) as BufferSource }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    return !!cred
  } catch {
    return false
  }
}
