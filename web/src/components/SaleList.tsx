import React, { useEffect, useMemo, useState } from 'react'
import { Ban, ChevronRight, Eye, Plus, ReceiptText, Search, SearchX, Send, Wallet } from 'lucide-react'
import { api, rp, todayWIB, type Sale } from '../api'
import { MobileFab } from './ui/MobileFab'
import { EmptyState } from './ui/EmptyState'
import type { Lang } from '../i18n'
import { MonthPicker } from './DatePicker'
import { btnPrimary, btnSecondary, inputCls } from './ui/Modal'
import { IconButton } from './ui/IconButton'
import { Segmented } from './ui/Segmented'
import { ActionMenu } from './ui/ActionMenu'
import { ActionTh, RowActions, rowLinkCls, tableCls, theadRowCls } from './ui/Table'
import { BackLink, cardCls, chipCls, pageHeaderCls, pageSubtitleCls, pageTitleCls } from './ui/primitives'
import { PageActions, detailHeaderCls } from './ui/PageActions'

/** Sales as a list of notes, and one note's detail; the new-sale form lives in SalesView. */

const card = cardCls
const fmtDate = (d: string, lang: Lang) => new Date(`${d}T00:00:00`).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

type Filter = 'all' | 'paid' | 'due' | 'void'
const isDue = (s: Sale) => s.status === 'partial' || s.status === 'credit'

export const StatusChip: React.FC<{ sale: Sale; lang: Lang }> = ({ sale, lang }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  if (sale.status === 'void') return <span className={chipCls('danger')}>{tr('Dibatalkan', 'Cancelled')}</span>
  if (isDue(sale)) return <span className={chipCls('warn')}>{tr(`Sisa ${rp(sale.remaining)}`, `Due ${rp(sale.remaining)}`)}</span>
  return <span className={chipCls('success')}>{tr('Lunas', 'Paid')}</span>
}

const itemsSummary = (s: Sale) => {
  const first = s.items[0]
  if (!first) return ''
  const name = first.variant_name && first.variant_name.toLowerCase() !== 'standard' ? `${first.product_name} · ${first.variant_name}` : first.product_name
  return s.items.length > 1 ? `${name} +${s.items.length - 1}` : name
}

export const SaleList: React.FC<{
  sales: Sale[]
  isOwner: boolean
  lang: Lang
  onNew: () => void
  onOpen: (s: Sale) => void
  onShare: (s: Sale) => void
  onVoid: (s: Sale) => void
  onSettle: (s: Sale) => void
}> = ({ sales, isOwner, lang, onNew, onOpen, onShare, onVoid, onSettle }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [month, setMonth] = useState(todayWIB().slice(0, 7))
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  // The month comes from the server (the shared list holds only the latest notes); `sales` changing means something was saved.
  const [monthSales, setMonthSales] = useState<Sale[] | null>(null)
  useEffect(() => {
    let live = true
    api
      .listSales(month)
      .then((list) => live && setMonthSales(list))
      .catch(() => live && setMonthSales(null))
    return () => {
      live = false
    }
  }, [month, sales])
  const inMonth = useMemo(() => monthSales ?? sales.filter((s) => s.sale_date.startsWith(month)), [monthSales, sales, month])
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return inMonth
      .filter((s) => (filter === 'all' ? true : filter === 'paid' ? s.status === 'paid' : filter === 'due' ? isDue(s) : s.status === 'void'))
      .filter((s) => {
        const hay = `${s.invoice_no} ${s.customer_name} ${s.items.map((i) => `${i.product_name} ${i.variant_name} ${i.variant_code}`).join(' ')}`.toLowerCase()
        return words.every((w) => hay.includes(w))
      })
      .sort((a, b) => b.sale_date.localeCompare(a.sale_date) || b.id - a.id)
  }, [inMonth, q, filter])

  const valid = inMonth.filter((s) => s.status !== 'void')
  const total = valid.reduce((a, s) => a + s.total_amount, 0)
  const profit = valid.reduce((a, s) => a + s.gross_profit, 0)
  const count = (f: Filter) => inMonth.filter((s) => (f === 'all' ? true : f === 'paid' ? s.status === 'paid' : f === 'due' ? isDue(s) : s.status === 'void')).length

  return (
    <div>
      {inMonth.length > 0 && <MobileFab icon={Plus} label={tr('Tambah penjualan', 'New sale')} onClick={onNew} />}
      <div className={pageHeaderCls}>
        <div>
          <h1 className={pageTitleCls}>{tr('Penjualan', 'Sales')}</h1>
          <p className={pageSubtitleCls}>
            {valid.length} {tr('nota bulan ini', 'notes this month')} · {rp(total)}
            {isOwner && (
              <>
                {' '}
                · {tr('laba kotor', 'gross profit')} <span className="text-[#15803D] font-medium">{rp(profit)}</span>
              </>
            )}
          </p>
        </div>
        <button type="button" onClick={onNew} className={`${btnPrimary} max-md:hidden`}>
          <Plus size={15} />
          {tr('Tambah penjualan', 'New sale')}
        </button>
      </div>

      <section className={card}>
        <div className="p-4 border-b border-[#E3E8EE] flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 lg:max-w-[320px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#556270] pointer-events-none" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tr('Cari nota, pelanggan, barang', 'Search note, customer, item')}
              className={`${inputCls} pl-9`}
            />
          </div>
          <div className="w-full sm:w-[200px]">
            <MonthPicker value={month} onChange={setMonth} lang={lang} ariaLabel={tr('Bulan', 'Month')} />
          </div>
          <Segmented
            label={tr('Status nota', 'Note status')}
            value={filter}
            onChange={setFilter}
            items={[
              { key: 'all', label: tr('Semua', 'All'), count: count('all') },
              { key: 'paid', label: tr('Lunas', 'Paid'), count: count('paid') },
              { key: 'due', label: tr('Piutang', 'Due'), count: count('due') },
              { key: 'void', label: tr('Batal', 'Void'), count: count('void') },
            ]}
          />
        </div>

        {shown.length === 0 ? (
          inMonth.length ? (
            <EmptyState
              icon={SearchX}
              title={tr('Tidak ada nota yang cocok', 'No matching notes')}
              description={tr('Coba kata kunci lain atau pilih tab Semua.', 'Try another keyword or the All tab.')}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setQ('')
                    setFilter('all')
                  }}
                  className={btnSecondary}
                >
                  {tr('Hapus filter', 'Clear filters')}
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={ReceiptText}
              title={tr('Belum ada penjualan bulan ini', 'No sales this month')}
              description={tr('Setiap nota yang disimpan muncul di sini, lengkap dengan status bayarnya.', 'Every saved note shows up here with its payment status.')}
              action={
                <button type="button" onClick={onNew} className={btnPrimary}>
                  <Plus size={15} />
                  {tr('Tambah penjualan', 'New sale')}
                </button>
              }
            />
          )
        ) : (
          <>
            <table className={`hidden md:table ${tableCls}`}>
              <thead>
                <tr className={theadRowCls}>
                  <th className="py-2.5 pl-5 pr-3 font-medium">{tr('Tanggal', 'Date')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Pelanggan', 'Customer')}</th>
                  <th className="py-2.5 px-3 font-medium max-lg:hidden">{tr('Barang', 'Items')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <ActionTh label={tr('Aksi', 'Actions')} />
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const off = s.status === 'void'
                  return (
                    <tr key={s.id} onClick={() => onOpen(s)} className={rowLinkCls}>
                      <td className="py-3 pl-5 pr-3 tabular text-[#414D5A] whitespace-nowrap">{fmtDate(s.sale_date, lang)}</td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpen(s)
                          }}
                          className={`text-left font-medium cursor-pointer hover:text-[#1769AA] focus:outline-none focus-visible:underline ${off ? 'text-[#8A96A3]' : 'text-[#16202A]'}`}
                        >
                          {s.customer_name || tr('Pelanggan umum', 'Walk-in')}
                        </button>
                        <div className="text-[11.5px] text-[#556270] font-mono">{s.invoice_no}</div>
                      </td>
                      <td className="py-3 px-3 text-[12.5px] text-[#414D5A] max-w-[320px] truncate max-lg:hidden">{itemsSummary(s)}</td>
                      <td className={`py-3 px-3 text-right tabular font-semibold whitespace-nowrap ${off ? 'text-[#8A96A3] line-through' : 'text-[#16202A]'}`}>
                        {rp(s.total_amount)}
                      </td>
                      <td className="py-3 px-3">
                        <StatusChip sale={s} lang={lang} />
                      </td>
                      <RowActions>
                        <IconButton label={tr('Kirim / cetak nota', 'Share / print')} onClick={() => onShare(s)}>
                          <Send size={15} />
                        </IconButton>
                        <ActionMenu
                          label={tr(`Aksi untuk ${s.invoice_no}`, `Actions for ${s.invoice_no}`)}
                          items={[
                            { label: tr('Lihat detail', 'View details'), icon: <Eye size={15} />, onSelect: () => onOpen(s) },
                            { label: tr('Catat pembayaran', 'Record payment'), icon: <Wallet size={15} />, hidden: off || s.remaining <= 0, onSelect: () => onSettle(s) },
                            { label: tr('Retur / batalkan', 'Return / cancel'), icon: <Ban size={15} />, danger: true, hidden: off, onSelect: () => onVoid(s) },
                          ]}
                        />
                      </RowActions>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <ul className="md:hidden list-none m-0 p-0">
              {shown.map((s) => (
                <li key={s.id} className="border-b border-[#EEF1F4] last:border-b-0">
                  <button type="button" onClick={() => onOpen(s)} className="w-full px-4 py-3 flex items-center gap-3 text-left cursor-pointer hover:bg-[#F8FAFC]">
                    <span className="flex-1 min-w-0">
                      <span className={`block text-[13.5px] font-medium truncate ${s.status === 'void' ? 'text-[#8A96A3]' : 'text-[#16202A]'}`}>
                        {s.customer_name || tr('Pelanggan umum', 'Walk-in')}
                      </span>
                      <span className="block text-[11.5px] text-[#556270] truncate">
                        {fmtDate(s.sale_date, lang)} · {itemsSummary(s)}
                      </span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className={`block text-[13px] font-semibold tabular ${s.status === 'void' ? 'text-[#8A96A3] line-through' : 'text-[#16202A]'}`}>
                        {rp(s.total_amount)}
                      </span>
                      <StatusChip sale={s} lang={lang} />
                    </span>
                    <ChevronRight size={18} className="text-[#A4AFBB] shrink-0" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}

const METHOD: Record<string, string> = { cash: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }

export const SaleDetail: React.FC<{
  sale: Sale
  isOwner: boolean
  lang: Lang
  onBack: () => void
  onShare: () => void
  onVoid: () => void
  onSettle: () => void
}> = ({ sale: s, isOwner, lang, onBack, onShare, onVoid, onSettle }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const off = s.status === 'void'
  const due = !off && s.remaining > 0
  return (
    <div>
      <BackLink onClick={onBack}>{tr('Penjualan', 'Sales')}</BackLink>
      <div className={detailHeaderCls}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className={pageTitleCls}>{s.customer_name || tr('Pelanggan umum', 'Walk-in')}</h1>
            <StatusChip sale={s} lang={lang} />
          </div>
          <p className={pageSubtitleCls}>
            <span className="font-mono">{s.invoice_no}</span> · {fmtDate(s.sale_date, lang)} · {tr('dicatat oleh', 'by')} {s.created_by}
          </p>
        </div>
        <PageActions
          menuLabel={tr(`Aksi untuk ${s.invoice_no}`, `Actions for ${s.invoice_no}`)}
          primary={
            due
              ? { label: tr('Catat pembayaran', 'Record payment'), icon: Wallet, onClick: onSettle }
              : { label: tr('Kirim / cetak nota', 'Share / print'), icon: Send, onClick: onShare }
          }
          secondary={[
            { label: tr('Kirim / cetak nota', 'Share / print'), icon: <Send size={15} />, hidden: !due, onSelect: onShare },
            { label: tr('Retur / batalkan', 'Return / cancel'), icon: <Ban size={15} />, danger: true, hidden: off, onSelect: onVoid },
          ]}
        />
      </div>

      {off && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B]">
          {tr('Nota ini sudah diretur / dibatalkan. Stok barangnya sudah dikembalikan.', 'This note was returned / cancelled. Its stock was restored.')}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px] items-start">
        <section className={card}>
          <div className="px-4 md:px-5 py-3 border-b border-[#E3E8EE] text-[14px] font-semibold text-[#16202A]">{tr('Barang', 'Items')}</div>
          <ul className="list-none m-0 p-0">
            {s.items.map((i) => (
              <li key={i.id} className="px-4 md:px-5 py-3 border-b border-[#EEF1F4] last:border-b-0 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13.5px] text-[#16202A]">
                    {i.product_name}
                    {i.variant_name && i.variant_name.toLowerCase() !== 'standard' && <span className="text-[#556270]"> · {i.variant_name}</span>}
                  </div>
                  <div className="text-[11.5px] text-[#556270] tabular">
                    <span className="font-mono">{i.variant_code}</span> · {i.qty} {i.unit} × {rp(i.sell_price)}
                    {isOwner && ` · ${tr('modal', 'cost')} ${rp(i.cost_price)}`}
                  </div>
                </div>
                <div className="text-right shrink-0 tabular">
                  <div className="text-[13.5px] font-medium text-[#16202A]">{rp(i.subtotal_sell)}</div>
                  {isOwner && !off && <div className="text-[11.5px] text-[#15803D]">+{rp(i.gross_profit)}</div>}
                </div>
              </li>
            ))}
          </ul>
          <div className="px-4 md:px-5 py-3 border-t border-[#E3E8EE] flex items-baseline justify-between">
            <span className="text-[13px] text-[#556270]">Total</span>
            <span className={`text-[18px] font-bold tabular ${off ? 'text-[#8A96A3] line-through' : 'text-[#16202A]'}`}>{rp(s.total_amount)}</span>
          </div>
        </section>

        <section className={card}>
          <div className="px-4 py-3 border-b border-[#E3E8EE] text-[14px] font-semibold text-[#16202A]">{tr('Pembayaran', 'Payments')}</div>
          {s.payments.length === 0 ? (
            <div className="px-4 py-4 text-[12.5px] text-[#556270]">{tr('Belum ada pembayaran', 'No payments yet')}</div>
          ) : (
            <ul className="list-none m-0 p-0">
              {s.payments.map((pm) => (
                <li key={pm.id} className="px-4 py-2.5 border-b border-[#EEF1F4] flex items-center justify-between gap-3 text-[13px]">
                  <span>
                    <span className="text-[#16202A]">{METHOD[pm.method] ?? pm.method}</span>
                    {pm.payment_type === 'dp' && <span className="text-[#556270]"> · DP</span>}
                    <span className="block text-[11.5px] text-[#556270]">{fmtDate(pm.payment_date, lang)}</span>
                  </span>
                  <span className={`tabular font-medium ${off ? 'text-[#8A96A3] line-through' : 'text-[#16202A]'}`}>{rp(pm.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <dl className="m-0 px-4 py-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
            {off ? (
              <>
                <dt className="text-[#556270]">{tr('Dikembalikan ke pelanggan', 'Refunded to customer')}</dt>
                <dd className="m-0 text-right tabular font-semibold text-[#16202A]">{rp(s.paid_amount)}</dd>
              </>
            ) : (
              <>
                <dt className="text-[#556270]">{tr('Terbayar', 'Paid')}</dt>
                <dd className="m-0 text-right tabular text-[#16202A]">{rp(s.paid_amount)}</dd>
                <dt className="text-[#556270]">{tr('Sisa', 'Remaining')}</dt>
                <dd className={`m-0 text-right tabular font-semibold ${s.remaining > 0 ? 'text-[#B45309]' : 'text-[#16202A]'}`}>{rp(s.remaining)}</dd>
              </>
            )}
            {isOwner && !off && (
              <>
                <dt className="text-[#556270]">{tr('Laba kotor', 'Gross profit')}</dt>
                <dd className="m-0 text-right tabular text-[#15803D] font-medium">{rp(s.gross_profit)}</dd>
              </>
            )}
          </dl>

        </section>
      </div>
      {s.notes && <p className="m-0 mt-3 text-[12.5px] text-[#556270]">{s.notes}</p>}
    </div>
  )
}
