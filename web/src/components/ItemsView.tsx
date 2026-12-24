import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  ClipboardList,
  FileSpreadsheet,
  History,
  Layers,
  Pencil,
  Plus,
  Search,
  SearchX,
  Sofa,
  Tags,
  Trash2,
  X,
} from 'lucide-react'
import { api, rp, type Category, type Product, type ProductVariant, type StockMovement } from '../api'
import { MobileFab } from './ui/MobileFab'
import { Tabs } from './ui/Tabs'
import { EmptyState } from './ui/EmptyState'
import { dict, type Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { ActionMenu } from './ui/ActionMenu'
import { IconButton } from './ui/IconButton'
import { ActionSheet } from './ui/ActionSheet'
import { Segmented } from './ui/Segmented'
import { PageActions, detailHeaderCls } from './ui/PageActions'
import { ActionTh, RowActions, mobileRowCls, rowCls, rowLinkCls, tableCls, theadRowCls } from './ui/Table'
import { AddVariantModal } from './AddVariantModal'
import {
  ComboTable,
  OptionsEditor,
  cartesian,
  comboKey,
  comboName,
  draftFromOptions,
  draftProblem,
  hasOptions,
  newKey,
  optionOrder,
  optionsFromDraft,
  valuesOf,
  abbr,
  isStandard,
  type ComboRow,
  type DraftOption,
} from './VariantOptions'
import { Field, Modal, MoneyInput, QtyInput, btnPrimary, btnSecondary, inputCls } from './ui/Modal'
import { Select } from './ui/Select'
import { BackLink, chipCls, pageHeaderCls, pageSubtitleCls, pageTitleCls, type ChipTone } from './ui/primitives'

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
  initialSearch?: string
  /** Item detail page, driven by the URL (/items/:id) in App. */
  detailId: number | null
  highlightCode: string | null
  onOpenDetail: (productId: number, code?: string) => void
  onCloseDetail: () => void
}

const UNITS = ['Unit', 'Set', 'Pcs']
const LOW = 2
type StockFilter = 'all' | 'low' | 'out'
type Status = 'out' | 'low' | 'ok'

const statusOf = (stock: number): Status => (stock <= 0 ? 'out' : stock <= LOW ? 'low' : 'ok')
const statusTone: Record<Status, ChipTone> = { out: 'danger', low: 'warn', ok: 'success' }

/** Per-product rollup shown in the list. */
interface Summary {
  product: Product
  total: number
  worst: Status
  outCount: number
  lowCount: number
  minSell: number
  maxSell: number
  matchedCode?: string
}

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
  initialSearch = '',
  detailId,
  highlightCode: highlightFromRoute,
  onOpenDetail,
  onCloseDetail,
}) => {
  const t = dict[lang]
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)

  const [search, setSearch] = useState(initialSearch)
  const [catFilter, setCatFilter] = useState('all')
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [viewMode, setViewMode] = useState<'active' | 'archive'>('active')
  const [archivedRows, setArchivedRows] = useState<ProductVariant[]>([])
  const [archiveLoading, setArchiveLoading] = useState(false)
  const [archiveLoaded, setArchiveLoaded] = useState(false)

  // ---- detail page ----
  const [highlightCode, setHighlightCode] = useState<string | null>(highlightFromRoute)
  const [vSearch, setVSearch] = useState('')
  const [vFilter, setVFilter] = useState<StockFilter>('all')
  const listScrollY = useRef(0)
  const [cardVariant, setCardVariant] = useState<ProductVariant | null>(null)
  const [historyRows, setHistoryRows] = useState<StockMovement[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const detail = useMemo(() => products.find((p) => p.id === detailId) ?? null, [products, detailId])

  // ---- dialogs ----
  const [productForm, setProductForm] = useState<null | { mode: 'new' } | { mode: 'variant'; parent: Product }>(null)
  const [editProduct, setEditProduct] = useState<Product | null>(null)
  const [editVariant, setEditVariant] = useState<{
    v: ProductVariant
    p: Product
  } | null>(null)
  const [sheetVariant, setSheetVariant] = useState<ProductVariant | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<{
    v: ProductVariant
    p: Product
  } | null>(null)
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [delCatTarget, setDelCatTarget] = useState<Category | null>(null)
  const [saving, setSaving] = useState(false)
  const [formErr, setFormErr] = useState('')

  // Owner sees the archive count on its tab without opening it.
  const refreshArchiveCount = () => {
    if (!isOwner) return
    api
      .listArchivedVariants()
      .then((rows) => {
        setArchivedRows(rows)
        setArchiveLoaded(true)
      })
      .catch(() => {})
  }
  useEffect(refreshArchiveCount, [isOwner])

  // ---- form fields ----
  const [fName, setFName] = useState('')
  const [fCat, setFCat] = useState('')
  const [fBrand, setFBrand] = useState('')
  const [fUnit, setFUnit] = useState('Unit')
  const [fCode, setFCode] = useState('')
  const [fCodeTouched, setFCodeTouched] = useState(false)
  const [fVName, setFVName] = useState('')
  const [fExistingVName, setFExistingVName] = useState('')
  const [fCost, setFCost] = useState(0)
  const [fSell, setFSell] = useState(0)
  const [fInit, setFInit] = useState(0)
  // Variation options: new-item form, "Atur variasi" dialog, and per-variant edit.
  const [fHasOpts, setFHasOpts] = useState(false)
  const [fOpts, setFOpts] = useState<DraftOption[]>([])
  const [fRows, setFRows] = useState<Record<string, ComboRow>>({})
  const [fEditVals, setFEditVals] = useState<string[]>([])
  // Edit Barang: editable name/prices per existing variant, keyed by variant id.
  const [editRows, setEditRows] = useState<Record<number, { name: string; cost: number; sell: number }>>({})
  const [optsTarget, setOptsTarget] = useState<Product | null>(null)
  // Item whose variants table is open for adding (inline editor on the detail page).
  const [addingFor, setAddingFor] = useState<number | null>(null)
  useEffect(() => setAddingFor(null), [detailId])
  // New combinations offered inside "Atur variasi", keyed by comboKey.
  const [oRows, setORows] = useState<Record<string, ComboRow>>({})
  const [oDraft, setODraft] = useState<DraftOption[]>([])
  const [oAssign, setOAssign] = useState<Record<number, string[]>>({})
  const [vOptFilter, setVOptFilter] = useState<string[]>([])
  const [newCatName, setNewCatName] = useState('')
  const [editingCatId, setEditingCatId] = useState<number | null>(null)
  const [editingCatName, setEditingCatName] = useState('')

  const allCodes = useMemo(() => new Set(products.flatMap((p) => p.variants.map((v) => v.code.toUpperCase()))), [products])

  // Entering or leaving a detail page: reset its local filters, keep the list's scroll spot.
  useEffect(() => {
    setHighlightCode(highlightFromRoute)
    setVSearch('')
    setVFilter('all')
    setVOptFilter([])
    setCardVariant(null)
    window.scrollTo(0, detailId ? 0 : listScrollY.current)
  }, [detailId, highlightFromRoute])

  const summaries = useMemo<Summary[]>(() => {
    const q = search.trim().toLowerCase()
    const out: Summary[] = []
    for (const p of products) {
      if (catFilter !== 'all' && p.category !== catFilter) continue
      const vs = p.variants
      if (vs.length === 0) continue
      const statuses = vs.map((v) => statusOf(v.current_stock))
      const outCount = statuses.filter((s) => s === 'out').length
      const lowCount = statuses.filter((s) => s === 'low').length
      if (stockFilter === 'out' && outCount === 0) continue
      if (stockFilter === 'low' && lowCount === 0) continue
      let matchedCode: string | undefined
      if (q) {
        const pMatch = [p.name, p.brand, p.category].some((s) => s.toLowerCase().includes(q))
        const vMatch = vs.find((v) => v.code.toLowerCase().includes(q) || v.variant_name.toLowerCase().includes(q))
        if (!pMatch && !vMatch) continue
        if (!pMatch && vMatch && vs.length > 1) matchedCode = vMatch.code
      }
      const sells = vs.map((v) => v.default_sell_price)
      out.push({
        product: p,
        total: vs.reduce((s, v) => s + v.current_stock, 0),
        worst: outCount ? 'out' : lowCount ? 'low' : 'ok',
        outCount,
        lowCount,
        minSell: Math.min(...sells),
        maxSell: Math.max(...sells),
        matchedCode,
      })
    }
    return out
  }, [products, search, catFilter, stockFilter])

  const counts = useMemo(() => {
    let low = 0
    let out = 0
    for (const p of products) {
      const st = p.variants.map((v) => statusOf(v.current_stock))
      if (st.includes('out')) out++
      if (st.includes('low')) low++
    }
    return { low, out }
  }, [products])

  const filtersActive = search.trim() !== '' || catFilter !== 'all' || stockFilter !== 'all'
  const clearFilters = () => {
    setSearch('')
    setCatFilter('all')
    setStockFilter('all')
  }

  // ---- code suggestion ----
  const suggestCode = (cat: string, name: string, variant: string) => {
    const parts = [abbr(cat), abbr(name), isStandard(variant) ? '' : abbr(variant.replace(/[×x]/gi, ' '), 4)].filter(Boolean)
    if (parts.length === 0) return ''
    const base = parts.join('-')
    let code = base
    for (let i = 2; allCodes.has(code); i++) code = `${base}-${i}`
    return code
  }
  const updateSuggestion = (next: { cat?: string; name?: string; variant?: string }) => {
    if (fCodeTouched) return
    const parent = productForm?.mode === 'variant' ? productForm.parent : null
    setFCode(suggestCode(next.cat ?? (parent ? parent.category : fCat), next.name ?? (parent ? parent.name : fName), next.variant ?? fVName))
  }

  /** "160×200" → "160", "Full set" → "FS": short code parts per option value. */
  const valueCode = (v: string) => /^\d+/.exec(v.trim())?.[0] ?? abbr(v, 3)
  /** Most common code stem among existing variants, e.g. SPR-RYD-100K, SPR-RYD-160F → "SPR-RYD". */
  /** Most common code stem once one segment per option is dropped (SPR-KUA-180-FS with 2 options → SPR-KUA). */
  const sharedPrefix = (codes: string[], tail = 1) => {
    const counts = new Map<string, number>()
    for (const c of codes) {
      const parts = c.toUpperCase().split('-')
      if (parts.length <= tail) continue
      const stem = parts.slice(0, -tail).join('-')
      counts.set(stem, (counts.get(stem) ?? 0) + 1)
    }
    let best = ''
    let n = 0
    counts.forEach((v, k) => {
      if (v > n) {
        best = k
        n = v
      }
    })
    return best
  }
  const comboCode = (cat: string, name: string, vals: string[], taken: Set<string>, prefix = '') => {
    const base = [prefix || [abbr(cat), abbr(name)].filter(Boolean).join('-'), ...vals.map(valueCode)].filter(Boolean).join('-')
    let code = base
    for (let i = 2; taken.has(code); i++) code = `${base}-${i}`
    return code
  }

  const formParent = productForm?.mode === 'variant' ? productForm.parent : null
  const useCombos = productForm?.mode === 'new' ? fHasOpts : hasOptions(formParent)
  const formOpts = useMemo(() => {
    if (formParent) return formParent.options ?? []
    if (!fHasOpts || draftProblem(fOpts, true)) return []
    return optionsFromDraft(fOpts)
  }, [formParent, fHasOpts, fOpts])
  const formCombos = useMemo(() => {
    const existing = new Set((formParent?.variants ?? []).map((v) => comboKey(valuesOf(v))))
    return cartesian(formOpts).filter((vals) => !existing.has(comboKey(vals)))
  }, [formOpts, formParent])

  // Keep one row per combination; untouched codes follow the item name and category.
  useEffect(() => {
    if (!productForm || !useCombos) return
    const cat = formParent ? formParent.category : fCat
    const name = formParent ? formParent.name : fName
    const prefix = formParent && formParent.variants.length > 1 ? sharedPrefix(formParent.variants.map((v) => v.code), Math.max(1, formParent.options?.length ?? 0)) : ''
    setFRows((prev) => {
      const next: Record<string, ComboRow> = {}
      const taken = new Set(allCodes)
      for (const vals of formCombos) {
        const k = comboKey(vals)
        const old = prev[k]
        const code = old?.codeTouched ? old.code : comboCode(cat, name, vals, taken, prefix)
        taken.add(code)
        next[k] = old ? { ...old, code } : { include: !formParent, code, codeTouched: false, cost: 0, sell: 0, stock: 0 }
      }
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formCombos, useCombos, fName, fCat, productForm])

  const codeErrorIn = (rows: Record<string, ComboRow>) => (code: string, key: string) => {
    const c = code.trim().toUpperCase()
    if (!c) return tr('Kode wajib diisi', 'Code is required')
    if (allCodes.has(c)) return tr('Kode sudah dipakai', 'Code already used')
    if (Object.entries(rows).some(([k, r]) => k !== key && r.include && r.code.trim().toUpperCase() === c)) return tr('Kode dobel', 'Duplicate code')
    return null
  }
  const rowCodeError = codeErrorIn(fRows)

  // ---- "Atur variasi" dialog: proposed values per active variant ----
  const proposedValues = (p: Product, draft: DraftOption[], v: ProductVariant): string[] => {
    if (oAssign[v.id]) return oAssign[v.id]
    const old = valuesOf(v)
    const hadOptions = hasOptions(p)
    return draft.map((o) => {
      const vals = o.values.map((x) => x.text.trim()).filter(Boolean)
      if (hadOptions && o.from !== null) {
        const prev = old[o.from]
        const hit = o.values.find((x) => x.orig !== null && x.orig.toLowerCase() === (prev ?? '').toLowerCase())
        return hit ? hit.text.trim() : ''
      }
      if (!hadOptions) {
        // Free-text variants: pick the value that appears in the old name, longest first.
        const name = v.variant_name.toLowerCase()
        const hit = [...vals].sort((a, b) => b.length - a.length).find((x) => name.includes(x.toLowerCase()))
        if (hit) return hit
        // A variation none of the old names mention is a new dimension: old variants start on its first value.
        const mentioned = p.variants.some((x) => vals.some((val) => x.variant_name.toLowerCase().includes(val.toLowerCase())))
        return p.variants.length === 1 || !mentioned ? (vals[0] ?? '') : ''
      }
      return vals[0] ?? ''
    })
  }
  // Only variations with a name and at least one value count; a half-filled one waits until it is complete.
  const oUsed = useMemo(() => oDraft.filter((o) => o.name.trim() && o.values.some((v) => v.text.trim())), [oDraft])
  const optsMapping = useMemo(() => {
    if (!optsTarget) return { rows: [] as Array<{ v: ProductVariant; vals: string[]; dup: boolean; missing: boolean }>, problem: null as string | null }
    const clean = optionsFromDraft(oUsed)
    const rows = optsTarget.variants.map((v) => {
      const vals = proposedValues(optsTarget, oUsed, v).map((x, i) => (clean[i]?.values.some((y) => y.toLowerCase() === x.toLowerCase()) ? x : ''))
      return { v, vals, dup: false, missing: vals.some((x) => !x) }
    })
    const seen = new Map<string, number>()
    rows.forEach((r) => {
      if (r.missing || oUsed.length === 0) return
      const k = comboKey(r.vals)
      seen.set(k, (seen.get(k) ?? 0) + 1)
    })
    rows.forEach((r) => {
      if (!r.missing && (seen.get(comboKey(r.vals)) ?? 0) > 1) r.dup = true
    })
    const problem =
      draftProblem(oUsed, lang === 'id') ??
      (rows.some((r) => r.missing)
        ? tr('Pilih nilai untuk setiap varian di bawah.', 'Pick a value for every variant below.')
        : rows.some((r) => r.dup)
          ? tr('Ada varian dengan kombinasi yang sama. Bedakan dulu.', 'Some variants share a combination. Make them distinct.')
          : null)
    return { rows, problem }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optsTarget, oUsed, oAssign, lang])

  // Nothing typed yet: no warnings and no empty pickers, just the field to type in.
  const oHasValues = oDraft.some((o) => o.values.some((v) => v.text.trim()))
  const optsMappingOpen = optsMapping.rows.some((r) => r.missing || r.dup)
  // Variations the old variants did not have before: they get the first value, and the summary says so.
  const oNewDims = useMemo(() => {
    if (!optsTarget || optsTarget.variants.length === 0) return [] as Array<{ name: string; first: string }>
    const had = hasOptions(optsTarget)
    return oUsed
      .filter((o) => {
        const vals = o.values.map((x) => x.text.trim()).filter(Boolean)
        if (had) return o.from === null
        return !optsTarget.variants.some((x) => vals.some((val) => x.variant_name.toLowerCase().includes(val.toLowerCase())))
      })
      .map((o) => ({ name: o.name.trim(), first: o.values.map((x) => x.text.trim()).filter(Boolean)[0] ?? '' }))
  }, [optsTarget, oUsed])

  // Combinations the draft allows that no existing variant takes: these can be created on save.
  const oNewCombos = useMemo(() => {
    if (!optsTarget || oUsed.length === 0 || draftProblem(oUsed, true)) return [] as string[][]
    const taken = new Set(optsMapping.rows.filter((r) => !r.missing).map((r) => comboKey(r.vals)))
    return cartesian(optionsFromDraft(oUsed)).filter((vals) => !taken.has(comboKey(vals)))
  }, [optsTarget, oUsed, optsMapping])

  useEffect(() => {
    if (!optsTarget) return
    const prefix = optsTarget.variants.length > 1 ? sharedPrefix(optsTarget.variants.map((v) => v.code), Math.max(1, optsTarget.options?.length ?? 0)) : ''
    // A value typed in this dialog (no original) marks a combination the user most likely wants to sell.
    const fresh = oUsed.map((o) => new Set(o.values.filter((v) => o.from === null || v.orig === null).map((v) => v.text.trim().toLowerCase())))
    setORows((prev) => {
      const next: Record<string, ComboRow> = {}
      const taken = new Set(allCodes)
      for (const vals of oNewCombos) {
        const k = comboKey(vals)
        const old = prev[k]
        const code = old?.codeTouched ? old.code : comboCode(optsTarget.category, optsTarget.name, vals, taken, prefix)
        taken.add(code)
        const isFresh = optsTarget.variants.length > 0 && vals.some((x, i) => fresh[i]?.has(x.toLowerCase()))
        next[k] = old ? { ...old, code } : { include: isFresh || optsTarget.variants.length === 0, code, codeTouched: false, cost: 0, sell: 0, stock: 0 }
      }
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oNewCombos, optsTarget])

  // ---- openers ----
  const openDetail = (p: Product, code?: string) => {
    listScrollY.current = window.scrollY
    onOpenDetail(p.id, code)
  }
  const closeDetail = onCloseDetail
  const resetProductForm = () => {
    setFCode('')
    setFCodeTouched(false)
    setFVName('')
    setFExistingVName('')
    setFCost(0)
    setFSell(0)
    setFInit(0)
    setFormErr('')
  }
  const openNewProduct = () => {
    resetProductForm()
    setFHasOpts(false)
    setFOpts([{ key: newKey(), name: '', values: [], from: null }])
    setFRows({})
    setFName('')
    setFCat(catFilter !== 'all' ? catFilter : (categories[0]?.name ?? ''))
    setFBrand('')
    setFUnit('Unit')
    setProductForm({ mode: 'new' })
  }
  /** First time on a free-text item: its variant names become the values of one option, so nothing needs matching by hand. */
  const guessOptionName = (names: string[]) => {
    const colours = ['putih', 'hitam', 'abu', 'coklat', 'cokelat', 'krem', 'merah', 'biru', 'hijau', 'kuning', 'natural', 'walnut', 'oak', 'grey', 'cream', 'navy', 'maroon']
    if (names.length && names.every((n) => /^\d/.test(n))) return 'Ukuran'
    if (names.length && names.every((n) => colours.some((c) => n.toLowerCase().includes(c)))) return 'Warna'
    return names.length ? 'Tipe' : ''
  }
  const openOptions = (p: Product) => {
    const draft = draftFromOptions(p.options)
    if (draft.length) setODraft(draft)
    else {
      const names = [...new Set(p.variants.map((v) => v.variant_name.trim()).filter((n) => n && !isStandard(n)))]
      setODraft([{ key: newKey(), name: guessOptionName(names), values: names.map((text) => ({ text, orig: null })), from: null }])
    }
    setOAssign({})
    setORows({})
    setFormErr('')
    setProductForm(null)
    setOptsTarget(p)
  }
  const openEditProduct = (p: Product) => {
    setFName(p.name)
    setFCat(p.category)
    setFBrand(p.brand)
    setFUnit(p.unit || 'Unit')
    setEditRows(Object.fromEntries(p.variants.map((v) => [v.id, { name: isStandard(v.variant_name) ? '' : v.variant_name, cost: v.cost_price, sell: v.default_sell_price }])))
    setFormErr('')
    setEditProduct(p)
  }
  const openEditVariant = (v: ProductVariant, p: Product) => {
    setFVName(isStandard(v.variant_name) ? '' : v.variant_name)
    setFEditVals(hasOptions(p) ? (p.options ?? []).map((_, i) => valuesOf(v)[i] ?? '') : [])
    setFCost(v.cost_price)
    setFSell(v.default_sell_price)
    setFormErr('')
    setEditVariant({ v, p })
  }
  const openCard = async (v: ProductVariant) => {
    setCardVariant(v)
    setHistoryRows([])
    setHistoryLoading(true)
    try {
      setHistoryRows(await api.listStockMovements(v.id))
    } catch (err) {
      onToast(err instanceof Error ? err.message : tr('Gagal memuat kartu stok', 'Failed to load stock card'))
    } finally {
      setHistoryLoading(false)
    }
  }
  const openArchiveView = async () => {
    setViewMode('archive')
    setArchiveLoading(true)
    try {
      setArchivedRows(await api.listArchivedVariants())
      setArchiveLoaded(true)
    } catch (err) {
      onToast(err instanceof Error ? err.message : tr('Gagal memuat arsip', 'Failed to load archive'))
    } finally {
      setArchiveLoading(false)
    }
  }

  // ---- savers ----
  const run = async (fn: () => Promise<void>) => {
    setSaving(true)
    setFormErr('')
    try {
      await fn()
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : tr('Gagal menyimpan', 'Failed to save'))
    } finally {
      setSaving(false)
    }
  }

  const parentNeedsRename = productForm?.mode === 'variant' && productForm.parent.variants.length === 1 && isStandard(productForm.parent.variants[0].variant_name)

  const saveCombos = async () => {
    if (!productForm) return
    if (productForm.mode === 'new') {
      if (!fName.trim() || !fCat) throw new Error(tr('Lengkapi kolom bertanda *', 'Fill in the fields marked *'))
      const problem = draftProblem(fOpts, lang === 'id')
      if (problem) throw new Error(problem)
    }
    const chosen = formCombos.filter((vals) => fRows[comboKey(vals)]?.include)
    if (chosen.length === 0) throw new Error(tr('Pilih minimal satu kombinasi', 'Select at least one combination'))
    for (const vals of chosen) {
      const err = rowCodeError(fRows[comboKey(vals)].code, comboKey(vals))
      if (err) throw new Error(`${comboName(vals)}: ${err}`)
      if (!(fRows[comboKey(vals)].sell > 0)) throw new Error(tr(`${comboName(vals)}: harga jual belum diisi`, `${comboName(vals)}: selling price is empty`))
    }
    const rows = chosen.map((vals) => {
      const r = fRows[comboKey(vals)]
      return { code: r.code.trim().toUpperCase(), option_values: vals, cost_price: isOwner ? r.cost : 0, default_sell_price: r.sell, initial_stock: r.stock }
    })
    if (productForm.mode === 'new') {
      const created = await api.createProduct({
        name: fName.trim(),
        category: fCat,
        brand: fBrand.trim(),
        unit: fUnit,
        code: rows[0].code,
        variant_name: '',
        cost_price: 0,
        default_sell_price: 0,
        initial_stock: 0,
        options: formOpts,
        variants: rows,
      })
      onProductCreated?.(created)
      onToast(tr(`${fName.trim()} ditambahkan dengan ${rows.length} varian`, `${fName.trim()} added with ${rows.length} variants`))
      onOpenDetail(created.id)
    } else {
      const created = await api.createVariants(productForm.parent.id, rows)
      created.forEach((v) => onVariantSaved?.(v))
      setHighlightCode(created[0]?.code ?? null)
      onToast(tr(`${created.length} varian ditambahkan`, `${created.length} variants added`))
    }
    setProductForm(null)
    void onRefresh()
  }

  const saveOptions = () =>
    run(async () => {
      if (!optsTarget) return
      const partial = oDraft.find((o) => Boolean(o.name.trim()) !== o.values.some((v) => v.text.trim()))
      if (partial)
        throw new Error(
          partial.name.trim()
            ? tr(`Variasi ${partial.name.trim()} belum punya nilai`, `${partial.name.trim()} has no values yet`)
            : tr('Ada variasi yang belum diberi nama', 'A variation has no name yet'),
        )
      if (oUsed.length === 0) throw new Error(tr('Tambahkan minimal satu variasi, misalnya Warna atau Ukuran', 'Add at least one variation, e.g. Colour or Size'))
      if (optsMapping.problem) throw new Error(optsMapping.problem)
      // Atur pilihan only reshapes choices; new variants are added in the inline table.
      const chosen: string[][] = []
      const codeErr = codeErrorIn(oRows)
      for (const vals of chosen) {
        const err = codeErr(oRows[comboKey(vals)].code, comboKey(vals))
        if (err) throw new Error(`${comboName(vals)}: ${err}`)
        if (!(oRows[comboKey(vals)].sell > 0)) throw new Error(tr(`${comboName(vals)}: harga jual belum diisi`, `${comboName(vals)}: selling price is empty`))
      }
      const assign: Record<number, string[]> = {}
      if (oUsed.length > 0) for (const r of optsMapping.rows) assign[r.v.id] = r.vals
      await api.setProductOptions(optsTarget.id, {
        options: oUsed.map((o) => ({
          name: o.name.trim(),
          values: o.values.map((v) => v.text.trim()).filter(Boolean),
          from: o.from,
          renames: Object.fromEntries(o.values.filter((v) => v.orig !== null && v.orig !== v.text.trim()).map((v) => [v.orig as string, v.text.trim()])),
        })),
        assign,
      })
      let added = 0
      if (chosen.length) {
        const created = await api.createVariants(
          optsTarget.id,
          chosen.map((vals) => {
            const r = oRows[comboKey(vals)]
            return { code: r.code.trim().toUpperCase(), option_values: vals, cost_price: isOwner ? r.cost : 0, default_sell_price: r.sell, initial_stock: r.stock }
          }),
        )
        created.forEach((v) => onVariantSaved?.(v))
        setHighlightCode(created[0]?.code ?? null)
        added = created.length
      }
      onToast(
        !oUsed.length
          ? tr('Opsi variasi dihapus', 'Variation options removed')
          : added
            ? tr(`Variasi disimpan, ${added} varian baru ditambahkan`, `Variations saved, ${added} new variants added`)
            : tr('Variasi disimpan', 'Variations saved'),
      )
      setOptsTarget(null)
      await onRefresh()
    })

  const saveProductForm = () =>
    run(async () => {
      if (!productForm) return
      if (useCombos) return saveCombos()
      const code = fCode.trim().toUpperCase()
      if (productForm.mode === 'new') {
        if (!fName.trim() || !fCat || !code) throw new Error(tr('Lengkapi kolom bertanda *', 'Fill in the fields marked *'))
      } else if (!fVName.trim() || !code || (parentNeedsRename && !fExistingVName.trim())) {
        throw new Error(tr('Lengkapi kolom bertanda *', 'Fill in the fields marked *'))
      }
      if (allCodes.has(code)) throw new Error(tr(`Kode ${code} sudah dipakai`, `Code ${code} is already used`))

      if (productForm.mode === 'new') {
        const created = await api.createProduct({
          name: fName.trim(),
          category: fCat,
          brand: fBrand.trim(),
          unit: fUnit,
          code,
          variant_name: fVName.trim() || 'Standard',
          cost_price: isOwner ? fCost : 0,
          default_sell_price: fSell,
          initial_stock: fInit,
        })
        onProductCreated?.(created)
        onToast(tr(`Barang ${fName.trim()} ditambahkan`, `${fName.trim()} added`))
        onOpenDetail(created.id)
      } else {
        const parent = productForm.parent
        if (parentNeedsRename) {
          const old = parent.variants[0]
          const renamed = await api.updateVariant(old.id, {
            product_name: '',
            category: '',
            brand: parent.brand,
            unit: parent.unit,
            variant_name: fExistingVName.trim(),
            cost_price: old.cost_price,
            default_sell_price: old.default_sell_price,
          })
          onVariantSaved?.(renamed)
        }
        const createdV = await api.createVariant({
          product_id: parent.id,
          code,
          variant_name: fVName.trim(),
          cost_price: isOwner ? fCost : 0,
          default_sell_price: fSell,
          initial_stock: fInit,
        })
        onVariantSaved?.(createdV)
        setHighlightCode(createdV.code)
        onToast(tr(`Varian ${code} ditambahkan`, `Variant ${code} added`))
      }
      setProductForm(null)
      void onRefresh()
    })

  /**
   * Edit Barang saves the item fields (sent through its first variant, which is how
   * the API updates a product) and then every variant whose name or price changed.
   */
  const saveEditProduct = () =>
    run(async () => {
      if (!editProduct) return
      if (!fName.trim()) throw new Error(tr('Nama barang wajib diisi', 'Item name is required'))
      const withOpts = hasOptions(editProduct)
      const multi = editProduct.variants.length > 1
      if (!withOpts && multi && editProduct.variants.some((v) => !editRows[v.id]?.name.trim())) {
        throw new Error(tr('Nama varian wajib diisi', 'Every variant needs a name'))
      }
      const rowName = (v: ProductVariant) => (withOpts ? v.variant_name : editRows[v.id]?.name.trim() || 'Standard')
      const payload = (v: ProductVariant) => ({
        cost_price: editRows[v.id]?.cost ?? v.cost_price,
        default_sell_price: editRows[v.id]?.sell ?? v.default_sell_price,
        variant_name: rowName(v),
      })
      const [first, ...rest] = editProduct.variants
      onVariantSaved?.(await api.updateVariant(first.id, { product_name: fName.trim(), category: fCat, brand: fBrand.trim(), unit: fUnit, ...payload(first) }))
      for (const v of rest) {
        const next = payload(v)
        if (next.cost_price === v.cost_price && next.default_sell_price === v.default_sell_price && next.variant_name === v.variant_name) continue
        onVariantSaved?.(await api.updateVariant(v.id, { product_name: '', category: '', brand: fBrand.trim(), unit: fUnit, ...next }))
      }
      onToast(tr('Barang diperbarui', 'Item updated'))
      setEditProduct(null)
      void onRefresh()
    })

  /** Empty product_name tells the API to leave the parent product untouched. */
  const saveEditVariant = () =>
    run(async () => {
      if (!editVariant) return
      const withOpts = hasOptions(editVariant.p)
      if (withOpts && fEditVals.some((x) => !x)) throw new Error(tr('Pilih nilai untuk semua opsi', 'Pick a value for every option'))
      if (!withOpts && editVariant.p.variants.length > 1 && !fVName.trim()) throw new Error(tr('Nama varian wajib diisi', 'Variant name is required'))
      const updated = await api.updateVariant(editVariant.v.id, {
        product_name: '',
        category: '',
        brand: editVariant.p.brand,
        unit: editVariant.p.unit,
        ...(withOpts ? { option_values: fEditVals } : {}),
        variant_name: fVName.trim() || 'Standard',
        cost_price: fCost,
        default_sell_price: fSell,
      })
      onVariantSaved?.(updated)
      onToast(tr(`${editVariant.v.code} diperbarui`, `${editVariant.v.code} updated`))
      setEditVariant(null)
      void onRefresh()
    })

  const confirmArchive = async () => {
    if (!archiveTarget) return
    setSaving(true)
    try {
      await api.deleteVariant(archiveTarget.v.id)
      onVariantDeleted?.(archiveTarget.v.id)
      refreshArchiveCount()
      onToast(tr(`${archiveTarget.v.code} diarsipkan`, `${archiveTarget.v.code} archived`))
      if (archiveTarget.p.variants.length <= 1) closeDetail()
      if (cardVariant?.id === archiveTarget.v.id) setCardVariant(null)
      setArchiveTarget(null)
      void onRefresh()
    } catch (err) {
      onToast(err instanceof Error ? err.message : tr('Gagal mengarsipkan', 'Failed to archive'))
      setArchiveTarget(null)
    } finally {
      setSaving(false)
    }
  }

  const restore = async (v: ProductVariant) => {
    try {
      const restored = await api.restoreVariant(v.id)
      setArchivedRows((prev) => prev.filter((x) => x.id !== v.id))
      onVariantSaved?.(restored)
      onToast(tr(`${v.code} dipulihkan`, `${v.code} restored`))
      void onRefresh()
    } catch (err) {
      onToast(err instanceof Error ? err.message : tr('Gagal memulihkan', 'Failed to restore'))
    }
  }

  // ---- renderers ----
  const statusLabel: Record<Status, string> = {
    out: tr('Habis', 'Out'),
    low: tr('Menipis', 'Low'),
    ok: tr('Aman', 'OK'),
  }
  const chip = (s: Status, text?: string) => <span className={chipCls(statusTone[s])}>{text ?? statusLabel[s]}</span>
  const summaryChip = (sm: Summary) => {
    if (sm.product.variants.length === 1) return chip(sm.worst)
    if (sm.outCount) return chip('out', tr(`${sm.outCount} varian habis`, `${sm.outCount} out`))
    if (sm.lowCount) return chip('low', tr(`${sm.lowCount} varian menipis`, `${sm.lowCount} low`))
    return chip('ok')
  }
  const priceRange = (sm: Summary) => (sm.minSell === sm.maxSell ? rp(sm.minSell) : `${rp(sm.minSell)} – ${rp(sm.maxSell)}`)
  const variantLabel = (v: ProductVariant) => (isStandard(v.variant_name) ? null : v.variant_name)

  const variantMenuItems = (v: ProductVariant, p: Product) => [
        {
          label: tr('Kartu stok', 'Stock card'),
          icon: <ClipboardList size={15} />,
          onSelect: () => void openCard(v),
        },
        {
          label: tr('Arsipkan', 'Archive'),
          icon: <Archive size={15} />,
          danger: true,
          hidden: !isOwner,
          onSelect: () => setArchiveTarget({ v, p }),
        },
  ]
  const variantMenu = (v: ProductVariant, p: Product) => (
    <ActionMenu label={tr(`Aksi untuk ${v.code}`, `Actions for ${v.code}`)} items={variantMenuItems(v, p)} />
  )

  const variantActions = (v: ProductVariant, p: Product) => (
    <>
      <IconButton label={tr('Edit varian & harga', 'Edit variant & price')} onClick={() => openEditVariant(v, p)}>
        <Pencil size={15} />
      </IconButton>
      {variantMenu(v, p)}
    </>
  )

  const productActions = (p: Product, single: ProductVariant | null) => (
    <>
      <IconButton label={tr('Edit data barang', 'Edit item')} onClick={() => openEditProduct(p)}>
        <Pencil size={15} />
      </IconButton>
      <ActionMenu
        label={tr(`Aksi untuk ${p.name}`, `Actions for ${p.name}`)}
        items={[
          { label: tr('Lihat detail & varian', 'View details & variants'), icon: <Eye size={15} />, onSelect: () => openDetail(p) },
          {
            label: tr('Arsipkan', 'Archive'),
            icon: <Archive size={15} />,
            danger: true,
            hidden: !single || !isOwner,
            onSelect: () => single && setArchiveTarget({ v: single, p }),
          },
        ]}
      />
    </>
  )

  const empty =
    products.length === 0 ? (
      <EmptyState
        icon={Sofa}
        title={tr('Belum ada barang', 'No items yet')}
        description={tr('Tambahkan barang pertama, mis. sofa atau springbed, lalu stoknya terisi dari Pembelian.', 'Add your first item; stock then comes in through Purchases.')}
        action={
          <button type="button" onClick={openNewProduct} className={btnPrimary}>
            <Plus size={15} />
            {t.items_add}
          </button>
        }
      />
    ) : (
      <EmptyState
        icon={SearchX}
        title={tr('Tidak ada barang yang cocok', 'No matching items')}
        description={tr('Coba kata kunci lain atau hapus filter.', 'Try another keyword or clear the filters.')}
        action={
          filtersActive && (
            <button type="button" onClick={clearFilters} className={btnSecondary}>
              {tr('Hapus filter', 'Clear filters')}
            </button>
          )
        }
      />
    )

  const historyTypeLabel = (m: StockMovement) => {
    if (m.type === 'initial')
      return {
        text: tr('Awal', 'Opening'),
        cls: 'bg-[#F3F5F7] text-[#414D5A]',
      }
    if (m.type === 'return')
      return {
        text: tr('Batal nota', 'Voided'),
        cls: 'bg-[#E3EFF8] text-[#1769AA]',
      }
    if (m.reference === 'OPNAME') return { text: 'Opname', cls: 'bg-[#F5F3FF] text-[#7C3AED]' }
    if (m.type === 'in') return { text: tr('Masuk', 'In'), cls: 'bg-[#ECFDF3] text-[#15803D]' }
    if (m.notes.startsWith('Penjualan'))
      return {
        text: tr('Terjual', 'Sold'),
        cls: 'bg-[#FEF2F2] text-[#B91C1C]',
      }
    return { text: tr('Keluar', 'Out'), cls: 'bg-[#FFFBEB] text-[#B45309]' }
  }

  const segBtn = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
      active ? 'bg-white text-[#16202A] shadow-[0_1px_2px_rgba(22,32,42,0.1)]' : 'text-[#556270] hover:text-[#16202A]'
    }`

  const parentLabel = productForm?.mode === 'variant' ? productForm.parent : null
  const errBox = formErr && <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">{formErr}</div>
  const saveFooter = (onCancel: () => void, onSave: () => void) => (
    <>
      <button type="button" onClick={onCancel} className={btnSecondary}>
        {tr('Batal', 'Cancel')}
      </button>
      <button type="button" disabled={saving} onClick={onSave} className={btnPrimary}>
        {saving ? tr('Menyimpan...', 'Saving...') : tr('Simpan', 'Save')}
      </button>
    </>
  )
  const sectionTitle = (text: string) => <h3 className="m-0 pt-1 text-[13px] font-semibold text-[#16202A]">{text}</h3>

  /** Item fields shared by Tambah Barang and Edit Barang, so both forms read the same. */
  const productFields = (isNew: boolean) => (
    <>
      <Field label={tr('Nama barang', 'Item name')} required>
        {(id) => (
          <input
            id={id}
            value={fName}
            onChange={(e) => {
              setFName(e.target.value)
              if (isNew) updateSuggestion({ name: e.target.value })
            }}
            placeholder={tr('Contoh: Kursi Kayu Jati', 'e.g. Teak Wood Chair')}
            className={inputCls}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Field label={tr('Kategori', 'Category')} required className="col-span-2 sm:col-span-1">
          {(id) => (
            <Select
              id={id}
              value={fCat}
              onChange={(v) => {
                setFCat(v)
                if (isNew) updateSuggestion({ cat: v })
              }}
              placeholder={categories.length === 0 ? tr('Buat kategori dulu', 'Create a category first') : tr('Pilih kategori', 'Choose a category')}
              options={categories.map((c) => ({ value: c.name, label: c.name }))}
            />
          )}
        </Field>
        <Field label={tr('Merek', 'Brand')}>
          {(id) => <input id={id} value={fBrand} onChange={(e) => setFBrand(e.target.value)} placeholder={tr('Opsional', 'Optional')} className={inputCls} />}
        </Field>
        <Field label={tr('Satuan', 'Unit')} required>
          {(id) => <Select id={id} value={fUnit} onChange={setFUnit} options={UNITS.map((u) => ({ value: u, label: u }))} />}
        </Field>
      </div>
    </>
  )
  const lockedInput = (id: string, value: string, mono = false) => (
    <input id={id} value={value} disabled className={`${inputCls} bg-[#F3F5F7] text-[#556270] cursor-not-allowed ${mono ? 'font-mono uppercase' : ''}`} />
  )

  const submitOn = (fn: () => void) => (e: React.FormEvent) => {
    e.preventDefault()
    fn()
  }

  const detailVariants = detail
    ? detail.variants
        .filter((v) => {
          const q = vSearch.trim().toLowerCase()
          if (q && !v.code.toLowerCase().includes(q) && !v.variant_name.toLowerCase().includes(q)) return false
          if (vFilter !== 'all' && statusOf(v.current_stock) !== vFilter) return false
          if (vOptFilter.some((f, i) => f && (valuesOf(v)[i] ?? '').toLowerCase() !== f.toLowerCase())) return false
          return true
        })
        // Natural order so 160×200 sits before 200×200 regardless of when each was added.
        .sort((a, b) => {
          if (hasOptions(detail)) {
            const oa = optionOrder(detail.options ?? [], a)
            const ob = optionOrder(detail.options ?? [], b)
            for (let i = 0; i < oa.length; i++) if (oa[i] !== ob[i]) return oa[i] - ob[i]
          }
          return a.variant_name.localeCompare(b.variant_name, 'id', { numeric: true, sensitivity: 'base' })
        })
    : []
  const detailCounts = detail
    ? {
        low: detail.variants.filter((v) => statusOf(v.current_stock) === 'low').length,
        out: detail.variants.filter((v) => statusOf(v.current_stock) === 'out').length,
      }
    : { low: 0, out: 0 }
  const cardLive = cardVariant && detail ? (detail.variants.find((v) => v.id === cardVariant.id) ?? cardVariant) : cardVariant

  // Detail totals
  const detailTotals = detail
    ? {
        units: detail.variants.reduce((s, v) => s + v.current_stock, 0),
        value: detail.variants.reduce((s, v) => s + Math.max(0, v.current_stock) * v.cost_price, 0),
      }
    : null

  return (
    <div>
      {!detail && detailId === null && (
        <>
          {/* Header */}
          {products.length > 0 && <MobileFab icon={Plus} label={t.items_add} onClick={openNewProduct} />}
          <div className={pageHeaderCls}>
            <div>
              <h1 className={pageTitleCls}>{t.title_items}</h1>
              <p className={pageSubtitleCls}>{t.items_subtitle}</p>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              <a
                href="/api/export/items.xlsx"
                onClick={() => onToast(tr('File Excel sedang diunduh...', 'Downloading Excel file...'))}
                aria-label={t.items_export}
                title={t.items_export}
                className={`${btnSecondary} no-underline max-sm:flex-1 max-sm:justify-center`}
              >
                <FileSpreadsheet size={15} className="text-[#16A34A]" />
                {t.items_export}
              </a>
              <button
                type="button"
                onClick={() => {
                  setNewCatName('')
                  setFormErr('')
                  setEditingCatId(null)
                  setCatModalOpen(true)
                }}
                aria-label={t.items_manage_cat}
                title={t.items_manage_cat}
                className={`${btnSecondary} max-sm:flex-1 max-sm:justify-center`}
              >
                <Tags size={15} />
                {t.items_manage_cat}
              </button>
              <button type="button" onClick={openNewProduct} className={`${btnPrimary} max-md:hidden`}>
                <Plus size={16} />
                {t.items_add}
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#E3E8EE] rounded-2xl shadow-[0_1px_2px_rgba(22,32,42,0.04)] overflow-hidden">
            {/* Which list: active items or the archive. Filters below apply to the active list only. */}
            {isOwner && (
              <Tabs
                label={tr('Daftar barang', 'Item list')}
                value={viewMode}
                onChange={(k) => (k === 'active' ? setViewMode('active') : void openArchiveView())}
                items={[
                  { key: 'active', label: tr('Aktif', 'Active'), count: products.length },
                  { key: 'archive', label: tr('Arsip', 'Archive'), count: archiveLoaded ? archivedRows.length : null },
                ]}
              />
            )}

            {/* Toolbar */}
            <div className="p-4 border-b border-[#E3E8EE] flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {viewMode === 'active' ? (
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                  <div className="relative sm:w-64">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#556270]" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t.items_search_ph}
                      aria-label={t.items_search_ph}
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  <Select
                    value={catFilter}
                    onChange={setCatFilter}
                    ariaLabel={tr('Kategori', 'Category')}
                    className="w-full sm:w-[180px]"
                    options={[{ value: 'all', label: t.items_all_cat }, ...categories.map((c) => ({ value: c.name, label: c.name }))]}
                  />
                  <Segmented
                    label={tr('Status stok', 'Stock status')}
                    value={stockFilter}
                    onChange={setStockFilter}
                    items={[
                      { key: 'all', label: tr('Semua', 'All') },
                      { key: 'low', label: tr('Menipis', 'Low'), count: counts.low, tone: 'warn', hideZero: true },
                      { key: 'out', label: tr('Habis', 'Out'), count: counts.out, tone: 'danger', hideZero: true },
                    ]}
                  />
                  {filtersActive && (
                    <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 h-8 px-2 text-[12.5px] font-medium text-[#1769AA] cursor-pointer w-fit">
                      <X size={14} />
                      {tr('Hapus filter', 'Clear filters')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-[13px] text-[#414D5A]">
                  {tr('Barang yang diarsipkan tidak muncul di penjualan. Pulihkan untuk menjual lagi.', 'Archived items are hidden from sales. Restore to sell again.')}
                </div>
              )}

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-[12.5px] text-[#556270] tabular">{viewMode === 'active' && tr(`${summaries.length} barang`, `${summaries.length} items`)}</span>
              </div>
            </div>

            {viewMode === 'archive' && isOwner ? (
              archiveLoading ? (
                <div className="p-8 text-center text-[13px] text-[#556270]">{tr('Memuat arsip...', 'Loading archive...')}</div>
              ) : archivedRows.length === 0 ? (
                <EmptyState
                  icon={Archive}
                  title={tr('Arsip kosong', 'Archive is empty')}
                  description={tr(
                    'Barang yang sudah tidak dijual bisa diarsipkan supaya daftar tetap rapi. Riwayatnya tetap aman.',
                    'Archive items you no longer sell to keep the list tidy. History stays.',
                  )}
                />
              ) : (
                <ul className="list-none m-0 p-0 divide-y divide-[#E3E8EE]">
                  {archivedRows.map((v) => (
                    <li key={v.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[#16202A] truncate">
                          {v.product_name}
                          {!isStandard(v.variant_name) && <span className="font-normal text-[#556270]"> · {v.variant_name}</span>}
                        </div>
                        <div className="text-[12px] text-[#556270] tabular">
                          <span className="font-mono">{v.code}</span> · {v.category} · {tr('Stok', 'Stock')} {v.current_stock} · {rp(v.default_sell_price)}
                        </div>
                      </div>
                      <button type="button" onClick={() => void restore(v)} className={`${btnSecondary} h-9 text-[#15803D] shrink-0`}>
                        <ArchiveRestore size={15} />
                        {tr('Pulihkan', 'Restore')}
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : summaries.length === 0 ? (
              empty
            ) : (
              <>
                {/* Desktop: one row per product */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className={tableCls}>
                    <thead>
                      <tr className={theadRowCls}>
                        <th className="py-2.5 pl-5 pr-3">{tr('Barang', 'Item')}</th>
                        <th className="py-2.5 px-3">{tr('Kode / Varian', 'Code / Variants')}</th>
                        <th className="py-2.5 px-3 text-right">{tr('Harga jual', 'Price')}</th>
                        <th className="py-2.5 px-3 text-right">{tr('Stok', 'Stock')}</th>
                        <th className="py-2.5 px-3">{tr('Status', 'Status')}</th>
                        <ActionTh label={tr('Aksi', 'Actions')} />
                      </tr>
                    </thead>
                    <tbody>
                      {summaries.map((sm) => {
                        const p = sm.product
                        const single = p.variants.length === 1 ? p.variants[0] : null
                        return (
                          <tr key={p.id} onClick={() => openDetail(p, sm.matchedCode)} className={rowLinkCls}>
                            <td className="py-3 pl-5 pr-3">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openDetail(p, sm.matchedCode)
                                }}
                                className="text-left font-semibold text-[#16202A] hover:text-[#1769AA] cursor-pointer focus-visible:underline focus:outline-none"
                              >
                                {p.name}
                                {single && variantLabel(single) && <span className="font-normal text-[#556270]"> · {variantLabel(single)}</span>}
                              </button>
                              <div className="text-[12px] text-[#556270]">
                                {p.category}
                                {p.brand ? ` · ${p.brand}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {single ? (
                                <span className="font-mono text-[12.5px] text-[#414D5A]">{single.code}</span>
                              ) : (
                                <span className="text-[#414D5A]">
                                  {tr(`${p.variants.length} varian`, `${p.variants.length} variants`)}
                                  {hasOptions(p) && <span className="block text-[11.5px] text-[#8A96A3]">{(p.options ?? []).map((o) => o.name).join(' × ')}</span>}
                                  {sm.matchedCode && <span className="ml-1.5 font-mono text-[11.5px] px-1.5 py-0.5 rounded bg-[#E3EFF8] text-[#125A93]">{sm.matchedCode}</span>}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right tabular whitespace-nowrap font-medium text-[#16202A]">{priceRange(sm)}</td>
                            <td className="py-3 px-3 text-right tabular whitespace-nowrap">
                              <span className="font-semibold text-[#16202A]">{sm.total}</span> <span className="text-[12px] text-[#556270]">{p.unit}</span>
                            </td>
                            <td className="py-3 px-3">{summaryChip(sm)}</td>
                            <RowActions>{productActions(p, single)}</RowActions>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Phone & tablet: one card per product */}
                <ul className="lg:hidden list-none m-0 p-0 divide-y divide-[#EEF1F4] md:divide-y-0 md:grid md:grid-cols-2 md:gap-3 md:p-4">
                  {summaries.map((sm) => {
                    const p = sm.product
                    const single = p.variants.length === 1 ? p.variants[0] : null
                    return (
                      <li key={p.id} className="md:border md:border-[#E3E8EE] md:rounded-xl">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => openDetail(p, sm.matchedCode)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              openDetail(p, sm.matchedCode)
                            }
                          }}
                          className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-[#F8FAFC] md:rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                        >
                          <div className="flex-1 min-w-0 flex flex-col gap-2">
                            <div className="min-w-0">
                              <div className="text-[14.5px] font-semibold text-[#16202A]">
                                {p.name}
                                {single && variantLabel(single) && <span className="font-normal text-[#556270]"> · {variantLabel(single)}</span>}
                              </div>
                              <div className="text-[12px] text-[#556270]">
                                {p.category}
                                {p.brand ? ` · ${p.brand}` : ''} ·{' '}
                                {single ? <span className="font-mono">{single.code}</span> : tr(`${p.variants.length} varian`, `${p.variants.length} variants`)}
                              </div>
                            </div>
                            <div className="text-[12.5px] tabular">
                              <div className="font-semibold text-[#16202A]">{priceRange(sm)}</div>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-[#556270]">
                                  {tr('Stok', 'Stock')} <span className="font-semibold text-[#16202A]">{sm.total}</span> {p.unit}
                                </span>
                                {summaryChip(sm)}
                              </div>
                            </div>
                          </div>
                          <ChevronRight size={18} className="text-[#A4AFBB] shrink-0" aria-hidden="true" />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </div>
        </>
      )}

      {/* ===== Item detail page ===== */}
      {detail && detailTotals && (
        <div>
          <BackLink onClick={closeDetail}>{tr('Daftar barang', 'All items')}</BackLink>
          <div className={detailHeaderCls}>
            <div className="min-w-0">
              <h1 className={pageTitleCls}>{detail.name}</h1>
              <p className={pageSubtitleCls}>
                {detail.category}
                {detail.brand ? ` · ${detail.brand}` : ''} · {tr('satuan', 'unit')} {detail.unit}
              </p>
            </div>
            {/* One way to add variants for every item: values in, rows out. */}
            <PageActions
              menuLabel={tr(`Aksi untuk ${detail.name}`, `Actions for ${detail.name}`)}
              primary={{ label: tr('Tambah varian', 'Add variant'), icon: Plus, onClick: () => setAddingFor(detail.id) }}
              secondary={[{ label: tr('Edit data barang', 'Edit item'), icon: <Pencil size={15} />, onSelect: () => openEditProduct(detail) }]}
            />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            {[
              {
                label: tr('Total stok', 'Total stock'),
                value: `${detailTotals.units} ${detail.unit}`,
                note: null as React.ReactNode,
              },
              {
                label: tr('Varian', 'Variants'),
                value: String(detail.variants.length),
                note:
                  detailCounts.out || detailCounts.low ? (
                    <span className="text-[#B45309]">
                      {[
                        detailCounts.out ? tr(`${detailCounts.out} habis`, `${detailCounts.out} out`) : '',
                        detailCounts.low ? tr(`${detailCounts.low} menipis`, `${detailCounts.low} low`) : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  ) : (
                    <span className="text-[#15803D]">{tr('Semua aman', 'All in stock')}</span>
                  ),
              },
              {
                label: tr('Harga jual', 'Selling price'),
                value: (() => {
                  const ps = detail.variants.map((v) => v.default_sell_price)
                  const lo = Math.min(...ps)
                  const hi = Math.max(...ps)
                  return lo === hi ? rp(lo) : `${rp(lo)} – ${rp(hi)}`
                })(),
                note: null,
              },
              ...(isOwner
                ? [
                    {
                      label: tr('Nilai stok (modal)', 'Stock value (cost)'),
                      value: rp(detailTotals.value),
                      note: null,
                    },
                  ]
                : []),
            ].map((k) => (
              <div key={k.label} className="rounded-2xl bg-white border border-[#E3E8EE] px-4 py-3 min-w-0 shadow-[0_1px_2px_rgba(22,32,42,0.04)]">
                <div className="text-[12px] text-[#556270] truncate">{k.label}</div>
                <div className="mt-0.5 text-[16px] md:text-[18px] font-bold text-[#16202A] tabular leading-snug break-words">{k.value}</div>
                {k.note && <div className="mt-0.5 text-[12px] font-medium">{k.note}</div>}
              </div>
            ))}
          </div>

          <section className="bg-white border border-[#E3E8EE] rounded-2xl shadow-[0_1px_2px_rgba(22,32,42,0.04)] overflow-hidden">
            <div className="p-4 border-b border-[#E3E8EE] flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <h2 className="m-0 text-[15px] font-semibold text-[#16202A]">
                {tr('Varian & stok', 'Variants & stock')} <span className="font-normal text-[#556270] tabular">({detail.variants.length})</span>
              </h2>
              {detail.variants.length > 1 && (
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                  {(detail.options ?? []).map((o, i) => (
                    <Select
                      key={o.name}
                      value={vOptFilter[i] ?? ''}
                      onChange={(v) =>
                        setVOptFilter((prev) => {
                          const next = [...prev]
                          next[i] = v
                          return next
                        })
                      }
                      ariaLabel={tr(`Filter ${o.name}`, `Filter ${o.name}`)}
                      className="w-full sm:w-[170px]"
                      options={[{ value: '', label: tr(`Semua ${o.name.toLowerCase()}`, `All ${o.name.toLowerCase()}`) }, ...o.values.map((v) => ({ value: v, label: v }))]}
                    />
                  ))}
                  {detail.variants.length > 4 && (
                    <div className="relative sm:w-56">
                      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#556270]" />
                      <input
                        type="search"
                        value={vSearch}
                        onChange={(e) => setVSearch(e.target.value)}
                        placeholder={tr('Cari varian atau kode...', 'Search variant or code...')}
                        aria-label={tr('Cari varian', 'Search variants')}
                        className={`${inputCls} pl-9`}
                      />
                    </div>
                  )}
                  <Segmented
                    label={tr('Status stok', 'Stock status')}
                    value={vFilter}
                    onChange={setVFilter}
                    items={[
                      { key: 'all', label: tr('Semua', 'All') },
                      { key: 'low', label: tr('Menipis', 'Low'), count: detailCounts.low, tone: 'warn', hideZero: true },
                      { key: 'out', label: tr('Habis', 'Out'), count: detailCounts.out, tone: 'danger', hideZero: true },
                    ]}
                  />
                </div>
              )}
            </div>

            {detailVariants.length === 0 ? (
              <div className="px-6 py-10 text-center text-[13px] text-[#556270]">
                {tr('Tidak ada varian yang cocok.', 'No matching variants.')}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setVSearch('')
                    setVFilter('all')
                    setVOptFilter([])
                  }}
                  className="font-medium text-[#1769AA] cursor-pointer"
                >
                  {tr('Hapus filter', 'Clear filters')}
                </button>
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className={tableCls}>
                    <thead>
                      <tr className={theadRowCls}>
                        {hasOptions(detail) ? (
                          (detail.options ?? []).map((o, i) => (
                            <th key={o.name} className={`py-2.5 ${i === 0 ? 'pl-5' : 'pl-3'} pr-3`}>
                              {o.name}
                            </th>
                          ))
                        ) : (
                          <th className="py-2.5 pl-5 pr-3">{tr('Varian', 'Variant')}</th>
                        )}
                        <th className="py-2.5 px-3">{tr('Kode', 'Code')}</th>
                        {isOwner && <th className="py-2.5 px-3 text-right">{tr('Modal', 'Cost')}</th>}
                        <th className="py-2.5 px-3 text-right">{tr('Harga jual', 'Price')}</th>
                        <th className="py-2.5 px-3 text-right">{tr('Stok', 'Stock')}</th>
                        <th className="py-2.5 px-3">{tr('Status', 'Status')}</th>
                        <ActionTh label={tr('Aksi', 'Actions')} />
                      </tr>
                    </thead>
                    <tbody>
                      {detailVariants.map((v) => {
                        const hl = highlightCode === v.code.toUpperCase()
                        return (
                          <tr key={v.id} className={`${rowCls} ${hl ? 'bg-[#F3F8FC]' : 'hover:bg-[#F8FAFC]'}`}>
                            {hasOptions(detail) ? (
                              (detail.options ?? []).map((o, i) => (
                                <td key={o.name} className={`py-3 ${i === 0 ? 'pl-5 font-semibold text-[#16202A]' : 'pl-3 text-[#16202A]'} pr-3 whitespace-nowrap`}>
                                  {valuesOf(v)[i] || <span className="text-[#B45309] font-normal">{tr('belum diisi', 'not set')}</span>}
                                  {i === 0 && hl && (
                                    <span className="ml-2 px-1.5 py-0.5 rounded-md bg-[#E3EFF8] text-[#125A93] text-[10.5px] font-semibold align-middle">
                                      {tr('Dicari', 'Match')}
                                    </span>
                                  )}
                                </td>
                              ))
                            ) : (
                              <td className="py-3 pl-5 pr-3 font-semibold text-[#16202A]">
                                {variantLabel(v) ?? tr('Standar', 'Standard')}
                                {hl && (
                                  <span className="ml-2 px-1.5 py-0.5 rounded-md bg-[#E3EFF8] text-[#125A93] text-[10.5px] font-semibold align-middle">
                                    {tr('Dicari', 'Match')}
                                  </span>
                                )}
                              </td>
                            )}
                            <td className="py-3 px-3 font-mono text-[12.5px] text-[#414D5A] whitespace-nowrap">{v.code}</td>
                            {isOwner && <td className="py-3 px-3 text-right tabular text-[#414D5A] whitespace-nowrap">{rp(v.cost_price)}</td>}
                            <td className="py-3 px-3 text-right tabular font-medium text-[#16202A] whitespace-nowrap">{rp(v.default_sell_price)}</td>
                            <td className="py-3 px-3 text-right tabular whitespace-nowrap">
                              <span className="font-semibold text-[#16202A]">{v.current_stock}</span> <span className="text-[12px] text-[#556270]">{detail.unit}</span>
                            </td>
                            <td className="py-3 px-3">{chip(statusOf(v.current_stock))}</td>
                            <RowActions>{variantActions(v, detail)}</RowActions>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Phone & tablet list */}
                <ul className="lg:hidden list-none m-0 p-0 divide-y divide-[#EEF1F4]">
                  {detailVariants.map((v) => {
                    const hl = highlightCode === v.code.toUpperCase()
                    return (
                      <li key={v.id} className={hl ? 'bg-[#F3F8FC]' : ''}>
                        <button type="button" onClick={() => setSheetVariant(v)} className={mobileRowCls}>
                        <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[14px] font-semibold text-[#16202A]">{variantLabel(v) ?? tr('Standar', 'Standard')}</span>
                              {hl && <span className="px-1.5 py-0.5 rounded-md bg-[#E3EFF8] text-[#125A93] text-[10.5px] font-semibold">{tr('Dicari', 'Match')}</span>}
                            </div>
                            <div className="text-[11.5px] font-mono text-[#556270]">{v.code}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[13px] tabular">
                              <span className="font-semibold text-[#16202A]">{v.current_stock}</span> <span className="text-[#556270]">{detail.unit}</span>
                            </span>
                            {chip(statusOf(v.current_stock))}
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-end justify-between gap-2">
                          <div className="text-[12px] text-[#556270] tabular leading-relaxed">
                            <div>
                              {tr('Jual', 'Price')} <span className="font-semibold text-[#16202A]">{rp(v.default_sell_price)}</span>
                            </div>
                            {isOwner && (
                              <div>
                                {tr('Modal', 'Cost')} {rp(v.cost_price)}
                              </div>
                            )}
                          </div>
                        </div>
                        </div>
                        <ChevronRight size={18} className="text-[#A4AFBB] shrink-0" aria-hidden="true" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </section>
          <ActionSheet
            open={Boolean(sheetVariant)}
            title={sheetVariant ? (variantLabel(sheetVariant) ?? tr('Standar', 'Standard')) : ''}
            subtitle={sheetVariant?.code}
            items={
              sheetVariant
                ? [
                    { label: tr('Edit varian & harga', 'Edit variant & price'), icon: <Pencil size={15} />, onSelect: () => openEditVariant(sheetVariant, detail) },
                    ...variantMenuItems(sheetVariant, detail),
                  ]
                : []
            }
            onClose={() => setSheetVariant(null)}
          />
          <AddVariantModal
            open={addingFor === detail.id}
            product={detail}
            allCodes={allCodes}
            isOwner={isOwner}
            lang={lang}
            onClose={() => setAddingFor(null)}
            onOpenOptions={() => {
              setAddingFor(null)
              openOptions(detail)
            }}
            onSaved={(v, renamed) => {
              onVariantSaved?.(v)
              if (renamed) onVariantSaved?.(renamed)
              setHighlightCode(v.code)
              onToast(tr(`${v.code} ditambahkan`, `${v.code} added`))
              void onRefresh()
            }}
          />
        </div>
      )}

      {detailId !== null && !detail && (
        <div className="py-16 text-center">
          <p className="m-0 text-[14px] font-medium text-[#16202A]">
            {products.length === 0 ? tr('Memuat barang...', 'Loading item...') : tr('Barang tidak ditemukan atau sudah diarsipkan.', 'Item not found or archived.')}
          </p>
          {products.length > 0 && (
            <button type="button" onClick={closeDetail} className={`${btnSecondary} mt-4`}>
              <ArrowLeft size={15} />
              {tr('Kembali ke daftar barang', 'Back to items')}
            </button>
          )}
        </div>
      )}

      {/* ===== Stock card ===== */}
      <Modal
        open={Boolean(cardLive && detail)}
        onClose={() => setCardVariant(null)}
        size="lg"
        title={tr('Kartu stok', 'Stock Card')}
        subtitle={
          cardLive &&
          detail && (
            <>
              <span className="font-mono">{cardLive.code}</span> · {detail.name}
              {variantLabel(cardLive) ? ` · ${variantLabel(cardLive)}` : ''}
            </>
          )
        }
      >
        {cardLive && detail && (
          <div className="-mx-5 -my-4">
            <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-[#E3E8EE] bg-[#F8FAFC]">
              <div className="text-[13px] text-[#556270]">
                {tr('Stok sekarang', 'Current stock')}{' '}
                <span className="font-semibold text-[#16202A] tabular">
                  {cardLive.current_stock} {detail.unit}
                </span>
              </div>
            </div>
            {historyLoading ? (
              <div className="py-8 text-center text-[13px] text-[#556270]">{tr('Memuat riwayat...', 'Loading history...')}</div>
            ) : historyRows.length === 0 ? (
              <EmptyState
                size="sm"
                icon={History}
                title={tr('Belum ada mutasi stok', 'No stock movements yet')}
                description={tr('Penjualan, pembelian, dan opname untuk varian ini akan tercatat di sini.', 'Sales, purchases and counts for this variant show here.')}
              />
            ) : (
              <ul className="list-none m-0 p-0 divide-y divide-[#EEF1F4]">
                {historyRows.map((m) => {
                  const lbl = historyTypeLabel(m)
                  const out = m.type === 'out'
                  return (
                    <li key={m.id} className="flex items-start gap-3 px-5 py-2.5">
                      <span className={`mt-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${lbl.cls}`}>{lbl.text}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] text-[#16202A] truncate">{[m.reference !== 'OPNAME' ? m.reference : '', m.notes].filter(Boolean).join(' · ') || '—'}</div>
                        <div className="text-[11.5px] text-[#556270] tabular">
                          {m.created_at.slice(0, 16).replace('T', ' ')}
                          {m.created_by ? ` · ${m.created_by}` : ''}
                          {isOwner && m.unit_cost > 0 ? ` · @${rp(m.unit_cost)}` : ''}
                        </div>
                      </div>
                      <span className={`text-[14px] font-semibold tabular ${out ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                        {out ? '−' : '+'}
                        {m.qty}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </Modal>

      {/* ===== Add product / variant ===== */}
      <Modal
        open={Boolean(productForm)}
        onClose={() => setProductForm(null)}
        size={useCombos ? 'xl' : 'md'}
        title={parentLabel ? tr('Tambah varian', 'Add Variant') : tr('Tambah barang', 'Add Item')}
        subtitle={parentLabel ? `${parentLabel.name} · ${parentLabel.category}` : tr('Kolom bertanda * wajib diisi.', 'Fields marked * are required.')}
        footer={saveFooter(
          () => setProductForm(null),
          () => void saveProductForm(),
        )}
      >
        <form onSubmit={submitOn(() => void saveProductForm())} className="flex flex-col gap-3.5">
          {errBox}
          {!parentLabel && (
            <>
              {sectionTitle(tr('Data barang', 'Item details'))}
              {productFields(true)}
              {fHasOpts ? (
                <div className="flex items-center justify-between gap-2">
                  {sectionTitle(tr('Variasi', 'Variations'))}
                  <button
                    type="button"
                    onClick={() => setFHasOpts(false)}
                    className="text-[12.5px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    {tr('Hapus variasi', 'Remove variations')}
                  </button>
                </div>
              ) : (
                sectionTitle(tr('Harga & stok', 'Price & stock'))
              )}
              {fHasOpts && (
                <>
                  <p className="m-0 -mt-1 text-[12px] text-[#556270]">
                    {tr(
                      'Contoh springbed: Ukuran (160×200, 180×200) dan Tipe (Kasur saja, Full set). Semua kombinasinya dibuat sekaligus.',
                      'Springbed example: Size (160×200, 180×200) and Type (Mattress only, Full set). Every combination is created at once.',
                    )}
                  </p>
                  <OptionsEditor value={fOpts} onChange={setFOpts} lang={lang} />
                </>
              )}
            </>
          )}

          {useCombos && (
            <>
              {parentLabel && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#556270]">
                  <span>{(parentLabel.options ?? []).map((o) => `${o.name}: ${o.values.length}`).join(' · ')}</span>
                  <button type="button" onClick={() => openOptions(parentLabel)} className="font-medium text-[#1769AA] cursor-pointer">
                    {tr('Tambah ukuran/nilai baru di Atur variasi', 'Add new values in Variations')}
                  </button>
                </div>
              )}
              {formCombos.length > 0 ? (
                <ComboTable combos={formCombos} rows={fRows} onChange={setFRows} showCost={isOwner} unit={parentLabel?.unit ?? fUnit} codeError={rowCodeError} lang={lang} />
              ) : (
                <div className="px-3 py-4 rounded-xl border border-dashed border-[#C5CED8] text-center text-[12.5px] text-[#556270]">
                  {parentLabel
                    ? tr('Semua kombinasi sudah ada. Tambah nilai baru lewat Atur variasi.', 'Every combination exists already. Add new values in Variations.')
                    : tr('Isi nama opsi dan nilainya. Kombinasinya muncul di sini.', 'Fill in option names and values. Combinations appear here.')}
                </div>
              )}
            </>
          )}

          {!useCombos && (
            <>
              {/* The only way into variations for free-text items: the detail page keeps one main button. */}
              {parentLabel && (
                <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#F3F5F7] text-[12.5px] text-[#414D5A]">
                  <span>{tr('Punya beberapa ukuran, tipe, atau warna?', 'Several sizes, types or colours?')}</span>
                  <button
                    type="button"
                    onClick={() => openOptions(parentLabel)}
                    className="shrink-0 inline-flex items-center gap-1.5 font-semibold text-[#1769AA] hover:text-[#125A93] cursor-pointer"
                  >
                    <Layers size={14} />
                    {tr('Pakai variasi', 'Use variations')}
                  </button>
                </div>
              )}

              {parentNeedsRename && parentLabel && (
                <div className="rounded-xl border border-[#BFDBFE] bg-[#F3F8FC] p-3">
                  <Field
                    label={tr(`Nama varian yang sudah ada (${parentLabel.variants[0].code})`, `Name for the existing variant (${parentLabel.variants[0].code})`)}
                    required
                    hint={tr('Barang ini akan punya 2 varian, jadi varian lamanya perlu nama juga.', 'This item will have 2 variants, so the existing one needs a name too.')}
                  >
                    {(id) => (
                      <input
                        id={id}
                        value={fExistingVName}
                        onChange={(e) => setFExistingVName(e.target.value)}
                        placeholder={tr('Contoh: 160×200', 'e.g. 160×200')}
                        className={inputCls}
                        data-autofocus
                      />
                    )}
                  </Field>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {parentLabel && (
                <Field label={tr('Nama varian baru', 'New variant name')} required>
                  {(id) => (
                    <input
                      id={id}
                      value={fVName}
                      onChange={(e) => {
                        setFVName(e.target.value)
                        updateSuggestion({ variant: e.target.value })
                      }}
                      placeholder={tr('Contoh: 180×200 / Abu-abu', 'e.g. 180×200 / Grey')}
                      className={inputCls}
                    />
                  )}
                </Field>
                )}
                <Field
                  label={tr('Kode barang', 'Item code')}
                  required
                  hint={
                    fCode && allCodes.has(fCode.toUpperCase()) ? (
                      <span className="text-[#B91C1C]">{tr('Kode sudah dipakai', 'Code already used')}</span>
                    ) : !fCodeTouched && fCode ? (
                      tr('Dibuat otomatis, boleh diubah.', 'Suggested, you can change it.')
                    ) : undefined
                  }
                >
                  {(id) => (
                    <input
                      id={id}
                      value={fCode}
                      onChange={(e) => {
                        setFCode(e.target.value.toUpperCase())
                        setFCodeTouched(e.target.value !== '')
                      }}
                      placeholder="KRS-KKJ-01"
                      className={`${inputCls} font-mono uppercase`}
                    />
                  )}
                </Field>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {isOwner && <Field label={tr('Harga modal', 'Cost price')}>{(id) => <MoneyInput id={id} value={fCost} onChange={setFCost} />}</Field>}
                <Field label={tr('Harga jual', 'Selling price')}>{(id) => <MoneyInput id={id} value={fSell} onChange={setFSell} />}</Field>
                <Field label={tr('Stok awal', 'Opening stock')}>{(id) => <QtyInput id={id} value={fInit} onChange={setFInit} suffix={parentLabel?.unit ?? fUnit} />}</Field>
              </div>
              {isOwner && fCost > 0 && fSell > 0 && (
                <div className={`text-[12px] tabular ${fSell > fCost ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                  {tr('Margin', 'Margin')} {rp(fSell - fCost)} ({Math.round(((fSell - fCost) / fSell) * 100)}%)
                </div>
              )}
              {!parentLabel && (
                <button
                  type="button"
                  onClick={() => {
                    setFHasOpts(true)
                    if (fOpts.length === 0) setFOpts([{ key: newKey(), name: '', values: [], from: null }])
                  }}
                  className="flex items-center gap-3 w-full px-3.5 py-3 rounded-xl border border-dashed border-[#C5CED8] bg-white hover:bg-[#F8FAFC] hover:border-[#1769AA] text-left cursor-pointer"
                >
                  <span className="w-8 h-8 shrink-0 rounded-lg bg-[#E3EFF8] text-[#1769AA] grid place-items-center">
                    <Layers size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-[#1769AA]">{tr('Tambah variasi', 'Add variations')}</span>
                    <span className="block text-[12px] text-[#556270]">
                      {tr('Ada beberapa ukuran, warna, atau tipe? Harga & stok diisi per varian.', 'Several sizes, colours or types? Price and stock go per variant.')}
                    </span>
                  </span>
                </button>
              )}
            </>
          )}
          <button type="submit" className="hidden" />
        </form>
      </Modal>

      {/* ===== Edit product: same layout as Tambah Barang ===== */}
      <Modal
        open={Boolean(editProduct)}
        onClose={() => setEditProduct(null)}
        size={editProduct && editProduct.variants.length > 1 ? 'lg' : 'md'}
        title={tr('Edit barang', 'Edit Item')}
        subtitle={tr('Kolom bertanda * wajib diisi.', 'Fields marked * are required.')}
        footer={saveFooter(
          () => setEditProduct(null),
          () => void saveEditProduct(),
        )}
      >
        {editProduct && (
          <form onSubmit={submitOn(() => void saveEditProduct())} className="flex flex-col gap-3.5">
            {errBox}
            {sectionTitle(tr('Data barang', 'Item details'))}
            {productFields(false)}
            <div className="flex items-center justify-between gap-2">
              {sectionTitle(tr('Varian & harga', 'Variants & prices'))}
              {editProduct.variants.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const p = editProduct
                    setEditProduct(null)
                    setAddingFor(p.id)
                  }}
                  className="text-[12.5px] font-medium text-[#1769AA] cursor-pointer"
                >
                  {tr('Tambah varian', 'Add variants')}
                </button>
              )}
            </div>
            {editProduct.variants.length === 1 && !hasOptions(editProduct)
              ? (() => {
                  const v = editProduct.variants[0]
                  const r = editRows[v.id] ?? { name: '', cost: 0, sell: 0 }
                  const setR = (patch: Partial<typeof r>) => setEditRows((prev) => ({ ...prev, [v.id]: { ...r, ...patch } }))
                  return (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field label={tr('Nama varian', 'Variant name')} hint={tr('Kosongkan jika hanya satu varian.', 'Leave empty if there is only one.')}>
                          {(id) => (
                            <input
                              id={id}
                              value={r.name}
                              onChange={(e) => setR({ name: e.target.value })}
                              placeholder={tr('Contoh: 180×200 / Abu-abu', 'e.g. 180×200 / Grey')}
                              className={inputCls}
                            />
                          )}
                        </Field>
                        <Field label={tr('Kode barang', 'Item code')} hint={tr('Kode tidak bisa diubah.', 'Codes cannot be changed.')}>
                          {(id) => lockedInput(id, v.code, true)}
                        </Field>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {isOwner && <Field label={tr('Harga modal', 'Cost price')}>{(id) => <MoneyInput id={id} value={r.cost} onChange={(n) => setR({ cost: n })} />}</Field>}
                        <Field label={tr('Harga jual', 'Selling price')}>{(id) => <MoneyInput id={id} value={r.sell} onChange={(n) => setR({ sell: n })} />}</Field>
                        <Field label={tr('Stok sekarang', 'Current stock')} hint={tr('Ubah lewat Stok masuk.', 'Change via Stock in.')}>
                          {(id) => lockedInput(id, `${v.current_stock} ${editProduct.unit}`)}
                        </Field>
                      </div>
                      {isOwner && r.cost > 0 && r.sell > 0 && (
                        <div className={`text-[12px] tabular ${r.sell > r.cost ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                          {tr('Margin', 'Margin')} {rp(r.sell - r.cost)} ({Math.round(((r.sell - r.cost) / r.sell) * 100)}%)
                        </div>
                      )}
                    </>
                  )
                })()
              : (() => {
                  const withOpts = hasOptions(editProduct)
                  // Columns: name (read-only for option products), then cost (owner only), then price.
                  // Phones: the name takes its own line and the prices share the row below.
                  const mobileCols = isOwner ? 'grid-cols-2' : 'grid-cols-1'
                  const cols = `${withOpts ? 'minmax(0,1fr)' : 'minmax(0,1.2fr)'}${isOwner ? ' minmax(0,1fr)' : ''} minmax(0,1fr)`
                  const sorted = [...editProduct.variants].sort((a, b) => {
                    if (withOpts) {
                      const oa = optionOrder(editProduct.options ?? [], a)
                      const ob = optionOrder(editProduct.options ?? [], b)
                      for (let i = 0; i < oa.length; i++) if (oa[i] !== ob[i]) return oa[i] - ob[i]
                    }
                    return a.variant_name.localeCompare(b.variant_name, 'id', { numeric: true })
                  })
                  return (
                    <div className="rounded-xl border border-[#E3E8EE] overflow-hidden">
                      <div className="max-h-[46vh] overflow-y-auto">
                        <div
                          className={`sticky top-0 z-10 grid ${mobileCols} sm:[grid-template-columns:var(--cols)] gap-2 px-3 py-2 bg-[#F8FAFC] border-b border-[#E3E8EE] text-[12px] font-medium text-[#556270]`}
                          style={{ '--cols': cols } as React.CSSProperties}
                        >
                          <span className="hidden sm:block">{tr('Varian', 'Variant')}</span>
                          {isOwner && <span>{tr('Harga modal', 'Cost price')}</span>}
                          <span>{tr('Harga jual', 'Selling price')}</span>
                        </div>
                        {sorted.map((v) => {
                          const r = editRows[v.id] ?? { name: '', cost: 0, sell: 0 }
                          const setR = (patch: Partial<typeof r>) => setEditRows((prev) => ({ ...prev, [v.id]: { ...r, ...patch } }))
                          return (
                            <div
                              key={v.id}
                              className={`grid ${mobileCols} sm:[grid-template-columns:var(--cols)] gap-2 items-center px-3 py-2 border-b border-[#EEF1F4] last:border-0`}
                              style={{ '--cols': cols } as React.CSSProperties}
                            >
                              <div className="min-w-0 col-span-full sm:col-span-1">
                                {withOpts ? (
                                  <div className="text-[13px] font-medium text-[#16202A] truncate">{v.variant_name}</div>
                                ) : (
                                  <input
                                    value={r.name}
                                    onChange={(e) => setR({ name: e.target.value })}
                                    aria-label={tr(`Nama varian ${v.code}`, `${v.code} name`)}
                                    className={inputCls}
                                  />
                                )}
                                <div className={`text-[11.5px] text-[#8A96A3] tabular truncate ${withOpts ? '' : 'mt-1'}`}>
                                  <span className="font-mono">{v.code}</span> · {tr('stok', 'stock')} {v.current_stock}
                                </div>
                              </div>
                              {isOwner && <MoneyInput value={r.cost} onChange={(n) => setR({ cost: n })} aria-label={tr(`Harga modal ${v.code}`, `${v.code} cost`)} />}
                              <MoneyInput value={r.sell} onChange={(n) => setR({ sell: n })} aria-label={tr(`Harga jual ${v.code}`, `${v.code} price`)} />
                            </div>
                          )
                        })}
                      </div>
                      <div className="px-3 py-2 border-t border-[#E3E8EE] bg-[#F8FAFC] text-[11.5px] text-[#556270]">
                        {tr('Kode tidak bisa diubah. Stok diubah lewat Stok masuk atau Penyesuaian stok.', 'Codes cannot be changed. Change stock via Stock in or Adjust stock.')}
                      </div>
                    </div>
                  )
                })()}
            <button type="submit" className="hidden" />
          </form>
        )}
      </Modal>

      {/* ===== Variation options ===== */}
      <Modal
        open={Boolean(optsTarget)}
        onClose={() => setOptsTarget(null)}
        size="lg"
        title={tr('Atur pilihan', 'Edit Choices')}
        subtitle={optsTarget?.name}
        footer={
          <>
            {saveFooter(
              () => setOptsTarget(null),
              () => void saveOptions(),
            )}
          </>
        }
      >
        {optsTarget && (
          <div className="flex flex-col gap-4">
            {errBox}
            <p className="m-0 text-[12.5px] text-[#556270]">
              {tr(
                'Ganti nama pilihan (klik untuk mengubah) atau tambah jenis pilihan baru, misalnya Ukuran. Varian baru ditambahkan lewat tombol Tambah varian.',
                'Rename choices (click to edit) or add a new kind of choice, e.g. Size. New variants are added with the Add variant button.',
              )}
            </p>
            <OptionsEditor value={oDraft} onChange={setODraft} lang={lang} />
            {oDraft.length === 0 ? (
              <div className="px-3 py-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[12.5px] text-[#B45309]">
                {tr('Tambahkan variasi dulu, misalnya Warna atau Ukuran.', 'Add a variation first, e.g. Colour or Size.')}
              </div>
            ) : (
              optsTarget.variants.length > 0 &&
              oHasValues && (
                // Already-mapped products keep this folded; it opens by itself when something needs a choice.
                <details key={optsMappingOpen ? 'open' : 'closed'} open={optsMappingOpen} className="group/map order-2 rounded-xl">
                  <summary className="list-none cursor-pointer flex items-center justify-between gap-2 py-1 [&::-webkit-details-marker]:hidden">
                    <span>
                      <span className="block text-[13.5px] font-semibold text-[#16202A]">
                        {tr('Varian yang sudah ada', 'Existing variants')} <span className="font-normal text-[#556270] tabular">({optsTarget.variants.length})</span>
                      </span>
                      <span className="block text-[12px] text-[#556270]">
                        {optsMappingOpen
                          ? tr('Pilih nilai untuk setiap varian. Sudah diisi otomatis dari namanya.', 'Pick values for each variant. Pre-filled from its name.')
                          : oNewDims.length
                            ? tr(
                                `Varian lama otomatis diberi ${oNewDims.map((d) => `${d.name} ${d.first}`).join(', ')}. Buka untuk mengubah.`,
                                `Existing variants get ${oNewDims.map((d) => `${d.name} ${d.first}`).join(', ')}. Open to change.`,
                              )
                            : tr('Semua sudah punya nilai yang cocok.', 'All have matching values.')}
                      </span>
                    </span>
                    <ChevronDown size={16} className="text-[#556270] transition-transform group-open/map:rotate-180 shrink-0" />
                  </summary>
                  <div className="mt-2">
                    <div className="rounded-xl border border-[#E3E8EE] overflow-hidden">
                      <ul className="list-none m-0 p-0 divide-y divide-[#EEF1F4] max-h-[40vh] overflow-y-auto">
                        {optsMapping.rows.map((r) => {
                          const clean = optionsFromDraft(oUsed)
                          return (
                            <li key={r.v.id} className={`px-3 py-2.5 ${r.dup ? 'bg-[#FEF2F2]' : r.missing ? 'bg-[#FFFBEB]' : ''}`}>
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-mono text-[12px] text-[#414D5A]">{r.v.code}</span>{' '}
                                  <span className="text-[12px] text-[#8A96A3]">
                                    · {tr('sekarang', 'now')} “{r.v.variant_name}”
                                  </span>
                                </div>
                                {r.dup && <span className="text-[11px] font-semibold text-[#B91C1C] shrink-0">{tr('Kombinasi dobel', 'Duplicate')}</span>}
                              </div>
                              <div className={`mt-1.5 grid gap-2 ${clean.length === 1 ? 'grid-cols-1' : clean.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                                {clean.map((o, i) => (
                                  <Select
                                    key={i}
                                    value={r.vals[i] ?? ''}
                                    ariaLabel={`${o.name || tr('Opsi', 'Option')} ${r.v.code}`}
                                    onChange={(v) => setOAssign((prev) => ({ ...prev, [r.v.id]: r.vals.map((x, j) => (j === i ? v : x)) }))}
                                    compact
                                    attention={!r.vals[i]}
                                    placeholder={o.name ? `${tr('Pilih', 'Choose')} ${o.name.toLowerCase()}...` : '...'}
                                    options={o.values.map((v) => ({ value: v, label: v }))}
                                  />
                                ))}
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  </div>
                </details>
              )
            )}
            {optsMapping.problem && oDraft.length > 0 && oHasValues && <div className="text-[12px] text-[#B45309]">{optsMapping.problem}</div>}
          </div>
        )}
      </Modal>

      {/* ===== Edit variant ===== */}
      <Modal
        open={Boolean(editVariant)}
        onClose={() => setEditVariant(null)}
        size="sm"
        title={tr('Edit varian & Harga', 'Edit Variant & Price')}
        subtitle={
          editVariant && (
            <>
              <span className="font-mono">{editVariant.v.code}</span> · {editVariant.p.name}
            </>
          )
        }
        footer={saveFooter(
          () => setEditVariant(null),
          () => void saveEditVariant(),
        )}
      >
        {editVariant && (
          <form onSubmit={submitOn(() => void saveEditVariant())} className="flex flex-col gap-3.5">
            {errBox}
            {hasOptions(editVariant.p) ? (
              <div className={`grid gap-3 ${(editVariant.p.options ?? []).length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {(editVariant.p.options ?? []).map((o, i) => (
                  <Field key={o.name} label={o.name} required>
                    {(id) => (
                      <Select
                        id={id}
                        value={fEditVals[i] ?? ''}
                        onChange={(v) => setFEditVals((prev) => prev.map((x, j) => (j === i ? v : x)))}
                        placeholder={tr('Pilih...', 'Choose...')}
                        options={o.values.map((v) => ({ value: v, label: v }))}
                      />
                    )}
                  </Field>
                ))}
              </div>
            ) : (
              <Field
                label={tr('Nama varian', 'Variant name')}
                required={editVariant.p.variants.length > 1}
                hint={editVariant.p.variants.length === 1 ? tr('Kosongkan jika hanya satu varian.', 'Leave empty if there is only one.') : undefined}
              >
                {(id) => <input id={id} value={fVName} onChange={(e) => setFVName(e.target.value)} className={inputCls} />}
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              {isOwner && <Field label={tr('Harga modal', 'Cost price')}>{(id) => <MoneyInput id={id} value={fCost} onChange={setFCost} />}</Field>}
              <Field label={tr('Harga jual', 'Selling price')} className={isOwner ? '' : 'col-span-2'}>
                {(id) => <MoneyInput id={id} value={fSell} onChange={setFSell} />}
              </Field>
            </div>
            <button type="submit" className="hidden" />
          </form>
        )}
      </Modal>

      {/* ===== Categories ===== */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        size="sm"
        title={tr('Kelola kategori', 'Manage Categories')}
        subtitle={tr('Kategori yang masih dipakai barang tidak bisa dihapus.', 'Categories in use cannot be deleted.')}
      >
        {formErr && <div className="mb-3">{errBox}</div>}
        <form
          className="flex gap-2 mb-4"
          onSubmit={submitOn(
            () =>
              void run(async () => {
                if (!newCatName.trim()) throw new Error(tr('Nama kategori wajib diisi', 'Category name is required'))
                await api.createCategory(newCatName.trim())
                setNewCatName('')
                onToast(tr('Kategori ditambahkan', 'Category added'))
                await onRefresh()
              }),
          )}
        >
          <input
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={tr('Nama kategori baru, mis. Nakas', 'New category, e.g. Nightstand')}
            aria-label={tr('Nama kategori baru', 'New category name')}
            className={inputCls}
          />
          <button type="submit" disabled={saving} className={`${btnPrimary} shrink-0`}>
            <Plus size={15} />
            {tr('Tambah', 'Add')}
          </button>
        </form>
        <ul className="list-none m-0 p-0 border border-[#E3E8EE] rounded-xl divide-y divide-[#E3E8EE]">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 pl-3 pr-1.5 py-1.5 min-h-12 text-[13px]">
              {editingCatId === c.id ? (
                <form
                  className="flex items-center gap-1.5 flex-1"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    try {
                      await api.updateCategory(c.id, editingCatName)
                      setEditingCatId(null)
                      onToast(tr('Kategori diperbarui', 'Category updated'))
                      await onRefresh()
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : tr('Gagal mengubah kategori', 'Failed to update category'))
                    }
                  }}
                >
                  <input
                    value={editingCatName}
                    onChange={(e) => setEditingCatName(e.target.value)}
                    aria-label={tr('Nama kategori', 'Category name')}
                    className={`${inputCls} h-9`}
                    autoFocus
                  />
                  <button type="submit" aria-label={tr('Simpan', 'Save')} className="w-9 h-9 rounded-lg grid place-items-center text-[#15803D] hover:bg-[#ECFDF3] cursor-pointer">
                    <Check size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCatId(null)}
                    aria-label={tr('Batal', 'Cancel')}
                    className="w-9 h-9 rounded-lg grid place-items-center text-[#556270] hover:bg-[#F3F5F7] cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 truncate">
                    {c.name} <span className="text-[12px] text-[#556270]">· {tr(`${c.product_count} barang`, `${c.product_count} items`)}</span>
                  </span>
                  <span className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(c.id)
                        setEditingCatName(c.name)
                      }}
                      aria-label={tr(`Ubah nama ${c.name}`, `Rename ${c.name}`)}
                      className="w-9 h-9 rounded-lg grid place-items-center text-[#556270] hover:text-[#1769AA] hover:bg-[#F3F5F7] cursor-pointer"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={c.product_count > 0}
                      title={c.product_count > 0 ? tr(`Dipakai oleh ${c.product_count} barang`, `Used by ${c.product_count} items`) : undefined}
                      onClick={() => setDelCatTarget(c)}
                      aria-label={tr(`Hapus ${c.name}`, `Delete ${c.name}`)}
                      className="w-9 h-9 rounded-lg grid place-items-center text-[#556270] hover:text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      </Modal>

      <ConfirmModal
        open={Boolean(archiveTarget)}
        title={tr('Arsipkan varian ini?', 'Archive this variant?')}
        message={
          archiveTarget
            ? tr(
                `${archiveTarget.v.code} (${archiveTarget.p.name}) tidak akan muncul di daftar barang dan penjualan. Riwayat nota & laporan tetap tersimpan, dan bisa dipulihkan dari tab Arsip.`,
                `${archiveTarget.v.code} (${archiveTarget.p.name}) will be hidden from items and sales. Invoice history and reports are kept, and you can restore it from the Archive tab.`,
              )
            : ''
        }
        confirmLabel={tr('Arsipkan', 'Archive')}
        loading={saving}
        onConfirm={() => void confirmArchive()}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmModal
        open={Boolean(delCatTarget)}
        title={tr('Hapus kategori?', 'Delete category?')}
        message={delCatTarget ? tr(`Kategori "${delCatTarget.name}" akan dihapus permanen.`, `Category "${delCatTarget.name}" will be permanently deleted.`) : ''}
        confirmLabel={tr('Hapus', 'Delete')}
        loading={saving}
        onConfirm={async () => {
          if (!delCatTarget) return
          setSaving(true)
          try {
            await api.deleteCategory(delCatTarget.id)
            onToast(tr(`Kategori ${delCatTarget.name} dihapus`, `Category ${delCatTarget.name} deleted`))
            setDelCatTarget(null)
            await onRefresh()
          } catch (err) {
            onToast(err instanceof Error ? err.message : tr('Gagal menghapus kategori', 'Failed to delete category'))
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
