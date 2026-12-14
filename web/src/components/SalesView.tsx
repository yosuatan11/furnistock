import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Eye, EyeOff, Plus, Printer, Search, Trash2, Copy } from 'lucide-react'
import { api, fmtNum, parseNum, rp, todayWIB, waUrl, type Product, type ProductVariant, type Sale } from '../api'
import { dict, type Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { SavingLabel } from './Spinner'
import { registerDirty } from '../dirty'

interface SalesViewProps {
  products: Product[]
  sales: Sale[]
  isOwner: boolean
  lang: Lang
  onSaleSaved?: (s: Sale) => void
  onRefresh: () => Promise<void> | void
  onToast: (msg: string) => void
  onError?: (msg: string) => void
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

const todayStr = todayWIB

export const SalesView: React.FC<SalesViewProps> = ({
  products,
  sales,
  isOwner,
  lang,
  onSaleSaved,
  onRefresh,
  onToast,
  onError,
}) => {
  const t = dict[lang]
  const allVariants = useMemo(() => products.flatMap((p) => p.variants), [products])
  const [saleDate, setSaleDate] = useState(todayStr)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([])
  const [payments, setPayments] = useState<DraftPayment[]>([
    { method: 'cash', paymentType: 'full', amount: 0 },
  ])
  const [preset, setPreset] = useState<'cash' | 'transfer' | 'qris' | 'split' | 'dp' | 'credit' | 'custom'>('cash')
  const [hideCost, setHideCost] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Smart search picker
  const [pickerQuery, setPickerQuery] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)

  // WA / Print Modal & Confirm Retur Modal
  const [waSale, setWaSale] = useState<Sale | null>(null)
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null)
  const [voidLoading, setVoidLoading] = useState(false)

  const dirtyStateRef = useRef({ lines: 0, customerName: '', customerPhone: '' })
  dirtyStateRef.current = { lines: lines.length, customerName, customerPhone }
  useEffect(
    () =>
      registerDirty(
        'sales',
        () =>
          dirtyStateRef.current.lines > 0 ||
          dirtyStateRef.current.customerName.trim() !== '' ||
          dirtyStateRef.current.customerPhone.trim() !== ''
      ),
    []
  )

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const pickerMatches = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase()
    return allVariants
      .filter(
        (v) =>
          !q ||
          (v.product_name || '').toLowerCase().includes(q) ||
          v.variant_name.toLowerCase().includes(q) ||
          v.code.toLowerCase().includes(q)
      )
      .slice(0, 6)
  }, [allVariants, pickerQuery])

  const totals = useMemo(() => {
    let totalSell = 0
    let totalCost = 0
    for (const l of lines) {
      totalSell += l.sellPrice * l.qty
      totalCost += l.variant.cost_price * l.qty
    }
    return { totalSell, totalCost, profit: totalSell - totalCost }
  }, [lines])

  // Keep 1-tap full payment preset synced with totalSell
  useEffect(() => {
    if (preset === 'cash' || preset === 'transfer' || preset === 'qris') {
      setPayments([{ method: preset, paymentType: 'full', amount: totals.totalSell }])
    }
  }, [totals.totalSell, preset])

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
  }

  const applyPreset = (p: typeof preset) => {
    setPreset(p)
    const t = totals.totalSell
    if (p === 'cash' || p === 'transfer' || p === 'qris') {
      setPayments([{ method: p, paymentType: 'full', amount: t }])
    } else if (p === 'split') {
      const half = Math.round(t / 2)
      setPayments([
        { method: 'cash', paymentType: 'full', amount: half },
        { method: 'transfer', paymentType: 'full', amount: Math.max(0, t - half) },
      ])
    } else if (p === 'dp') {
      setPayments([{ method: 'qris', paymentType: 'dp', amount: Math.round(t * 0.3) }])
    } else if (p === 'credit') {
      setPayments([{ method: 'cash', paymentType: 'dp', amount: 0 }])
    }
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
        due_date: receivable > 0 ? dueDate : '',
        notes: '',
        items: lines.map((l) => ({
          variant_id: l.variant.id,
          qty: l.qty,
          sell_price: l.sellPrice,
        })),
        payments: payments
          .filter((p) => p.amount > 0)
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
      applyPreset('cash')
      setWaSale(created)
      onToast(`Nota ${created.invoice_no} berhasil disimpan`)
      void onRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan nota')
    } finally {
      setSaving(false)
    }
  }

  const handleVoid = (sale: Sale) => {
    setVoidTarget(sale)
  }

  const confirmVoid = async () => {
    if (!voidTarget) return
    setVoidLoading(true)
    try {
      const voided = await api.voidSale(voidTarget.id, 'Retur dari Penjualan Harian')
      onSaleSaved?.(voided)
      onToast(`Nota ${voidTarget.invoice_no} dibatalkan, stok kembali`)
      setVoidTarget(null)
      void onRefresh()
    } catch (err) {
      (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal membatalkan nota')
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
        return `${idx + 1}. *${i.product_name}${variant}*\n   ${fmtNum(i.qty)} ${i.unit} × ${rp(i.sell_price)} = *${rp(i.subtotal_sell)}*`
      })
      .join('\n')
    const payLines =
      paymentsList.length > 0
        ? paymentsList
            .map((p) => `• ${p.method.toUpperCase()} (${p.payment_date}): ${rp(p.amount)}`)
            .join('\n')
        : '• Belum ada pembayaran (Kredit)'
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
      `Tanggal  : ${s.sale_date}`,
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

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#111827] m-0">
            {t.title_sales}
          </h1>
          <p className="text-[12.5px] text-[#5B6472] m-0 mt-0.5">
            {t.sales_subtitle}
          </p>
        </div>
        {isOwner && (
          <button
            type="button"
            onClick={() => setHideCost((h) => !h)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#8A94A6] bg-white text-[12.5px] font-medium cursor-pointer"
          >
            {hideCost ? <Eye size={14} /> : <EyeOff size={14} />}
            {hideCost ? t.sales_show_cost : t.sales_hide_cost}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4 items-start">
        {/* Left: Item Picker & Nota Lines */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <h2 className="text-[14.5px] font-bold mb-3">1. Pilih Barang &amp; Harga Jual</h2>

          {/* Smart Search Picker */}
          <div className="relative mb-2.5" ref={pickerRef}>
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5B6472]" />
            <input
              type="search"
              value={pickerQuery}
              onFocus={() => setPickerOpen(true)}
              onChange={(e) => {
                setPickerQuery(e.target.value)
                setPickerOpen(true)
              }}
              placeholder="Ketik nama, jenis, atau kode barang untuk tambah..."
              className="w-full pl-9 pr-3 py-2 border border-[#8A94A6] rounded-xl text-[13px]"
            />
            {pickerOpen && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-[#8A94A6] rounded-xl shadow-lg z-30 max-h-64 overflow-y-auto divide-y divide-[#E8ECF2]">
                {pickerMatches.length === 0 ? (
                  <div className="p-3 text-center text-[12.5px] text-[#5B6472]">
                    Barang tidak ditemukan
                  </div>
                ) : (
                  pickerMatches.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => addVariantToNota(v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <div>
                        <div className="text-[13px] font-semibold text-[#111827]">
                          {v.product_name}{' '}
                          {v.variant_name !== 'Standard' && (
                            <span className="font-normal text-[#4B5563]">— {v.variant_name}</span>
                          )}
                        </div>
                        <div className="text-xs text-[#5B6472]">
                          {v.code} · Stok:{' '}
                          <strong className={v.current_stock <= 0 ? 'text-[#DC2626]' : ''}>
                            {fmtNum(v.current_stock)} {v.unit}
                          </strong>
                        </div>
                      </div>
                      <span className="text-[12.5px] font-semibold text-[#2584E8] tabular">
                        {rp(v.default_sell_price)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* 3 Top Quick Chips */}
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            <span className="text-xs text-[#5B6472] mr-1">Cepat:</span>
            {allVariants.slice(0, 3).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => addVariantToNota(v)}
                className="px-2.5 py-1 rounded-full border border-[#8A94A6] bg-white text-[12px] font-medium hover:border-[#2584E8] hover:text-[#2584E8] cursor-pointer"
              >
                + {v.product_name} {v.variant_name !== 'Standard' ? v.variant_name : ''}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <div>
              <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                Tanggal <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                Pelanggan <span className="text-xs text-[#5B6472]">(Opsional)</span>
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Pelanggan Umum / Ibu Rina"
                className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <div>
              <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                No. WhatsApp Pembeli <span className="text-xs text-[#5B6472]">(Opsional, untuk kirim nota &amp; pengingat piutang)</span>
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                Jatuh Tempo Piutang <span className="text-xs text-[#5B6472]">(bila kredit/DP)</span>
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
              />
            </div>
          </div>

          {lines.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-[#8A94A6] rounded-xl text-[12.5px] text-[#5B6472]">
              Belum ada barang di nota. Cari atau tap barang di atas.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {lines.map((l, idx) => {
                const subSell = l.sellPrice * l.qty
                const subCost = l.variant.cost_price * l.qty
                const margin = subSell - subCost
                const belowCost = isOwner && l.sellPrice < l.variant.cost_price
                return (
                  <div
                    key={l.variant.id}
                    className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2]"
                  >
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <div>
                        <div className="text-[13px] font-semibold">
                          {l.variant.product_name}{' '}
                          {l.variant.variant_name !== 'Standard' ? `(${l.variant.variant_name})` : ''}
                        </div>
                        <div className="text-xs text-[#5B6472]">
                          {l.variant.code} · Sisa stok: {l.variant.current_stock} {l.variant.unit}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-[#5B6472] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs text-[#4B5563] mb-1">
                          Jumlah ({l.variant.unit}) *
                        </label>
                        <div className="flex items-center border border-[#8A94A6] rounded-lg bg-white h-9 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, qty: Math.max(1, x.qty - 1) } : x
                                )
                              )
                            }
                            className="w-9 h-full bg-[#F8FAFC] font-bold hover:bg-[#E8ECF2] cursor-pointer"
                          >
                            −
                          </button>
                          <span className="flex-1 text-center text-[13px] font-semibold tabular">
                            {fmtNum(l.qty)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? { ...x, qty: Math.min(l.variant.current_stock, x.qty + 1) }
                                    : x
                                )
                              )
                            }
                            className="w-9 h-full bg-[#F8FAFC] font-bold hover:bg-[#E8ECF2] cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-[#4B5563] mb-1">
                          Harga Jual (Acuan: {rp(l.variant.default_sell_price)})
                        </label>
                        <input
                          type="text"
                  inputMode="numeric"
                          value={fmtNum(l.sellPrice)}
                          onChange={(e) => {
                            const val = Math.max(0, parseNum(e.target.value) || 0)
                            setLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, sellPrice: val } : x))
                            )
                          }}
                          className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg bg-white text-[13px] tabular"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 mt-2 border-t border-dashed border-[#8A94A6] text-[12px]">
                      <span>
                        Subtotal: <strong className="tabular">{rp(subSell)}</strong>
                      </span>
                      {isOwner && !hideCost && (
                        <span
                          className={`tabular font-semibold ${
                            belowCost ? 'text-[#DC2626]' : 'text-[#16A34A]'
                          }`}
                        >
                          {belowCost ? '⚠ Di bawah modal! ' : 'Laba: '}
                          {rp(margin)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Right: Split Payment & Summary */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14.5px] font-bold m-0">2. Pembayaran Nota</h2>
            <button
              type="button"
              onClick={() => {
                setPreset('custom')
                setPayments((prev) => [
                  ...prev,
                  { method: 'transfer', paymentType: 'full', amount: receivable },
                ])
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#8A94A6] text-[12px] font-medium hover:bg-[#F8FAFC] cursor-pointer"
            >
              <Plus size={13} />
              Metode
            </button>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-[#F4F8FE] to-[#EBF3FE] border border-[#CFE1FA] px-3.5 py-3 flex items-center justify-between mb-3">
            <span className="text-[12.5px] font-semibold text-[#2584E8]">Total Tagihan</span>
            <strong className="text-[20px] tabular text-[#111827]">{rp(totals.totalSell)}</strong>
          </div>

          <div className="grid grid-cols-3 gap-1.5 mb-3">
            {(
              [
                ['cash', 'Lunas Cash'],
                ['transfer', 'Lunas Transfer'],
                ['qris', 'Lunas QRIS'],
                ['split', 'Cash + Transfer'],
                ['dp', 'DP / Sebagian'],
                ['credit', 'Kredit / Piutang'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-2 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                  preset === key
                    ? 'bg-[#EBF4FF] border-[#2584E8] text-[#2584E8]'
                    : 'bg-white border-[#8A94A6] text-[#4B5563]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 mb-3">
            {payments.map((pm, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                <select
                  value={pm.method}
                  onChange={(e) => {
                    setPreset('custom')
                    const m = e.target.value as DraftPayment['method']
                    setPayments((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, method: m } : x))
                    )
                  }}
                  className="px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[12.5px] bg-white"
                >
                  <option value="cash">Cash / Tunai</option>
                  <option value="transfer">Transfer Bank</option>
                  <option value="qris">QRIS</option>
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  value={fmtNum(pm.amount)}
                  onChange={(e) => {
                    setPreset('custom')
                    const amt = Math.max(0, parseNum(e.target.value) || 0)
                    setPayments((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, amount: amt } : x))
                    )
                  }}
                  className="px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[12.5px] tabular"
                />
                {payments.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#5B6472] hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] p-3 flex flex-col gap-1.5 text-[12.5px] mb-3">
            <div className="flex justify-between">
              <span>Total Dibayar</span>
              <strong className="tabular">{rp(paidTotal)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Sisa Piutang</span>
              <strong className={`tabular ${receivable > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
                {rp(receivable)}
              </strong>
            </div>
            {isOwner && !hideCost && (
              <>
                <div className="flex justify-between pt-1.5 border-t border-dashed border-[#E8ECF2]">
                  <span>Total Modal</span>
                  <span className="tabular">{rp(totals.totalCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Estimasi Laba Kotor</span>
                  <strong
                    className={`tabular ${totals.profit < 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}
                  >
                    {rp(totals.profit)}
                  </strong>
                </div>
              </>
            )}
          </div>

          {error && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[12px]">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveSale}
            className="w-full py-2.5 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
          >
            <SavingLabel saving={saving} label="Simpan Nota Penjualan" />
          </button>
        </div>
      </div>

      {/* Transaksi Terbaru */}
      <div className="bg-white border border-[#E8ECF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(17,24,39,0.035)] mt-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[14.5px] font-bold m-0">Riwayat Penjualan Terbaru</h2>
          <span className="text-[12px] text-[#5B6472]">{sales.length} nota</span>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E8ECF2] text-xs font-semibold text-[#5B6472]">
                <th className="py-2.5 px-3">Nota</th>
                <th className="py-2.5 px-3">Tanggal</th>
                <th className="py-2.5 px-3">Pelanggan</th>
                <th className="py-2.5 px-3">Barang</th>
                <th className="py-2.5 px-3 text-right">Total Jual</th>
                {isOwner && !hideCost && <th className="py-2.5 px-3 text-right">Laba Kotor</th>}
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[#5B6472]">
                    Belum ada transaksi penjualan.
                  </td>
                </tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id} className="border-b border-[#E8ECF2] hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 tabular font-medium">{s.invoice_no}</td>
                    <td className="py-2.5 px-3 tabular text-[#4B5563]">{s.sale_date}</td>
                    <td className="py-2.5 px-3">{s.customer_name}</td>
                    <td className="py-2.5 px-3 text-[12px] text-[#4B5563]">
                      {s.items.map((i) => `${i.product_name} (${fmtNum(i.qty)})`).join(', ')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular font-semibold">
                      {rp(s.total_amount)}
                    </td>
                    {isOwner && !hideCost && (
                      <td className="py-2.5 px-3 text-right tabular text-[#16A34A] font-semibold">
                        {rp(s.gross_profit)}
                      </td>
                    )}
                    <td className="py-2.5 px-3">
                      {s.status === 'paid' && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#ECFDF3] text-[#16A34A]">
                          Lunas
                        </span>
                      )}
                      {(s.status === 'partial' || s.status === 'credit') && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#FFFBEB] text-[#D97706]">
                          Piutang {rp(s.remaining)}
                        </span>
                      )}
                      {s.status === 'void' && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#FEF2F2] text-[#DC2626]">
                          Retur / Batal
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setWaSale(s)}
                          className="px-2 py-1 rounded-lg border border-[#E8ECF2] text-xs hover:bg-white cursor-pointer"
                        >
                          Nota WA
                        </button>
                        {s.status !== 'void' && (
                          <button
                            type="button"
                            onClick={() => void handleVoid(s)}
                            className="px-2 py-1 rounded-lg border border-[#E8ECF2] text-xs text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            Retur
                          </button>
                        )}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile List Card View */}
        <div className="md:hidden space-y-2.5">
          {sales.length === 0 ? (
            <div className="py-6 text-center text-[13px] text-[#5B6472]">
              Belum ada transaksi penjualan.
            </div>
          ) : (
            sales.map((s) => (
              <div
                key={s.id}
                className="rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-bold text-[#111827]">
                      {s.customer_name || 'Pelanggan Umum'}
                    </div>
                    <div className="text-xs text-[#5B6472] tabular">
                      {s.invoice_no} · {s.sale_date}
                    </div>
                  </div>
                  {s.status === 'paid' && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#ECFDF3] text-[#16A34A]">
                      Lunas
                    </span>
                  )}
                  {(s.status === 'partial' || s.status === 'credit') && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#FFFBEB] text-[#D97706] tabular">
                      Piutang {rp(s.remaining)}
                    </span>
                  )}
                  {s.status === 'void' && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#FEF2F2] text-[#DC2626]">
                      Retur / Batal
                    </span>
                  )}
                </div>

                <div className="text-[12px] text-[#4B5563]">
                  {s.items.map((i) => `${i.product_name} (${fmtNum(i.qty)})`).join(', ')}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#E8ECF2]">
                  <div>
                    <div className="text-[13px] font-bold tabular text-[#111827]">
                      {rp(s.total_amount)}
                    </div>
                    {isOwner && !hideCost && (
                      <div className="text-xs font-semibold tabular text-[#16A34A]">
                        Laba: +{rp(s.gross_profit)}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setWaSale(s)}
                      className="px-2.5 py-1 rounded-lg border border-[#8A94A6] bg-white text-xs font-medium cursor-pointer"
                    >
                      Nota WA
                    </button>
                    {s.status !== 'void' && (
                      <button
                        type="button"
                        onClick={() => void handleVoid(s)}
                        className="px-2.5 py-1 rounded-lg border border-[#8A94A6] bg-white text-xs font-medium text-[#DC2626] cursor-pointer"
                      >
                        Retur
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* WA / Print Nota Modal */}
      {waSale && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[460px] p-5 max-h-[90vh] overflow-y-auto print:border-0 print:rounded-none print:max-w-none print:p-0">
            <div className="flex items-center justify-between mb-3 print:hidden">
              <h3 className="text-[15px] font-bold m-0">Nota Siap Kirim (WA / Cetak)</h3>
              <button
                type="button"
                onClick={() => setWaSale(null)}
                className="px-2.5 py-1 rounded-lg border border-[#8A94A6] text-[12px] cursor-pointer"
              >
                Tutup
              </button>
            </div>

            {/* Visual Receipt */}
            <div className="border border-[#E8ECF2] rounded-xl p-4 bg-[#FAFBFC] text-[12.5px] text-[#111827] mb-3.5 print:border-0 print:bg-white print:p-2">
              <div className="flex items-start justify-between border-b border-dashed border-[#8A94A6] pb-3 mb-3">
                <div>
                  <div className="text-[16px] font-extrabold tracking-tight text-[#111827]">
                    FURNISTOCK
                  </div>
                  <div className="text-xs text-[#5B6472]">Nota Penjualan Toko Furniture</div>
                </div>
                <div className="text-right">
                  <div className="font-bold tabular text-[12px]">{waSale.invoice_no}</div>
                  <div className="text-xs text-[#5B6472] tabular">{waSale.sale_date}</div>
                </div>
              </div>

              <div className="flex justify-between text-[12px] mb-3">
                <span className="text-[#6B7280]">Pelanggan</span>
                <span className="font-semibold">{waSale.customer_name || 'Pelanggan Umum'}</span>
              </div>

              <div className="border-y border-dashed border-[#8A94A6] py-2.5 mb-3 space-y-2">
                {waSale.items.map((it) => (
                  <div key={it.id} className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-[#111827]">
                        {it.product_name}
                        {it.variant_name && it.variant_name !== 'Standard' ? ` (${it.variant_name})` : ''}
                      </div>
                      <div className="text-xs text-[#6B7280] tabular">
                        {fmtNum(it.qty)} {it.unit} × {rp(it.sell_price)}
                      </div>
                    </div>
                    <div className="font-semibold tabular whitespace-nowrap">
                      {rp(it.subtotal_sell)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[13.5px] font-bold">
                  <span>Total Tagihan</span>
                  <span className="tabular">{rp(waSale.total_amount)}</span>
                </div>

                {(waSale.payments ?? []).length > 0 && (
                  <div className="pt-1 space-y-1 text-xs text-[#4B5563]">
                    {(waSale.payments ?? []).map((p) => (
                      <div key={p.id} className="flex justify-between">
                        <span>
                          Bayar {p.method.toUpperCase()} ({p.payment_date})
                        </span>
                        <span className="tabular font-medium">{rp(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[#E8ECF2] mt-2">
                  <span className="text-[12px] text-[#6B7280]">Status Pembayaran</span>
                  {waSale.status === 'void' ? (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#FEF2F2] text-[#DC2626]">
                      RETUR / BATAL
                    </span>
                  ) : waSale.remaining > 0 ? (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#FFFBEB] text-[#D97706] tabular">
                      SISA PIUTANG {rp(waSale.remaining)}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#ECFDF3] text-[#16A34A]">
                      LUNAS
                    </span>
                  )}
                </div>

                {waSale.notes && (
                  <div className="text-xs text-[#6B7280] pt-1">Catatan: {waSale.notes}</div>
                )}
              </div>
            </div>

            <div className="flex gap-2 print:hidden">
              {waSale.customer_phone ? (
                <a
                  href={waUrl(waSale.customer_phone, buildWaText(waSale))}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#16A34A] text-white text-[12.5px] font-semibold no-underline"
                >
                  Kirim Nota via WA
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(buildWaText(waSale)).catch(() => {})
                  onToast('Teks nota disalin untuk WhatsApp')
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                <Copy size={14} />
                Salin Nota
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-[#8A94A6] text-[12.5px] font-semibold cursor-pointer"
              >
                <Printer size={14} />
                Cetak
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(voidTarget)}
        title="Retur / Batalkan Nota?"
        message={
          voidTarget
            ? `Nota ${voidTarget.invoice_no} (${voidTarget.customer_name || 'Pelanggan Umum'}) akan dibatalkan dan stok barang dikembalikan.`
            : ''
        }
        confirmLabel="Ya, Retur Nota"
        loading={voidLoading}
        onConfirm={() => void confirmVoid()}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  )
}
