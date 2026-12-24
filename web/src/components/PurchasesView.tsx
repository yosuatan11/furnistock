import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Ban, ChevronRight, Eye, PackageSearch, Pencil, Plus, Truck, X } from 'lucide-react'
import { api, rp, todayWIB, type Product, type ProductVariant, type Purchase } from '../api'
import { MobileFab } from './ui/MobileFab'
import { EmptyState } from './ui/EmptyState'
import type { Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { DatePicker, MonthPicker } from './DatePicker'
import { MoneyInput, QtyInput, btnPrimary, btnSecondary, inputCls, stickyBarCls } from './ui/Modal'
import { VariantPicker, variantTitle } from './VariantPicker'
import { IconButton } from './ui/IconButton'
import { ActionMenu } from './ui/ActionMenu'
import { ActionTh, RowActions, rowCls, rowLinkCls, tableCls, theadRowCls } from './ui/Table'
import { BackLink, cardCls, chipCls, pageHeaderCls, pageSubtitleCls, pageTitleCls } from './ui/primitives'
import { PageActions, detailHeaderCls } from './ui/PageActions'

/**
 * Pembelian: goods arriving from a supplier. A purchase adds stock and moves the
 * cost to the weighted average, so stock only goes up through a real note.
 */

interface Props {
  products: Product[]
  isOwner: boolean
  lang: Lang
  onRefresh: () => Promise<void> | void
  onToast: (msg: string) => void
}

interface Line {
  v: ProductVariant
  p: Product
  qty: number
  cost: number
}

const card = cardCls
const fmtDate = (d: string, lang: Lang) => new Date(`${d}T00:00:00`).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export const PurchasesView: React.FC<Props> = ({ products, isOwner, lang, onRefresh, onToast }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'new'; correcting?: Purchase } | { kind: 'detail'; id: number }>({ kind: 'list' })
  const [month, setMonth] = useState(todayWIB().slice(0, 7))
  const [list, setList] = useState<Purchase[]>([])
  const [loading, setLoading] = useState(true)
  const [suppliers, setSuppliers] = useState<string[]>([])
  const [voidTarget, setVoidTarget] = useState<Purchase | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [voiding, setVoiding] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setList(await api.listPurchases(month))
    } catch (e) {
      onToast(e instanceof Error ? e.message : tr('Gagal memuat pembelian', 'Failed to load purchases'))
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    api
      .listPurchases()
      .then((all) => setSuppliers([...new Set(all.map((p) => p.supplier).filter(Boolean))].sort()))
      .catch(() => {})
  }, [view.kind])

  const doVoid = async () => {
    if (!voidTarget) return
    if (!voidReason.trim()) return onToast(tr('Isi alasan pembatalan dulu', 'Enter a reason first'))
    setVoiding(true)
    try {
      const v = await api.voidPurchase(voidTarget.id, voidReason.trim())
      setList((l) => l.map((x) => (x.id === v.id ? v : x)))
      onToast(tr(`${v.purchase_no} dibatalkan, stok dikurangi lagi`, `${v.purchase_no} cancelled, stock removed`))
      setVoidTarget(null)
      void onRefresh()
    } catch (e) {
      onToast(e instanceof Error ? e.message : tr('Gagal membatalkan', 'Failed to cancel'))
    } finally {
      setVoiding(false)
    }
  }

  const active = list.filter((p) => !p.voided_at)
  const monthTotal = active.reduce((s, p) => s + p.total_amount, 0)
  const monthQty = active.reduce((s, p) => s + p.items.reduce((a, i) => a + i.qty, 0), 0)
  const units = (p: Purchase) => p.items.reduce((a, i) => a + i.qty, 0)
  const voidChip = <span className={chipCls('danger')}>{tr('Dibatalkan', 'Cancelled')}</span>

  const voidModal = (
    <ConfirmModal
      open={Boolean(voidTarget)}
      title={tr(`Batalkan ${voidTarget?.purchase_no ?? ''}?`, `Cancel ${voidTarget?.purchase_no ?? ''}?`)}
      message={tr(
        `Stok dari pembelian ini (${voidTarget ? units(voidTarget) : 0} unit) dikurangi lagi dan harga modal dikembalikan. Pembatalan tidak bisa diurungkan.`,
        'Stock from this purchase is removed again and cost is restored. This cannot be undone.',
      )}
      confirmLabel={tr('Ya, batalkan', 'Yes, cancel')}
      loading={voiding}
      onConfirm={() => void doVoid()}
      onCancel={() => setVoidTarget(null)}
      extra={
        <input
          autoFocus
          value={voidReason}
          onChange={(e) => setVoidReason(e.target.value)}
          placeholder={tr('Alasan, mis. barang tidak jadi dikirim', 'Reason, e.g. not delivered')}
          aria-label={tr('Alasan pembatalan', 'Reason')}
          className={`${inputCls} mt-3`}
        />
      }
    />
  )

  if (view.kind === 'new')
    return (
      <PurchaseForm
        key={view.correcting?.id ?? 'new'}
        products={products}
        suppliers={suppliers}
        isOwner={isOwner}
        lang={lang}
        correcting={view.correcting}
        onCancel={() => setView(view.correcting ? { kind: 'detail', id: view.correcting.id } : { kind: 'list' })}
        onSaved={(p) => {
          onToast(
            view.correcting
              ? tr(`${view.correcting.purchase_no} dikoreksi menjadi ${p.purchase_no}`, `${view.correcting.purchase_no} corrected as ${p.purchase_no}`)
              : tr(`${p.purchase_no} disimpan, stok bertambah`, `${p.purchase_no} saved, stock added`),
          )
          setMonth(p.purchase_date.slice(0, 7))
          setList((l) => [p, ...l.filter((x) => x.id !== p.id)])
          setView({ kind: 'detail', id: p.id })
          void load()
          void onRefresh()
        }}
      />
    )

  if (view.kind === 'detail') {
    const p = list.find((x) => x.id === view.id)
    if (!p) return <div className="p-8 text-center text-[13px] text-[#556270]">{tr('Memuat...', 'Loading...')}</div>
    return (
      <div>
        <BackLink onClick={() => setView({ kind: 'list' })}>{tr('Pembelian', 'Purchases')}</BackLink>
        <div className={detailHeaderCls}>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className={pageTitleCls}>{p.supplier || tr('Tanpa nama supplier', 'No supplier')}</h1>
              {p.voided_at && voidChip}
            </div>
            <p className={pageSubtitleCls}>
              <span className="font-mono">{p.purchase_no}</span> · {fmtDate(p.purchase_date, lang)}
              {p.supplier_ref && ` · ${tr('nota supplier', 'supplier ref')} ${p.supplier_ref}`}
            </p>
          </div>
          <PageActions
            menuLabel={tr(`Aksi untuk ${p.purchase_no}`, `Actions for ${p.purchase_no}`)}
            primary={p.voided_at ? null : { label: tr('Koreksi', 'Correct'), icon: Pencil, onClick: () => setView({ kind: 'new', correcting: p }) }}
            secondary={[
              {
                label: tr('Batalkan', 'Cancel'),
                icon: <Ban size={15} />,
                danger: true,
                hidden: Boolean(p.voided_at) || !isOwner,
                onSelect: () => {
                  setVoidReason('')
                  setVoidTarget(p)
                },
              },
            ]}
          />
        </div>

        {p.voided_at && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B]">
            {tr('Dibatalkan oleh', 'Cancelled by')} {p.voided_by} · {p.void_reason}. {tr('Stok dari nota ini sudah dikurangi lagi.', 'Its stock has been removed again.')}
          </div>
        )}

        <section className={card}>
          <div className="hidden md:block overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr className={theadRowCls}>
                  <th className="py-2.5 pl-5 pr-3 font-medium">{tr('Barang', 'Item')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{tr('Jumlah', 'Qty')}</th>
                  {isOwner && <th className="py-2.5 px-3 font-medium text-right">{tr('Harga beli', 'Unit cost')}</th>}
                  {isOwner && <th className="py-2.5 pl-3 pr-5 font-medium text-right">Subtotal</th>}
                </tr>
              </thead>
              <tbody>
                {p.items.map((i) => (
                  <tr key={i.id} className={rowCls}>
                    <td className="py-3 pl-5 pr-3">
                      <div className="text-[#16202A]">{i.item_name}</div>
                      <div className="text-[11.5px] text-[#556270] font-mono">{i.variant_code}</div>
                    </td>
                    <td className="py-3 px-3 text-right tabular">{i.qty}</td>
                    {isOwner && <td className="py-3 px-3 text-right tabular">{rp(i.unit_cost)}</td>}
                    {isOwner && <td className="py-3 pl-3 pr-5 text-right tabular font-medium">{rp(i.qty * i.unit_cost)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="md:hidden list-none m-0 p-0">
            {p.items.map((i) => (
              <li key={i.id} className="px-4 py-3 border-b border-[#EEF1F4] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13.5px] text-[#16202A]">{i.item_name}</div>
                  <div className="text-[11.5px] text-[#556270]">
                    <span className="font-mono">{i.variant_code}</span>
                    {isOwner && ` · ${rp(i.unit_cost)}`}
                  </div>
                </div>
                <div className="text-right shrink-0 tabular">
                  <div className="text-[13px] font-medium text-[#16202A]">{isOwner ? rp(i.qty * i.unit_cost) : `${i.qty} unit`}</div>
                  {isOwner && <div className="text-[11.5px] text-[#556270]">{i.qty} unit</div>}
                </div>
              </li>
            ))}
          </ul>
          <div className="px-4 md:px-5 py-3 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[12.5px] text-[#556270]">
              {p.items.length} {tr('barang', 'items')} · {units(p)} unit · {tr('dicatat oleh', 'recorded by')} {p.created_by}
              {p.notes && ` · ${p.notes}`}
            </span>
            {isOwner && <span className={`text-[16px] font-bold tabular ${p.voided_at ? 'text-[#8A96A3] line-through' : 'text-[#16202A]'}`}>{rp(p.total_amount)}</span>}
          </div>
        </section>
        {voidModal}
      </div>
    )
  }

  return (
    <div>
      {(loading || list.length > 0) && <MobileFab icon={Plus} label={tr('Catat pembelian', 'Record purchase')} onClick={() => setView({ kind: 'new' })} />}
      {voidModal}
      <div className={pageHeaderCls}>
        <div>
          <h1 className={pageTitleCls}>{tr('Pembelian', 'Purchases')}</h1>
          <p className={pageSubtitleCls}>
            {tr('Barang masuk dari supplier. Stok bertambah saat pembelian disimpan.', 'Goods in from suppliers. Stock goes up when a purchase is saved.')}
          </p>
        </div>
        <button type="button" onClick={() => setView({ kind: 'new' })} className={`${btnPrimary} max-md:hidden`}>
          <Plus size={15} />
          {tr('Catat pembelian', 'Record purchase')}
        </button>
      </div>

      <section className={card}>
        <div className="p-4 border-b border-[#E3E8EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="w-full sm:w-[200px]">
            <MonthPicker value={month} onChange={setMonth} lang={lang} ariaLabel={tr('Bulan', 'Month')} />
          </div>
          <div className="text-[12.5px] text-[#556270] tabular">
            {active.length} {tr('nota', 'notes')} · {monthQty} {tr('barang masuk', 'items in')}
            {isOwner && (
              <>
                {' '}
                · <span className="font-semibold text-[#16202A]">{rp(monthTotal)}</span>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-[13px] text-[#556270]">{tr('Memuat...', 'Loading...')}</div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={Truck}
            title={tr('Belum ada pembelian bulan ini', 'No purchases this month')}
            description={tr(
              'Catat setiap barang yang datang dari supplier. Stok dan harga modal ikut terupdate otomatis.',
              'Record goods from suppliers. Stock and cost update automatically.',
            )}
            action={
              <button type="button" onClick={() => setView({ kind: 'new' })} className={btnPrimary}>
                <Plus size={15} />
                {tr('Catat pembelian', 'Record purchase')}
              </button>
            }
          />
        ) : (
          <>
            <table className={`hidden md:table ${tableCls}`}>
              <thead>
                <tr className={theadRowCls}>
                  <th className="py-2.5 pl-5 pr-3 font-medium">{tr('Tanggal', 'Date')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Supplier', 'Supplier')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('No. nota', 'Note no.')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{tr('Barang', 'Items')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{isOwner ? 'Total' : ''}</th>
                  <ActionTh label={tr('Aksi', 'Actions')} />
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setView({ kind: 'detail', id: p.id })}
                    className={rowLinkCls}
                  >
                    <td className="py-3 pl-5 pr-3 tabular text-[#414D5A] whitespace-nowrap">{fmtDate(p.purchase_date, lang)}</td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setView({ kind: 'detail', id: p.id })
                        }}
                        className={`text-left font-medium cursor-pointer hover:text-[#1769AA] focus:outline-none focus-visible:underline ${p.voided_at ? 'text-[#8A96A3]' : 'text-[#16202A]'}`}
                      >
                        {p.supplier || tr('Tanpa nama supplier', 'No supplier')}
                      </button>
                      {p.voided_at && <span className="ml-2">{voidChip}</span>}
                    </td>
                    <td className="py-3 px-3 font-mono text-[12px] text-[#556270] whitespace-nowrap">
                      {p.purchase_no}
                      {p.supplier_ref && (
                        <span className="block font-sans text-[11.5px]">
                          {tr('nota', 'ref')} {p.supplier_ref}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular text-[#414D5A] whitespace-nowrap">{units(p)} unit</td>
                    <td className={`py-3 px-3 text-right tabular font-semibold whitespace-nowrap ${p.voided_at ? 'text-[#8A96A3] line-through' : 'text-[#16202A]'}`}>
                      {isOwner ? rp(p.total_amount) : ''}
                    </td>
                    <RowActions>
                      {p.voided_at ? (
                        <IconButton label={tr('Lihat detail', 'View details')} onClick={() => setView({ kind: 'detail', id: p.id })}>
                          <Eye size={15} />
                        </IconButton>
                      ) : (
                        <>
                          <IconButton label={tr('Koreksi', 'Correct')} onClick={() => setView({ kind: 'new', correcting: p })}>
                            <Pencil size={15} />
                          </IconButton>
                          <ActionMenu
                            label={tr(`Aksi untuk ${p.purchase_no}`, `Actions for ${p.purchase_no}`)}
                            items={[
                              { label: tr('Lihat detail', 'View details'), icon: <Eye size={15} />, onSelect: () => setView({ kind: 'detail', id: p.id }) },
                              {
                                label: tr('Batalkan', 'Cancel'),
                                icon: <Ban size={15} />,
                                danger: true,
                                hidden: !isOwner,
                                onSelect: () => {
                                  setVoidReason('')
                                  setVoidTarget(p)
                                },
                              },
                            ]}
                          />
                        </>
                      )}
                    </RowActions>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="md:hidden list-none m-0 p-0">
              {list.map((p) => (
                <li key={p.id} className="border-b border-[#EEF1F4] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setView({ kind: 'detail', id: p.id })}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left cursor-pointer hover:bg-[#F8FAFC]"
                  >
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2">
                        <span className={`text-[13.5px] font-medium truncate ${p.voided_at ? 'text-[#8A96A3]' : 'text-[#16202A]'}`}>
                          {p.supplier || tr('Tanpa nama supplier', 'No supplier')}
                        </span>
                        {p.voided_at && voidChip}
                      </span>
                      <span className="block text-[11.5px] text-[#556270]">
                        {fmtDate(p.purchase_date, lang)} · {units(p)} unit
                      </span>
                    </span>
                    {isOwner && <span className={`text-[13px] font-semibold tabular ${p.voided_at ? 'text-[#8A96A3] line-through' : 'text-[#16202A]'}`}>{rp(p.total_amount)}</span>}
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

const PurchaseForm: React.FC<{
  products: Product[]
  suppliers: string[]
  isOwner: boolean
  lang: Lang
  onCancel: () => void
  onSaved: (p: Purchase) => void
  /** Correcting an existing purchase: the form starts from it, and saving cancels it first. */
  correcting?: Purchase
}> = ({ products, suppliers, isOwner, lang, onCancel, onSaved, correcting }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [date, setDate] = useState(correcting?.purchase_date ?? todayWIB())
  const [supplier, setSupplier] = useState(correcting?.supplier ?? '')
  const [ref, setRef] = useState(correcting?.supplier_ref ?? '')
  const [notes, setNotes] = useState(correcting?.notes ?? '')
  const [lines, setLines] = useState<Line[]>(() =>
    (correcting?.items ?? []).flatMap((i) => {
      const p = products.find((x) => x.variants.some((v) => v.id === i.variant_id))
      const v = p?.variants.find((x) => x.id === i.variant_id)
      return p && v ? [{ v, p, qty: i.qty, cost: isOwner ? i.unit_cost : v.cost_price }] : []
    }),
  )
  const [oldVoided, setOldVoided] = useState(false)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const picked = useMemo(() => new Set(lines.map((l) => l.v.id)), [lines])
  const total = lines.reduce((s, l) => s + l.qty * l.cost, 0)
  const units = lines.reduce((s, l) => s + l.qty, 0)

  const add = (v: ProductVariant, p: Product) => {
    setErr('')
    setLines((ls) => (ls.some((l) => l.v.id === v.id) ? ls.map((l) => (l.v.id === v.id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { v, p, qty: 1, cost: v.cost_price }]))
  }
  const set = (id: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.v.id === id ? { ...l, ...patch } : l)))

  const save = async () => {
    setErr('')
    if (!lines.length) return setErr(tr('Tambahkan barang yang datang dulu', 'Add the items that arrived first'))
    const bad = lines.find((l) => !(l.qty > 0))
    if (bad) return setErr(tr(`${variantTitle(bad.p, bad.v)}: jumlah belum diisi`, `${bad.v.code}: quantity is empty`))
    const noCost = isOwner && lines.find((l) => !(l.cost > 0))
    if (noCost) return setErr(tr(`${variantTitle(noCost.p, noCost.v)}: harga beli belum diisi`, `${noCost.v.code}: unit cost is empty`))
    setSaving(true)
    try {
      if (correcting && !oldVoided) {
        await api.voidPurchase(correcting.id, tr(`Dikoreksi`, 'Corrected'))
        setOldVoided(true)
      }
      onSaved(
        await api.createPurchase({
          purchase_date: date,
          supplier: supplier.trim(),
          supplier_ref: ref.trim(),
          notes: notes.trim(),
          items: lines.map((l) => ({ variant_id: l.v.id, qty: l.qty, unit_cost: isOwner ? l.cost : 0 })),
        }),
      )
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('Gagal menyimpan', 'Failed to save'))
    } finally {
      setSaving(false)
    }
  }

  const lbl = 'flex flex-col gap-1.5 text-[12.5px] font-medium text-[#414D5A]'
  const removeBtn = (l: Line) => (
    <button
      type="button"
      onClick={() => setLines((ls) => ls.filter((x) => x.v.id !== l.v.id))}
      aria-label={tr(`Hapus ${l.v.code}`, `Remove ${l.v.code}`)}
      className="w-8 h-8 grid place-items-center rounded-lg text-[#556270] hover:bg-[#F3F5F7] hover:text-[#16202A] cursor-pointer"
    >
      <X size={16} />
    </button>
  )

  return (
    <div>
      <BackLink onClick={onCancel}>{correcting ? correcting.purchase_no : tr('Pembelian', 'Purchases')}</BackLink>
      <h1 className={pageTitleCls}>
        {correcting ? tr(`Koreksi ${correcting.purchase_no}`, `Correct ${correcting.purchase_no}`) : tr('Catat pembelian', 'Record purchase')}
      </h1>
      <p className="text-[12.5px] text-[#556270] m-0 mt-0.5 mb-4">
        {correcting
          ? tr('Ubah yang salah lalu simpan. Nota lama otomatis dibatalkan dan diganti nota baru.', 'Fix what is wrong and save. The old note is cancelled and replaced.')
          : tr('Stok bertambah setelah disimpan.', 'Stock goes up once saved.')}
      </p>

      <section className={card}>
        {/* Note details */}
        <div className="p-4 md:p-5 grid gap-3 md:grid-cols-3">
          <div className={lbl}>
            <span>{tr('Tanggal datang', 'Date received')}</span>
            <DatePicker value={date} onChange={setDate} lang={lang} ariaLabel={tr('Tanggal datang', 'Date received')} />
          </div>
          <label className={lbl}>
            Supplier
            <input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              list="supplier-list"
              placeholder={tr('mis. PT Kasur Jaya', 'e.g. Acme Beds')}
              className={inputCls}
            />
            <datalist id="supplier-list">
              {suppliers.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </label>
          <label className={lbl}>
            <span>
              {tr('No. nota supplier', 'Supplier note no.')} <span className="font-normal text-[#8A96A3]">{tr('(opsional)', '(optional)')}</span>
            </span>
            <input value={ref} onChange={(e) => setRef(e.target.value)} className={inputCls} />
          </label>
        </div>

        {/* Items */}
        <div className="px-4 md:px-5 pt-4 pb-3 border-t border-[#E3E8EE]">
          <h2 className="m-0 mb-3 text-[14px] font-semibold text-[#16202A]">{tr('Barang yang datang', 'Items received')}</h2>
          <VariantPicker products={products} picked={picked} onPick={add} lang={lang} placeholder={tr('Cari barang untuk ditambahkan', 'Search an item to add')} />
        </div>
        {lines.length === 0 ? (
          <EmptyState
            size="sm"
            icon={PackageSearch}
            title={tr('Belum ada barang', 'No items yet')}
            description={tr('Cari barang di kolom atas, lalu isi jumlah yang datang dan harga belinya.', 'Search above, then enter how many arrived and the price.')}
          />
        ) : (
          <>
            <div
              className={`hidden md:grid gap-3 px-5 py-2 bg-[#F8FAFC] border-y border-[#E3E8EE] text-[12px] font-medium text-[#556270] ${isOwner ? 'grid-cols-[1fr_130px_160px_120px_32px]' : 'grid-cols-[1fr_130px_32px]'}`}
            >
              <span>{tr('Barang', 'Item')}</span>
              <span>{tr('Jumlah', 'Qty')}</span>
              {isOwner && <span>{tr('Harga beli / unit', 'Unit cost')}</span>}
              {isOwner && <span className="text-right">Subtotal</span>}
              <span />
            </div>
            <ul className="list-none m-0 p-0">
              {lines.map((l) => (
                <li
                  key={l.v.id}
                  className={`px-4 md:px-5 py-3 border-b border-[#EEF1F4] grid gap-x-3 gap-y-2 items-center grid-cols-2 ${isOwner ? 'md:grid-cols-[1fr_130px_160px_120px_32px]' : 'md:grid-cols-[1fr_130px_32px]'}`}
                >
                  <div className="min-w-0 col-span-2 md:col-span-1 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[#16202A] truncate">{variantTitle(l.p, l.v)}</div>
                      <div className="text-[11.5px] text-[#556270]">
                        <span className="font-mono">{l.v.code}</span> · {tr('stok sekarang', 'in stock')} {l.v.current_stock}
                      </div>
                    </div>
                    <span className="md:hidden">{removeBtn(l)}</span>
                  </div>
                  <QtyInput value={l.qty} onChange={(n) => set(l.v.id, { qty: n })} min={1} suffix={l.p.unit || 'Unit'} aria-label={tr(`Jumlah ${l.v.code}`, `${l.v.code} qty`)} />
                  {isOwner && <MoneyInput value={l.cost} onChange={(n) => set(l.v.id, { cost: n })} aria-label={tr(`Harga beli ${l.v.code}`, `${l.v.code} unit cost`)} />}
                  {isOwner && <span className="hidden md:block text-right text-[13px] font-medium tabular text-[#16202A]">{rp(l.qty * l.cost)}</span>}
                  <span className="hidden md:block">{removeBtn(l)}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {/* Notes */}
        <div className="p-4 md:p-5 border-t border-[#E3E8EE]">
          <label className={lbl}>
            <span>
              {tr('Catatan', 'Notes')} <span className="font-normal text-[#8A96A3]">{tr('(opsional)', '(optional)')}</span>
            </span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tr('mis. Dikirim sebagian, sisa minggu depan', 'e.g. partial delivery')}
              className={inputCls}
            />
          </label>
        </div>

        {/* Footer */}
        <div className={stickyBarCls}>
          <div className="flex-1 min-w-0" aria-live="polite">
            {err ? (
              <span className="text-[12.5px] font-medium text-[#B91C1C]">{err}</span>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-baseline gap-0 sm:gap-3">
                <span className="text-[12.5px] text-[#556270]">
                  {lines.length} {tr('barang', 'items')} · {units} {tr('unit', 'units')}
                </span>
                {isOwner && <span className="text-[16px] font-bold text-[#16202A] tabular">{rp(total)}</span>}
              </div>
            )}
          </div>
          <div className="flex gap-2 justify-end shrink-0">
            <button type="button" onClick={onCancel} className={`${btnSecondary} max-sm:hidden`}>
              {tr('Batal', 'Cancel')}
            </button>
            <button type="button" onClick={() => void save()} disabled={saving} className={btnPrimary}>
              {saving ? (
                tr('Menyimpan...', 'Saving...')
              ) : correcting ? (
                tr('Simpan koreksi', 'Save correction')
              ) : (
                <>
                  {tr('Simpan', 'Save')}
                  <span className="max-sm:hidden">{tr(' & tambah stok', ' & add stock')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>
      {isOwner && lines.length > 0 && (
        <p className="m-0 mt-2 text-[11.5px] text-[#556270]">{tr('Harga modal tiap barang ikut disesuaikan (rata-rata).', 'Each item’s cost price is averaged in.')}</p>
      )}
    </div>
  )
}
