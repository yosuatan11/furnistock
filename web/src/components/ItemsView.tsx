import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, FileSpreadsheet, Pencil, Plus, RotateCcw, Search, Tags, Trash2, X } from 'lucide-react'
import { api, fmtNum, parseNum, rp, type Category, type Product, type ProductVariant, type StockMovement } from '../api'
import { dict, type Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { SavingLabel } from './Spinner'
import { registerDirty } from '../dirty'

interface ItemsViewProps {
  products: Product[]
  categories: Category[]
  isOwner: boolean
  lang: Lang
  onProductCreated?: (p: Product) => void
  onVariantSaved?: (v: ProductVariant) => void
  onVariantDeleted?: (variantId: number) => void
  onRefresh: () => Promise<void> | void
  onToast: (msg: string) => void
  onError?: (msg: string) => void
}

const UNITS = ['Unit', 'Set', 'Pcs']

export const ItemsView: React.FC<ItemsViewProps> = ({
  products,
  categories,
  isOwner,
  lang,
  onProductCreated,
  onVariantSaved,
  onVariantDeleted,
  onRefresh,
  onToast,
  onError,
}) => {
  const t = dict[lang]
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')

  // Modals / Drawers
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [addParent, setAddParent] = useState<Product | null>(null)
  const [editTarget, setEditTarget] = useState<ProductVariant | null>(null)
  const [stockTarget, setStockTarget] = useState<{ v: ProductVariant; type: 'in' | 'out' } | null>(null)

  // Form states
  const [formName, setFormName] = useState('')
  const [formCat, setFormCat] = useState('Springbed')
  const [formBrand, setFormBrand] = useState('')
  const [formUnit, setFormUnit] = useState('Unit')
  const [formCode, setFormCode] = useState('')
  const [formVName, setFormVName] = useState('')
  const [formCost, setFormCost] = useState<number>(0)
  const [formSell, setFormSell] = useState<number>(0)
  const [formInit, setFormInit] = useState<number>(0)
  const [formErr, setFormErr] = useState('')
  const [saving, setSaving] = useState(false)

  // Stock movement form
  const [movQty, setMovQty] = useState(1)
  const [movCost, setMovCost] = useState(0)
  const [movUpdateCost, setMovUpdateCost] = useState(false)
  const [movRef, setMovRef] = useState('')
  const [movNotes, setMovNotes] = useState('')
  const [historyTarget, setHistoryTarget] = useState<ProductVariant | null>(null)
  const [historyRows, setHistoryRows] = useState<StockMovement[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [delVariantTarget, setDelVariantTarget] = useState<ProductVariant | null>(null)
  const [delCatTarget, setDelCatTarget] = useState<Category | null>(null)
  const [editingCatId, setEditingCatId] = useState<number | null>(null)
  const [editingCatName, setEditingCatName] = useState('')
  const [viewMode, setViewMode] = useState<'active' | 'archive'>('active')
  const [archivedRows, setArchivedRows] = useState<ProductVariant[]>([])
  const [archiveLoading, setArchiveLoading] = useState(false)
  const dirtyRef = useRef(false)
  const [pendingClose, setPendingClose] = useState<(() => void) | null>(null)
  useEffect(() => registerDirty('items', () => dirtyRef.current), [])
  const closeGuarded = (close: () => void) => {
    if (dirtyRef.current) setPendingClose(() => close)
    else close()
  }

  const openArchive = async () => {
    setViewMode('archive')
    setArchiveLoading(true)
    try {
      const list = await api.listArchivedVariants()
      setArchivedRows(list)
    } catch (err) {
      (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal memuat arsip barang')
    } finally {
      setArchiveLoading(false)
    }
  }

  const openHistory = async (v: ProductVariant) => {
    setHistoryTarget(v)
    setHistoryRows([])
    setHistoryLoading(true)
    try {
      const list = await api.listStockMovements(v.id)
      setHistoryRows(list)
    } catch (err) {
      (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal memuat kartu stok')
    } finally {
      setHistoryLoading(false)
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false
      if (!q) return true
      const pMatch =
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      const vMatch = p.variants.some(
        (v) => v.code.toLowerCase().includes(q) || v.variant_name.toLowerCase().includes(q)
      )
      return pMatch || vMatch
    })
  }, [products, search, catFilter])

  const openNewProduct = () => {
    setAddParent(null)
    setFormName('')
    setFormCat('Springbed')
    setFormBrand('')
    setFormUnit('Unit')
    setFormCode('')
    setFormVName('')
    setFormCost(0)
    setFormSell(0)
    setFormInit(0)
    setFormErr('')
    setAddOpen(true)
    dirtyRef.current = false
  }

  const openAddVariant = (p: Product) => {
    setAddParent(p)
    setFormCode('')
    setFormVName('')
    setFormCost(0)
    setFormSell(0)
    setFormInit(0)
    setFormErr('')
    setAddOpen(true)
    dirtyRef.current = false
  }

  const openEdit = (v: ProductVariant) => {
    setEditTarget(v)
    dirtyRef.current = false
    setFormName(v.product_name || '')
    setFormCat(v.category || 'Springbed')
    setFormBrand(v.brand || '')
    setFormUnit(v.unit || 'Unit')
    setFormVName(v.variant_name)
    setFormCost(v.cost_price)
    setFormSell(v.default_sell_price)
    setFormErr('')
  }

  const openStock = (v: ProductVariant, type: 'in' | 'out') => {
    setStockTarget({ v, type })
    dirtyRef.current = false
    setMovQty(1)
    setMovCost(v.cost_price)
    setMovUpdateCost(true)
    setMovRef('')
    setMovNotes('')
    setFormErr('')
  }

  const handleSaveNew = async () => {
    if (!formCode.trim() || (!addParent && !formName.trim()) || (addParent && !formVName.trim())) {
      setFormErr('Field bertanda * wajib diisi')
      return
    }
    setSaving(true)
    setFormErr('')
    try {
      if (addParent) {
        const createdV = await api.createVariant({
          product_id: addParent.id,
          code: formCode,
          variant_name: formVName,
          cost_price: formCost,
          default_sell_price: formSell,
          initial_stock: formInit,
        })
        onVariantSaved?.(createdV)
        onToast(`Jenis ${formCode.toUpperCase()} ditambahkan`)
      } else {
        const createdP = await api.createProduct({
          name: formName,
          category: formCat,
          brand: formBrand,
          unit: formUnit,
          code: formCode,
          variant_name: formVName || 'Standard',
          cost_price: formCost,
          default_sell_price: formSell,
          initial_stock: formInit,
        })
        onProductCreated?.(createdP)
        onToast(`Barang ${formName} ditambahkan`)
      }
      dirtyRef.current = false
      setAddOpen(false)
      void onRefresh()
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Gagal menyimpan')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveEdit = async () => {
    if (!editTarget || !formName.trim()) {
      setFormErr('Nama barang wajib diisi')
      return
    }
    setSaving(true)
    setFormErr('')
    try {
      const updated = await api.updateVariant(editTarget.id, {
        product_name: formName,
        category: formCat,
        brand: formBrand,
        unit: formUnit,
        variant_name: formVName || 'Standard',
        cost_price: formCost,
        default_sell_price: formSell,
      })
      onVariantSaved?.(updated)
      onToast(`Data ${editTarget.code} diperbarui`)
      dirtyRef.current = false
      setEditTarget(null)
      void onRefresh()
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Gagal memperbarui')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveStock = async () => {
    if (!stockTarget || movQty <= 0) {
      setFormErr('Jumlah minimal 1')
      return
    }
    setSaving(true)
    setFormErr('')
    try {
      const res = await api.recordStock({
        variant_id: stockTarget.v.id,
        type: stockTarget.type,
        qty: movQty,
        unit_cost: movCost,
        update_cost_price: movUpdateCost,
        reference: movRef,
        notes: movNotes,
      })
      onVariantSaved?.(res.variant)
      onToast(
        stockTarget.type === 'in'
          ? `Stok masuk +${movQty} (${stockTarget.v.code})`
          : `Stok keluar -${movQty} (${stockTarget.v.code})`
      )
      dirtyRef.current = false
      setStockTarget(null)
      void onRefresh()
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Gagal mencatat stok')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#111827] m-0">
            {t.title_items}
          </h1>
          <p className="text-[12.5px] text-[#5B6472] m-0 mt-0.5">
            {t.items_subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/export/items.xlsx"
            onClick={() =>
              onToast(lang === 'id' ? 'File Excel sedang diunduh...' : 'Downloading Excel file...')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#8A94A6] bg-white text-[#111827] text-[12.5px] font-semibold hover:bg-[#F8FAFC] no-underline"
          >
            <FileSpreadsheet size={14} className="text-[#16A34A]" />
            {t.items_export}
          </a>
          <button
            type="button"
            onClick={() => {
              setNewCatName('')
              setFormErr('')
              setCatModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#8A94A6] bg-white text-[#111827] text-[12.5px] font-semibold hover:bg-[#F8FAFC] cursor-pointer"
          >
            <Tags size={14} />
            {t.items_manage_cat}
          </button>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            <Plus size={15} />
            {t.items_add}
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E8ECF2] rounded-2xl shadow-[0_2px_12px_rgba(17,24,39,0.035)] overflow-hidden">
        <div className="p-4 border-b border-[#E8ECF2] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5B6472]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.items_search_ph}
                className="w-full pl-8 pr-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[12.5px]"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[12.5px] bg-white cursor-pointer"
            >
              <option value="all">{t.items_all_cat}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setCatFilter('all')
                onRefresh()
                onToast(lang === 'id' ? 'List barang di-reset' : 'Item list reset')
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[12.5px] font-medium bg-white text-[#4B5563] hover:bg-[#F8FAFC] cursor-pointer"
              title="Reset pencarian, filter & muat ulang list"
            >
              <RotateCcw size={13} />
              {t.items_reset}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isOwner && (
              <div className="inline-flex rounded-lg border border-[#8A94A6] bg-[#F8FAFC] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('active')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    viewMode === 'active'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#5B6472]'
                  }`}
                >
                  Aktif
                </button>
                <button
                  type="button"
                  onClick={() => void openArchive()}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    viewMode === 'archive'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#5B6472]'
                  }`}
                >
                  Arsip
                </button>
              </div>
            )}
            <span className="text-[12px] text-[#5B6472]">
              {viewMode === 'archive'
                ? `${archivedRows.length} arsip`
                : `${filtered.length} ${t.items_models}`}
            </span>
          </div>
        </div>

        {viewMode === 'archive' && isOwner ? (
          <div>
            {archiveLoading ? (
              <div className="p-6 text-center text-[13px] text-[#5B6472]">Memuat arsip barang...</div>
            ) : archivedRows.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#5B6472]">
                Belum ada barang yang diarsipkan.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E8ECF2] text-xs font-semibold text-[#5B6472]">
                        <th className="py-2.5 px-3.5">Kode</th>
                        <th className="py-2.5 px-3.5">Nama Barang &amp; Jenis</th>
                        <th className="py-2.5 px-3.5">Kategori</th>
                        <th className="py-2.5 px-3 text-right">Stok</th>
                        <th className="py-2.5 px-3 text-right">Harga Jual</th>
                        <th className="py-2.5 px-3.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {archivedRows.map((v) => (
                        <tr key={v.id} className="border-b border-[#E8ECF2]">
                          <td className="py-2.5 px-3.5 font-medium">{v.code}</td>
                          <td className="py-2.5 px-3.5">
                            {v.product_name} ({v.variant_name})
                          </td>
                          <td className="py-2.5 px-3.5 text-[#5B6472]">{v.category}</td>
                          <td className="py-2.5 px-3 text-right tabular">{fmtNum(v.current_stock)}</td>
                          <td className="py-2.5 px-3 text-right tabular">{rp(v.default_sell_price)}</td>
                          <td className="py-2.5 px-3.5 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const restored = await api.restoreVariant(v.id)
                                  setArchivedRows((prev) => prev.filter((x) => x.id !== v.id))
                                  onVariantSaved?.(restored)
                                  onToast(`Barang ${v.code} dipulihkan`)
                                  void onRefresh()
                                } catch (err) {
                                  (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal memulihkan')
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg border border-[#8A94A6] bg-white text-xs font-semibold text-[#16A34A] hover:bg-[#ECFDF3] cursor-pointer"
                            >
                              Pulihkan
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden divide-y divide-[#E8ECF2]">
                  {archivedRows.map((v) => (
                    <div key={v.id} className="p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-bold text-[#111827]">
                          {v.product_name} ({v.variant_name})
                        </div>
                        <div className="text-xs text-[#5B6472] tabular">
                          {v.code} · {v.category} · Stok {fmtNum(v.current_stock)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const restored = await api.restoreVariant(v.id)
                            setArchivedRows((prev) => prev.filter((x) => x.id !== v.id))
                            onVariantSaved?.(restored)
                            onToast(`Barang ${v.code} dipulihkan`)
                            void onRefresh()
                          } catch (err) {
                            (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal memulihkan')
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#8A94A6] bg-white text-xs font-semibold text-[#16A34A] cursor-pointer shrink-0"
                      >
                        Pulihkan
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E8ECF2] text-xs font-semibold text-[#5B6472]">
                <th className="py-2.5 px-3.5">Kode</th>
                <th className="py-2.5 px-3.5">Nama Barang &amp; Jenis</th>
                <th className="py-2.5 px-3.5">Kategori / Merek</th>
                {isOwner && <th className="py-2.5 px-3 text-right">Modal</th>}
                <th className="py-2.5 px-3 text-right">Jual Acuan</th>
                <th className="py-2.5 px-2.5 text-right">Awal</th>
                <th className="py-2.5 px-2.5 text-right">Masuk</th>
                <th className="py-2.5 px-2.5 text-right">Keluar</th>
                <th className="py-2.5 px-2.5 text-right">Akhir</th>
                <th className="py-2.5 px-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const isMulti = p.variants.length > 1
                const sumInit = p.variants.reduce((s, v) => s + v.initial_stock, 0)
                const sumIn = p.variants.reduce((s, v) => s + v.stock_in, 0)
                const sumOut = p.variants.reduce((s, v) => s + v.stock_out, 0)
                const sumCur = p.variants.reduce((s, v) => s + v.current_stock, 0)

                return (
                  <React.Fragment key={p.id}>
                    {isMulti && (
                      <tr className="border-b border-[#E8ECF2] text-[13px]">
                        <td className="py-2.5 px-3.5 text-xs text-[#5B6472] font-medium">INDUK</td>
                        <td className="py-2.5 px-3.5 font-semibold text-[#111827]">{p.name}</td>
                        <td className="py-2.5 px-3.5 text-[#4B5563]">
                          {p.category} · {p.brand || '-'}
                        </td>
                        {isOwner && <td className="py-2.5 px-3 text-right text-[#5B6472]">—</td>}
                        <td className="py-2.5 px-3 text-right text-[#5B6472]">—</td>
                        <td className="py-2.5 px-2.5 text-right tabular">{sumInit}</td>
                        <td className="py-2.5 px-2.5 text-right tabular">{sumIn}</td>
                        <td className="py-2.5 px-2.5 text-right tabular">{sumOut}</td>
                        <td className="py-2.5 px-2.5 text-right tabular font-bold">{sumCur}</td>
                        <td className="py-2.5 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => openAddVariant(p)}
                            className="px-2.5 py-1 rounded-lg border border-[#8A94A6] text-xs font-medium hover:bg-[#F8FAFC] cursor-pointer"
                          >
                            + Jenis
                          </button>
                        </td>
                      </tr>
                    )}

                    {p.variants.map((v) => (
                      <tr
                        key={v.id}
                        className={`border-b border-[#E8ECF2] text-[13px] ${
                          isMulti ? 'bg-[#FAFBFD]' : 'hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <td className="py-2.5 px-3.5 tabular font-medium text-[#111827] whitespace-nowrap">
                          {v.code}
                        </td>
                        <td className="py-2.5 px-3.5">
                          {isMulti ? (
                            <span className="pl-3 text-[#4B5563]">└ Jenis: {v.variant_name}</span>
                          ) : (
                            <div>
                              <span className="font-semibold text-[#111827]">{p.name}</span>
                              {v.variant_name !== 'Standard' && (
                                <span className="text-[12px] text-[#5B6472]"> · {v.variant_name}</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 text-[#4B5563]">
                          {p.category} · {p.brand || '-'} ({p.unit})
                        </td>
                        {isOwner && (
                          <td className="py-2.5 px-3 text-right tabular whitespace-nowrap">
                            {rp(v.cost_price)}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right tabular whitespace-nowrap">
                          {rp(v.default_sell_price)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular">{fmtNum(v.initial_stock)}</td>
                        <td className="py-2.5 px-2.5 text-right tabular text-[#16A34A]">{fmtNum(v.stock_in)}</td>
                        <td className="py-2.5 px-2.5 text-right tabular text-[#DC2626]">{fmtNum(v.stock_out)}</td>
                        <td className="py-2.5 px-2.5 text-right tabular whitespace-nowrap">
                          <span className="font-bold mr-1.5">{fmtNum(v.current_stock)}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${
                              v.current_stock <= 0
                                ? 'bg-[#FEF2F2] text-[#DC2626]'
                                : v.current_stock <= 2
                                  ? 'bg-[#FFFBEB] text-[#D97706]'
                                  : 'bg-[#ECFDF3] text-[#16A34A]'
                            }`}
                          >
                            {v.current_stock <= 0 ? 'Habis' : v.current_stock <= 2 ? 'Menipis' : 'Aman'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          <span className="inline-flex gap-1">
                            {!isMulti && (
                              <button
                                type="button"
                                onClick={() => openAddVariant(p)}
                                className="px-2 py-1 rounded-lg border border-[#E8ECF2] text-xs hover:bg-[#F8FAFC] cursor-pointer"
                              >
                                + Jenis
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openStock(v, 'in')}
                              className="px-2 py-1 rounded-lg border border-[#E8ECF2] text-xs text-[#16A34A] hover:bg-[#ECFDF3] cursor-pointer"
                            >
                              + Masuk
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(v)}
                              className="px-2 py-1 rounded-lg border border-[#E8ECF2] text-xs hover:bg-[#F8FAFC] cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void openHistory(v)}
                              className="px-2 py-1 rounded-lg border border-[#E8ECF2] text-xs text-[#2584E8] hover:bg-[#EFF6FF] cursor-pointer"
                            >
                              Riwayat
                            </button>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile List Card View */}
        <div className="md:hidden divide-y divide-[#E8ECF2]">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-[#5B6472]">
              Tidak ada barang yang cocok.
            </div>
          ) : (
            filtered.map((p) => {
              const isMulti = p.variants.length > 1
              return (
                <div key={p.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-bold text-[#111827]">{p.name}</div>
                      <div className="text-xs text-[#5B6472]">
                        {p.category}
                        {p.brand ? ` · ${p.brand}` : ''} · {p.unit}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddVariant(p)}
                      className="px-2.5 py-1 rounded-lg border border-[#8A94A6] bg-white text-xs font-semibold text-[#111827] cursor-pointer shrink-0"
                    >
                      + Jenis
                    </button>
                  </div>

                  <div className="space-y-2">
                    {p.variants.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-white border border-[#E8ECF2] text-xs font-semibold text-[#4B5563] mr-1.5">
                              {v.code}
                            </span>
                            {isMulti && (
                              <span className="text-[12.5px] font-semibold text-[#111827]">
                                {v.variant_name}
                              </span>
                            )}
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-bold tabular shrink-0 ${
                              v.current_stock <= 0
                                ? 'bg-[#FEF2F2] text-[#DC2626]'
                                : v.current_stock <= 2
                                  ? 'bg-[#FFFBEB] text-[#D97706]'
                                  : 'bg-[#ECFDF3] text-[#16A34A]'
                            }`}
                          >
                            Stok {fmtNum(v.current_stock)}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[12px]">
                          {isOwner && (
                            <div>
                              <span className="text-[#5B6472] block text-xs">Modal (Avg)</span>
                              <span className="font-semibold tabular text-[#111827]">
                                {rp(v.cost_price)}
                              </span>
                            </div>
                          )}
                          <div>
                            <span className="text-[#5B6472] block text-xs">Jual Acuan</span>
                            <span className="font-semibold tabular text-[#2584E8]">
                              {rp(v.default_sell_price)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => openStock(v, 'in')}
                            className="flex-1 py-1.5 rounded-lg border border-[#8A94A6] bg-white text-xs font-semibold text-[#16A34A] cursor-pointer"
                          >
                            + Masuk
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(v)}
                            className="flex-1 py-1.5 rounded-lg border border-[#8A94A6] bg-white text-xs font-semibold text-[#111827] cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void openHistory(v)}
                            className="flex-1 py-1.5 rounded-lg border border-[#8A94A6] bg-white text-xs font-semibold text-[#2584E8] cursor-pointer"
                          >
                            Riwayat
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })
          )}
        </div>
          </>
        )}
      </div>

      {/* Modal Tambah Barang / Jenis */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div onChange={() => { dirtyRef.current = true }} className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[440px] p-5 max-h-[90vh] overflow-y-auto">
            <h2 className="text-[16px] font-bold mb-1">
              {addParent ? `Tambah Jenis — ${addParent.name}` : 'Tambah Barang Baru'}
            </h2>
            <p className="text-[12px] text-[#5B6472] mb-4">Tanda * wajib diisi.</p>
            {formErr && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[12px]">
                {formErr}
              </div>
            )}
            <div className="flex flex-col gap-3">
              {!addParent && (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                      Nama Barang <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Contoh: Kursi Kayu Jati"
                      className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                        Kategori <span className="text-[#DC2626]">*</span>
                      </label>
                      <select
                        value={formCat}
                        onChange={(e) => setFormCat(e.target.value)}
                        className="w-full px-2 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] bg-white"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Merek</label>
                      <input
                        type="text"
                        value={formBrand}
                        onChange={(e) => setFormBrand(e.target.value)}
                        placeholder="Contoh: Jati"
                        className="w-full px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Satuan *</label>
                      <select
                        value={formUnit}
                        onChange={(e) => setFormUnit(e.target.value)}
                        className="w-full px-2 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] bg-white"
                      >
                        {UNITS.map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                    Kode Barang <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="Contoh: KRS-JAT-01"
                    className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                    Nama Jenis {addParent && <span className="text-[#DC2626]">*</span>}
                  </label>
                  <input
                    type="text"
                    value={formVName}
                    onChange={(e) => setFormVName(e.target.value)}
                    placeholder="Contoh: Standard / 200×200"
                    className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Modal (Rp)</label>
                  <input
                    type="text"
                  inputMode="numeric"
                    value={fmtNum(formCost)}
                    onChange={(e) => setFormCost(parseNum(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Jual Acuan</label>
                  <input
                    type="text"
                  inputMode="numeric"
                    value={fmtNum(formSell)}
                    onChange={(e) => setFormSell(parseNum(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Stok Awal</label>
                  <input
                    type="text"
                  inputMode="numeric"
                    value={fmtNum(formInit)}
                    onChange={(e) => setFormInit(parseNum(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => closeGuarded(() => setAddOpen(false))}
                className="px-3.5 py-2 rounded-xl border border-[#8A94A6] text-[12.5px] font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveNew}
                className="px-4 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold disabled:opacity-50 cursor-pointer"
              >
                <SavingLabel saving={saving} label="Simpan" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Barang / Jenis */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div onChange={() => { dirtyRef.current = true }} className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[420px] p-5">
            <h2 className="text-[16px] font-bold mb-3">Edit Barang · {editTarget.code}</h2>
            {formErr && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[12px]">
                {formErr}
              </div>
            )}
            <div className="flex flex-col gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Nama Barang *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Jenis / Varian</label>
                  <input
                    type="text"
                    value={formVName}
                    onChange={(e) => setFormVName(e.target.value)}
                    className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Merek</label>
                  <input
                    type="text"
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {isOwner && (
                  <div>
                    <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Harga Modal</label>
                    <input
                      type="text"
                  inputMode="numeric"
                      value={fmtNum(formCost)}
                      onChange={(e) => setFormCost(parseNum(e.target.value))}
                      className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Harga Jual Acuan</label>
                  <input
                    type="text"
                  inputMode="numeric"
                    value={fmtNum(formSell)}
                    onChange={(e) => setFormSell(parseNum(e.target.value))}
                    className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 mt-5">
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = editTarget
                    setEditTarget(null)
                    setDelVariantTarget(target)
                  }}
                  className="px-3 py-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-[12.5px] font-semibold cursor-pointer"
                >
                  Arsipkan Barang
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
              <button
                type="button"
                onClick={() => closeGuarded(() => setEditTarget(null))}
                className="px-3.5 py-2 rounded-xl border border-[#8A94A6] text-[12.5px] font-medium cursor-pointer"
              >
                Batal
              </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveEdit}
                  className="px-4 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  <SavingLabel saving={saving} label="Simpan" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Stok Masuk / Keluar */}
      {stockTarget && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div onChange={() => { dirtyRef.current = true }} className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[400px] p-5">
            <h2 className="text-[16px] font-bold mb-1">
              {stockTarget.type === 'in' ? 'Catat Stok Masuk' : 'Catat Stok Keluar'}
            </h2>
            <p className="text-[12px] text-[#5B6472] mb-4">
              {stockTarget.v.code} · {stockTarget.v.product_name} ({stockTarget.v.variant_name}) · Stok:{' '}
              {stockTarget.v.current_stock}
            </p>
            {formErr && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[12px]">
                {formErr}
              </div>
            )}
            <div className="flex flex-col gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Jumlah *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={fmtNum(movQty)}
                  onChange={(e) => setMovQty(parseNum(e.target.value))}
                  className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                />
              </div>
              {stockTarget.type === 'in' && isOwner && (
                <div>
                  <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                    Harga Modal Kulakan (Rp)
                  </label>
                  <input
                    type="text"
                  inputMode="numeric"
                    value={fmtNum(movCost)}
                    onChange={(e) => setMovCost(parseNum(e.target.value))}
                    className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                  />
                  <label className="inline-flex items-center gap-2 mt-1.5 text-[12px] text-[#4B5563] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={movUpdateCost}
                      onChange={(e) => setMovUpdateCost(e.target.checked)}
                    />
                    Hitung ulang harga modal rata-rata (Moving Average)
                  </label>
                  {movUpdateCost && movQty > 0 && (
                    <div className="mt-1 text-xs text-[#154FA6] bg-[#EFF6FF] rounded-lg px-2.5 py-1.5 tabular">
                      Modal baru:{' '}
                      <strong>
                        {rp(
                          Math.floor(
                            (Math.max(0, stockTarget.v.current_stock) * stockTarget.v.cost_price +
                              movQty * movCost) /
                              (Math.max(0, stockTarget.v.current_stock) + movQty)
                          )
                        )}
                      </strong>
                    </div>
                  )}
                </div>
              )}
              <div>
                <label className="block text-[12px] font-medium text-[#4B5563] mb-1">
                  Referensi / Surat Jalan
                </label>
                <input
                  type="text"
                  value={movRef}
                  onChange={(e) => setMovRef(e.target.value)}
                  placeholder="SJ-001"
                  className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => closeGuarded(() => setStockTarget(null))}
                className="px-3.5 py-2 rounded-xl border border-[#8A94A6] text-[12.5px] font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveStock}
                className="px-4 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                <SavingLabel saving={saving} label="Simpan" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Kelola Kategori */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[400px] p-5">
            <h2 className="text-[16px] font-bold mb-1">Kelola Kategori Barang</h2>
            <p className="text-[12px] text-[#5B6472] mb-3">
              Tambah kategori baru (mis. Meja Rias, Nakas, Karpet).
            </p>
            {formErr && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[12px]">
                {formErr}
              </div>
            )}
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nama kategori baru..."
                className="flex-1 px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
              />
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  if (!newCatName.trim()) {
                    setFormErr('Nama kategori wajib diisi')
                    return
                  }
                  setSaving(true)
                  setFormErr('')
                  try {
                    await api.createCategory(newCatName.trim())
                    setNewCatName('')
                    onToast('Kategori ditambahkan')
                    await onRefresh()
                  } catch (err) {
                    setFormErr(err instanceof Error ? err.message : 'Gagal menambah kategori')
                  } finally {
                    setSaving(false)
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Tambah
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto border border-[#E8ECF2] rounded-xl divide-y divide-[#E8ECF2]">
              {categories.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
                  {editingCatId === c.id ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="text"
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        className="flex-1 px-2 py-1 border border-[#8A94A6] rounded text-[12.5px]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.updateCategory(c.id, editingCatName)
                            setEditingCatId(null)
                            onToast('Kategori diperbarui')
                            await onRefresh()
                          } catch (err) {
                            (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal mengubah kategori')
                          }
                        }}
                        className="p-1 rounded text-[#16A34A] hover:bg-[#ECFDF3] cursor-pointer"
                        title="Simpan"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCatId(null)}
                        className="p-1 rounded text-[#5B6472] hover:bg-[#F8FAFC] cursor-pointer"
                        title="Batal"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span>
                        {c.name}{' '}
                        <span className="text-xs text-[#5B6472]">({c.product_count} barang)</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(c.id)
                            setEditingCatName(c.name)
                          }}
                          className="p-1 rounded text-[#5B6472] hover:text-[#2584E8] cursor-pointer"
                          title="Ubah nama kategori"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={c.product_count > 0}
                          title={
                            c.product_count > 0
                              ? `Dipakai oleh ${c.product_count} barang`
                              : 'Hapus kategori'
                          }
                          onClick={() => setDelCatTarget(c)}
                          className="p-1 rounded text-[#5B6472] hover:text-[#DC2626] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end mt-4">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="px-3.5 py-1.5 rounded-xl border border-[#8A94A6] text-[12.5px] font-medium cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Kartu Stok */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[600px] p-5 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-[17px] font-bold m-0">Kartu Stok — {historyTarget.code}</h2>
                <p className="text-[12px] text-[#5B6472] m-0">
                  {historyTarget.product_name} ({historyTarget.variant_name}) · Stok saat ini: {historyTarget.current_stock}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="px-3 py-1 rounded-lg border border-[#8A94A6] text-[12px] cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <div className="overflow-y-auto flex-1 border border-[#E8ECF2] rounded-xl">
              {historyLoading ? (
                <div className="p-6 text-center text-[13px] text-[#5B6472]">Memuat riwayat...</div>
              ) : historyRows.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-[#5B6472]">Belum ada mutasi stok.</div>
              ) : (
                <>
                  <table className="hidden md:table w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#E8ECF2] bg-[#F8FAFC] text-xs text-[#5B6472]">
                        <th className="py-2 px-3">Waktu</th>
                        <th className="py-2 px-2">Tipe</th>
                        <th className="py-2 px-2 text-right">Qty</th>
                        {isOwner && <th className="py-2 px-2 text-right">Harga Beli</th>}
                        <th className="py-2 px-2">Ref / Ket</th>
                        <th className="py-2 px-3">Oleh</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyRows.map((m) => (
                        <tr key={m.id} className="border-b border-[#E8ECF2] last:border-none">
                          <td className="py-2 px-3 tabular text-[#4B5563]">
                            {m.created_at.slice(0, 16).replace('T', ' ')}
                          </td>
                          <td className="py-2 px-2">
                            <span
                              className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
                                m.type === 'in' || m.type === 'initial'
                                  ? 'bg-[#ECFDF3] text-[#16A34A]'
                                  : m.type === 'return'
                                    ? 'bg-[#EFF6FF] text-[#2584E8]'
                                    : 'bg-[#FEF2F2] text-[#DC2626]'
                              }`}
                            >
                              {m.type === 'initial'
                                ? 'Awal'
                                : m.type === 'in'
                                  ? 'Masuk'
                                  : m.type === 'return'
                                    ? 'Retur'
                                    : 'Keluar'}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-right tabular font-semibold">
                            {m.type === 'out' ? `-${fmtNum(m.qty)}` : `+${fmtNum(m.qty)}`}
                          </td>
                          {isOwner && (
                            <td className="py-2 px-2 text-right tabular">
                              {m.unit_cost > 0 ? rp(m.unit_cost) : '-'}
                            </td>
                          )}
                          <td className="py-2 px-2 text-[#4B5563]">
                            {[m.reference, m.notes].filter(Boolean).join(' · ') || '-'}
                          </td>
                          <td className="py-2 px-3 text-[#5B6472]">{m.created_by || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="md:hidden divide-y divide-[#E8ECF2]">
                    {historyRows.map((m) => (
                      <div key={m.id} className="p-3 space-y-1 text-[12.5px]">
                        <div className="flex items-center justify-between">
                          <span
                            className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
                              m.type === 'in' || m.type === 'initial'
                                ? 'bg-[#ECFDF3] text-[#16A34A]'
                                : 'bg-[#FEF2F2] text-[#DC2626]'
                            }`}
                          >
                            {m.type === 'initial' ? 'Awal' : m.type === 'in' ? 'Masuk' : 'Keluar'}
                          </span>
                          <span className="font-bold tabular">
                            {m.type === 'out' ? `-${fmtNum(m.qty)}` : `+${fmtNum(m.qty)}`}
                            {isOwner && m.unit_cost > 0 ? ` · ${rp(m.unit_cost)}` : ''}
                          </span>
                        </div>
                        <div className="text-xs text-[#4B5563]">
                          {[m.reference, m.notes].filter(Boolean).join(' · ') || '-'}
                        </div>
                        <div className="text-xs text-[#5B6472] tabular">
                          {m.created_at.slice(0, 16).replace('T', ' ')} · {m.created_by || '-'}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={pendingClose !== null}
        title="Perubahan Belum Tersimpan"
        message="Form yang sedang diisi belum disimpan. Tutup akan membuang perubahan tersebut."
        confirmLabel="Buang Perubahan"
        onConfirm={() => {
          dirtyRef.current = false
          pendingClose?.()
          setPendingClose(null)
        }}
        onCancel={() => setPendingClose(null)}
      />

      <ConfirmModal
        open={Boolean(delVariantTarget)}
        title="Arsipkan Barang?"
        message={
          delVariantTarget
            ? `Varian ${delVariantTarget.code} (${delVariantTarget.product_name}) akan masuk arsip dan hilang dari daftar barang aktif. Histori nota & laporan tetap aman, dan barang bisa dipulihkan dari tab Arsip.`
            : ''
        }
        confirmLabel="Ya, Arsipkan"
        loading={saving}
        onConfirm={async () => {
          if (!delVariantTarget) return
          setSaving(true)
          try {
            await api.deleteVariant(delVariantTarget.id)
            onVariantDeleted?.(delVariantTarget.id)
            onToast(`Barang ${delVariantTarget.code} diarsipkan`)
            setDelVariantTarget(null)
            void onRefresh()
          } catch (err) {
            (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal mengarsipkan barang')
            setDelVariantTarget(null)
          } finally {
            setSaving(false)
          }
        }}
        onCancel={() => setDelVariantTarget(null)}
      />

      <ConfirmModal
        open={Boolean(delCatTarget)}
        title="Hapus Kategori?"
        message={delCatTarget ? `Kategori "${delCatTarget.name}" akan dihapus permanen.` : ''}
        confirmLabel="Ya, Hapus"
        loading={saving}
        onConfirm={async () => {
          if (!delCatTarget) return
          setSaving(true)
          try {
            await api.deleteCategory(delCatTarget.id)
            onToast(`Kategori ${delCatTarget.name} dihapus`)
            setDelCatTarget(null)
            await onRefresh()
          } catch (err) {
            (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal menghapus kategori')
            setDelCatTarget(null)
          } finally {
            setSaving(false)
          }
        }}
        onCancel={() => setDelCatTarget(null)}
      />
    </div>
  )
}
