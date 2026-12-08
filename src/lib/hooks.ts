import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { buildEntries } from './month'

/** Ayın kayıtları ve o aya düşen taksitler; veri değişince kendiliğinden yenilenir. */
export function useMonthEntries(month: string) {
  return useLiveQuery(async () => {
    const txs = await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray()
    const insts = await db.installments.toArray()
    return buildEntries(month, txs, insts)
  }, [month])
}
