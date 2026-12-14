import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react'
import { db } from '../../db'
import { useData } from '../../data'
import { useActions } from '../../actions'
import type { Transaction } from '../../types'
import { buildRows, detectColumns, findDuplicates, isTransfer, type Cell, type ColumnMap, type SignMode } from '../../lib/bankimport'
import { learnCategories, suggestCategory } from '../../lib/categorize'
import { readTable } from '../../lib/tableFile'
import { shortDate } from '../../lib/dates'
import { formatTL } from '../../lib/money'
import { cx, requestPersist, uid } from '../../lib/util'
import { Card, Field, Page, Segmented, inputClass } from '../../components/ui'

const letter = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`)

export function ImportPage({ onBack }: { onBack: () => void }) {
  const { accounts, categories, catMap, accMap } = useData()
  const { toast } = useActions()
  const txs = useLiveQuery(() => db.transactions.toArray(), [])
  const fileRef = useRef<HTMLInputElement>(null)
  const visible = accounts.filter((a) => !a.hidden)
  const [file, setFile] = useState('')
  const [rows, setRows] = useState<Cell[][] | null>(null)
  const [map, setMap] = useState<ColumnMap | null>(null)
  const [accountId, setAccountId] = useState(visible.find((a) => a.kind !== 'cash')?.id ?? visible[0]?.id ?? '')
  const [sign, setSign] = useState<SignMode>(accMap.get(accountId)?.kind === 'credit' ? 'plus' : 'minus')
  const [cats, setCats] = useState<Map<number, string>>(new Map())
  const [picked, setPicked] = useState<Map<number, boolean>>(new Map())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function open(f: File | undefined) {
    if (!f) return
    setBusy(true)
    setError('')
    try {
      const table = await readTable(f)
      if (!table.length) throw new Error('Dosyada satır bulunamadı.')
      const width = Math.max(...table.map((r) => r.length))
      setRows(table)
      setMap(detectColumns(table) ?? { header: 0, date: 0, desc: Math.min(1, width - 1), amount: Math.min(2, width - 1), debit: -1, credit: -1 })
      setFile(f.name)
      setCats(new Map())
      setPicked(new Map())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dosya okunamadı.')
    } finally {
      setBusy(false)
    }
  }

  const items = useMemo(() => {
    if (!rows || !map || !txs) return []
    const list = buildRows(rows, map, sign)
    const dup = findDuplicates(list, txs, accountId)
    const learned = learnCategories(txs)
    return list.map((r) => ({ ...r, dup: dup.has(r.row), transfer: isTransfer(r.desc), suggested: suggestCategory(r.desc, r.type, categories, learned) }))
  }, [rows, map, sign, txs, accountId, categories])

  const catOf = (it: (typeof items)[number]) => {
    const c = cats.get(it.row)
    return c && catMap.get(c)?.type === it.type ? c : it.suggested
  }
  const isPicked = (it: (typeof items)[number]) => picked.get(it.row) ?? !(it.dup || it.transfer)
  const chosen = items.filter(isPicked)

  async function save() {
    const acc = accMap.get(accountId)
    if (!acc) return setError('Hesap seç')
    const now = Date.now()
    const list: Transaction[] = chosen.map((it, i) => ({
      id: uid(),
      type: it.type,
      amount: it.amount,
      categoryId: catOf(it),
      accountId,
      person: acc.owner ?? 'shared',
      date: it.date,
      note: it.desc.slice(0, 80),
      createdAt: now + i,
    }))
    await db.transactions.bulkAdd(list)
    requestPersist()
    toast(`${list.length} kayıt eklendi`)
    setRows(null)
    setMap(null)
    setFile('')
  }

  const header = rows && map ? rows[map.header] ?? [] : []
  const width = rows ? Math.max(...rows.map((r) => r.length)) : 0
  const colOptions = Array.from({ length: width }, (_, i) => ({ value: i, label: `${letter(i)} · ${String(header[i] ?? '').slice(0, 24) || 'boş'}` }))
  const colSelect = (label: string, value: number, onChange: (v: number) => void) => (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={inputClass}>
        {colOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  )

  return (
    <Page title="Ekstre içe aktar" onBack={onBack}>
      <p className="text-sm text-muted">
        Bankanın internet şubesinden ya da uygulamasından hesap hareketlerini veya kart ekstresini <b>Excel (xlsx)</b> ya da <b>CSV</b> olarak indir ve burada seç.
        Satırlar kategorisiyle önerilir. Zaten girdiğin kayıtlar ve kart borcu ödemesi, hesaplar arası virman gibi satırlar seçilmeden gelir (harcama iki kez sayılmasın). PDF okunmaz.
      </p>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.xlsx,.xls,.txt,.htm,.html,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        aria-label="Ekstre dosyası seç"
        onChange={(e) => {
          void open(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <button type="button" onClick={() => fileRef.current?.click()} className={cx('btn mt-4 w-full', rows ? 'btn-soft' : 'btn-primary')} disabled={busy}>
        {busy ? <Loader2 size={18} className="animate-spin" /> : rows ? <FileSpreadsheet size={18} /> : <Upload size={18} />}
        {rows ? `${file} · başka dosya seç` : 'Dosya seç'}
      </button>
      {error && <p className="mt-3 text-sm font-medium text-expense">{error}</p>}

      {rows && map && (
        <div className="mt-4 space-y-3">
          <Card title="Ayarlar">
            <div className="space-y-3">
              <Field label="Hangi hesabın hareketleri?">
                <select
                  value={accountId}
                  onChange={(e) => {
                    setAccountId(e.target.value)
                    setSign(accMap.get(e.target.value)?.kind === 'credit' ? 'plus' : 'minus')
                  }}
                  className={inputClass}
                >
                  {visible.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                {colSelect('Tarih sütunu', map.date, (v) => setMap({ ...map, date: v }))}
                {colSelect('Açıklama sütunu', map.desc, (v) => setMap({ ...map, desc: v }))}
              </div>
              <Segmented
                value={map.amount >= 0 ? 'one' : 'two'}
                onChange={(v) =>
                  setMap(
                    v === 'one'
                      ? { ...map, amount: map.debit >= 0 ? map.debit : 0, debit: -1, credit: -1 }
                      : { ...map, amount: -1, debit: map.amount >= 0 ? map.amount : 0, credit: Math.min((map.amount >= 0 ? map.amount : 0) + 1, width - 1) },
                  )
                }
                options={[
                  { value: 'one', label: 'Tek tutar sütunu' },
                  { value: 'two', label: 'Borç / alacak ayrı' },
                ]}
              />
              {map.amount >= 0 ? (
                <>
                  {colSelect('Tutar sütunu', map.amount, (v) => setMap({ ...map, amount: v }))}
                  <Segmented
                    value={sign}
                    onChange={setSign}
                    options={[
                      { value: 'minus', label: 'Eksi = gider' },
                      { value: 'plus', label: 'Artı = harcama' },
                    ]}
                  />
                  <p className="text-xs text-muted">Banka hesabı dökümünde giderler genelde eksi, kredi kartı ekstresinde harcamalar artı görünür.</p>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {colSelect('Borç (gider)', map.debit, (v) => setMap({ ...map, debit: v }))}
                  {colSelect('Alacak (gelir)', map.credit, (v) => setMap({ ...map, credit: v }))}
                </div>
              )}
            </div>
          </Card>

          {items.length === 0 ? (
            <p className="rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm">Tarihi ve tutarı okunabilen satır bulunamadı. Yukarıdaki sütunları kontrol et.</p>
          ) : (
            <Card
              title={`${items.length} satır`}
              padded={false}
              action={
                <button
                  type="button"
                  onClick={() => setPicked(new Map(items.map((it) => [it.row, chosen.length !== items.length])))}
                  className="text-sm font-semibold text-primary"
                >
                  {chosen.length === items.length ? 'Hiçbiri' : 'Tümü'}
                </button>
              }
            >
              <ul className="divide-y divide-line/70">
                {items.map((it) => (
                  <li key={it.row} className={cx('flex items-start gap-3 px-4 py-2.5', !isPicked(it) && 'opacity-55')}>
                    <input
                      type="checkbox"
                      checked={isPicked(it)}
                      onChange={(e) => setPicked(new Map(picked).set(it.row, e.target.checked))}
                      aria-label={`${it.desc} satırını ekle`}
                      className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{it.desc || 'Açıklamasız'}</span>
                        <span className={cx('shrink-0 text-sm font-semibold tabular-nums', it.type === 'income' && 'text-income')}>
                          {it.type === 'income' ? '+' : '−'}
                          {formatTL(it.amount)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="shrink-0 text-xs text-muted">{shortDate(it.date, true)}</span>
                        {it.dup && <span className="shrink-0 rounded-md bg-warn/15 px-1.5 py-px text-[11px] font-semibold text-warn">zaten var</span>}
                        {!it.dup && it.transfer && <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-px text-[11px] font-semibold text-muted">kart ödemesi / virman</span>}
                        <select
                          value={catOf(it)}
                          onChange={(e) => setCats(new Map(cats).set(it.row, e.target.value))}
                          aria-label="Kategori"
                          className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs"
                        >
                          {categories
                            .filter((c) => c.type === it.type && (!c.hidden || c.id === catOf(it)))
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {chosen.length > 0 && (
            <button type="button" onClick={() => void save()} className="btn btn-primary sticky bottom-4 w-full shadow-lg">
              {chosen.length} kaydı ekle
            </button>
          )}
        </div>
      )}
    </Page>
  )
}
