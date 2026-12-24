import React, { useEffect, useState } from 'react'
import { api, rp, todayWIB, type Sale } from '../api'
import type { Lang } from '../i18n'
import { DatePicker } from './DatePicker'
import { Field, Modal, MoneyInput, btnPrimary, btnSecondary } from './ui/Modal'

const METHODS = [
  ['cash', 'Tunai', 'Cash'],
  ['transfer', 'Transfer', 'Transfer'],
  ['qris', 'QRIS', 'QRIS'],
] as const
type Method = (typeof METHODS)[number][0]

/**
 * Record a payment on a note that still has money owing. Shared by Piutang and the sale detail,
 * so a cashier can take the rest of a deposit from whichever page they are on.
 */
export const SettleModal: React.FC<{
  sale: Sale | null
  lang: Lang
  onClose: () => void
  onSaved: (sale: Sale) => void
}> = ({ sale, lang, onClose, onSaved }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [method, setMethod] = useState<Method>('transfer')
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(todayWIB)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!sale) return
    setAmount(sale.remaining)
    setMethod('transfer')
    setDate(todayWIB())
    setErr('')
  }, [sale])

  const save = async () => {
    if (!sale) return
    if (amount <= 0) return setErr(tr('Nominal bayar harus lebih dari 0', 'Amount must be more than 0'))
    if (amount > sale.remaining) return setErr(tr(`Nominal melebihi sisa ${rp(sale.remaining)}`, `Amount is more than the ${rp(sale.remaining)} due`))
    setSaving(true)
    setErr('')
    try {
      const saved = await api.addSalePayment(sale.id, { payment_date: date, method, amount, notes: 'Pelunasan piutang' })
      onSaved(saved)
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('Gagal menyimpan pembayaran', 'Could not save the payment'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={Boolean(sale)}
      onClose={onClose}
      size="sm"
      title={tr('Catat pembayaran', 'Record payment')}
      subtitle={sale ? `${sale.customer_name || tr('Pelanggan umum', 'Walk-in')} · ${sale.invoice_no} · ${tr('sisa', 'due')} ${rp(sale.remaining)}` : ''}
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            {tr('Batal', 'Cancel')}
          </button>
          <button type="button" disabled={saving} onClick={() => void save()} className={btnPrimary}>
            {saving ? tr('Menyimpan...', 'Saving...') : tr('Simpan pembayaran', 'Save payment')}
          </button>
        </>
      }
    >
      {sale && (
        <div className="flex flex-col gap-3">
          {err && <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-[12.5px]">{err}</div>}
          <Field label={tr('Nominal', 'Amount')} required hint={amount === sale.remaining ? tr('Nota jadi lunas', 'Note becomes paid') : undefined}>
            {(id) => (
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <MoneyInput id={id} value={amount} onChange={setAmount} aria-label={tr('Nominal', 'Amount')} />
                <button
                  type="button"
                  onClick={() => setAmount(sale.remaining)}
                  className="h-10 max-md:h-11 px-3 rounded-[10px] border border-[#D5DCE3] bg-white text-[12.5px] font-medium text-[#414D5A] hover:border-[#A4AFBB] cursor-pointer"
                >
                  {tr('Lunasi', 'Pay all')}
                </button>
              </div>
            )}
          </Field>
          <div>
            <div className="text-[12.5px] font-medium text-[#414D5A] mb-1.5">{tr('Bayar pakai', 'Paid with')}</div>
            <div className="flex gap-2" role="radiogroup" aria-label={tr('Bayar pakai', 'Paid with')}>
              {METHODS.map(([m, id, en]) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={method === m}
                  onClick={() => setMethod(m)}
                  className={`h-9 max-md:h-10 px-4 rounded-[10px] border text-[13px] font-medium cursor-pointer transition-colors ${
                    method === m ? 'border-[#1769AA] bg-[#E3EFF8] text-[#0F4C7D]' : 'border-[#D5DCE3] bg-white text-[#414D5A] hover:border-[#A4AFBB]'
                  }`}
                >
                  {tr(id, en)}
                </button>
              ))}
            </div>
          </div>
          <Field label={tr('Tanggal bayar', 'Payment date')} required>
            {() => <DatePicker value={date} onChange={setDate} lang={lang} ariaLabel={tr('Tanggal bayar', 'Payment date')} />}
          </Field>
        </div>
      )}
    </Modal>
  )
}
