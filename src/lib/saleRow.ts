// One sale row from what was typed: kilos, the price as quoted, the IVA rule, paid or owed.
// Shared by the Terminal NEW SALE form and Daily's New sale, so both save exactly the same record.

import type { Channel, Form } from '../data/ledger'
import { withIva, type IvaMode } from './iva'
import { nextReceiptNo } from './money'
import { newSale, type Sale } from './trade'
import { isPayMethod, type PayMethod } from './paymethod'

export interface SaleIn {
  day: string
  buyer?: string | null
  channel: Channel
  species: string
  form: Form
  grade?: string | null
  kg: number
  /** The price a kg as quoted: before IVA when the mode is 'top', final when 'inside'. */
  pricePerKg?: number | null
  /** A typed amount (as quoted) instead of kg x price. */
  amount?: number | null
  ivaMode: IvaMode
  ivaPct: number
  lotCodes?: string[]
  notes?: string | null
  invoiceNo?: string | null
  owed?: boolean
  /** How the buyer paid. Left out on an owed sale until it is paid. */
  payMethod?: PayMethod | null
  /** Sales already saved (and any made in the same go), for the next receipt number. */
  existing: Pick<Sale, 'sold_on' | 'receipt_no'>[]
}

/** The base (as quoted) the IVA rule is applied to: the typed amount, else kilos x price. Null when neither is known. */
export function saleBase(kg: number | null, pricePerKg: number | null | undefined, amount?: number | null): number | null {
  if (amount !== null && amount !== undefined && Number.isFinite(amount)) return amount
  if (kg === null || !Number.isFinite(kg) || pricePerKg === null || pricePerKg === undefined || !Number.isFinite(pricePerKg)) return null
  return Math.round(kg * pricePerKg)
}

export function saleRow(i: SaleIn): Sale {
  const base = saleBase(i.kg, i.pricePerKg, i.amount)
  if (base === null || base < 0) throw new Error('TYPE THE ₡ AMOUNT (NO DEFAULT PRICE FOR THIS PRODUCT).')
  if (!(i.kg > 0)) throw new Error('TYPE THE KG SOLD.')
  if (i.owed && !(i.buyer ?? '').trim()) throw new Error('TYPE THE BUYER: AN UNPAID SALE NEEDS A NAME TO CHASE.')
  const split = withIva(base, i.ivaMode, i.ivaPct)
  return newSale({
    sold_on: i.day,
    buyer: (i.buyer ?? '').trim() || null,
    channel: i.channel,
    species_key: i.species,
    form: i.form,
    grade: i.grade ?? null,
    kg: i.kg,
    amount_crc: split.total,
    iva_crc: split.iva > 0 ? split.iva : null,
    invoice_no: (i.invoiceNo ?? '').trim().slice(0, 60) || null,
    lot_codes: i.lotCodes && i.lotCodes.length ? i.lotCodes : null,
    notes: (i.notes ?? '').trim() || null,
    pay_status: i.owed ? 'owed' : 'paid',
    paid_on: i.owed ? null : i.day,
    receipt_no: nextReceiptNo(i.existing, i.day),
    pay_method: !i.owed && i.payMethod && isPayMethod(i.payMethod) ? i.payMethod : null,
  })
}
