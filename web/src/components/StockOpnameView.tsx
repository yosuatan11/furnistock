import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, ClipboardCheck, ClipboardList, Search } from 'lucide-react'
import { api, rp, todayWIB, type OpnameDraft, type Product, type ProductVariant, type StockOpname } from '../api'
import { MobileFab } from './ui/MobileFab'
import { EmptyState } from './ui/EmptyState'
import type { Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { DatePicker } from './DatePicker'
import { btnPrimary, btnSecondary, inputCls } from './ui/Modal'
import { Select } from './ui/Select'
import { variantTitle } from './VariantPicker'

/**
 * Stok opname in three stages: count (a draft saved on the server as you type),
 * review the differences, then apply. Staff count blind: they never see the
 * system figure, so they cannot copy it.
 */

interface Props {
  products: Product[]
  isOwner: boolean
  lang: Lang
  onRefresh: () => Promise<void> | void
  onToast: (msg: string) => void
}

type View = { kind: 'list' } | { kind: 'draft'; id: number } | { kind: 'detail'; opname: StockOpname }

const card = 'bg-white border border-[#E3E8EE] rounded-2xl shadow-[0_1px_2px_rgba(22,32,42,0.04)]'
const fmtDate = (d: string, lang: Lang) => new Date(`${d}T00:00:00`).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtTime = (iso: string, lang: Lang) => {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString(lang === 'id' ? 'id-ID' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short' })
}
const diffCls = (d: number) => (d === 0 ? 'text-[#15803D]' : d > 0 ? 'text-[#1769AA]' : 'text-[#B91C1C]')
const signed = (d: number) => (d > 0 ? `+${d}` : `${d}`)
const chip = 'inline-flex items-center h-5 px-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap'
const backLink = 'inline-flex items-center gap-1.5 text-[13px] text-[#556270] hover:text-[#16202A] cursor-pointer mb-3'
const h1 = 'text-[24px] font-bold tracking-tight text-[#16202A] m-0'
const statsGrid = (owner: boolean) => `${card} mb-4 grid grid-cols-2 ${owner ? 'md:grid-cols-5' : 'md:grid-cols-4'} md:divide-x divide-[#EEF1F4]`

const Stat: React.FC<{ label: string; value: React.ReactNode; tone?: string }> = ({ label, value, tone = 'text-[#16202A]' }) => (
  <div className="px-4 py-3">
    <div className="text-[12px] text-[#556270]">{label}</div>
    <div className={`text-[18px] font-semibold tabular ${tone}`}>{value}</div>
  </div>
)

export const StockOpnameView: React.FC<Props> = ({ products, isOwner, lang, onRefresh, onToast }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [view, setView] = useState<View>({ kind: 'list' })
  const [list, setList] = useState<StockOpname[]>([])
  const [drafts, setDrafts] = useState<OpnameDraft[]>([])
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const totalItems = useMemo(() => products.reduce((n, p) => n + p.variants.length, 0), [products])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [l, d] = await Promise.all([api.listStockOpnames(), api.listOpnameDrafts()])
      setList(l)
      setDrafts(d)
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Gagal memuat')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const start = async () => {
    setStarting(true)
    try {
      const d = await api.createOpnameDraft(todayWIB())
      setView({ kind: 'draft', id: d.id })
    } catch (e) {
      onToast(e instanceof Error ? e.message : tr('Gagal memulai', 'Failed to start'))
    } finally {
      setStarting(false)
    }
  }

  if (view.kind === 'draft')
    return (
      <CountSheet
        id={view.id}
        products={products}
        isOwner={isOwner}
        lang={lang}
        onToast={onToast}
        onBack={() => {
          setView({ kind: 'list' })
          void load()
        }}
        onApplied={(o) => {
          const changed = o.items.filter((i) => i.counted_qty !== i.system_qty).length
          onToast(
            changed
              ? tr(`${o.opname_no} diterapkan, ${changed} stok disesuaikan`, `${o.opname_no} applied, ${changed} adjusted`)
              : tr(`${o.opname_no} disimpan, semua stok cocok`, `${o.opname_no} saved, all match`),
          )
          setView({ kind: 'detail', opname: o })
          void load()
          void onRefresh()
        }}
      />
    )

  if (view.kind === 'detail') return <OpnameDetail opname={view.opname} isOwner={isOwner} lang={lang} onBack={() => setView({ kind: 'list' })} />

  return (
    <div>
      {(loading || list.length > 0 || drafts.length > 0) && (
        <MobileFab icon={ClipboardCheck} label={tr('Mulai hitung', 'Start count')} onClick={() => void start()} disabled={starting} />
      )}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className={h1}>{tr('Stok opname', 'Stock count')}</h1>
          <p className="text-[12.5px] text-[#556270] m-0 mt-0.5">
            {tr('Cocokkan stok di sistem dengan jumlah fisik di toko dan gudang', 'Match system stock with what is physically there')}
          </p>
        </div>
        <button type="button" onClick={() => void start()} disabled={starting} className={`${btnPrimary} max-md:hidden`}>
          <ClipboardCheck size={15} />
          {starting ? tr('Menyiapkan...', 'Preparing...') : tr('Mulai hitung', 'Start count')}
        </button>
      </div>

      {drafts.length > 0 && (
        <section className={`${card} mb-4`}>
          <div className="px-4 md:px-5 py-3 border-b border-[#E3E8EE] text-[14px] font-semibold text-[#16202A]">{tr('Sedang dihitung', 'In progress')}</div>
          <ul className="list-none m-0 p-0">
            {drafts.map((d) => {
              const n = Object.keys(d.counts).length
              const pct = totalItems ? Math.round((n / totalItems) * 100) : 0
              return (
                <li key={d.id} className="border-b border-[#EEF1F4] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setView({ kind: 'draft', id: d.id })}
                    className="w-full px-4 md:px-5 py-3 flex items-center gap-4 text-left cursor-pointer hover:bg-[#F8FAFC]"
                  >
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="text-[13.5px] font-medium text-[#16202A]">{fmtDate(d.opname_date, lang)}</span>
                        <span className={`${chip} bg-[#FFFBEB] text-[#B45309]`}>Draft</span>
                      </span>
                      <span className="block text-[11.5px] text-[#556270]">
                        {tr('terakhir diubah', 'last edited')} {fmtTime(d.updated_at, lang)} · {d.updated_by}
                      </span>
                    </span>
                    <span className="hidden sm:block w-[180px] shrink-0">
                      <span className="block text-[12px] text-[#414D5A] tabular mb-1">
                        {n} {tr('dari', 'of')} {totalItems} {tr('barang', 'items')}
                      </span>
                      <span className="block h-1.5 rounded-full bg-[#EEF1F4] overflow-hidden">
                        <span className="block h-full bg-[#1769AA] rounded-full" style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[#1769AA] shrink-0">
                      {tr('Lanjutkan', 'Continue')}
                      <ChevronRight size={16} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className={card}>
        <div className="px-4 md:px-5 py-3 border-b border-[#E3E8EE] text-[14px] font-semibold text-[#16202A]">{tr('Riwayat', 'History')}</div>
        {loading ? (
          <div className="p-8 text-center text-[12.5px] text-[#556270]">{tr('Memuat...', 'Loading...')}</div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={tr('Belum pernah opname', 'No counts yet')}
            description={tr('Hitung barang yang ada di toko dan gudang. Hitungan tersimpan otomatis, jadi bisa dicicil.', 'Count what is in the store. Progress saves as you go.')}
            action={
              drafts.length === 0 && (
                <button type="button" onClick={() => void start()} disabled={starting} className={btnPrimary}>
                  <ClipboardCheck size={15} />
                  {tr('Mulai hitung', 'Start count')}
                </button>
              )
            }
          />
        ) : (
          <>
            <table className="hidden md:table w-full text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-[#556270] bg-[#F8FAFC] border-b border-[#E3E8EE]">
                  <th className="py-2.5 pl-5 pr-3 font-medium">{tr('Tanggal', 'Date')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('No. opname', 'Count no.')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{tr('Dihitung', 'Counted')}</th>
                  <th className="py-2.5 px-3 font-medium">{tr('Hasil', 'Result')}</th>
                  {isOwner && <th className="py-2.5 px-3 font-medium text-right">{tr('Nilai selisih', 'Value')}</th>}
                  <th className="py-2.5 pl-3 pr-5 w-[44px]" aria-label={tr('Buka', 'Open')} />
                </tr>
              </thead>
              <tbody>
                {list.map((o) => {
                  const diffs = o.items.filter((i) => i.counted_qty !== i.system_qty)
                  const value = o.items.reduce((s, i) => s + (i.counted_qty - i.system_qty) * i.unit_cost, 0)
                  return (
                    <tr
                      key={o.id}
                      onClick={() => setView({ kind: 'detail', opname: o })}
                      className="group border-b border-[#EEF1F4] last:border-b-0 hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <td className="py-3 pl-5 pr-3 tabular text-[#414D5A] whitespace-nowrap">{fmtDate(o.opname_date, lang)}</td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setView({ kind: 'detail', opname: o })
                          }}
                          className="font-mono text-[12.5px] text-[#16202A] cursor-pointer hover:text-[#1769AA] focus:outline-none focus-visible:underline"
                        >
                          {o.opname_no}
                        </button>
                        <div className="text-[11.5px] text-[#556270]">{o.created_by}</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular text-[#414D5A]">
                        {o.items.length} {tr('barang', 'items')}
                      </td>
                      <td className="py-3 px-3">
                        {diffs.length ? (
                          <span className={`${chip} bg-[#FFFBEB] text-[#B45309]`}>{tr(`${diffs.length} selisih`, `${diffs.length} differ`)}</span>
                        ) : (
                          <span className={`${chip} bg-[#ECFDF3] text-[#15803D]`}>{tr('Semua cocok', 'All match')}</span>
                        )}
                      </td>
                      {isOwner && (
                        <td className={`py-3 px-3 text-right tabular ${value < 0 ? 'text-[#B91C1C]' : value > 0 ? 'text-[#1769AA]' : 'text-[#8A96A3]'}`}>
                          {value ? rp(value) : '–'}
                        </td>
                      )}
                      <td className="py-3 pl-3 pr-5 text-right">
                        <ChevronRight size={18} className="inline-block text-[#A4AFBB] group-hover:text-[#1769AA] transition-colors" aria-hidden="true" />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <ul className="md:hidden list-none m-0 p-0">
              {list.map((o) => {
                const diffs = o.items.filter((i) => i.counted_qty !== i.system_qty).length
                return (
                  <li key={o.id} className="border-b border-[#EEF1F4] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setView({ kind: 'detail', opname: o })}
                      className="w-full px-4 py-3 flex items-center gap-3 text-left cursor-pointer hover:bg-[#F8FAFC]"
                    >
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-medium text-[#16202A]">{fmtDate(o.opname_date, lang)}</span>
                        <span className="block text-[11.5px] text-[#556270] truncate">
                          <span className="font-mono">{o.opname_no}</span> · {o.items.length} {tr('barang', 'items')}
                        </span>
                      </span>
                      {diffs ? (
                        <span className={`${chip} bg-[#FFFBEB] text-[#B45309]`}>{tr(`${diffs} selisih`, `${diffs} differ`)}</span>
                      ) : (
                        <span className={`${chip} bg-[#ECFDF3] text-[#15803D]`}>{tr('Cocok', 'Match')}</span>
                      )}
                      <ChevronRight size={18} className="text-[#A4AFBB] shrink-0" aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}

/* ------------------------------------------------------------------ */

type Filter = 'all' | 'todo' | 'done'

const CountSheet: React.FC<{
  id: number
  products: Product[]
  isOwner: boolean
  lang: Lang
  onToast: (msg: string) => void
  onBack: () => void
  onApplied: (o: StockOpname) => void
}> = ({ id, products, isOwner, lang, onToast, onBack, onApplied }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [loaded, setLoaded] = useState(false)
  const [step, setStep] = useState<'count' | 'review'>('count')
  const [date, setDate] = useState(todayWIB())
  const [notes, setNotes] = useState('')
  const [counts, setCounts] = useState<Record<number, string>>({})
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  // Staff always count blind; the owner can choose.
  const [showSystem, setShowSystem] = useState(isOwner)
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle')
  const [savedAt, setSavedAt] = useState('')
  const [confirm, setConfirm] = useState<'apply' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const dirty = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    let live = true
    api
      .listOpnameDrafts()
      .then((list) => {
        if (!live) return
        const d = list.find((x) => x.id === id)
        if (!d) {
          onToast(tr('Draft tidak ditemukan, mungkin sudah diterapkan', 'Draft not found'))
          onBack()
          return
        }
        setDate(d.opname_date)
        setNotes(d.notes)
        setCounts(Object.fromEntries(Object.entries(d.counts).map(([k, v]) => [Number(k), String(v)])))
        setSavedAt(d.updated_at)
        setLoaded(true)
      })
      .catch((e) => onToast(e instanceof Error ? e.message : 'Gagal memuat'))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const save = useCallback(async () => {
    window.clearTimeout(timer.current)
    if (!dirty.current) return true
    dirty.current = false
    setSaveState('saving')
    try {
      const d = await api.updateOpnameDraft(id, {
        opname_date: date,
        notes: notes.trim(),
        counts: Object.fromEntries(
          Object.entries(counts)
            .filter(([, v]) => v !== '')
            .map(([k, v]) => [Number(k), Number(v)]),
        ),
      })
      setSavedAt(d.updated_at)
      setSaveState(dirty.current ? 'dirty' : 'saved')
      setErr('')
      return true
    } catch (e) {
      dirty.current = true
      setSaveState('error')
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan')
      return false
    }
  }, [id, date, notes, counts])

  // Autosave shortly after the last change.
  useEffect(() => {
    if (!loaded || !dirty.current) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), 700)
    return () => window.clearTimeout(timer.current)
  }, [loaded, save])
  const touch = () => {
    dirty.current = true
    setSaveState('dirty')
  }

  const all = useMemo(() => products.flatMap((p) => p.variants.map((v) => ({ p, v }))), [products])
  const isCounted = useCallback((v: ProductVariant) => counts[v.id] !== undefined && counts[v.id] !== '', [counts])
  const counted = all.filter(({ v }) => isCounted(v))
  const cats = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products])
  const rows = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return all
      .filter(({ p }) => cat === 'all' || p.category === cat)
      .filter(({ v }) => (filter === 'all' ? true : filter === 'todo' ? !isCounted(v) : isCounted(v)))
      .filter(({ p, v }) => words.every((w) => `${p.name} ${v.variant_name} ${v.code}`.toLowerCase().includes(w)))
  }, [all, cat, q, filter, isCounted])

  const lines = counted.map(({ p, v }) => ({ p, v, n: Number(counts[v.id]), d: Number(counts[v.id]) - v.current_stock }))
  const diffs = lines.filter((l) => l.d !== 0)
  const more = diffs.filter((l) => l.d > 0)
  const less = diffs.filter((l) => l.d < 0)
  const value = diffs.reduce((s, l) => s + l.d * l.v.cost_price, 0)
  const pct = all.length ? Math.round((counted.length / all.length) * 100) : 0

  const leave = async () => {
    if (await save()) onBack()
  }
  const apply = async () => {
    setBusy(true)
    setErr('')
    try {
      if (!(await save())) throw new Error(tr('Draft belum tersimpan, coba lagi', 'Draft not saved, try again'))
      onApplied(await api.applyOpnameDraft(id))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menerapkan')
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setBusy(true)
    try {
      window.clearTimeout(timer.current)
      dirty.current = false
      await api.deleteOpnameDraft(id)
      onToast(tr('Draft dihapus', 'Draft deleted'))
      onBack()
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Gagal menghapus')
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const saveLabel =
    saveState === 'saving'
      ? tr('menyimpan...', 'saving...')
      : saveState === 'error'
        ? tr('gagal tersimpan', 'not saved')
        : saveState === 'dirty'
          ? tr('ada perubahan', 'unsaved changes')
          : savedAt
            ? tr(`tersimpan ${fmtTime(savedAt, lang)}`, `saved ${fmtTime(savedAt, lang)}`)
            : tr('tersimpan otomatis', 'saved automatically')

  if (!loaded) return <div className="p-8 text-center text-[13px] text-[#556270]">{tr('Memuat...', 'Loading...')}</div>

  const stepper = (
    <ol className="list-none m-0 p-0 flex items-center gap-2 text-[12.5px]" aria-label={tr('Langkah', 'Steps')}>
      {(
        [
          ['count', tr('Hitung', 'Count')],
          ['review', tr('Tinjau & terapkan', 'Review & apply')],
        ] as const
      ).map(([key, label], i) => {
        const on = step === key
        const done = key === 'count' && step === 'review'
        return (
          <li key={key} className="flex items-center gap-2" aria-current={on ? 'step' : undefined}>
            {i > 0 && <span className="w-6 h-px bg-[#D5DCE3]" aria-hidden="true" />}
            <span
              className={`w-5 h-5 grid place-items-center rounded-full text-[11px] font-semibold ${on ? 'bg-[#1769AA] text-white' : done ? 'bg-[#E3EFF8] text-[#1769AA]' : 'bg-[#EEF1F4] text-[#556270]'}`}
            >
              {done ? <Check size={12} /> : i + 1}
            </span>
            <span className={on ? 'font-medium text-[#16202A]' : 'text-[#556270]'}>{label}</span>
          </li>
        )
      })}
    </ol>
  )

  const tab = (f: Filter, label: string, n: number) => (
    <button
      key={f}
      type="button"
      onClick={() => setFilter(f)}
      aria-pressed={filter === f}
      className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[12.5px] font-medium cursor-pointer whitespace-nowrap ${
        filter === f ? 'bg-white text-[#16202A] shadow-[0_1px_2px_rgba(22,32,42,0.1)]' : 'text-[#556270] hover:text-[#16202A]'
      }`}
    >
      {label}
      <span className="text-[11px] tabular text-[#8A96A3]">{n}</span>
    </button>
  )
  const countCols = showSystem ? 'grid-cols-[1fr_120px] md:grid-cols-[1fr_90px_150px_80px]' : 'grid-cols-[1fr_120px] md:grid-cols-[1fr_150px]'
  const reviewCols = isOwner ? 'md:grid-cols-[1fr_90px_90px_90px_130px]' : 'md:grid-cols-[1fr_90px_90px_90px]'

  return (
    <div>
      <button type="button" onClick={() => void leave()} className={backLink}>
        <ArrowLeft size={15} />
        {tr('Stok opname', 'Stock count')}
      </button>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className={h1}>{tr('Hitung stok', 'Count stock')}</h1>
          <p className={`text-[12.5px] m-0 mt-0.5 ${saveState === 'error' ? 'text-[#B91C1C]' : 'text-[#556270]'}`} aria-live="polite">
            Draft · {saveLabel}
          </p>
        </div>
        {stepper}
      </div>

      {step === 'count' ? (
        <section className={card}>
          <div className="p-4 md:px-5 border-b border-[#E3E8EE] grid gap-3 md:grid-cols-[200px_220px_1fr]">
            <DatePicker
              value={date}
              onChange={(d) => {
                setDate(d)
                touch()
              }}
              lang={lang}
              ariaLabel={tr('Tanggal opname', 'Count date')}
            />
            <Select
              value={cat}
              onChange={setCat}
              ariaLabel={tr('Kategori', 'Category')}
              options={[{ value: 'all', label: tr('Semua kategori', 'All categories') }, ...cats.map((c) => ({ value: c, label: c }))]}
            />
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#556270] pointer-events-none" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('Cari nama atau kode', 'Search name or code')} className={`${inputCls} pl-9`} />
            </div>
          </div>

          <div className="px-4 md:px-5 py-3 border-b border-[#E3E8EE] flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-[12.5px] mb-1.5">
                <span className="text-[#414D5A]">
                  <strong className="text-[#16202A] tabular">{counted.length}</strong> {tr('dari', 'of')} {all.length} {tr('barang sudah dihitung', 'items counted')}
                </span>
                <span className="tabular text-[#556270]">{pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#EEF1F4] overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-[#1769AA] rounded-full transition-[width]" style={{ width: `${pct}%` }} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex p-1 rounded-[10px] bg-[#F3F5F7]">
                {tab('all', tr('Semua', 'All'), all.length)}
                {tab('todo', tr('Belum', 'To do'), all.length - counted.length)}
                {tab('done', tr('Sudah', 'Done'), counted.length)}
              </div>
              {isOwner && (
                <label className="inline-flex items-center gap-2 text-[12.5px] text-[#414D5A] cursor-pointer select-none">
                  <input type="checkbox" checked={showSystem} onChange={(e) => setShowSystem(e.target.checked)} className="w-4 h-4 accent-[#1769AA] cursor-pointer" />
                  {tr('Tampilkan stok sistem', 'Show system stock')}
                </label>
              )}
            </div>
          </div>

          {!showSystem && (
            <p className="m-0 px-4 md:px-5 py-2 bg-[#F8FAFC] border-b border-[#E3E8EE] text-[12px] text-[#556270]">
              {tr(
                'Hitung apa adanya. Stok sistem disembunyikan supaya hasilnya jujur; selisihnya terlihat di langkah Tinjau.',
                'Count what you see. System stock is hidden; differences show in Review.',
              )}
            </p>
          )}

          <div className={`hidden md:grid gap-4 px-5 py-2.5 bg-[#F8FAFC] border-b border-[#E3E8EE] text-[12px] font-medium text-[#556270] ${countCols}`}>
            <span>{tr('Barang', 'Item')}</span>
            {showSystem && <span className="text-right">{tr('Di sistem', 'In system')}</span>}
            <span>{tr('Jumlah fisik', 'Counted')}</span>
            {showSystem && <span className="text-right">{tr('Selisih', 'Diff')}</span>}
          </div>
          <ul className="list-none m-0 p-0">
            {rows.length === 0 && (
              <li className="p-8 text-center text-[12.5px] text-[#556270]">
                {filter === 'todo' && counted.length === all.length ? tr('Semua barang sudah dihitung', 'Everything is counted') : tr('Barang tidak ditemukan', 'No items found')}
              </li>
            )}
            {rows.map(({ p, v }) => {
              const raw = counts[v.id] ?? ''
              const d = raw === '' ? null : Number(raw) - v.current_stock
              return (
                <li key={v.id} className={`px-4 md:px-5 py-2.5 border-b border-[#EEF1F4] grid gap-x-4 gap-y-1 items-center ${countCols}`}>
                  <div className="min-w-0">
                    <div className="text-[13.5px] text-[#16202A] truncate">{variantTitle(p, v)}</div>
                    <div className="text-[11.5px] text-[#556270]">
                      <span className="font-mono">{v.code}</span>
                      {showSystem && (
                        <span className="md:hidden">
                          {' '}
                          · {tr('sistem', 'system')} {v.current_stock}
                          {d !== null && d !== 0 && <span className={`font-semibold ${diffCls(d)}`}> ({signed(d)})</span>}
                        </span>
                      )}
                    </div>
                  </div>
                  {showSystem && <span className="hidden md:block text-right text-[13px] tabular text-[#414D5A]">{v.current_stock}</span>}
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={raw}
                      onChange={(e) => {
                        setCounts((c) => ({ ...c, [v.id]: e.target.value.replace(/[^\d]/g, '') }))
                        touch()
                      }}
                      placeholder={tr('belum', 'to do')}
                      aria-label={tr(`Jumlah fisik ${v.code}`, `Counted ${v.code}`)}
                      className={`${inputCls} h-9 tabular text-right pr-12 placeholder:text-[#A4AFBB] ${raw !== '' ? 'bg-[#F5F9FD]' : ''}`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-[#8A96A3] pointer-events-none">{v.unit || 'Unit'}</span>
                  </div>
                  {showSystem && (
                    <span className={`hidden md:block text-right text-[12.5px] font-semibold tabular ${d === null ? 'text-[#A4AFBB]' : diffCls(d)}`}>
                      {d === null ? '' : d === 0 ? tr('cocok', 'ok') : signed(d)}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="sticky bottom-[80px] md:bottom-0 z-10 max-md:shadow-[0_-8px_20px_-12px_rgba(22,32,42,0.25)] px-4 md:px-5 py-3 bg-white border-t border-[#E3E8EE] rounded-b-2xl flex items-center gap-3">
            <button type="button" onClick={() => setConfirm('delete')} className="h-10 px-1 shrink-0 text-[13px] font-medium text-[#B91C1C] hover:underline cursor-pointer">
              {tr('Hapus draft', 'Delete draft')}
            </button>
            <div className="hidden lg:block flex-1 min-w-0 text-[12.5px] text-[#556270]">
              {counted.length > 0 && counted.length < all.length && tr('Barang yang tidak dihitung, stoknya tidak diubah.', 'Uncounted items keep their stock.')}
            </div>
            <div className="flex gap-2 justify-end ml-auto">
              <span className="hidden sm:block">
                <button type="button" onClick={() => void leave()} className={btnSecondary}>
                  {tr('Lanjut nanti', 'Finish later')}
                </button>
              </span>
              <button
                type="button"
                disabled={!counted.length}
                onClick={() => {
                  void save()
                  setStep('review')
                  window.scrollTo({ top: 0 })
                }}
                className={`${btnPrimary} whitespace-nowrap`}
              >
                {tr('Tinjau selisih', 'Review')}
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className={statsGrid(isOwner)}>
            <Stat label={tr('Dihitung', 'Counted')} value={counted.length} />
            <Stat label={tr('Cocok', 'Match')} value={lines.length - diffs.length} tone="text-[#15803D]" />
            <Stat label={tr('Fisik lebih', 'More')} value={more.length} tone={more.length ? 'text-[#1769AA]' : 'text-[#16202A]'} />
            <Stat label={tr('Fisik kurang', 'Fewer')} value={less.length} tone={less.length ? 'text-[#B91C1C]' : 'text-[#16202A]'} />
            {isOwner && (
              <Stat label={tr('Nilai selisih', 'Value')} value={value ? rp(value) : '–'} tone={value < 0 ? 'text-[#B91C1C]' : value > 0 ? 'text-[#1769AA]' : 'text-[#16202A]'} />
            )}
          </section>

          <section className={card}>
            <div className="px-4 md:px-5 py-3 border-b border-[#E3E8EE]">
              <h2 className="m-0 text-[14px] font-semibold text-[#16202A]">
                {diffs.length ? tr('Stok yang akan diubah', 'Stock that will change') : tr('Semua yang dihitung cocok', 'Everything counted matches')}
              </h2>
              <p className="m-0 mt-0.5 text-[12px] text-[#556270]">
                {diffs.length
                  ? tr('Cek dulu. Kalau ada yang janggal, kembali dan hitung ulang barangnya.', 'Check these. If something looks off, go back and recount.')
                  : tr('Tidak ada stok yang berubah. Hasil hitung disimpan sebagai catatan.', 'No stock changes. The count is kept as a record.')}
              </p>
            </div>
            {diffs.length > 0 && (
              <>
                <div className={`hidden md:grid gap-4 px-5 py-2.5 bg-[#F8FAFC] border-b border-[#E3E8EE] text-[12px] font-medium text-[#556270] ${reviewCols}`}>
                  <span>{tr('Barang', 'Item')}</span>
                  <span className="text-right">{tr('Di sistem', 'System')}</span>
                  <span className="text-right">{tr('Fisik', 'Counted')}</span>
                  <span className="text-right">{tr('Selisih', 'Diff')}</span>
                  {isOwner && <span className="text-right">{tr('Nilai', 'Value')}</span>}
                </div>
                <ul className="list-none m-0 p-0">
                  {diffs.map(({ p, v, n, d }) => (
                    <li key={v.id} className={`px-4 md:px-5 py-2.5 border-b border-[#EEF1F4] grid gap-x-4 items-center grid-cols-[1fr_auto] ${reviewCols}`}>
                      <div className="min-w-0">
                        <div className="text-[13.5px] text-[#16202A] truncate">{variantTitle(p, v)}</div>
                        <div className="text-[11.5px] text-[#556270]">
                          <span className="font-mono">{v.code}</span>
                          <span className="md:hidden">
                            {' '}
                            · {v.current_stock} → {n}
                          </span>
                        </div>
                      </div>
                      <span className="hidden md:block text-right tabular text-[13px] text-[#414D5A]">{v.current_stock}</span>
                      <span className="hidden md:block text-right tabular text-[13px] text-[#16202A]">{n}</span>
                      <span className={`text-right tabular text-[13px] font-semibold ${diffCls(d)}`}>{signed(d)}</span>
                      {isOwner && <span className={`hidden md:block text-right tabular text-[13px] ${diffCls(d)}`}>{rp(d * v.cost_price)}</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="px-4 md:px-5 py-4 border-t border-[#E3E8EE]">
              <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-[#414D5A]">
                <span>
                  {tr('Catatan', 'Notes')} <span className="font-normal text-[#8A96A3]">{tr('(opsional)', '(optional)')}</span>
                </span>
                <input
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value)
                    touch()
                  }}
                  placeholder={tr('mis. Opname akhir bulan, gudang belakang', 'e.g. Month-end count')}
                  className={inputCls}
                />
              </label>
              {counted.length < all.length && (
                <p className="m-0 mt-3 text-[12px] text-[#556270]">
                  {tr(
                    `${all.length - counted.length} barang tidak dihitung dan stoknya tidak diubah.`,
                    `${all.length - counted.length} items were not counted and keep their stock.`,
                  )}
                </p>
              )}
            </div>
            <div className="sticky bottom-[80px] md:bottom-0 z-10 max-md:shadow-[0_-8px_20px_-12px_rgba(22,32,42,0.25)] px-4 md:px-5 py-3 bg-white border-t border-[#E3E8EE] rounded-b-2xl flex items-center gap-3">
              <div className="flex-1 min-w-0 text-[12.5px]" aria-live="polite">
                {err && <span className="font-medium text-[#B91C1C]">{err}</span>}
              </div>
              <div className="flex gap-2 justify-end shrink-0">
                <button type="button" onClick={() => setStep('count')} aria-label={tr('Kembali hitung', 'Back to count')} className={btnSecondary}>
                  <ArrowLeft size={15} />
                  <span className="max-sm:hidden">{tr('Kembali hitung', 'Back to count')}</span>
                </button>
                <button type="button" onClick={() => setConfirm('apply')} className={btnPrimary}>
                  {diffs.length ? tr('Terapkan ke stok', 'Apply to stock') : tr('Simpan hasil', 'Save count')}
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      <ConfirmModal
        open={confirm === 'apply'}
        title={diffs.length ? tr('Terapkan ke stok?', 'Apply to stock?') : tr('Simpan hasil opname?', 'Save this count?')}
        message={
          diffs.length
            ? tr(
                `Stok ${diffs.length} barang diubah sesuai jumlah fisik dan tercatat di kartu stok. Langkah ini tidak bisa dibatalkan.`,
                `Stock for ${diffs.length} items is set to the counted amount and recorded on the stock card. This cannot be undone.`,
              )
            : tr(`${counted.length} barang cocok semua. Hasilnya disimpan sebagai catatan.`, `${counted.length} items all match.`)
        }
        confirmLabel={diffs.length ? tr('Ya, terapkan', 'Apply') : tr('Simpan', 'Save')}
        danger={false}
        loading={busy}
        onConfirm={() => void apply()}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmModal
        open={confirm === 'delete'}
        title={tr('Hapus draft ini?', 'Delete this draft?')}
        message={tr(
          `Hasil hitung ${counted.length} barang di draft ini akan hilang. Stok tidak berubah.`,
          `The ${counted.length} counted items in this draft will be lost. Stock is unchanged.`,
        )}
        confirmLabel={tr('Hapus draft', 'Delete draft')}
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ */

const OpnameDetail: React.FC<{ opname: StockOpname; isOwner: boolean; lang: Lang; onBack: () => void }> = ({ opname: o, isOwner, lang, onBack }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const diffs = o.items.filter((i) => i.counted_qty !== i.system_qty)
  const [onlyDiff, setOnlyDiff] = useState(diffs.length > 0)
  const shown = onlyDiff ? diffs : o.items
  const more = diffs.filter((i) => i.counted_qty > i.system_qty).length
  const value = o.items.reduce((s, i) => s + (i.counted_qty - i.system_qty) * i.unit_cost, 0)
  const cols = isOwner ? 'md:grid-cols-[1fr_90px_90px_90px_130px]' : 'md:grid-cols-[1fr_90px_90px_90px]'

  return (
    <div>
      <button type="button" onClick={onBack} className={backLink}>
        <ArrowLeft size={15} />
        {tr('Stok opname', 'Stock count')}
      </button>
      <div className="mb-4">
        <h1 className={`${h1} font-mono`}>{o.opname_no}</h1>
        <p className="text-[12.5px] text-[#556270] m-0 mt-0.5">
          {fmtDate(o.opname_date, lang)} · {tr('diterapkan oleh', 'applied by')} {o.created_by}
          {o.notes && ` · ${o.notes}`}
        </p>
      </div>

      <section className={statsGrid(isOwner)}>
        <Stat label={tr('Dihitung', 'Counted')} value={o.items.length} />
        <Stat label={tr('Cocok', 'Match')} value={o.items.length - diffs.length} tone="text-[#15803D]" />
        <Stat label={tr('Fisik lebih', 'More')} value={more} tone={more ? 'text-[#1769AA]' : 'text-[#16202A]'} />
        <Stat label={tr('Fisik kurang', 'Fewer')} value={diffs.length - more} tone={diffs.length - more ? 'text-[#B91C1C]' : 'text-[#16202A]'} />
        {isOwner && (
          <Stat label={tr('Nilai selisih', 'Value')} value={value ? rp(value) : '–'} tone={value < 0 ? 'text-[#B91C1C]' : value > 0 ? 'text-[#1769AA]' : 'text-[#16202A]'} />
        )}
      </section>

      <section className={card}>
        <div className="px-4 md:px-5 py-3 border-b border-[#E3E8EE] flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-[14px] font-semibold text-[#16202A]">{tr('Hasil hitung', 'Counted items')}</h2>
          {diffs.length > 0 && diffs.length < o.items.length && (
            <label className="inline-flex items-center gap-2 text-[12.5px] text-[#414D5A] cursor-pointer select-none">
              <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} className="w-4 h-4 accent-[#1769AA] cursor-pointer" />
              {tr('Hanya yang selisih', 'Only differences')}
            </label>
          )}
        </div>
        <div className={`hidden md:grid gap-4 px-5 py-2.5 bg-[#F8FAFC] border-b border-[#E3E8EE] text-[12px] font-medium text-[#556270] ${cols}`}>
          <span>{tr('Barang', 'Item')}</span>
          <span className="text-right">{tr('Di sistem', 'System')}</span>
          <span className="text-right">{tr('Fisik', 'Counted')}</span>
          <span className="text-right">{tr('Selisih', 'Diff')}</span>
          {isOwner && <span className="text-right">{tr('Nilai', 'Value')}</span>}
        </div>
        <ul className="list-none m-0 p-0">
          {shown.map((i) => {
            const d = i.counted_qty - i.system_qty
            return (
              <li key={i.variant_id} className={`px-4 md:px-5 py-2.5 border-b border-[#EEF1F4] last:border-b-0 grid gap-x-4 items-center grid-cols-[1fr_auto] ${cols}`}>
                <div className="min-w-0">
                  <div className="text-[13.5px] text-[#16202A] truncate">{i.item_name}</div>
                  <div className="text-[11.5px] text-[#556270]">
                    <span className="font-mono">{i.variant_code}</span>
                    <span className="md:hidden">
                      {' '}
                      · {i.system_qty} → {i.counted_qty}
                    </span>
                  </div>
                </div>
                <span className="hidden md:block text-right tabular text-[13px] text-[#414D5A]">{i.system_qty}</span>
                <span className="hidden md:block text-right tabular text-[13px] text-[#16202A]">{i.counted_qty}</span>
                <span className={`text-right tabular text-[13px] font-semibold ${diffCls(d)}`}>{d === 0 ? tr('cocok', 'ok') : signed(d)}</span>
                {isOwner && <span className={`hidden md:block text-right tabular text-[13px] ${d ? diffCls(d) : 'text-[#8A96A3]'}`}>{d ? rp(d * i.unit_cost) : '–'}</span>}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
