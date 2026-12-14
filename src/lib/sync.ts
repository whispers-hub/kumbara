import { useEffect, useSyncExternalStore } from 'react'
import { db, type SyncQueueItem } from '../db'

/** Eşinle paylaşılan tablolar. `syncq` (kuyruk) bu telefona özel. */
export const SYNC_TABLES = ['transactions', 'installments', 'recurring', 'categories', 'accounts', 'templates', 'debts', 'goals', 'warranties', 'settings'] as const
/** Telefona özel ayarlar: eşitlenmez (son seçilen hesap/kişi gibi). */
export const LOCAL_SETTINGS = new Set(['lastAccountId', 'lastPerson', 'installHintDismissed', 'lastBackupAt'])

export interface SyncConfig {
  url: string
  token: string
  /** Sunucudan en son alınan değişikliğin sırası */
  lastSeq: number
  lastAt?: number
  /** Eşitlenen tablo listesinin sürümü; değişince her şey baştan alınır */
  schema?: number
}

/** SYNC_TABLES'a tablo eklenince artar: eski sürüm yeni tablonun kayıtlarını atlamış olabilir. */
const SCHEMA = 3

export interface Change {
  t: string
  id: string
  /** Kaydın son değiştiği an (ms) */
  u: number
  /** Kaydın kendisi; silindiyse null */
  d: Record<string, unknown> | null
}

export interface SyncStatus {
  state: 'off' | 'idle' | 'syncing' | 'error'
  lastAt?: number
  error?: string
}

export class SyncError extends Error {}

type Rec = Record<string, unknown> & { _u?: number }
type Tagged = { __remote?: boolean } | undefined

// ---------------------------------------------------------------- ayar ve durum

const CFG_KEY = 'kumbara-sync'

function loadConfig(): SyncConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null') as SyncConfig | null
    if (!c || typeof c.url !== 'string' || typeof c.token !== 'string') return null
    // Aynı kayıtlar yeniden gelirse "sonra değişen kazanır" kuralı onları atlar; baştan almak güvenli.
    return { ...c, lastSeq: c.schema === SCHEMA ? Number(c.lastSeq) || 0 : 0, schema: SCHEMA }
  } catch {
    return null
  }
}

let config = loadConfig()

function saveConfig(c: SyncConfig | null) {
  config = c
  if (c) localStorage.setItem(CFG_KEY, JSON.stringify(c))
  else localStorage.removeItem(CFG_KEY)
}

export function getConfig(): SyncConfig | null {
  return config
}

/** Bu telefondaki veriler silinince: bir sonraki eşitleme her şeyi sunucudan baştan indirir. */
export function forgetSyncProgress(): void {
  if (config) saveConfig({ ...config, lastSeq: 0 })
}

let status: SyncStatus = config ? { state: 'idle', lastAt: config.lastAt } : { state: 'off' }
const listeners = new Set<() => void>()

function setStatus(s: SyncStatus) {
  status = s
  for (const l of listeners) l()
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

// ---------------------------------------------------------------- değişiklikleri yakalama

const pending = new Map<string, SyncQueueItem>()
let flushTimer: ReturnType<typeof setTimeout> | undefined

function mark(t: string, id: unknown, trans: unknown) {
  if (!config || (trans as Tagged)?.__remote || id === undefined) return
  if (t === 'settings' && LOCAL_SETTINGS.has(String(id))) return
  const k = `${t}|${id}`
  pending.set(k, { k, t, id: String(id), at: Date.now() })
  flushTimer ??= setTimeout(() => void flush(), 0)
}

async function flush() {
  flushTimer = undefined
  if (!pending.size) return
  const items = [...pending.values()]
  pending.clear()
  await db.syncq.bulkPut(items)
  scheduleSync(1500)
}

// Her kayda son değişme anı (_u) yazılır; sunucudan gelenler (işaretli işlem) olduğu gibi kalır.
for (const t of SYNC_TABLES) {
  const table = db.table(t)
  table.hook('creating', function (key, obj: Rec, trans) {
    if ((trans as Tagged)?.__remote) return
    obj._u = Date.now()
    mark(t, key ?? (t === 'settings' ? obj.key : obj.id), trans)
  })
  table.hook('updating', function (_mods, key, _obj, trans) {
    if ((trans as Tagged)?.__remote) return
    mark(t, key, trans)
    return { _u: Date.now() }
  })
  table.hook('deleting', function (key, _obj, trans) {
    mark(t, key, trans)
  })
}

// ---------------------------------------------------------------- sunucu

export function normalizeUrl(raw: string): string {
  let u = raw.trim().replace(/\/+$/, '')
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`
  return u
}

async function request(cfg: Pick<SyncConfig, 'url' | 'token'>, method: string, path: string, body?: BodyInit, type?: string): Promise<Response> {
  try {
    return await fetch(cfg.url + path, {
      method,
      cache: 'no-store',
      headers: { Authorization: `Bearer ${cfg.token}`, ...(type ? { 'Content-Type': type } : {}) },
      body,
    })
  } catch {
    throw new SyncError('Sunucuya ulaşılamadı. İnterneti ve sunucunun açık olduğunu kontrol et.')
  }
}

export async function api<T>(cfg: Pick<SyncConfig, 'url' | 'token'>, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await request(cfg, method, path, body ? JSON.stringify(body) : undefined, body ? 'application/json' : undefined)
  if (res.status === 401) throw new SyncError('Erişim kodu yanlış')
  if (!res.ok) throw new SyncError(`Sunucu hata verdi (${res.status})`)
  return (await res.json()) as T
}

/** Adreste Kumbara sunucusu var mı, kod doğru mu; sunucudaki kayıt sayısını döner. */
export async function probe(url: string, token: string): Promise<{ records: number }> {
  if (location.protocol === 'https:' && url.startsWith('http:')) {
    throw new SyncError('Uygulama https ile açıldığı için http adresine bağlanamaz. Tailscale Funnel adresini (https://….ts.net) yaz.')
  }
  let ok = false
  try {
    const r = await fetch(`${url}/api/status`, { cache: 'no-store' })
    ok = r.ok && ((await r.json()) as { app?: string }).app === 'kumbara-sync'
  } catch {
    throw new SyncError('Sunucuya ulaşılamadı. Adresi ve sunucunun açık olduğunu kontrol et.')
  }
  if (!ok) throw new SyncError('Bu adreste Kumbara eşitleme sunucusu yok')
  return api(({ url, token }), 'GET', '/api/info')
}

// ---------------------------------------------------------------- eşitleme

/** Aynı kayıt hem burada hem sunucuda değiştiyse sonra değişen kazanır. */
export function decide(localU: number | undefined, dirtyAt: number | undefined, remoteU: number): 'apply' | 'keep' {
  const mine = dirtyAt !== undefined ? (localU ?? dirtyAt) : localU
  return mine !== undefined && remoteU <= mine ? 'keep' : 'apply'
}

async function applyRemote(changes: Change[]): Promise<number> {
  if (!changes.length) return 0
  let applied = 0
  await db.transaction('rw', [...SYNC_TABLES.map((t) => db.table(t)), db.syncq], async (tx) => {
    ;(tx as Tagged & object).__remote = true
    for (const c of changes) {
      if (!(SYNC_TABLES as readonly string[]).includes(c.t)) continue
      if (c.t === 'settings' && LOCAL_SETTINGS.has(c.id)) continue
      const table = db.table(c.t)
      const local = (await table.get(c.id)) as Rec | undefined
      const dirty = await db.syncq.get(`${c.t}|${c.id}`)
      if (decide(local?._u, dirty?.at, c.u) === 'keep') continue
      if (dirty) await db.syncq.delete(dirty.k)
      if (c.d) await table.put({ ...c.d, _u: c.u })
      else if (local) await table.delete(c.id)
      else continue
      applied++
    }
  })
  return applied
}

async function pull(cfg: SyncConfig): Promise<number> {
  let applied = 0
  for (;;) {
    const res = await api<{ changes: Change[]; seq: number; more: boolean }>(cfg, 'GET', `/api/changes?since=${cfg.lastSeq}`)
    applied += await applyRemote(res.changes)
    if (config !== cfg) return applied
    saveConfig({ ...cfg, lastSeq: res.seq })
    cfg = config
    if (!res.more) return applied
  }
}

async function push(cfg: SyncConfig) {
  for (;;) {
    const items = await db.syncq.limit(400).toArray()
    if (!items.length || config !== cfg) return
    const changes: Change[] = []
    for (const it of items) {
      const rec = (await db.table(it.t).get(it.id)) as Rec | undefined
      const u = rec?._u ?? it.at
      changes.push({ t: it.t, id: it.id, u, d: rec ? { ...rec, _u: u } : null })
    }
    const res = await api<{ seq: number; rejected: Change[] }>(cfg, 'POST', '/api/changes', { changes })
    await applyRemote(res.rejected)
    await db.transaction('rw', db.syncq, async () => {
      for (const it of items) if ((await db.syncq.get(it.k))?.at === it.at) await db.syncq.delete(it.k)
    })
  }
}

// ---------------------------------------------------------------- fiş fotoğrafları

const photoPath = (id: string) => `/api/photos/${encodeURIComponent(id)}`

/** Bu telefonda çekilip henüz sunucuya gitmemiş fotoğrafları yükler (kayıtlar gönderildikten sonra). */
async function uploadPhotos(cfg: SyncConfig) {
  for (const id of (await db.photos.where('up').equals(0).primaryKeys()).map(String)) {
    const p = await db.photos.get(id)
    if (!p || config !== cfg) return
    const res = await request(cfg, 'PUT', photoPath(id), new Blob([p.data], { type: p.type }), p.type)
    if (res.status === 401) throw new SyncError('Erişim kodu yanlış')
    // 413: sunucu çok büyük buldu; tekrar denemenin yararı yok.
    if (res.ok || res.status === 413) await db.photos.update(id, { up: res.ok ? 1 : -1 })
  }
}

/** Eşin çektiği fotoğrafı sunucudan alıp bu telefona kaydeder. */
export async function downloadPhoto(id: string): Promise<'ok' | 'absent' | 'error'> {
  const cfg = config
  if (!cfg) return 'absent'
  try {
    const res = await request(cfg, 'GET', photoPath(id))
    if (res.status === 404) return 'absent'
    if (!res.ok) return 'error'
    const data = await res.arrayBuffer()
    await db.photos.put({ id, data, type: res.headers.get('Content-Type') || 'image/jpeg', w: 0, h: 0, up: 1, createdAt: Date.now() })
    return 'ok'
  } catch {
    return 'error'
  }
}

let running: Promise<void> | null = null
let again = false

/** Önce sunucudakileri alır, sonra buradaki değişiklikleri gönderir. Çalışırken çağrılırsa bir tur daha döner. */
export function syncNow(): Promise<void> {
  if (!config) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await cycle()
    } while (again && config)
  })().finally(() => {
    running = null
  })
  return running
}

async function cycle() {
  if (flushTimer) {
    clearTimeout(flushTimer)
    await flush()
  }
  const cfg = config
  if (!cfg) return
  setStatus({ state: 'syncing', lastAt: cfg.lastAt })
  try {
    await pull(cfg)
    if (config) await push(config)
    if (config) await uploadPhotos(config)
    if (!config) return
    saveConfig({ ...config, lastAt: Date.now() })
    setStatus({ state: 'idle', lastAt: config.lastAt })
  } catch (e) {
    if (config) setStatus({ state: 'error', lastAt: config.lastAt, error: e instanceof Error ? e.message : String(e) })
  }
}

let syncTimer: ReturnType<typeof setTimeout> | undefined
function scheduleSync(ms: number) {
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => void syncNow(), ms)
}

/** Açılışta, öne gelince, arka plana geçerken, internet gelince ve ekran açıkken dakikada bir eşitler. */
export function useSyncLoop() {
  useEffect(() => {
    void syncNow()
    const onVisible = () => void syncNow()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    const iv = setInterval(() => document.visibilityState === 'visible' && void syncNow(), 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      clearInterval(iv)
    }
  }, [])
}

// ---------------------------------------------------------------- bağlanma

/** Sunucu boşken: bu telefondaki her şey sunucuya yüklenir. */
export async function connectAndUpload(url: string, token: string) {
  const at = Date.now()
  const items: SyncQueueItem[] = []
  for (const t of SYNC_TABLES) {
    for (const id of await db.table(t).toCollection().primaryKeys()) {
      if (t === 'settings' && LOCAL_SETTINGS.has(String(id))) continue
      items.push({ k: `${t}|${id}`, t, id: String(id), at })
    }
  }
  await db.transaction('rw', db.syncq, async () => {
    await db.syncq.clear()
    await db.syncq.bulkPut(items)
  })
  saveConfig({ url, token, lastSeq: 0, schema: SCHEMA })
  await syncOrThrow()
}

/** Sunucuda veri varken: bu telefondaki kayıtlar silinir, sunucudakiler indirilir (telefona özel ayarlar kalır). */
export async function connectAndDownload(url: string, token: string) {
  await db.transaction('rw', [...SYNC_TABLES.map((t) => db.table(t)), db.syncq], async (tx) => {
    ;(tx as Tagged & object).__remote = true
    for (const t of SYNC_TABLES) {
      if (t === 'settings') await db.settings.filter((s) => !LOCAL_SETTINGS.has(s.key)).delete()
      else await db.table(t).clear()
    }
    await db.syncq.clear()
  })
  saveConfig({ url, token, lastSeq: 0, schema: SCHEMA })
  await syncOrThrow()
}

async function syncOrThrow() {
  await syncNow()
  if (status.state === 'error') throw new SyncError(status.error)
}

export async function disconnect() {
  saveConfig(null)
  clearTimeout(syncTimer)
  pending.clear()
  await db.syncq.clear()
  setStatus({ state: 'off' })
}

export async function pendingCount(): Promise<number> {
  return db.syncq.count()
}

// ---------------------------------------------------------------- davet bağlantısı

function b64url(s: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function fromB64url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)))
}

export function inviteLink(cfg: Pick<SyncConfig, 'url' | 'token'>, base = `${location.origin}${import.meta.env.BASE_URL}`): string {
  return `${base}#esitle=${b64url(JSON.stringify({ u: cfg.url, k: cfg.token }))}`
}

export function parseInvite(hash: string): { url: string; token: string } | null {
  const m = /^#esitle=([\w-]+)$/.exec(hash)
  if (!m) return null
  try {
    const j = JSON.parse(fromB64url(m[1])) as { u?: unknown; k?: unknown }
    return typeof j.u === 'string' && typeof j.k === 'string' ? { url: j.u, token: j.k } : null
  } catch {
    return null
  }
}

/** Davet bağlantısıyla açılınca doldurulacak bilgiler (Ortak kullanım sayfası okur). */
export let invite: { url: string; token: string } | null = null
export function takeInviteFromUrl(): boolean {
  invite = parseInvite(location.hash)
  if (!invite) return false
  history.replaceState(history.state, '', location.pathname + location.search)
  return true
}
export function clearInvite() {
  invite = null
}
