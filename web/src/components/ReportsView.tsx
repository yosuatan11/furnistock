import React, { useEffect, useState } from 'react'
import { ChartNoAxesColumn, Database, FileSpreadsheet, Lock } from 'lucide-react'
import { api, rp, todayWIB, type DailyReport, type MonthlyReport } from '../api'
import { EmptyState } from './ui/EmptyState'
import { Tabs } from './ui/Tabs'
import { btnSecondary } from './ui/Modal'
import { dict, type Lang } from '../i18n'
import { DatePicker, MonthPicker } from './DatePicker'

interface ReportsViewProps {
  isOwner: boolean
  lang: Lang
  onToast: (msg: string) => void
}

type Period = 'month' | 'day'

const card = 'bg-white border border-[#E3E8EE] rounded-2xl shadow-[0_1px_2px_rgba(22,32,42,0.04)] overflow-hidden'
const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const monthLabel = (ym: string, lang: Lang) => {
  const [y, m] = ym.split('-').map(Number)
  return `${(lang === 'id' ? MONTHS_ID : MONTHS_EN)[m - 1] ?? ''} ${y}`
}
const dateLabel = (iso: string, lang: Lang) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${((lang === 'id' ? MONTHS_ID : MONTHS_EN)[m - 1] ?? '').slice(0, 3)} ${y}`
}
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

/** One figure in the stat strip: label, number, and what the number is made of. */
const Stat: React.FC<{ label: string; value: string; note: string; tone?: 'good' | 'bad' }> = ({ label, value, note, tone }) => (
  <div className="p-4 md:px-5">
    <div className="text-[12.5px] text-[#556270]">{label}</div>
    <div
      className={`mt-1 text-[20px] md:text-[22px] font-semibold tracking-tight tabular ${tone === 'good' ? 'text-[#15803D]' : tone === 'bad' ? 'text-[#B91C1C]' : 'text-[#16202A]'}`}
    >
      {value}
    </div>
    <div className="mt-0.5 text-[12px] text-[#556270] tabular">{note}</div>
  </div>
)

// Four figures: 2×2 on phones, one row from lg up, separated by hairlines instead of separate cards.
const stripCls =
  'grid grid-cols-2 lg:grid-cols-4 [&>*]:border-[#E3E8EE] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0 lg:[&>*]:border-b-0'

export const ReportsView: React.FC<ReportsViewProps> = ({ isOwner, lang, onToast }) => {
  const t = dict[lang]
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [period, setPeriod] = useState<Period>('month')
  const [date, setDate] = useState(todayWIB)
  const [month, setMonth] = useState(() => todayWIB().slice(0, 7))
  const [daily, setDaily] = useState<DailyReport | null>(null)
  const [monthly, setMonthly] = useState<MonthlyReport | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!isOwner) return
    let cancelled = false
    setLoading(true)
    Promise.all([api.getDailyReport(date), api.getMonthlyReport(month)])
      .then(([d, m]) => {
        if (!cancelled) {
          setDaily(d)
          setMonthly(m)
        }
      })
      .catch((err) => {
        if (!cancelled) onToast(err instanceof Error ? err.message : 'Gagal memuat laporan')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [date, month, isOwner, onToast])

  if (!isOwner) {
    return (
      <div className={card}>
        <EmptyState icon={Lock} title={t.reports_restricted_title} description={t.reports_restricted_desc} />
      </div>
    )
  }

  const exportHref = `/api/export/report.xlsx?date=${encodeURIComponent(date)}&month=${encodeURIComponent(month)}`
  const picker =
    period === 'month' ? (
      <MonthPicker value={month} onChange={setMonth} lang={lang} ariaLabel={tr('Bulan laporan', 'Report month')} />
    ) : (
      <DatePicker value={date} onChange={setDate} lang={lang} ariaLabel={tr('Tanggal laporan', 'Report date')} />
    )

  const loadingRow = <div className="p-8 text-center text-[13px] text-[#556270]">{tr('Memuat...', 'Loading...')}</div>

  const monthBody = monthly && (
    <>
      <div className={stripCls}>
        <Stat label={tr('Omzet', 'Revenue')} value={rp(monthly.total_sales)} note={`${tr('modal', 'cost')} ${rp(monthly.total_cost)}`} />
        <Stat label={tr('Laba kotor', 'Gross profit')} value={rp(monthly.gross_profit)} note={`margin ${pct(monthly.gross_profit, monthly.total_sales)}%`} />
        <Stat label={tr('Pengeluaran', 'Expenses')} value={rp(monthly.total_expenses)} note={`${tr('piutang aktif', 'open receivables')} ${rp(monthly.total_piutang)}`} />
        <Stat
          label={t.reports_net_profit}
          value={rp(monthly.net_profit)}
          note={tr('laba kotor − pengeluaran', 'gross profit − expenses')}
          tone={monthly.net_profit < 0 ? 'bad' : monthly.net_profit > 0 ? 'good' : undefined}
        />
      </div>

      <div className="border-t border-[#E3E8EE]">
        <div className="px-4 md:px-5 py-3 text-[14px] font-semibold text-[#16202A]">{tr('Per kategori', 'By category')}</div>
        {monthly.by_category.length === 0 ? (
          <EmptyState
            size="sm"
            icon={ChartNoAxesColumn}
            title={tr('Belum ada penjualan bulan ini', 'No sales this month')}
            description={tr('Rincian per kategori muncul setelah ada nota penjualan.', 'The breakdown appears once there are sales.')}
          />
        ) : (
          <>
            <table className="hidden md:table w-full text-[13px] border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-y border-[#E3E8EE] text-left text-[12.5px] text-[#556270]">
                  <th className="py-2.5 pl-5 pr-3 font-medium">{tr('Kategori', 'Category')}</th>
                  <th className="py-2.5 px-3 font-medium w-[34%]">{tr('Porsi omzet', 'Share of revenue')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{tr('Terjual', 'Sold')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{tr('Penjualan', 'Sales')}</th>
                  <th className="py-2.5 pl-3 pr-5 font-medium text-right">{tr('Laba kotor', 'Gross profit')}</th>
                </tr>
              </thead>
              <tbody>
                {monthly.by_category.map((c) => {
                  const share = pct(c.total_sales, monthly.total_sales)
                  return (
                    <tr key={c.category} className="border-b border-[#EEF1F4] last:border-b-0">
                      <td className="py-3 pl-5 pr-3 font-medium text-[#16202A]">{c.category}</td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-1.5 rounded-full bg-[#EEF1F4]">
                            <div className="h-full rounded-full bg-[#1769AA]" style={{ width: `${share}%` }} />
                          </div>
                          <span className="w-9 text-right text-[12px] text-[#556270] tabular">{share}%</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right tabular text-[#414D5A]">{c.qty_sold}</td>
                      <td className="py-3 px-3 text-right tabular font-medium text-[#16202A]">{rp(c.total_sales)}</td>
                      <td className="py-3 pl-3 pr-5 text-right tabular text-[#15803D]">{rp(c.gross_profit)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <ul className="md:hidden m-0 p-0 list-none border-t border-[#E3E8EE] divide-y divide-[#EEF1F4]">
              {monthly.by_category.map((c) => {
                const share = pct(c.total_sales, monthly.total_sales)
                return (
                  <li key={c.category} className="px-4 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13.5px] font-medium text-[#16202A]">{c.category}</span>
                      <span className="text-[13.5px] font-medium tabular text-[#16202A]">{rp(c.total_sales)}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-[#EEF1F4]">
                      <div className="h-full rounded-full bg-[#1769AA]" style={{ width: `${share}%` }} />
                    </div>
                    <div className="mt-1 flex justify-between text-[12px] text-[#556270] tabular">
                      <span>
                        {c.qty_sold} {tr('terjual', 'sold')} · {share}%
                      </span>
                      <span className="text-[#15803D]">
                        {tr('laba', 'profit')} {rp(c.gross_profit)}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </>
  )

  const cashRows = daily
    ? [
        { label: tr('Tunai', 'Cash'), sale: daily.new_sale_cash, settle: daily.settlement_cash, total: daily.total_cash },
        { label: 'Transfer', sale: daily.new_sale_transfer, settle: daily.settlement_transfer, total: daily.total_transfer },
        { label: 'QRIS', sale: daily.new_sale_qris, settle: daily.settlement_qris, total: daily.total_qris },
      ]
    : []
  const cashTotal = cashRows.reduce((s, r) => s + r.total, 0)

  const dayBody = daily && (
    <>
      <div className={stripCls}>
        <Stat label={tr('Penjualan', 'Sales')} value={rp(daily.total_sales)} note={`${daily.total_units_sold} ${tr('unit terjual', 'units sold')}`} />
        <Stat label={tr('Modal (HPP)', 'Cost of goods')} value={rp(daily.total_cost)} note={tr('harga modal rata-rata', 'average cost')} />
        <Stat label={tr('Laba kotor', 'Gross profit')} value={rp(daily.gross_profit)} note={tr('penjualan − modal', 'sales − cost')} />
        <Stat label={tr('Pengeluaran', 'Expenses')} value={rp(daily.total_expenses)} note={tr('biaya operasional', 'operating costs')} />
      </div>

      <div className="border-t border-[#E3E8EE]">
        <div className="px-4 md:px-5 py-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span className="text-[14px] font-semibold text-[#16202A]">{tr('Uang masuk', 'Cash in')}</span>
          <span className="text-[12.5px] text-[#556270]">
            {tr('piutang baru', 'new receivables')} <span className="font-medium text-[#B45309] tabular">{rp(daily.new_receivable)}</span>
          </span>
        </div>
        <table className="w-full text-[12.5px] md:text-[13px] border-collapse">
          <thead>
            <tr className="bg-[#F8FAFC] border-y border-[#E3E8EE] text-left text-[12px] md:text-[12.5px] text-[#556270]">
              <th className="py-2.5 pl-4 md:pl-5 pr-2 font-medium">{tr('Metode', 'Method')}</th>
              <th className="py-2.5 px-2 md:px-3 font-medium text-right">{tr('Nota baru', 'New sales')}</th>
              <th className="py-2.5 px-2 md:px-3 font-medium text-right">{tr('Pelunasan', 'Settled')}</th>
              <th className="py-2.5 pl-2 md:pl-3 pr-4 md:pr-5 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {cashRows.map((r) => (
              <tr key={r.label} className="border-b border-[#EEF1F4]">
                <td className="py-3 pl-4 md:pl-5 pr-2 text-[#16202A]">{r.label}</td>
                <td className="py-3 px-2 md:px-3 text-right tabular text-[#414D5A]">{rp(r.sale)}</td>
                <td className="py-3 px-2 md:px-3 text-right tabular text-[#414D5A]">{rp(r.settle)}</td>
                <td className="py-3 pl-2 md:pl-3 pr-4 md:pr-5 text-right tabular font-medium text-[#16202A]">{rp(r.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-[#F8FAFC]">
              <td colSpan={3} className="py-3 pl-4 md:pl-5 pr-2 font-semibold text-[#16202A]">
                {tr('Total uang masuk', 'Total cash in')}
              </td>
              <td className="py-3 pl-2 md:pl-3 pr-4 md:pr-5 text-right tabular text-[15px] font-semibold text-[#1769AA]">{rp(cashTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  )

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#16202A] m-0">{t.title_reports}</h1>
          <p className="text-[12.5px] text-[#556270] m-0 mt-0.5">
            {period === 'month' ? monthLabel(month, lang) : dateLabel(date, lang)} · {tr('omzet, laba, dan uang masuk toko', 'revenue, profit and cash in')}
          </p>
        </div>
        <a href={exportHref} onClick={() => onToast(tr('File Excel sedang diunduh...', 'Downloading Excel file...'))} className={`${btnSecondary} no-underline`}>
          <FileSpreadsheet size={15} className="text-[#16A34A]" />
          {t.reports_export}
        </a>
      </div>

      <section className={card}>
        <Tabs
          label={tr('Periode laporan', 'Report period')}
          value={period}
          onChange={setPeriod}
          items={[
            { key: 'month', label: tr('Bulanan', 'Monthly') },
            { key: 'day', label: tr('Harian', 'Daily') },
          ]}
          right={<div className="w-[172px] sm:w-[180px]">{picker}</div>}
        />
        {period === 'month' ? (monthBody ?? (loading ? loadingRow : null)) : (dayBody ?? (loading ? loadingRow : null))}
      </section>

      <div className={`${card} mt-4 px-4 md:px-5 py-3.5 flex flex-wrap items-center gap-3`}>
        <span className="w-9 h-9 shrink-0 rounded-xl bg-[#F3F5F7] grid place-items-center text-[#414D5A]">
          <Database size={17} />
        </span>
        <div className="flex-1 min-w-[180px]">
          <div className="text-[13.5px] font-medium text-[#16202A]">{t.reports_backup}</div>
          <div className="text-[12.5px] text-[#556270]">
            {tr('Unduh salinan lengkap data toko, lalu simpan di tempat aman.', 'Download a full copy of the store data and keep it safe.')}
          </div>
        </div>
        <a href="/api/backup" className={`${btnSecondary} no-underline`}>
          {tr('Unduh backup', 'Download backup')}
        </a>
      </div>
    </div>
  )
}
