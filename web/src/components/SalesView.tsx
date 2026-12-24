import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Eye, EyeOff, MessageCircle, Plus, Printer, Search, ShoppingBag, X } from 'lucide-react'
import { api, rp, todayWIB, waUrl, type Product, type ProductVariant, type Sale } from '../api'
import { EmptyState } from './ui/EmptyState'
import { dict, type Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { DatePicker } from './DatePicker'
import { SaleDetail, SaleList } from './SaleList'
import { SettleModal } from './SettleModal'
import { Modal, MoneyInput, QtyInput, btnPrimary, btnSecondary, inputCls, stickyBarCls } from './ui/Modal'
import { Select } from './ui/Select'
import { BackLink, pageTitleCls } from './ui/primitives'

interface SalesViewProps {
  products: Product[]
  sales: Sale[]
  isOwner: boolean
  lang: Lang
  onSaleSaved?: (s: Sale) => void
  onRefresh: () => Promise<void> | void
  onToast: (msg: string) => void
}

interface DraftLine {
  variant: ProductVariant
  qty: number
  sellPrice: number
}

interface DraftPayment {
  method: 'cash' | 'transfer' | 'qris'
  paymentType: 'full' | 'dp'
  amount: number
}

const PAY_METHOD: Record<string, string> = { cash: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }
const payLabel = (m: string) => PAY_METHOD[m] ?? m
/** Receipt date: 2026-12-24 → 24 Des 2026 (Indonesian, as printed for customers). */
const noteDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
const todayStr = todayWIB

export const SalesView: React.FC<SalesViewProps> = ({ products, sales, isOwner, lang, onSaleSaved, onRefresh, onToast }) => {
  const t = dict[lang]
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'new' } | { kind: 'detail'; sale: Sale }>({ kind: 'list' })
  const [saleDate, setSaleDate] = useState(todayStr)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([])
  // Payment is two questions: how much is paid now (all, part, none), and how (one method, or several).
  const [payStatus, setPayStatus] = useState<'full' | 'dp' | 'none'>('full')
  const [method, setMethod] = useState<DraftPayment['method']>('cash')
  const [dpAmount, setDpAmount] = useState(0)
  const [cashGiven, setCashGiven] = useState(0)
  const [splitRows, setSplitRows] = useState<DraftPayment[] | null>(null)
  const [hideCost, setHideCost] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Smart search picker
  const [pickerQuery, setPickerQuery] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  // Products with options are picked value by value (e.g. Ukuran, then Tipe).
  const [pickProduct, setPickProduct] = useState<Product | null>(null)
  const [pickVals, setPickVals] = useState<string[]>([])

  // WA / Print Modal & Confirm Retur Modal
  const [waSale, setWaSale] = useState<Sale | null>(null)
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null)
  const [voidLoading, setVoidLoading] = useState(false)
  const [voidReason, setVoidReason] = useState('')
  const [settleTarget, setSettleTarget] = useState<Sale | null>(null)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  /** Every word must match somewhere, so "royal 160 full" finds Royal Dream 160×200 · Full set. */
  const pickerGroups = useMemo(() => {
    const tokens = pickerQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const groups: Array<{ product: Product; variants: ProductVariant[] }> = []
    for (const p of products) {
      const vs = p.variants.filter((v) => {
        const hay = `${p.name} ${p.brand} ${v.variant_name} ${v.code}`.toLowerCase()
        return tokens.every((t) => hay.includes(t))
      })
      if (vs.length) groups.push({ product: p, variants: vs })
      if (groups.length >= 8) break
    }
    return groups
  }, [products, pickerQuery])

  const startOptionPick = (p: Product, candidates: ProductVariant[]) => {
    // Preselect any option where the search already narrowed to one value.
    const opts = p.options ?? []
    setPickVals(
      opts.map((_, i) => {
        const vals = new Set(candidates.map((v) => (v.option_values ?? [])[i]).filter(Boolean))
        return vals.size === 1 ? [...vals][0] : ''
      }),
    )
    setPickProduct(p)
  }
  const variantFor = (p: Product, vals: string[]) => p.variants.find((v) => vals.every((x, i) => (v.option_values ?? [])[i]?.toLowerCase() === x.toLowerCase()))
  const choosePickValue = (i: number, value: string) => {
    if (!pickProduct) return
    const next = pickVals.map((x, j) => (j === i ? (x === value ? '' : value) : x))
    setPickVals(next)
    if (next.every(Boolean)) {
      const v = variantFor(pickProduct, next)
      if (v) {
        addVariantToNota(v)
        setPickProduct(null)
      }
    }
  }

  const totals = useMemo(() => {
    let totalSell = 0
    let totalCost = 0
    for (const l of lines) {
      totalSell += l.sellPrice * l.qty
      totalCost += l.variant.cost_price * l.qty
    }
    return { totalSell, totalCost, profit: totalSell - totalCost }
  }, [lines])

  const addVariantToNota = (v: ProductVariant) => {
    if (v.current_stock <= 0) {
      onToast(`Stok ${v.code} kosong!`)
      return
    }
    setLines((prev) => {
      const idx = prev.findIndex((x) => x.variant.id === v.id)
      if (idx >= 0) {
        const next = [...prev]
        if (next[idx].qty < v.current_stock) {
          next[idx] = { ...next[idx], qty: next[idx].qty + 1 }
        }
        return next
      }
      return [...prev, { variant: v, qty: 1, sellPrice: v.default_sell_price }]
    })
    setPickerQuery('')
    setPickerOpen(false)
    setPickProduct(null)
  }

  const payments: DraftPayment[] = splitRows
    ? splitRows
    : payStatus === 'full'
      ? [{ method, paymentType: 'full', amount: totals.totalSell }]
      : payStatus === 'dp'
        ? [{ method, paymentType: 'dp', amount: Math.min(dpAmount, totals.totalSell) }]
        : []
  const startSplit = () => {
    const half = Math.round(totals.totalSell / 2)
    setSplitRows([
      { method: 'cash', paymentType: 'full', amount: half },
      { method: 'transfer', paymentType: 'full', amount: Math.max(0, totals.totalSell - half) },
    ])
  }
  const resetPayment = () => {
    setPayStatus('full')
    setMethod('cash')
    setDpAmount(0)
    setCashGiven(0)
    setSplitRows(null)
  }

  const paidTotal = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const receivable = Math.max(0, totals.totalSell - paidTotal)

  const handleSaveSale = async () => {
    if (lines.length === 0) {
      setError('Pilih minimal 1 barang untuk dijual')
      return
    }
    setSaving(true)
    setError('')
    try {
      const created = await api.createSale({
        sale_date: saleDate,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        due_date: payStatus !== 'full' ? dueDate : '',
        notes: '',
        items: lines.map((l) => ({
          variant_id: l.variant.id,
          qty: l.qty,
          sell_price: l.sellPrice,
        })),
        payments: payments
          .filter((p) => p.amount > 0)
          .map((p) => (splitRows ? { ...p, paymentType: paidTotal >= totals.totalSell ? ('full' as const) : ('dp' as const) } : p))
          .map((p) => ({
            method: p.method,
            payment_type: p.paymentType,
            amount: p.amount,
            notes: '',
          })),
      })
      onSaleSaved?.(created)
      setLines([])
      setCustomerName('')
      setCustomerPhone('')
      setDueDate('')
      resetPayment()
      setWaSale(created)
      setView({ kind: 'detail', sale: created })
      onToast(`Nota ${created.invoice_no} berhasil disimpan`)
      void onRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan nota')
    } finally {
      setSaving(false)
    }
  }

  const handleVoid = (sale: Sale) => {
    setVoidReason('')
    setVoidTarget(sale)
  }

  const confirmVoid = async () => {
    if (!voidTarget) return
    if (!voidReason.trim()) return onToast(lang === 'id' ? 'Isi alasan retur dulu' : 'Enter a reason first')
    setVoidLoading(true)
    try {
      const voided = await api.voidSale(voidTarget.id, voidReason.trim())
      onSaleSaved?.(voided)
      setView((v) => (v.kind === 'detail' && v.sale.id === voided.id ? { kind: 'detail', sale: voided } : v))
      onToast(`Nota ${voidTarget.invoice_no} dibatalkan, stok kembali`)
      setVoidTarget(null)
      void onRefresh()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal membatalkan nota')
    } finally {
      setVoidLoading(false)
    }
  }

  const buildWaText = (s: Sale) => {
    const itemsList = s.items ?? []
    const paymentsList = s.payments ?? []
    const itemLines = itemsList
      .map((i, idx) => {
        const variant = i.variant_name && i.variant_name !== 'Standard' ? ` (${i.variant_name})` : ''
        return `${idx + 1}. *${i.product_name}${variant}*\n   ${i.qty} ${i.unit} × ${rp(i.sell_price)} = *${rp(i.subtotal_sell)}*`
      })
      .join('\n')
    const payLines =
      paymentsList.length > 0 ? paymentsList.map((p) => `• ${payLabel(p.method)}${p.payment_type === 'dp' ? ' (DP)' : ''}, ${noteDate(p.payment_date)}: ${rp(p.amount)}`).join('\n') : '• Belum ada pembayaran (Kredit)'
    const statusLine =
      s.status === 'void'
        ? 'Status: *RETUR / BATAL*'
        : s.remaining > 0
          ? `Terbayar: ${rp(s.paid_amount)}\n*Sisa Piutang: ${rp(s.remaining)}*`
          : `Terbayar: ${rp(s.paid_amount)}\nStatus: *LUNAS*`

    return [
      '*NOTA PENJUALAN — FURNISTOCK*',
      '--------------------------------',
      `No. Nota : ${s.invoice_no}`,
      `Tanggal  : ${noteDate(s.sale_date)}`,
      `Pelanggan: ${s.customer_name || 'Pelanggan Umum'}`,
      '--------------------------------',
      itemLines,
      '--------------------------------',
      `*TOTAL: ${rp(s.total_amount)}*`,
      '',
      '*Pembayaran:*',
      payLines,
      statusLine,
      s.notes ? `\nCatatan: ${s.notes}` : '',
      '\nTerima kasih telah berbelanja!',
    ]
      .filter(Boolean)
      .join('\n')
  }

  const modals = (
    <>
      {/* WA / Print Nota Modal */}
      <Modal
        open={!!waSale}
        onClose={() => setWaSale(null)}
        title={tr('Kirim / cetak nota', 'Send / print receipt')}
        subtitle={waSale?.invoice_no}
        printable
        footer={
          waSale && (
            <>
              <button type="button" onClick={() => window.print()} className={btnSecondary}>
                <Printer size={15} />
                {tr('Cetak', 'Print')}
              </button>
              {waSale.customer_phone && (
                <a
                  href={waUrl(waSale.customer_phone, buildWaText(waSale))}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-[10px] bg-[#16A34A] hover:bg-[#15803D] text-white text-[13px] font-semibold no-underline"
                >
                  <MessageCircle size={15} />
                  {tr('Kirim via WA', 'Send via WA')}
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(buildWaText(waSale)).catch(() => {})
                  onToast(tr('Teks nota disalin untuk WhatsApp', 'Receipt text copied for WhatsApp'))
                }}
                className={btnPrimary}
              >
                <Copy size={15} />
                {tr('Salin teks WA', 'Copy WA text')}
              </button>
            </>
          )
        }
      >
        {waSale && (
          <>
            {/* Visual Receipt */}
            <div className="border border-[#E3E8EE] rounded-xl p-4 bg-[#FAFBFC] text-[12.5px] text-[#16202A] print:border-0 print:bg-white print:p-2">
              <div className="flex items-start justify-between border-b border-dashed border-[#C5CED8] pb-3 mb-3">
                <div>
                  <div className="text-[16px] font-extrabold tracking-tight text-[#16202A]">FURNISTOCK</div>
                  <div className="text-xs text-[#556270]">Nota penjualan</div>
                </div>
                <div className="text-right">
                  <div className="font-bold tabular text-[12px]">{waSale.invoice_no}</div>
                  <div className="text-xs text-[#556270] tabular">{noteDate(waSale.sale_date)}</div>
                </div>
              </div>

              <div className="flex justify-between text-[12px] mb-3">
                <span className="text-[#677482]">Pelanggan</span>
                <span className="font-semibold">{waSale.customer_name || 'Pelanggan umum'}</span>
              </div>

              <div className="border-y border-dashed border-[#C5CED8] py-2.5 mb-3 space-y-2">
                {waSale.items.map((it) => (
                  <div key={it.id} className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-[#16202A]">
                        {it.product_name}
                        {it.variant_name && it.variant_name !== 'Standard' ? ` (${it.variant_name})` : ''}
                      </div>
                      <div className="text-xs text-[#677482] tabular">
                        {it.qty} {it.unit} × {rp(it.sell_price)}
                      </div>
                    </div>
                    <div className="font-semibold tabular whitespace-nowrap">{rp(it.subtotal_sell)}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[13.5px] font-bold">
                  <span>Total tagihan</span>
                  <span className="tabular">{rp(waSale.total_amount)}</span>
                </div>

                {(waSale.payments ?? []).length > 0 && (
                  <div className="pt-1 space-y-1 text-xs text-[#414D5A]">
                    {(waSale.payments ?? []).map((p) => (
                      <div key={p.id} className="flex justify-between">
                        <span>
                          Bayar {payLabel(p.method)}{p.payment_type === 'dp' ? ' · DP' : ''} · {noteDate(p.payment_date)}
                        </span>
                        <span className="tabular font-medium">{rp(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[#E3E8EE] mt-2">
                  <span className="text-[12px] text-[#677482]">Status</span>
                  {waSale.status === 'void' ? (
                    <span className="px-2 py-0.5 rounded-md border border-[#FECACA] text-xs font-semibold bg-[#FEF2F2] text-[#DC2626]">Dibatalkan</span>
                  ) : waSale.remaining > 0 ? (
                    <span className="px-2 py-0.5 rounded-md border border-[#FDE68A] text-xs font-semibold bg-[#FFFBEB] text-[#B45309] tabular">Sisa {rp(waSale.remaining)}</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md border border-[#BBF7D0] text-xs font-semibold bg-[#ECFDF3] text-[#15803D]">Lunas</span>
                  )}
                </div>

                {waSale.notes && <div className="text-xs text-[#677482] pt-1">Catatan: {waSale.notes}</div>}
              </div>
            </div>
          </>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(voidTarget)}
        title="Retur / batalkan nota?"
        message={voidTarget ? `Nota ${voidTarget.invoice_no} (${voidTarget.customer_name || 'Pelanggan Umum'}) akan dibatalkan dan stok barang dikembalikan.` : ''}
        confirmLabel="Ya, retur nota"
        loading={voidLoading}
        onConfirm={() => void confirmVoid()}
        onCancel={() => setVoidTarget(null)}
        extra={
          <input
            autoFocus
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            placeholder={lang === 'id' ? 'Alasan, mis. barang cacat dikembalikan' : 'Reason, e.g. returned damaged'}
            aria-label={lang === 'id' ? 'Alasan retur' : 'Return reason'}
            className={`${inputCls} mt-3`}
          />
        }
      />

      <SettleModal
        sale={settleTarget}
        lang={lang}
        onClose={() => setSettleTarget(null)}
        onSaved={(settled) => {
          onSaleSaved?.(settled)
          setView((v) => (v.kind === 'detail' && v.sale.id === settled.id ? { kind: 'detail', sale: settled } : v))
          onToast(lang === 'id' ? `Pembayaran ${settled.invoice_no} dicatat` : `Payment for ${settled.invoice_no} recorded`)
          setSettleTarget(null)
          void onRefresh()
        }}
      />
    </>
  )

  const lbl = 'flex flex-col gap-1.5 text-[12.5px] font-medium text-[#414D5A]'
  const lineCols = 'md:grid-cols-[1fr_140px_170px_140px_32px]'

  if (view.kind === 'new')
    return (
      <div>
        <BackLink onClick={() => setView({ kind: 'list' })}>{lang === 'id' ? 'Penjualan' : 'Sales'}</BackLink>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h1 className={pageTitleCls}>{lang === 'id' ? 'Tambah penjualan' : 'New sale'}</h1>
          {isOwner && (
            <button
              type="button"
              onClick={() => setHideCost((h) => !h)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[#C5CED8] bg-white text-[12.5px] font-medium cursor-pointer"
            >
              {hideCost ? <Eye size={14} /> : <EyeOff size={14} />}
              {hideCost ? t.sales_show_cost : t.sales_hide_cost}
            </button>
          )}
        </div>

        <section className="bg-white border border-[#E3E8EE] rounded-2xl shadow-[0_1px_2px_rgba(22,32,42,0.04)]">
          {/* Note details */}
          <div className="p-4 md:p-5 grid gap-3 md:grid-cols-2">
            <div className={lbl}>
              <span>{tr('Tanggal', 'Date')}</span>
              <DatePicker value={saleDate} onChange={setSaleDate} lang={lang} ariaLabel={tr('Tanggal', 'Date')} />
            </div>
            <label className={lbl}>
              <span>
                {tr('Pelanggan', 'Customer')} <span className="font-normal text-[#8A96A3]">{tr('(opsional)', '(optional)')}</span>
              </span>
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={tr('mis. Ibu Rina', 'e.g. Mrs Rina')} className={inputCls} />
            </label>
            <label className={lbl}>
              <span>
                {tr('No. WhatsApp Pembeli', 'Customer WhatsApp')} <span className="font-normal text-[#8A96A3]">{tr('(opsional)', '(optional)')}</span>
              </span>
              <input type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="08xxxxxxxxxx" className={`${inputCls} tabular`} />
            </label>
            {payStatus !== 'full' && (
              <div className={lbl}>
                <span>
                  {tr('Jatuh Tempo Piutang', 'Due date')} <span className="font-normal text-[#8A96A3]">{tr('(opsional)', '(optional)')}</span>
                </span>
                <DatePicker value={dueDate} onChange={setDueDate} lang={lang} ariaLabel={tr('Jatuh Tempo Piutang', 'Due date')} />
              </div>
            )}
          </div>

          {/* Items */}
          <div className="px-4 md:px-5 pt-4 pb-3 border-t border-[#E3E8EE]">
            <h2 className="m-0 mb-3 text-[14px] font-semibold text-[#16202A]">{tr('Barang', 'Items')}</h2>
            {/* Smart Search Picker */}
            <div className="relative" ref={pickerRef}>
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#556270]" />
              <input
                type="search"
                value={pickerQuery}
                onFocus={() => setPickerOpen(true)}
                onChange={(e) => {
                  setPickerQuery(e.target.value)
                  setPickerOpen(true)
                  setPickProduct(null)
                }}
                placeholder={lang === 'id' ? 'Cari barang untuk ditambahkan' : 'Search an item to add'}
                className="w-full h-10 max-md:h-11 pl-9 pr-3 border border-[#C5CED8] rounded-[10px] bg-white text-[13px] focus:outline-none focus:border-[#1769AA] focus:ring-4 focus:ring-[#1769AA]/12"
              />
              {pickerOpen && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-[#C5CED8] rounded-xl shadow-lg z-30 max-h-80 overflow-y-auto">
                  {pickProduct ? (
                    <div className="p-3">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#16202A] truncate">{pickProduct.name}</div>
                          <div className="text-[11.5px] text-[#556270]">{lang === 'id' ? 'Pilih variannya' : 'Choose the variant'}</div>
                        </div>
                        <button type="button" onClick={() => setPickProduct(null)} className="text-[12px] font-medium text-[#1769AA] cursor-pointer shrink-0">
                          {lang === 'id' ? '‹ Hasil lain' : '‹ Other results'}
                        </button>
                      </div>
                      {(pickProduct.options ?? []).map((o, i) => (
                        <div key={o.name} className="mb-2.5 last:mb-0">
                          <div className="text-[11.5px] font-medium text-[#556270] mb-1">{o.name}</div>
                          <div className="flex flex-wrap gap-1.5">
                            {o.values.map((val) => {
                              const trial = pickVals.map((x, j) => (j === i ? val : x))
                              // Variants still possible with this value and the other picks.
                              const possible = pickProduct.variants.filter((v) => trial.every((x, j) => !x || (v.option_values ?? [])[j]?.toLowerCase() === x.toLowerCase()))
                              const stock = possible.reduce((sum, v) => sum + Math.max(0, v.current_stock), 0)
                              const selected = pickVals[i] === val
                              const disabled = possible.length === 0
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  disabled={disabled}
                                  aria-pressed={selected}
                                  onClick={() => choosePickValue(i, val)}
                                  className={`h-8 px-2.5 rounded-lg border text-[12.5px] font-medium cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                                    selected
                                      ? 'border-[#1769AA] bg-[#E3EFF8] text-[#125A93]'
                                      : stock <= 0
                                        ? 'border-dashed border-[#C5CED8] text-[#8A96A3]'
                                        : 'border-[#C5CED8] text-[#16202A] hover:border-[#1769AA]'
                                  }`}
                                >
                                  {val}
                                  {!disabled && <span className={`ml-1.5 text-[11px] ${stock <= 0 ? 'text-[#DC2626]' : 'text-[#556270]'}`}>{stock}</span>}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : pickerGroups.length === 0 ? (
                    <div className="p-3 text-center text-[12.5px] text-[#556270]">Barang tidak ditemukan</div>
                  ) : (
                    <div className="divide-y divide-[#E3E8EE]">
                      {pickerGroups.map(({ product: p, variants: vs }) => {
                        const withOpts = (p.options ?? []).length > 0 && vs.length > 1
                        if (withOpts) {
                          const prices = vs.map((v) => v.default_sell_price)
                          const lo = Math.min(...prices)
                          const hi = Math.max(...prices)
                          const stock = vs.reduce((sum, v) => sum + Math.max(0, v.current_stock), 0)
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => startOptionPick(p, vs)}
                              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-[13px] font-semibold text-[#16202A] truncate">{p.name}</div>
                                <div className="text-xs text-[#556270]">
                                  {vs.length} {lang === 'id' ? 'varian' : 'variants'} · {(p.options ?? []).map((o) => o.name).join(' × ')} · Stok {stock} {p.unit}
                                </div>
                              </div>
                              <span className="text-[12.5px] font-semibold text-[#1769AA] tabular shrink-0">{lo === hi ? rp(lo) : `${rp(lo)}+`} ›</span>
                            </button>
                          )
                        }
                        return vs.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => addVariantToNota(v)}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[#F8FAFC] cursor-pointer"
                          >
                            <div>
                              <div className="text-[13px] font-semibold text-[#16202A]">
                                {v.product_name} {v.variant_name !== 'Standard' && <span className="font-normal text-[#414D5A]">— {v.variant_name}</span>}
                              </div>
                              <div className="text-xs text-[#556270]">
                                {v.code} · Stok:{' '}
                                <strong className={v.current_stock <= 0 ? 'text-[#DC2626]' : ''}>
                                  {v.current_stock} {v.unit}
                                </strong>
                              </div>
                            </div>
                            <span className="text-[12.5px] font-semibold text-[#1769AA] tabular">{rp(v.default_sell_price)}</span>
                          </button>
                        ))
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          {lines.length === 0 ? (
            <EmptyState
              size="sm"
              icon={ShoppingBag}
              title={tr('Nota masih kosong', 'The note is empty')}
              description={tr('Cari barang di kolom atas. Ketik nama, ukuran, atau kode, mis. "royal 160".', 'Search above by name, size or code, e.g. "royal 160".')}
            />
          ) : (
            <>
              <div className={`hidden md:grid gap-3 px-5 py-2 bg-[#F8FAFC] border-y border-[#E3E8EE] text-[12px] font-medium text-[#556270] ${lineCols}`}>
                <span>{tr('Barang', 'Item')}</span>
                <span>{tr('Jumlah', 'Qty')}</span>
                <span>{tr('Harga jual', 'Price')}</span>
                <span className="text-right">Subtotal</span>
                <span />
              </div>
              <ul className="list-none m-0 p-0">
                {lines.map((l, idx) => {
                  const subSell = l.sellPrice * l.qty
                  const margin = subSell - l.variant.cost_price * l.qty
                  const belowCost = isOwner && l.sellPrice < l.variant.cost_price
                  const remove = (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={tr(`Hapus ${l.variant.code}`, `Remove ${l.variant.code}`)}
                      className="w-8 h-8 grid place-items-center rounded-lg text-[#556270] hover:bg-[#F3F5F7] hover:text-[#16202A] cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  )
                  return (
                    <li key={l.variant.id} className={`px-4 md:px-5 py-3 border-b border-[#EEF1F4] grid gap-x-3 gap-y-2 items-center grid-cols-2 ${lineCols}`}>
                      <div className="min-w-0 col-span-2 md:col-span-1 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[#16202A] truncate">
                            {l.variant.product_name}
                            {l.variant.variant_name !== 'Standard' && <span className="font-normal text-[#556270]"> · {l.variant.variant_name}</span>}
                          </div>
                          <div className="text-[11.5px] text-[#556270]">
                            <span className="font-mono">{l.variant.code}</span> · {tr('stok', 'stock')} {l.variant.current_stock}
                            {l.sellPrice !== l.variant.default_sell_price && ` · ${tr('harga normal', 'list price')} ${rp(l.variant.default_sell_price)}`}
                          </div>
                        </div>
                        <span className="md:hidden">{remove}</span>
                      </div>
                      <QtyInput
                        value={l.qty}
                        min={1}
                        onChange={(n) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, Math.min(l.variant.current_stock, n)) } : x)))}
                        suffix={l.variant.unit || 'Unit'}
                        aria-label={tr(`Jumlah ${l.variant.code}`, `${l.variant.code} qty`)}
                      />
                      <MoneyInput
                        value={l.sellPrice}
                        onChange={(n) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, sellPrice: n } : x)))}
                        aria-label={tr(`Harga jual ${l.variant.code}`, `${l.variant.code} price`)}
                      />
                      <div className="col-span-2 md:col-span-1 flex md:block items-baseline justify-between text-right tabular">
                        <span className="md:hidden text-[12px] text-[#556270]">Subtotal</span>
                        <span>
                          <span className="block text-[13px] font-medium text-[#16202A]">{rp(subSell)}</span>
                          {isOwner && !hideCost && (
                            <span className={`block text-[11.5px] ${belowCost ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                              {belowCost ? tr('di bawah modal ', 'below cost ') : '+'}
                              {rp(margin)}
                            </span>
                          )}
                        </span>
                      </div>
                      <span className="hidden md:block">{remove}</span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {/* Payment */}
          <div className="p-4 md:p-5 border-t border-[#E3E8EE]">
            <h2 className="m-0 mb-3 text-[14px] font-semibold text-[#16202A]">{tr('Pembayaran', 'Payment')}</h2>
            <div className="grid gap-5 md:grid-cols-[1fr_300px] items-start">
              <div className="flex flex-col gap-4">
                {/* Q1: how much now */}
                <div>
                  <div className="text-[12.5px] font-medium text-[#414D5A] mb-1.5">{tr('Pelanggan bayar berapa sekarang?', 'How much is paid now?')}</div>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr('Status bayar', 'Payment status')}>
                    {(
                      [
                        ['full', tr('Lunas', 'In full'), tr('Lunas', 'In full'), tr('Bayar semua', 'Pays everything')],
                        ['dp', tr('DP / sebagian', 'Deposit'), tr('DP', 'Deposit'), tr('Sisanya jadi piutang', 'Rest becomes due')],
                        ['none', tr('Belum bayar', 'Not yet'), tr('Belum bayar', 'Not yet'), tr('Semua jadi piutang', 'All becomes due')],
                      ] as const
                    ).map(([key, label, short, hint]) => {
                      const on = !splitRows && payStatus === key
                      return (
                        <button
                          key={key}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => {
                            setSplitRows(null)
                            setPayStatus(key)
                            if (key === 'dp' && dpAmount === 0) setDpAmount(Math.round((totals.totalSell * 0.3) / 1000) * 1000)
                          }}
                          aria-label={label}
                          className={`text-left px-2.5 sm:px-3 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                            on ? 'border-[#1769AA] bg-[#E3EFF8] ring-1 ring-[#1769AA]' : 'border-[#D5DCE3] bg-white hover:border-[#A4AFBB]'
                          }`}
                        >
                          <span className={`block text-[13px] font-semibold whitespace-nowrap ${on ? 'text-[#0F4C7D]' : 'text-[#16202A]'}`}>
                            <span className="sm:hidden">{short}</span>
                            <span className="max-sm:hidden">{label}</span>
                          </span>
                          <span className="block text-[11.5px] text-[#556270] mt-0.5">{hint}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {splitRows ? (
                  /* Several methods */
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[12.5px] font-medium text-[#414D5A]">{tr('Dibayar pakai beberapa metode', 'Paid with several methods')}</span>
                      <button type="button" onClick={() => setSplitRows(null)} className="text-[12.5px] font-medium text-[#1769AA] cursor-pointer hover:underline">
                        {tr('Pakai 1 metode saja', 'Use one method')}
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {splitRows.map((pm, idx) => (
                        <div key={idx} className="grid grid-cols-[130px_1fr_32px] gap-2 items-center">
                          <Select
                            value={pm.method}
                            onChange={(v) => {
                              const m = v as DraftPayment['method']
                              setSplitRows((prev) => prev && prev.map((x, i) => (i === idx ? { ...x, method: m } : x)))
                            }}
                            ariaLabel={tr('Metode', 'Method')}
                            options={[
                              { value: 'cash', label: tr('Tunai', 'Cash') },
                              { value: 'transfer', label: 'Transfer' },
                              { value: 'qris', label: 'QRIS' },
                            ]}
                          />
                          <MoneyInput
                            value={pm.amount}
                            onChange={(n) => setSplitRows((prev) => prev && prev.map((x, i) => (i === idx ? { ...x, amount: n } : x)))}
                            aria-label={tr('Nominal', 'Amount')}
                          />
                          {splitRows.length > 2 ? (
                            <button
                              type="button"
                              onClick={() => setSplitRows((prev) => prev && prev.filter((_, i) => i !== idx))}
                              aria-label={tr('Hapus metode', 'Remove method')}
                              className="w-8 h-8 grid place-items-center rounded-lg text-[#556270] hover:bg-[#F3F5F7] cursor-pointer"
                            >
                              <X size={16} />
                            </button>
                          ) : (
                            <span />
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSplitRows((prev) => prev && [...prev, { method: 'qris', paymentType: 'full', amount: receivable }])}
                        className="self-start inline-flex items-center gap-1 h-8 px-2 -ml-2 rounded-lg text-[12.5px] font-medium text-[#1769AA] hover:bg-[#E3EFF8] cursor-pointer"
                      >
                        <Plus size={14} />
                        {tr('Tambah metode', 'Add method')}
                      </button>
                    </div>
                  </div>
                ) : payStatus === 'none' ? (
                  <p className="m-0 px-3 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[12.5px] text-[#92400E]">
                    {tr('Seluruh total masuk ke Piutang. Pembayaran nanti dicatat di menu Piutang.', 'The whole total goes to Receivables. Record payments there later.')}
                  </p>
                ) : (
                  <>
                    {/* Q2: how */}
                    <div>
                      <div className="text-[12.5px] font-medium text-[#414D5A] mb-1.5">{tr('Bayar pakai apa?', 'Paid with?')}</div>
                      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={tr('Metode', 'Method')}>
                        {(
                          [
                            ['cash', tr('Tunai', 'Cash')],
                            ['transfer', 'Transfer'],
                            ['qris', 'QRIS'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={method === key}
                            onClick={() => setMethod(key)}
                            className={`h-9 px-4 rounded-[10px] border text-[13px] font-medium cursor-pointer transition-colors ${
                              method === key ? 'border-[#1769AA] bg-[#E3EFF8] text-[#0F4C7D]' : 'border-[#D5DCE3] bg-white text-[#414D5A] hover:border-[#A4AFBB]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                        <button type="button" onClick={startSplit} className="h-9 px-2 text-[12.5px] font-medium text-[#1769AA] cursor-pointer hover:underline">
                          {tr('Pakai 2 metode?', 'Two methods?')}
                        </button>
                      </div>
                    </div>

                    {payStatus === 'dp' && (
                      <label className={lbl}>
                        <span>{tr('Nominal DP', 'Deposit amount')}</span>
                        <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                          <MoneyInput value={dpAmount} onChange={setDpAmount} aria-label={tr('Nominal DP', 'Deposit amount')} />
                          <div className="flex gap-1.5">
                            {[30, 50].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setDpAmount(Math.round((totals.totalSell * pct) / 100 / 1000) * 1000)}
                                className="h-10 px-3 rounded-[10px] border border-[#D5DCE3] bg-white text-[12.5px] font-medium text-[#414D5A] hover:border-[#A4AFBB] cursor-pointer"
                              >
                                {pct}%
                              </button>
                            ))}
                          </div>
                        </div>
                        {dpAmount >= totals.totalSell && totals.totalSell > 0 && (
                          <span className="text-[11.5px] font-normal text-[#B45309]">
                            {tr('DP sama dengan total, pilih Lunas saja.', 'Deposit equals the total; choose In full.')}
                          </span>
                        )}
                      </label>
                    )}

                    {method === 'cash' && totals.totalSell > 0 && (
                      <div className={lbl}>
                        <span>
                          {tr('Uang diterima', 'Cash received')} <span className="font-normal text-[#8A96A3]">{tr('(untuk hitung kembalian)', '(for change)')}</span>
                        </span>
                        <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                          <MoneyInput value={cashGiven} onChange={setCashGiven} aria-label={tr('Uang diterima', 'Cash received')} />
                          <button
                            type="button"
                            onClick={() => setCashGiven(payments[0]?.amount ?? 0)}
                            className="h-10 px-3 rounded-[10px] border border-[#D5DCE3] bg-white text-[12.5px] font-medium text-[#414D5A] hover:border-[#A4AFBB] cursor-pointer"
                          >
                            {tr('Uang pas', 'Exact')}
                          </button>
                        </div>
                        {cashGiven > 0 && (
                          <span className={`text-[12.5px] ${cashGiven < (payments[0]?.amount ?? 0) ? 'text-[#B91C1C]' : 'text-[#16202A]'}`}>
                            {cashGiven < (payments[0]?.amount ?? 0) ? (
                              tr(`Kurang ${rp((payments[0]?.amount ?? 0) - cashGiven)}`, `Short ${rp((payments[0]?.amount ?? 0) - cashGiven)}`)
                            ) : (
                              <>
                                {tr('Kembalian', 'Change')} <strong className="tabular">{rp(cashGiven - (payments[0]?.amount ?? 0))}</strong>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              <dl className="m-0 rounded-xl bg-[#F8FAFC] border border-[#E3E8EE] p-3.5 grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
                <dt className="text-[#556270]">Total</dt>
                <dd className="m-0 text-right tabular font-semibold text-[#16202A]">{rp(totals.totalSell)}</dd>
                <dt className="text-[#556270]">{tr('Dibayar sekarang', 'Paid now')}</dt>
                <dd className="m-0 text-right tabular text-[#16202A]">{rp(paidTotal)}</dd>
                <dt className="text-[#556270]">{tr('Sisa jadi piutang', 'Becomes due')}</dt>
                <dd className={`m-0 text-right tabular font-semibold ${receivable > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>{rp(receivable)}</dd>
                {isOwner && !hideCost && (
                  <>
                    <dt className="text-[#556270] pt-1.5 mt-0.5 border-t border-[#E3E8EE]">{tr('Laba kotor', 'Gross profit')}</dt>
                    <dd className={`m-0 pt-1.5 mt-0.5 border-t border-[#E3E8EE] text-right tabular font-medium ${totals.profit < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                      {rp(totals.profit)}
                    </dd>
                  </>
                )}
              </dl>
            </div>
          </div>

          {/* Footer */}
          <div className={stickyBarCls}>
            <div className="flex-1 min-w-0" aria-live="polite">
              {error ? (
                <span className="text-[12.5px] font-medium text-[#B91C1C]">{error}</span>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-baseline gap-0 sm:gap-3">
                  <span className="text-[12.5px] text-[#556270]">
                    {lines.length} {tr('barang', 'items')}
                    {receivable > 0 && lines.length > 0 && ` · ${tr('sisa', 'due')} ${rp(receivable)}`}
                  </span>
                  <span className="text-[16px] font-bold text-[#16202A] tabular">{rp(totals.totalSell)}</span>
                </div>
              )}
            </div>
            <div className="flex gap-2 justify-end shrink-0">
              <button type="button" onClick={() => setView({ kind: 'list' })} className={`${btnSecondary} max-sm:hidden`}>
                {tr('Batal', 'Cancel')}
              </button>
              <button type="button" disabled={saving} onClick={handleSaveSale} className={btnPrimary}>
                {saving ? tr('Menyimpan...', 'Saving...') : tr('Simpan penjualan', 'Save sale')}
              </button>
            </div>
          </div>
        </section>

        {modals}
      </div>
    )

  if (view.kind === 'detail') {
    const s = sales.find((x) => x.id === view.sale.id) ?? view.sale
    return (
      <div>
        <SaleDetail sale={s} isOwner={isOwner} lang={lang} onBack={() => setView({ kind: 'list' })} onShare={() => setWaSale(s)} onVoid={() => handleVoid(s)} onSettle={() => setSettleTarget(s)} />
        {modals}
      </div>
    )
  }

  return (
    <div>
      <SaleList sales={sales} isOwner={isOwner} lang={lang} onNew={() => setView({ kind: 'new' })} onOpen={(sale) => setView({ kind: 'detail', sale })} onShare={setWaSale} onVoid={handleVoid} onSettle={setSettleTarget} />
      {modals}
    </div>
  )
}
