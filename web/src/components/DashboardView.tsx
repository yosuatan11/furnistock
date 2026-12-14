import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CreditCard,
  Download,
  Package,
  Pencil,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react'
import {
  api,
  fmtNum,
  parseNum,
  rp,
  todayWIB,
  type DashboardData,
  type MonthlyReport,
  type Product,
  type Sale,
} from '../api'
import { dict, type Lang } from '../i18n'
import { SavingLabel } from './Spinner'

interface DashboardViewProps {
  userName: string
  products: Product[]
  sales: Sale[]
  receivables: Sale[]
  isOwner: boolean
  lang: Lang
  onNavigate: (tab: 'items' | 'sales' | 'finance' | 'reports') => void
  onToast?: (msg: string) => void
  onError?: (msg: string) => void
}

function formatCompactRp(n: number): string {
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`
  if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')}jt`
  if (abs >= 1_000) return `${sign}Rp ${Math.round(abs / 1_000)}rb`
  return rp(n)
}

function formatAxisRp(n: number): string {
  if (n >= 1_000_000) return `${Math.round(n / 1_000_000)}jt`
  if (n >= 1_000) return `${Math.round(n / 1_000)}rb`
  return String(n)
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  userName,
  products,
  sales,
  receivables,
  isOwner,
  lang,
  onNavigate,
  onToast,
  onError,
}) => {
  const t = dict[lang]
  const today = todayWIB()
  const month = today.slice(0, 7)

  const [dash, setDash] = useState<DashboardData | null>(null)
  const [monthly, setMonthly] = useState<MonthlyReport | null>(null)
  const [activeBarIdx, setActiveBarIdx] = useState<number | null>(null)
  const [editingTarget, setEditingTarget] = useState(false)
  const [targetInput, setTargetInput] = useState('')
  const [savingTarget, setSavingTarget] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .getDashboard(today, month)
      .then((d) => {
        if (!cancelled) {
          setDash(d)
          const trendLen = d.monthly_trend?.length ?? 0
          setActiveBarIdx(trendLen > 0 ? trendLen - 1 : null)
        }
      })
      .catch(() => {})

    if (isOwner) {
      api
        .getMonthlyReport(month)
        .then((m) => {
          if (!cancelled) setMonthly(m)
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [isOwner, today, month, sales.length, products.length, receivables.length])

  const lowStockVariants = useMemo(() => {
    const rows: Array<{
      id: number
      code: string
      productName: string
      variantName: string
      stock: number
      unit: string
    }> = []
    for (const p of products) {
      for (const v of p.variants) {
        if (v.current_stock <= 2) {
          rows.push({
            id: v.id,
            code: v.code,
            productName: p.name,
            variantName: v.variant_name,
            stock: v.current_stock,
            unit: p.unit,
          })
        }
      }
    }
    return rows.sort((a, b) => a.stock - b.stock)
  }, [products])

  const totalReceivable = useMemo(
    () => dash?.total_receivable ?? receivables.reduce((acc, s) => acc + s.remaining, 0),
    [dash, receivables]
  )

  const todaySales = useMemo(
    () =>
      dash?.today_sales ??
      sales
        .filter((s) => s.status !== 'void' && s.sale_date === today)
        .reduce((acc, s) => acc + s.total_amount, 0),
    [dash, sales, today]
  )

  const totalVariants = useMemo(
    () => dash?.total_product_count ?? products.reduce((acc, p) => acc + p.variants.length, 0),
    [dash, products]
  )

  const totalStockUnits = useMemo(
    () =>
      dash?.total_stock_units ??
      products.reduce(
        (acc, p) => acc + p.variants.reduce((va, v) => va + v.current_stock, 0),
        0
      ),
    [dash, products]
  )

  const todayDelta = useMemo(() => {
    if (!dash || dash.yesterday_sales <= 0) return null
    return Math.round(((dash.today_sales - dash.yesterday_sales) / dash.yesterday_sales) * 100)
  }, [dash])

  const trend = dash?.monthly_trend ?? []
  const maxSales = useMemo(
    () => Math.max(10_000_000, ...trend.map((pt) => pt.sales_amount)),
    [trend]
  )
  const maxStockQty = useMemo(
    () => Math.max(5, ...trend.map((pt) => Math.max(pt.stock_in_qty, pt.stock_out_qty))),
    [trend]
  )
  const selectedPoint =
    activeBarIdx !== null && trend[activeBarIdx]
      ? trend[activeBarIdx]
      : trend[trend.length - 1] ?? null

  const monthlyTarget = dash?.monthly_target || 50_000_000
  const monthSales = dash?.month_sales ?? 0
  const targetPctRaw = monthlyTarget > 0 ? (monthSales / monthlyTarget) * 100 : 0
  const targetPct = Math.min(100, Math.max(0, targetPctRaw))
  // Semi-circle arc length (r=90 => pi*90 ≈ 282.74)
  const arcLen = Math.PI * 90
  const dashOffset = arcLen * (1 - targetPct / 100)

  const firstName = (userName || 'Owner').split(' ')[0]

  async function saveTarget(e: React.FormEvent) {
    e.preventDefault()
    const parsed = parseInt(targetInput.replace(/\D/g, ''), 10)
    if (!parsed || parsed <= 0) {
      ;(onError ?? onToast)?.('Masukkan nominal target yang valid')
      return
    }
    setSavingTarget(true)
    try {
      const res = await api.setMonthlyTarget(parsed)
      setDash((prev) => (prev ? { ...prev, monthly_target: res.monthly_target } : prev))
      setEditingTarget(false)
      onToast?.('Target penjualan bulanan diperbarui')
    } catch (err) {
      (onError ?? onToast)?.(err instanceof Error ? err.message : 'Gagal menyimpan target')
    } finally {
      setSavingTarget(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Row 1: Hero Row (Greeting + 3 KPI Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3.5 items-stretch">
        {/* Greeting Box */}
        <div className="xl:col-span-3 flex flex-col justify-between py-1">
          <div>
            <h1 className="text-[24px] font-bold tracking-tight text-[#111827] m-0">
              {lang === 'id' ? `Halo, ${firstName}!` : `Hello, ${firstName}!`}
            </h1>
            <p className="text-[12.5px] text-[#5B6472] m-0 mt-1 leading-relaxed">
              {lang === 'id'
                ? `Pantau stok, penjualan harian & laba toko furniture (${today}).`
                : `Track stock, daily sales & furniture store profit (${today}).`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer shadow-sm"
            >
              {t.dash_new_sale}
            </button>
            {isOwner && (
              <a
                href={`/api/export/report.xlsx?month=${encodeURIComponent(month)}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E8ECF2] hover:border-[#1E63C6] text-[#111827] text-[12.5px] font-semibold no-underline transition-colors"
              >
                <Download size={13} />
                Export Excel
              </a>
            )}
          </div>
        </div>

        {/* KPI 1: Penjualan Hari Ini */}
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="xl:col-span-3 text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#5B6472]">
              {lang === 'id' ? 'Penjualan Hari Ini' : "Today's Sales"}
            </span>
            <span className="w-7 h-7 rounded-full bg-[#EFF6FF] text-[#1D7AFC] grid place-items-center shrink-0">
              <ShoppingBag size={14} />
            </span>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-[22px] font-bold text-[#111827] tabular tracking-tight">
              {!dash ? (
                <span className="inline-block h-6 w-24 rounded bg-[#E8ECF2] animate-pulse" />
              ) : (
                formatCompactRp(todaySales)
              )}
            </span>
            {todayDelta !== null && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold tabular ${
                  todayDelta >= 0
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {todayDelta >= 0 ? '↗' : '↘'} {Math.abs(todayDelta)}%
              </span>
            )}
          </div>
          <div className="text-[11.5px] text-[#5B6472] mt-1.5 tabular">
            {dash ? `${dash.today_invoice_count} nota` : today}
            {isOwner && dash ? ` · Laba kotor ${formatCompactRp(dash.today_gross_profit)}` : ''}
          </div>
        </button>

        {/* KPI 2: Total Nilai Stok */}
        <button
          type="button"
          onClick={() => onNavigate('items')}
          className="xl:col-span-3 text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#5B6472]">
              {isOwner
                ? lang === 'id'
                  ? 'Total Nilai Stok'
                  : 'Total Stock Value'
                : lang === 'id'
                ? 'Total Stok Siap Jual'
                : 'Ready Stock'}
            </span>
            <span className="w-7 h-7 rounded-full bg-[#F5F3FF] text-[#7C3AED] grid place-items-center shrink-0">
              <Package size={14} />
            </span>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-[22px] font-bold text-[#111827] tabular tracking-tight">
              {!dash ? (
                <span className="inline-block h-6 w-24 rounded bg-[#E8ECF2] animate-pulse" />
              ) : isOwner ? (
                formatCompactRp(dash.total_stock_value)
              ) : (
                `${totalStockUnits} unit`
              )}
            </span>
          </div>
          <div className="text-[11.5px] text-[#5B6472] mt-1.5 tabular">
            {totalStockUnits} unit siap jual ({totalVariants} varian)
          </div>
        </button>

        {/* KPI 3: Piutang & Stok Menipis */}
        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="xl:col-span-3 text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#5B6472]">
              {lang === 'id' ? 'Piutang & Stok Menipis' : 'Receivables & Low Stock'}
            </span>
            <span className="w-7 h-7 rounded-full bg-[#FFFBEB] text-[#D97706] grid place-items-center shrink-0">
              <AlertTriangle size={14} />
            </span>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-[22px] font-bold text-[#D97706] tabular tracking-tight">
              {formatCompactRp(totalReceivable)}
            </span>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF3C7] text-[#B45309] tabular">
              {dash?.receivable_count ?? receivables.length} nota
            </span>
          </div>
          <div className="text-[11.5px] text-[#5B6472] mt-1.5 tabular">
            {dash?.low_stock_count ?? lowStockVariants.length} jenis barang perlu restock
          </div>
        </button>
      </div>

      {/* Row 2: Middle Bento (Bar Chart + Radial Target Gauge) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Statistik Penjualan & Stok */}
        <div className="lg:col-span-7 bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-[14.5px] font-bold text-[#111827] m-0">
              {lang === 'id' ? 'Statistik Penjualan & Stok' : 'Sales & Stock Statistics'}
            </h2>
            <div className="flex items-center gap-3 text-[11.5px] text-[#5B6472]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                Stok Masuk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#8B5CF6]" />
                Stok Keluar
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#1D7AFC]" />
                Omzet
              </span>
            </div>
          </div>

          <div className="relative pt-2">
            <div className="flex items-stretch gap-3 h-48">
              {/* Y-axis */}
              <div className="flex flex-col justify-between text-[10.5px] text-[#5B6472] tabular pb-6 pr-1 text-right shrink-0">
                <span>{formatAxisRp(maxSales)}</span>
                <span>{formatAxisRp(Math.round(maxSales * 0.75))}</span>
                <span>{formatAxisRp(Math.round(maxSales * 0.5))}</span>
                <span>{formatAxisRp(Math.round(maxSales * 0.25))}</span>
                <span>0</span>
              </div>

              {/* Grouped Bars */}
              <div className="flex-1 grid grid-cols-8 gap-2 items-end border-b border-[#E8ECF2] pb-6 relative">
                {trend.map((pt, idx) => {
                  const salesH = Math.max(6, Math.round((pt.sales_amount / maxSales) * 100))
                  const inH = Math.max(6, Math.round((pt.stock_in_qty / maxStockQty) * 100))
                  const outH = Math.max(6, Math.round((pt.stock_out_qty / maxStockQty) * 100))
                  const isActive =
                    activeBarIdx === idx || (activeBarIdx === null && idx === trend.length - 1)
                  return (
                    <button
                      key={pt.month}
                      type="button"
                      onMouseEnter={() => setActiveBarIdx(idx)}
                      onClick={() => setActiveBarIdx(idx)}
                      className={`group h-full flex flex-col justify-end items-center bg-transparent border-0 p-0 cursor-pointer relative rounded-lg transition-colors ${
                        isActive ? 'bg-[#F8FAFC]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="w-full h-full flex items-end justify-center gap-1 px-1 pt-2">
                        <div
                          className="w-2 rounded-t-full bg-[#F59E0B] opacity-85 transition-all"
                          style={{ height: `${pt.stock_in_qty > 0 ? inH : 4}%` }}
                          title={`Masuk: ${fmtNum(pt.stock_in_qty)} unit`}
                        />
                        <div
                          className="w-2 rounded-t-full bg-[#8B5CF6] opacity-85 transition-all"
                          style={{ height: `${pt.stock_out_qty > 0 ? outH : 4}%` }}
                          title={`Keluar: ${fmtNum(pt.stock_out_qty)} unit`}
                        />
                        <div
                          className={`w-2.5 rounded-t-full transition-all ${
                            isActive ? 'bg-[#1D7AFC]' : 'bg-[#93C5FD] group-hover:bg-[#1D7AFC]'
                          }`}
                          style={{ height: `${pt.sales_amount > 0 ? salesH : 4}%` }}
                          title={`Omzet: ${rp(pt.sales_amount)}`}
                        />
                      </div>
                      <span
                        className={`absolute -bottom-5 text-[11px] tabular ${
                          isActive ? 'font-bold text-[#111827]' : 'text-[#5B6472]'
                        }`}
                      >
                        {pt.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Active Month Summary Strip (Tooltip) */}
            {selectedPoint && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] text-[12px]">
                <div className="flex items-center gap-2 font-semibold text-[#111827]">
                  <span className="w-2 h-2 rounded-full bg-[#1D7AFC]" />
                  <span>Omzet {selectedPoint.label} ({selectedPoint.month}):</span>
                  <span className="text-[#1D7AFC] font-bold tabular">
                    {rp(selectedPoint.sales_amount)}
                  </span>
                </div>
                <div className="text-[11.5px] text-[#5B6472] tabular">
                  Masuk <strong className="text-[#111827]">{selectedPoint.stock_in_qty}</strong> ·
                  Keluar <strong className="text-[#111827]">{selectedPoint.stock_out_qty}</strong> unit
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Target Penjualan Bulan Ini (Radial Gauge) */}
        <div className="lg:col-span-5 bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14.5px] font-bold text-[#111827] m-0">
              {lang === 'id' ? 'Target Penjualan Bulan Ini' : 'Monthly Sales Target'}
            </h2>
            {isOwner && !editingTarget && (
              <button
                type="button"
                onClick={() => {
                  setTargetInput(String(monthlyTarget))
                  setEditingTarget(true)
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#E8ECF2] hover:border-[#1E63C6] text-[11.5px] font-semibold text-[#1E63C6] cursor-pointer"
              >
                <Pencil size={11} />
                Atur Target
              </button>
            )}
          </div>

          {editingTarget ? (
            <form onSubmit={saveTarget} className="my-4 p-3 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] space-y-2">
              <label className="block text-[12px] font-semibold text-[#111827]">
                Target Omzet Bulan Ini (Rp)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={fmtNum(targetInput)}
                  onChange={(e) => setTargetInput(e.target.value.replace(/\D/g, ''))}
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[#D1D5DB] text-[13px] tabular bg-white"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={savingTarget}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E63C6] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingTarget ? <SavingLabel saving label="Simpan" /> : (<><Check size={13} /> Simpan</>)}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTarget(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#D1D5DB] bg-white text-[12px] text-[#5B6472] cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col items-center justify-center my-2 relative">
              <svg className="w-56 h-32" viewBox="0 0 220 125">
                <path
                  d="M 20 110 A 90 90 0 0 1 200 110"
                  fill="none"
                  stroke="#EAEFF5"
                  strokeWidth="18"
                  strokeDasharray="4 4"
                />
                <path
                  d="M 20 110 A 90 90 0 0 1 200 110"
                  fill="none"
                  stroke="#1D7AFC"
                  strokeWidth="18"
                  strokeDasharray={arcLen}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="text-center -mt-12">
                <div className="text-[28px] font-bold text-[#111827] tabular leading-none">
                  {targetPctRaw.toFixed(1)}%
                </div>
                <div className="text-[11.5px] text-[#5B6472] mt-1">
                  Target: <strong className="text-[#111827]">{formatCompactRp(monthlyTarget)}</strong>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#E8ECF2] mt-2">
            <div>
              <div className="text-[11.5px] text-[#5B6472]">Total Transaksi</div>
              <div className="text-[15px] font-bold text-[#111827] tabular mt-0.5">
                {dash?.month_invoice_count ?? 0} Nota
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11.5px] text-[#5B6472]">Omzet Berjalan</div>
              <div className="text-[15px] font-bold text-[#1D7AFC] tabular mt-0.5">
                {formatCompactRp(monthSales)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Bottom 3-Column Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Col 1: Aktivitas Terbaru */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-bold text-[#111827] m-0">
              {lang === 'id' ? 'Aktivitas Terbaru' : 'Recent Activity'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1E63C6] bg-transparent border-0 cursor-pointer"
            >
              Semua <ArrowRight size={13} />
            </button>
          </div>
          {!dash || (dash.recent_activities ?? []).length === 0 ? (
            <div className="text-[12.5px] text-[#5B6472] py-6 text-center">
              Belum ada aktivitas terbaru.
            </div>
          ) : (
            <div className="space-y-2.5">
              {dash.recent_activities.map((act) => {
                const badgeStyle =
                  act.kind === 'stock_in'
                    ? 'bg-[#F5F3FF] text-[#7C3AED]'
                    : act.kind === 'stock_out'
                    ? 'bg-[#FEF2F2] text-[#DC2626]'
                    : act.kind === 'dp'
                    ? 'bg-[#FFFBEB] text-[#D97706]'
                    : act.kind === 'settlement'
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#EFF6FF] text-[#1D7AFC]'
                const badgeLabel =
                  act.kind === 'stock_in'
                    ? '+'
                    : act.kind === 'stock_out'
                    ? '−'
                    : act.kind === 'dp'
                    ? 'DP'
                    : act.kind === 'settlement'
                    ? '✓'
                    : 'Rp'
                return (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-2.5 py-1.5 border-b border-[#F1F5F9] last:border-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-full text-[11px] font-bold grid place-items-center shrink-0 ${badgeStyle}`}
                      >
                        {badgeLabel}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[#111827] truncate">
                          {act.title}
                        </div>
                        <div className="text-[11px] text-[#5B6472] truncate">{act.subtitle}</div>
                      </div>
                    </div>
                    <span className="text-[11px] text-[#5B6472] tabular shrink-0">
                      {act.time_label}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Col 2: Barang Terlaris */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-bold text-[#111827] m-0">
              {lang === 'id' ? 'Barang Terlaris' : 'Top Products'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('items')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1E63C6] bg-transparent border-0 cursor-pointer"
            >
              {t.dash_manage_items} <ArrowRight size={13} />
            </button>
          </div>
          {!dash || (dash.top_products ?? []).length === 0 ? (
            <div className="text-[12.5px] text-[#5B6472] py-6 text-center">
              Belum ada data penjualan barang.
            </div>
          ) : (
            <div className="space-y-2.5">
              {dash.top_products.map((p) => (
                <div
                  key={p.variant_id}
                  className="flex items-center justify-between gap-2.5 py-1.5 border-b border-[#F1F5F9] last:border-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] grid place-items-center text-[#1E63C6] shrink-0">
                      <TrendingUp size={14} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[#111827] truncate">
                        {p.product_name} — {p.variant_name}
                      </div>
                      <div className="text-[11px] text-[#5B6472] font-mono">{p.code}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[12.5px] font-bold text-[#111827] tabular">
                      {formatCompactRp(p.total_sales)}
                    </div>
                    <div className="text-[11px] text-[#5B6472] tabular">{fmtNum(p.qty_sold)} Terjual</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Col 3: Peringatan & Piutang */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-bold text-[#111827] m-0">
              {lang === 'id' ? 'Peringatan & Piutang' : 'Alerts & Receivables'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1E63C6] bg-transparent border-0 cursor-pointer"
            >
              {t.dash_view_receivables} <ArrowRight size={13} />
            </button>
          </div>
          <div className="space-y-2">
            {/* Alert 1: Piutang */}
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="w-full text-left flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold text-[#B91C1C] truncate">
                  {receivables.length > 0
                    ? `Piutang ${receivables[0].customer_name || 'Pelanggan'}`
                    : 'Tidak Ada Piutang Aktif'}
                </div>
                <div className="text-[11px] text-[#7F1D1D] truncate tabular">
                  {receivables.length > 0
                    ? `Sisa ${rp(receivables[0].remaining)} (${receivables.length} nota aktif)`
                    : 'Semua transaksi penjualan sudah lunas'}
                </div>
              </div>
              <ArrowRight size={14} className="text-[#B91C1C] shrink-0" />
            </button>

            {/* Alert 2: Stok Menipis */}
            <button
              type="button"
              onClick={() => onNavigate('items')}
              className="w-full text-left flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold text-[#B45309] truncate">
                  {lowStockVariants.length > 0
                    ? `Stok ${lowStockVariants[0].productName} Menipis`
                    : 'Stok Gudang Aman'}
                </div>
                <div className="text-[11px] text-[#78350F] truncate tabular">
                  {lowStockVariants.length > 0
                    ? `Tersisa ${lowStockVariants[0].stock} ${lowStockVariants[0].unit} (${lowStockVariants.length} varian ≤ 2)`
                    : 'Semua varian memiliki stok > 2'}
                </div>
              </div>
              <ArrowRight size={14} className="text-[#B45309] shrink-0" />
            </button>

            {/* Alert 3: Kas Hari Ini */}
            <button
              type="button"
              onClick={() => onNavigate(isOwner ? 'reports' : 'sales')}
              className="w-full text-left flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold text-[#15803D] truncate">
                  Kas Masuk Hari Ini
                </div>
                <div className="text-[11px] text-[#14532D] truncate tabular">
                  Cash {formatCompactRp(dash?.today_cash ?? 0)} · Transfer{' '}
                  {formatCompactRp(dash?.today_transfer ?? 0)} · QRIS{' '}
                  {formatCompactRp(dash?.today_qris ?? 0)}
                </div>
              </div>
              <CreditCard size={14} className="text-[#15803D] shrink-0" />
            </button>

            {/* Alert 4: Pengeluaran Hari Ini (Owner) */}
            {isOwner && (
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="w-full text-left flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-[#1E40AF] truncate">
                    Pengeluaran Hari Ini
                  </div>
                  <div className="text-[11px] text-[#1E3A8A] truncate tabular">
                    Total biaya operasional: {rp(dash?.today_expenses ?? 0)}
                  </div>
                </div>
                <ArrowRight size={14} className="text-[#1E40AF] shrink-0" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Peringatan stok habis & menipis */}
      {lowStockVariants.length > 0 && (
        <div className="bg-white border border-[#FDE68A] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-[14px] font-bold text-[#111827] m-0 inline-flex items-center gap-1.5">
              <AlertTriangle size={15} className="text-[#D97706]" />
              Stok Habis &amp; Menipis ({lowStockVariants.length} varian)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('items')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1E63C6] bg-transparent border-0 cursor-pointer"
            >
              Kelola Barang <ArrowRight size={13} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {lowStockVariants.slice(0, 8).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onNavigate('items')}
                className={`text-left p-3 rounded-xl border cursor-pointer ${
                  v.stock <= 0
                    ? 'bg-[#FEF2F2] border-[#FECACA]'
                    : 'bg-[#FFFBEB] border-[#FDE68A]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[#111827] truncate">
                    {v.productName}
                    {v.variantName && v.variantName !== 'Standard' ? ` — ${v.variantName}` : ''}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                      v.stock <= 0 ? 'bg-[#DC2626] text-white' : 'bg-[#F59E0B] text-white'
                    }`}
                  >
                    {v.stock <= 0 ? 'Habis' : 'Menipis'}
                  </span>
                </div>
                <div className="text-[11.5px] text-[#5B6472] tabular mt-0.5">
                  {v.code} · sisa {fmtNum(v.stock)} {v.unit}
                </div>
              </button>
            ))}
          </div>
          {lowStockVariants.length > 8 && (
            <p className="text-[11.5px] text-[#5B6472] mt-2 mb-0">
              +{lowStockVariants.length - 8} varian lain, lihat di menu Barang &amp; Stok.
            </p>
          )}
        </div>
      )}

      {/* Category breakdown for Owner */}
      {isOwner && monthly && monthly.by_category.length > 0 && (
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-[14px] font-bold text-[#111827] m-0">
              {t.dash_top_cat} ({monthly.month})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1E63C6] bg-transparent border-0 cursor-pointer"
            >
              {t.dash_detail_report} <ArrowRight size={13} />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {monthly.by_category.map((c) => (
              <div key={c.category} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2]">
                <div className="text-[12px] font-semibold text-[#111827]">{c.category}</div>
                <div className="text-[14px] font-bold text-[#1E63C6] tabular mt-0.5">
                  {rp(c.total_sales)}
                </div>
                <div className="text-xs text-[#5B6472] tabular space-y-0.5 sm:space-y-0">
                  <span className="block sm:inline">{fmtNum(c.qty_sold)} unit</span>
                  <span className="hidden sm:inline"> · </span>
                  <span className="block sm:inline text-[#16A34A] font-medium">
                    Laba {rp(c.gross_profit)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
