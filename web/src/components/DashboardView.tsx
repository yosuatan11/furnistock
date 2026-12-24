import React, { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, BarChart3, CircleDollarSign, Package, PackageX, Pencil, ShoppingBag, Target, TrendingUp, Wallet } from 'lucide-react'
import { api, rp, todayWIB, type DashboardData, type MonthlyReport, type Product, type Sale } from '../api'
import { MoneyInput, btnPrimary, btnSecondary } from './ui/Modal'
import { dict, type Lang } from '../i18n'
import { cardCls, pageTitleCls } from './ui/primitives'

interface DashboardViewProps {
  userName: string
  products: Product[]
  sales: Sale[]
  receivables: Sale[]
  isOwner: boolean
  lang: Lang
  onNavigate: (tab: 'items' | 'sales' | 'finance' | 'reports') => void
  onToast?: (msg: string) => void
}

const COPY = {
  id: {
    subtitle: 'Pantau stok, penjualan harian & laba toko dalam satu layar.',
    todaySales: 'Penjualan hari ini',
    vsYesterday: 'vs kemarin',
    invoices: (n: number) => `${n} nota`,
    grossProfit: 'laba kotor',
    monthSales: 'Omzet bulan ini',
    ofTarget: (p: number) => `${p}% dari target`,
    noTarget: 'Target belum diatur',
    receivables: 'Piutang aktif',
    unpaidInvoices: (n: number) => (n ? `${n} nota belum lunas` : 'Semua nota sudah lunas'),
    stockValue: 'Nilai stok (modal)',
    readyStock: 'Stok siap jual',
    unitsVariants: (u: number, v: number) => `${u} unit · ${v} varian`,
    lowSuffix: (n: number) => `${n} menipis`,
    attention: 'Perlu perhatian',
    outOfStock: (n: number) => `${n} varian stok habis`,
    lowStock: (n: number) => `${n} varian stok menipis (≤ 2)`,
    oldestReceivable: (name: string, days: number) => `Piutang ${name} belum lunas ${days} hari`,
    behindTarget: (amt: string) => `Omzet tertinggal ${amt} dari jalur target`,
    revenueChart: 'Omzet 8 bulan terakhir',
    noRevenue: 'Belum ada penjualan dalam 8 bulan terakhir.',
    revenue: 'Omzet',
    stockIn: 'Barang masuk',
    stockOut: 'Barang terjual',
    units: 'unit',
    target: 'Target bulan ini',
    setTarget: 'Atur target',
    targetLabel: 'Target omzet bulan ini (Rp)',
    save: 'Simpan',
    cancel: 'Batal',
    noTargetBody: 'Atur target omzet bulanan untuk melihat progres dan jalur pencapaian.',
    noTargetStaff: 'Owner belum mengatur target bulan ini.',
    expectedNow: (p: number) => `Jalur hari ini ${p}%`,
    onTrack: 'Sesuai jalur',
    ahead: (amt: string) => `Di atas jalur ${amt}`,
    behind: (amt: string) => `Tertinggal ${amt}`,
    reached: 'Target tercapai',
    transactions: 'Transaksi',
    toGo: 'Kurang',
    daysLeft: 'Sisa hari',
    recent: 'Aktivitas terbaru',
    all: 'Semua',
    noActivity: 'Belum ada aktivitas terbaru.',
    topProducts: 'Barang terlaris',
    thisMonth: 'Bulan ini',
    allTime: 'Sepanjang waktu',
    noTop: 'Belum ada data penjualan barang.',
    sold: 'terjual',
    cashToday: 'Kas hari ini',
    cashIn: 'Kas masuk',
    expenses: 'Pengeluaran',
    net: 'Bersih',
    details: 'Detail',
    targetInvalid: 'Masukkan nominal target yang valid',
    targetSaved: 'Target penjualan bulanan diperbarui',
    targetFailed: 'Gagal menyimpan target',
    unit: 'unit',
    profit: 'Laba',
    walkIn: 'Pelanggan umum',
  },
  en: {
    subtitle: 'Track stock, daily sales & store profit on one screen.',
    todaySales: "Today's Sales",
    vsYesterday: 'vs yesterday',
    invoices: (n: number) => `${n} invoice${n === 1 ? '' : 's'}`,
    grossProfit: 'gross profit',
    monthSales: 'Revenue this month',
    ofTarget: (p: number) => `${p}% of target`,
    noTarget: 'No target set',
    receivables: 'Open receivables',
    unpaidInvoices: (n: number) => (n ? `${n} unpaid invoice${n === 1 ? '' : 's'}` : 'All invoices are paid'),
    stockValue: 'Stock value (Cost)',
    readyStock: 'Ready stock',
    unitsVariants: (u: number, v: number) => `${u} units · ${v} variants`,
    lowSuffix: (n: number) => `${n} low`,
    attention: 'Needs attention',
    outOfStock: (n: number) => `${n} variant${n === 1 ? '' : 's'} out of stock`,
    lowStock: (n: number) => `${n} variant${n === 1 ? '' : 's'} low on stock (≤ 2)`,
    oldestReceivable: (name: string, days: number) => `${name}'s invoice unpaid for ${days} days`,
    behindTarget: (amt: string) => `Revenue ${amt} behind target pace`,
    revenueChart: 'Revenue, Last 8 Months',
    noRevenue: 'No sales in the last 8 months yet.',
    revenue: 'Revenue',
    stockIn: 'Stock received',
    stockOut: 'Units sold',
    units: 'units',
    target: 'Target this month',
    setTarget: 'Set target',
    targetLabel: 'Revenue target this month (Rp)',
    save: 'Save',
    cancel: 'Cancel',
    noTargetBody: 'Set a monthly revenue target to track progress and pace.',
    noTargetStaff: 'The owner has not set a target this month.',
    expectedNow: (p: number) => `Pace today ${p}%`,
    onTrack: 'On pace',
    ahead: (amt: string) => `Ahead by ${amt}`,
    behind: (amt: string) => `Behind by ${amt}`,
    reached: 'Target reached',
    transactions: 'Transactions',
    toGo: 'To go',
    daysLeft: 'Days left',
    recent: 'Recent activity',
    all: 'All',
    noActivity: 'No recent activity yet.',
    topProducts: 'Top products',
    thisMonth: 'This month',
    allTime: 'All time',
    noTop: 'No product sales yet.',
    sold: 'sold',
    cashToday: 'Cash today',
    cashIn: 'Cash in',
    expenses: 'Expenses',
    net: 'Net',
    details: 'Details',
    targetInvalid: 'Enter a valid target amount',
    targetSaved: 'Monthly sales target updated',
    targetFailed: 'Failed to save target',
    unit: 'unit',
    profit: 'Profit',
    walkIn: 'Walk-in customer',
  },
}

const MONTH_LABELS_EN: Record<string, string> = {
  Jan: 'Jan',
  Feb: 'Feb',
  Mar: 'Mar',
  Apr: 'Apr',
  Mei: 'May',
  Jun: 'Jun',
  Jul: 'Jul',
  Agu: 'Aug',
  Sep: 'Sep',
  Okt: 'Oct',
  Nov: 'Nov',
  Des: 'Dec',
}

// Activity titles come from the server in Indonesian; translate their known prefixes.
const ACTIVITY_EN: Array<[string, string]> = [
  ['Stok masuk', 'Stock in'],
  ['Stok keluar', 'Stock out'],
  ['Retur barang', 'Return'],
  ['DP / Cicilan', 'Deposit'],
  ['Pelunasan', 'Settlement'],
  ['Penjualan ke', 'Sale to'],
  ['Penjualan', 'Sale'],
  ['Pelanggan', 'Customer'],
]
function localizeActivity(text: string, lang: Lang): string {
  if (lang === 'id') return text
  let out = text
  for (const [idText, enText] of ACTIVITY_EN) out = out.replace(idText, enText)
  return out.replace(/(\d+) unit\b/, (m, n) => (n === '1' ? m : `${n} units`))
}

function formatCompactRp(n: number): string {
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1_000_000_000) return `${sign}Rp${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`
  if (abs >= 1_000_000) return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace('.', ',')}jt`
  if (abs >= 1_000) return `${sign}Rp${Math.round(abs / 1_000)}rb`
  return rp(n)
}

function formatAxisRp(n: number): string {
  if (n >= 1_000_000_000) return `${+(n / 1_000_000_000).toFixed(1)}M`
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}jt`
  if (n >= 1_000) return `${Math.round(n / 1_000)}rb`
  return String(n)
}

/** Rounds up to 1, 2 or 5 × 10^k so axis ticks land on readable numbers. */
function niceCeil(n: number): number {
  if (n <= 0) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(n)))
  const f = n / exp
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp
}

function daysBetween(fromISO: string, toISO: string): number {
  const a = new Date(fromISO + 'T00:00:00')
  const b = new Date(toISO + 'T00:00:00')
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000))
}

const card = cardCls
const cardHead = 'flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[#E3E8EE]'
const cardTitle = 'text-[16px] font-semibold text-[#16202A] m-0'
const headLink = 'shrink-0 whitespace-nowrap inline-flex items-center gap-1 min-h-8 -my-1.5 px-2 -mr-2 rounded-md hover:bg-[#F3F8FC] text-[12px] font-semibold text-[#1769AA] bg-transparent border-0 cursor-pointer'

export const DashboardView: React.FC<DashboardViewProps> = ({ userName, products, sales, receivables, isOwner, lang, onNavigate, onToast }) => {
  const t = dict[lang]
  const c = COPY[lang]
  const today = todayWIB()
  const month = today.slice(0, 7)

  const [dash, setDash] = useState<DashboardData | null>(null)
  const [monthly, setMonthly] = useState<MonthlyReport | null>(null)
  const [activeBarIdx, setActiveBarIdx] = useState<number | null>(null)
  const [editingTarget, setEditingTarget] = useState(false)
  const [targetInput, setTargetInput] = useState('')
  const [savingTarget, setSavingTarget] = useState(false)

  // Refetch whenever any transaction list changes (new arrays on every mutation),
  // so partial payments and edits are reflected, not only new records.
  useEffect(() => {
    let cancelled = false
    api
      .getDashboard(today, month)
      .then((d) => {
        if (cancelled) return
        setDash(d)
        setActiveBarIdx((prev) => prev ?? ((d.monthly_trend?.length ?? 0) > 0 ? d.monthly_trend.length - 1 : null))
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
  }, [isOwner, today, month, sales, products, receivables])

  // ---- KPI derivations ----
  const todayDelta = useMemo(() => {
    if (!dash || dash.yesterday_sales <= 0) return null
    return Math.round(((dash.today_sales - dash.yesterday_sales) / dash.yesterday_sales) * 100)
  }, [dash])

  const monthSales = dash?.month_sales ?? 0
  const targetSet = Boolean(dash?.monthly_target_set)
  const monthlyTarget = targetSet ? dash!.monthly_target : 0
  const targetPctRaw = targetSet && monthlyTarget > 0 ? (monthSales / monthlyTarget) * 100 : 0
  const targetPct = Math.round(targetPctRaw)

  const dayOfMonth = Number(today.slice(8, 10))
  const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()
  const daysLeft = daysInMonth - dayOfMonth
  const expectedPct = Math.round((dayOfMonth / daysInMonth) * 100)
  const expectedAmount = targetSet ? Math.round((monthlyTarget * dayOfMonth) / daysInMonth) : 0
  const paceGap = monthSales - expectedAmount

  const oldestReceivable = useMemo(() => {
    const open = receivables.filter((s) => s.status !== 'void' && s.remaining > 0)
    if (open.length === 0) return null
    const oldest = [...open].sort((a, b) => a.sale_date.localeCompare(b.sale_date))[0]
    return { sale: oldest, days: daysBetween(oldest.sale_date, today) }
  }, [receivables, today])

  const lowOnly = dash ? dash.low_stock_count - dash.out_of_stock_count : 0

  const attention: Array<{ key: string; tone: 'danger' | 'warning'; icon: React.ReactNode; text: string; go: () => void }> = []
  if (dash) {
    if (dash.out_of_stock_count > 0)
      attention.push({ key: 'oos', tone: 'danger', icon: <PackageX size={15} />, text: c.outOfStock(dash.out_of_stock_count), go: () => onNavigate('items') })
    if (lowOnly > 0) attention.push({ key: 'low', tone: 'warning', icon: <Package size={15} />, text: c.lowStock(lowOnly), go: () => onNavigate('items') })
    if (oldestReceivable && oldestReceivable.days >= 7)
      attention.push({
        key: 'ar',
        tone: oldestReceivable.days >= 30 ? 'danger' : 'warning',
        icon: <Wallet size={15} />,
        text: c.oldestReceivable(oldestReceivable.sale.customer_name || c.walkIn, oldestReceivable.days),
        go: () => onNavigate('finance'),
      })
    if (targetSet && dayOfMonth >= 7 && paceGap < -monthlyTarget * 0.1)
      attention.push({ key: 'pace', tone: 'warning', icon: <Target size={15} />, text: c.behindTarget(formatCompactRp(-paceGap)), go: () => onNavigate('reports') })
  }

  // ---- Chart ----
  const trend = dash?.monthly_trend ?? []
  const hasRevenue = trend.some((pt) => pt.sales_amount > 0)
  const axisMax = niceCeil(Math.max(...trend.map((pt) => pt.sales_amount), 1))
  const selectedPoint = activeBarIdx !== null && trend[activeBarIdx] ? trend[activeBarIdx] : (trend[trend.length - 1] ?? null)
  const monthLabel = (l: string) => (lang === 'en' ? (MONTH_LABELS_EN[l] ?? l) : l)

  // ---- Gauge ----
  const arcLen = Math.PI * 90
  const dashOffset = arcLen * (1 - Math.min(100, targetPctRaw) / 100)
  const paceAngle = Math.PI * (1 - expectedPct / 100)
  const paceX = 110 + 90 * Math.cos(paceAngle)
  const paceY = 110 - 90 * Math.sin(paceAngle)

  const cashIn = (dash?.today_cash ?? 0) + (dash?.today_transfer ?? 0) + (dash?.today_qris ?? 0)

  async function saveTarget(e: React.FormEvent) {
    e.preventDefault()
    const parsed = parseInt(targetInput.replace(/\D/g, ''), 10)
    if (!parsed || parsed <= 0) {
      onToast?.(c.targetInvalid)
      return
    }
    setSavingTarget(true)
    try {
      const res = await api.setMonthlyTarget(parsed)
      setDash((prev) => (prev ? { ...prev, monthly_target: res.monthly_target, monthly_target_set: true } : prev))
      setEditingTarget(false)
      onToast?.(c.targetSaved)
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : c.targetFailed)
    } finally {
      setSavingTarget(false)
    }
  }

  const skeleton = <span className="inline-block h-6 w-24 rounded bg-[#E3E8EE] animate-pulse" />

  const kpi = (opts: {
    label: string
    icon: React.ReactNode
    iconTone: string
    value: React.ReactNode
    valueTone?: string
    chip?: React.ReactNode
    foot: React.ReactNode
    onClick: () => void
  }) => (
    <button
      type="button"
      onClick={opts.onClick}
      className={`${card} text-left hover:border-[#1769AA] transition-colors p-3.5 sm:p-4 cursor-pointer flex flex-col justify-between min-w-0`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-[#556270] truncate">{opts.label}</span>
        <span className={`w-7 h-7 rounded-full grid place-items-center shrink-0 ${opts.iconTone}`}>{opts.icon}</span>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 mt-2">
        <span className={`text-[19px] sm:text-[22px] font-bold tabular tracking-tight ${opts.valueTone ?? 'text-[#16202A]'}`}>{dash ? opts.value : skeleton}</span>
        {dash && opts.chip}
      </div>
      <div className="text-[11.5px] text-[#556270] mt-1.5 tabular line-clamp-2 sm:truncate">{dash ? opts.foot : '\u00a0'}</div>
    </button>
  )

  return (
    <div className="space-y-4">
      <div>
        <h1 className={pageTitleCls}>
          {lang === 'id' ? 'Halo' : 'Hello'}, {userName.split(' ')[0]}
        </h1>
        <p className="text-[12.5px] text-[#556270] m-0 mt-1 leading-relaxed">
          {new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())} · {c.subtitle}
        </p>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
        {kpi({
          label: c.todaySales,
          icon: <ShoppingBag size={14} />,
          iconTone: 'bg-[#E3EFF8] text-[#1769AA]',
          value: formatCompactRp(dash?.today_sales ?? 0),
          chip:
            todayDelta !== null ? (
              <span
                title={c.vsYesterday}
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular ${todayDelta >= 0 ? 'bg-[#ECFDF3] text-[#15803D]' : 'bg-[#FEF2F2] text-[#B91C1C]'}`}
              >
                {todayDelta >= 0 ? '+' : '−'}
                {Math.abs(todayDelta)}% {c.vsYesterday}
              </span>
            ) : null,
          foot: (
            <>
              {c.invoices(dash?.today_invoice_count ?? 0)}
              {isOwner ? ` · ${c.grossProfit} ${formatCompactRp(dash?.today_gross_profit ?? 0)}` : ''}
            </>
          ),
          onClick: () => onNavigate(isOwner ? 'reports' : 'sales'),
        })}

        {kpi({
          label: c.monthSales,
          icon: <TrendingUp size={14} />,
          iconTone: 'bg-[#ECFDF3] text-[#15803D]',
          value: formatCompactRp(monthSales),
          foot: targetSet ? (
            <span className={targetPctRaw >= expectedPct ? 'text-[#15803D] font-medium' : ''}>
              {c.ofTarget(targetPct)} · {c.invoices(dash?.month_invoice_count ?? 0)}
            </span>
          ) : (
            <>
              {c.noTarget} · {c.invoices(dash?.month_invoice_count ?? 0)}
            </>
          ),
          onClick: () => onNavigate(isOwner ? 'reports' : 'sales'),
        })}

        {kpi({
          label: c.receivables,
          icon: <Wallet size={14} />,
          iconTone: (dash?.total_receivable ?? 0) > 0 ? 'bg-[#FFFBEB] text-[#B45309]' : 'bg-[#F3F5F7] text-[#556270]',
          value: formatCompactRp(dash?.total_receivable ?? 0),
          valueTone: (dash?.total_receivable ?? 0) > 0 ? 'text-[#B45309]' : 'text-[#16202A]',
          foot: c.unpaidInvoices(dash?.receivable_count ?? 0),
          onClick: () => onNavigate('finance'),
        })}

        {kpi({
          label: isOwner ? c.stockValue : c.readyStock,
          icon: <Package size={14} />,
          iconTone: 'bg-[#F5F3FF] text-[#7C3AED]',
          value: isOwner ? formatCompactRp(dash?.total_stock_value ?? 0) : `${dash?.total_stock_units ?? 0} ${c.units}`,
          foot: (
            <>
              {c.unitsVariants(dash?.total_stock_units ?? 0, dash?.total_product_count ?? 0)}
              {(dash?.low_stock_count ?? 0) > 0 && (
                <>
                  {' '}
                  <span className="text-[#B45309] font-medium whitespace-nowrap">· {c.lowSuffix(dash!.low_stock_count)}</span>
                </>
              )}
            </>
          ),
          onClick: () => onNavigate('items'),
        })}
      </div>

      {/* Needs attention: only rendered when something is actually wrong */}
      {attention.length > 0 && (
        <section aria-label={c.attention} className={`${card} px-4 py-3 flex flex-col md:flex-row md:items-center gap-2.5 md:gap-4`}>
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-7 h-7 rounded-full bg-[#FFFBEB] text-[#B45309] grid place-items-center">
              <AlertTriangle size={14} />
            </span>
            <h2 className="m-0 text-[14px] font-semibold text-[#16202A]">{c.attention}</h2>
          </div>
          <ul className="list-none m-0 p-0 flex flex-wrap gap-2 min-w-0">
            {attention.map((a) => (
              <li key={a.key}>
                <button
                  type="button"
                  onClick={a.go}
                  className={`inline-flex items-center gap-2 h-8 px-3 rounded-lg border text-[12.5px] font-medium cursor-pointer max-w-full ${
                    a.tone === 'danger' ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2]' : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E] hover:bg-[#FEF3C7]'
                  }`}
                >
                  {a.icon}
                  <span className="truncate">{a.text}</span>
                  <ArrowRight size={13} className="shrink-0 opacity-70" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Chart + target */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`lg:col-span-7 ${card} flex flex-col`}>
          <div className={cardHead}>
            <h2 className={cardTitle}>{c.revenueChart}</h2>
            {isOwner && (
              <button type="button" onClick={() => onNavigate('reports')} className={headLink}>
                {c.details} <ArrowRight size={13} />
              </button>
            )}
          </div>

          <div className="p-4 flex-1 flex flex-col">
            {!dash ? (
              <div className="h-52 rounded-xl bg-[#F3F5F7] animate-pulse" />
            ) : !hasRevenue ? (
              <div className="h-52 grid place-items-center text-center">
                <div>
                  <span className="mx-auto w-11 h-11 rounded-full bg-[#F3F5F7] text-[#8A96A3] grid place-items-center">
                    <BarChart3 size={20} />
                  </span>
                  <p className="mt-3 mb-0 text-[12.5px] text-[#556270]">{c.noRevenue}</p>
                </div>
              </div>
            ) : (
              <div className="flex items-stretch gap-3 h-52">
                <div className="flex flex-col justify-between text-[10.5px] text-[#556270] tabular pb-6 text-right shrink-0 w-9">
                  {[1, 0.75, 0.5, 0.25, 0].map((f) => (
                    <span key={f} className="leading-none">
                      {f === 0 ? '0' : formatAxisRp(axisMax * f)}
                    </span>
                  ))}
                </div>
                <div className="relative flex-1 pb-6">
                  <div className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between pointer-events-none" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <div key={i} className={`border-t ${i === 4 ? 'border-[#D3DAE2]' : 'border-dashed border-[#E3E8EE]'}`} />
                    ))}
                  </div>
                  <div className="relative h-full grid grid-cols-8 gap-1.5 sm:gap-3">
                    {trend.map((pt, idx) => {
                      const h = pt.sales_amount > 0 ? Math.max(2, (pt.sales_amount / axisMax) * 100) : 0
                      const active = selectedPoint?.month === pt.month
                      return (
                        <button
                          key={pt.month}
                          type="button"
                          onMouseEnter={() => setActiveBarIdx(idx)}
                          onFocus={() => setActiveBarIdx(idx)}
                          onClick={() => setActiveBarIdx(idx)}
                          aria-label={`${c.revenue} ${monthLabel(pt.label)}: ${rp(pt.sales_amount)}`}
                          aria-pressed={active}
                          className={`group relative h-full flex items-end justify-center rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
                            active ? 'bg-[#F3F7FB]' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <span
                            className={`w-[60%] max-w-[34px] rounded-t-md transition-colors ${active ? 'bg-[#1769AA]' : 'bg-[#A9CBE6] group-hover:bg-[#5B9BD0]'}`}
                            style={{ height: `${h}%` }}
                          />
                          <span className={`absolute -bottom-6 text-[11px] tabular ${active ? 'font-semibold text-[#16202A]' : 'text-[#556270]'}`}>{monthLabel(pt.label)}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {dash && selectedPoint && (
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F8FAFC] border border-[#E3E8EE] px-3 py-2.5 text-[12px]">
                <div className="min-w-0">
                  <div className="text-[11.5px] text-[#556270] truncate">
                    {c.revenue} {monthLabel(selectedPoint.label)}
                  </div>
                  <div className="font-bold text-[#1769AA] tabular truncate">{rp(selectedPoint.sales_amount)}</div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11.5px] text-[#556270] truncate">{c.stockOut}</div>
                  <div className="font-semibold text-[#16202A] tabular">
                    {selectedPoint.stock_out_qty} {c.units}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11.5px] text-[#556270] truncate">{c.stockIn}</div>
                  <div className="font-semibold text-[#16202A] tabular">
                    {selectedPoint.stock_in_qty} {c.units}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={`lg:col-span-5 ${card} flex flex-col`}>
          <div className={cardHead}>
            <h2 className={cardTitle}>{c.target}</h2>
            {isOwner && !editingTarget && targetSet && (
              <button
                type="button"
                onClick={() => {
                  setTargetInput(String(monthlyTarget))
                  setEditingTarget(true)
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#E3E8EE] hover:border-[#1769AA] text-[11.5px] font-semibold text-[#1769AA] cursor-pointer"
              >
                <Pencil size={11} />
                {c.setTarget}
              </button>
            )}
          </div>

          <div className="p-4 flex-1 flex flex-col">
            {editingTarget ? (
              <form onSubmit={saveTarget} className="my-auto p-3 rounded-xl bg-[#F8FAFC] border border-[#E3E8EE] space-y-2">
                <label htmlFor="dash-target" className="block text-[12px] font-semibold text-[#16202A]">
                  {c.targetLabel}
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <MoneyInput id="dash-target" value={Number(targetInput) || 0} onChange={(v) => setTargetInput(String(v))} />
                  </div>
                  <button type="submit" disabled={savingTarget} className={btnPrimary}>
                    {c.save}
                  </button>
                  <button type="button" onClick={() => setEditingTarget(false)} className={btnSecondary}>
                    {c.cancel}
                  </button>
                </div>
              </form>
            ) : !dash ? (
              <div className="h-40 rounded-xl bg-[#F3F5F7] animate-pulse" />
            ) : !targetSet ? (
              <div className="my-auto py-6 text-center">
                <span className="mx-auto w-11 h-11 rounded-full bg-[#E3EFF8] text-[#1769AA] grid place-items-center">
                  <Target size={20} />
                </span>
                <p className="mt-3 mb-0 text-[13.5px] font-medium text-[#16202A]">{c.noTarget}</p>
                <p className="mt-1 mb-0 text-[12.5px] text-[#556270] max-w-[280px] mx-auto">{isOwner ? c.noTargetBody : c.noTargetStaff}</p>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setTargetInput('')
                      setEditingTarget(true)
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-gradient-to-b from-[#2580C6] to-[#1769AA] text-white text-[12.5px] font-semibold cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                  >
                    <Target size={14} />
                    {c.setTarget}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-col items-center">
                  <svg className="w-56 h-32" viewBox="0 0 220 125" role="img" aria-label={c.ofTarget(targetPct)}>
                    <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="#EAEFF5" strokeWidth="18" strokeLinecap="round" />
                    <path
                      d="M 20 110 A 90 90 0 0 1 200 110"
                      fill="none"
                      stroke={targetPctRaw >= 100 ? '#16A34A' : '#1769AA'}
                      strokeWidth="18"
                      strokeDasharray={arcLen}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="round"
                    />
                    {/* Expected-pace marker */}
                    <circle cx={paceX} cy={paceY} r="5" fill="#fff" stroke="#16202A" strokeWidth="2" />
                  </svg>
                  <div className="text-center -mt-12">
                    <div className="text-[30px] font-bold text-[#16202A] tabular leading-none">{targetPct}%</div>
                    <div className="text-[11.5px] text-[#556270] mt-1 tabular">
                      {formatCompactRp(monthSales)} / {formatCompactRp(monthlyTarget)}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5 text-[#556270]">
                      <span className="w-2.5 h-2.5 rounded-full border-2 border-[#16202A] bg-white" aria-hidden="true" />
                      {c.expectedNow(expectedPct)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border font-semibold tabular ${
                        targetPctRaw >= 100
                          ? 'bg-[#ECFDF3] border-[#BBF7D0] text-[#15803D]'
                          : paceGap >= 0
                            ? 'bg-[#ECFDF3] border-[#BBF7D0] text-[#15803D]'
                            : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                      }`}
                    >
                      {targetPctRaw >= 100
                        ? c.reached
                        : Math.abs(paceGap) < monthlyTarget * 0.01
                          ? c.onTrack
                          : paceGap > 0
                            ? c.ahead(formatCompactRp(paceGap))
                            : c.behind(formatCompactRp(-paceGap))}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#E3E8EE] mt-auto">
                  <div>
                    <div className="text-[11.5px] text-[#556270]">{c.transactions}</div>
                    <div className="text-[15px] font-bold text-[#16202A] tabular mt-0.5">{dash.month_invoice_count}</div>
                  </div>
                  <div>
                    <div className="text-[11.5px] text-[#556270]">{c.toGo}</div>
                    <div className="text-[15px] font-bold text-[#16202A] tabular mt-0.5">{formatCompactRp(Math.max(0, monthlyTarget - monthSales))}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11.5px] text-[#556270]">{c.daysLeft}</div>
                    <div className="text-[15px] font-bold text-[#16202A] tabular mt-0.5">{daysLeft}</div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Bottom row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent activity */}
        <div className={card}>
          <div className={cardHead}>
            <h2 className={cardTitle}>{c.recent}</h2>
            <button type="button" onClick={() => onNavigate('sales')} className={headLink}>
              {c.all} <ArrowRight size={13} />
            </button>
          </div>
          <div className="p-4">
            {!dash || (dash.recent_activities ?? []).length === 0 ? (
              <div className="text-[12.5px] text-[#556270] py-6 text-center">{c.noActivity}</div>
            ) : (
              <ul className="list-none m-0 p-0">
                {dash.recent_activities.map((act) => {
                  const tone =
                    act.kind === 'stock_in'
                      ? 'bg-[#F5F3FF] text-[#7C3AED]'
                      : act.kind === 'stock_out'
                        ? 'bg-[#FEF2F2] text-[#DC2626]'
                        : act.kind === 'dp'
                          ? 'bg-[#FFFBEB] text-[#B45309]'
                          : act.kind === 'settlement'
                            ? 'bg-[#ECFDF3] text-[#15803D]'
                            : 'bg-[#E3EFF8] text-[#1769AA]'
                  const badge = act.kind === 'stock_in' ? '+' : act.kind === 'stock_out' ? '−' : act.kind === 'dp' ? 'DP' : act.kind === 'settlement' ? '✓' : 'Rp'
                  return (
                    <li key={act.id} className="flex items-center justify-between gap-2.5 py-2 border-b border-[#EBEFF3] last:border-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`w-7 h-7 rounded-full text-[11px] font-bold grid place-items-center shrink-0 ${tone}`}>{badge}</span>
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold text-[#16202A] truncate">{localizeActivity(act.title, lang)}</div>
                          <div className="text-[11px] text-[#556270] truncate">{localizeActivity(act.subtitle, lang)}</div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#556270] tabular shrink-0">{act.time_label}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Top products */}
        <div className={card}>
          <div className={cardHead}>
            <div className="flex items-center gap-2 min-w-0">
              <h2 className={cardTitle}>{c.topProducts}</h2>
              {dash && (dash.top_products ?? []).length > 0 && (
                <span
                  className={`px-1.5 h-5 inline-flex items-center rounded-md text-[11px] font-medium whitespace-nowrap ${
                    dash.top_products_scope === 'all' ? 'bg-[#FFFBEB] text-[#B45309]' : 'bg-[#F3F5F7] text-[#556270]'
                  }`}
                >
                  {dash.top_products_scope === 'all' ? c.allTime : c.thisMonth}
                </span>
              )}
            </div>
            <button type="button" onClick={() => onNavigate('items')} className={headLink}>
              {t.dash_manage_items} <ArrowRight size={13} />
            </button>
          </div>
          <div className="p-4">
            {!dash || (dash.top_products ?? []).length === 0 ? (
              <div className="text-[12.5px] text-[#556270] py-6 text-center">{c.noTop}</div>
            ) : (
              <ol className="list-none m-0 p-0">
                {dash.top_products.map((p, i) => (
                  <li key={p.variant_id} className="flex items-center justify-between gap-2.5 py-2 border-b border-[#EBEFF3] last:border-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-[#F3F5F7] text-[#414D5A] grid place-items-center text-[12px] font-bold tabular shrink-0">{i + 1}</span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[#16202A] truncate">
                          {p.product_name}
                          {p.variant_name && p.variant_name !== 'Standard' ? ` · ${p.variant_name}` : ''}
                        </div>
                        <div className="text-[11px] text-[#556270] font-mono">{p.code}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[12.5px] font-bold text-[#16202A] tabular">{formatCompactRp(p.total_sales)}</div>
                      <div className="text-[11px] text-[#556270] tabular">
                        {p.qty_sold} {c.sold}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* Cash today (neutral summary) */}
        <div className={card}>
          <div className={cardHead}>
            <h2 className={cardTitle}>{c.cashToday}</h2>
            <button type="button" onClick={() => onNavigate(isOwner ? 'reports' : 'sales')} className={headLink}>
              {c.details} <ArrowRight size={13} />
            </button>
          </div>
          <div className="p-4">
            {!dash ? (
              <div className="h-32 rounded-xl bg-[#F3F5F7] animate-pulse" />
            ) : (
              <dl className="m-0 text-[12.5px]">
                {[
                  ['Cash', dash.today_cash],
                  ['Transfer', dash.today_transfer],
                  ['QRIS', dash.today_qris],
                ].map(([label, amt]) => (
                  <div key={label as string} className="flex items-center justify-between py-1.5">
                    <dt className="text-[#556270]">{label}</dt>
                    <dd className="m-0 font-medium text-[#16202A] tabular">{rp(amt as number)}</dd>
                  </div>
                ))}
                <div className="flex items-center justify-between py-2 mt-1 border-t border-[#E3E8EE]">
                  <dt className="inline-flex items-center gap-1.5 font-semibold text-[#16202A]">
                    <CircleDollarSign size={14} className="text-[#15803D]" />
                    {c.cashIn}
                  </dt>
                  <dd className="m-0 font-bold text-[#15803D] tabular">{rp(cashIn)}</dd>
                </div>
                {isOwner && (
                  <>
                    <div className="flex items-center justify-between py-1.5">
                      <dt className="text-[#556270]">{c.expenses}</dt>
                      <dd className="m-0 font-medium text-[#DC2626] tabular">−{rp(dash.today_expenses)}</dd>
                    </div>
                    <div className="flex items-center justify-between py-2 border-t border-[#E3E8EE]">
                      <dt className="font-semibold text-[#16202A]">{c.net}</dt>
                      <dd className={`m-0 font-bold tabular ${cashIn - dash.today_expenses < 0 ? 'text-[#DC2626]' : 'text-[#16202A]'}`}>{rp(cashIn - dash.today_expenses)}</dd>
                    </div>
                  </>
                )}
              </dl>
            )}
          </div>
        </div>
      </div>

      {/* Category breakdown (owner) */}
      {isOwner && monthly && monthly.by_category.length > 0 && (
        <div className={card}>
          <div className={cardHead}>
            <div className="flex items-center gap-2 min-w-0">
              <h2 className={cardTitle}>{t.dash_top_cat}</h2>
              <span className="px-1.5 h-5 inline-flex items-center rounded-md text-[11px] font-medium whitespace-nowrap bg-[#F3F5F7] text-[#556270]">{c.thisMonth}</span>
            </div>
            <button type="button" onClick={() => onNavigate('reports')} className={headLink}>
              {t.dash_detail_report} <ArrowRight size={13} />
            </button>
          </div>
          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {monthly.by_category.map((cat) => (
              <div key={cat.category} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E3E8EE]">
                <div className="text-[12px] font-semibold text-[#16202A]">{cat.category}</div>
                <div className="text-[14px] font-bold text-[#1769AA] tabular mt-0.5">{rp(cat.total_sales)}</div>
                <div className="text-xs text-[#556270] tabular">
                  {cat.qty_sold} {c.unit} ·{' '}
                  <span className={`font-medium ${cat.gross_profit < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                    {c.profit} {rp(cat.gross_profit)}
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
