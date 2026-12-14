import React, { useEffect, useState } from 'react'
import { Database, FileSpreadsheet, TrendingUp, Wallet } from 'lucide-react'
import { api, fmtNum, rp, todayWIB, type DailyReport, type MonthlyReport } from '../api'
import { dict, type Lang } from '../i18n'
import { SavingLabel } from './Spinner'

interface ReportsViewProps {
  isOwner: boolean
  lang: Lang
  onToast: (msg: string) => void
  onError?: (msg: string) => void
}

const todayISO = todayWIB

export const ReportsView: React.FC<ReportsViewProps> = ({ isOwner, lang, onToast, onError }) => {
  const t = dict[lang]
  const [date, setDate] = useState(todayISO)
  const [month, setMonth] = useState(() => todayISO().slice(0, 7))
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
        if (!cancelled) {
          (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal memuat laporan')
        }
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
      <div className="bg-white border border-[#E8ECF2] rounded-2xl p-8 text-center shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
        <h2 className="text-[18px] font-bold mb-1">{t.reports_restricted_title}</h2>
        <p className="text-[13px] text-[#5B6472]">{t.reports_restricted_desc}</p>
      </div>
    )
  }

  const dailyTotalCashIn = daily
    ? daily.total_cash + daily.total_transfer + daily.total_qris
    : 0

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#111827] m-0">
            {t.title_reports}
          </h1>
          <p className="text-[12.5px] text-[#5B6472] m-0 mt-0.5">
            {t.reports_subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="date"
            value={date}
            onChange={(e) => {
              const v = e.target.value
              setDate(v)
              if (v.length >= 7) setMonth(v.slice(0, 7))
            }}
            className="w-full sm:w-auto px-3 py-1.5 rounded-xl border border-[#8A94A6] bg-white text-[12.5px] tabular"
          />
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-full sm:w-auto min-w-[165px] px-3 py-1.5 rounded-xl border border-[#8A94A6] bg-white text-[12.5px] tabular"
          />
          <a
            href={`/api/export/report.xlsx?date=${encodeURIComponent(date)}&month=${encodeURIComponent(month)}`}
            onClick={() =>
              onToast(lang === 'id' ? 'File Excel sedang diunduh...' : 'Downloading Excel file...')
            }
            className="flex-1 sm:flex-initial justify-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold no-underline"
          >
            <FileSpreadsheet size={14} />
            {t.reports_export}
          </a>
          <a
            href="/api/backup"
            className="flex-1 sm:flex-initial justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#8A94A6] bg-white text-[#111827] text-[12.5px] font-semibold hover:bg-[#F8FAFC] no-underline"
          >
            <Database size={14} className="text-[#4B5563]" />
            {t.reports_backup}
          </a>
        </div>
      </div>

      {loading && !daily && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] space-y-2"
            >
              <div className="h-3.5 w-24 rounded bg-[#E8ECF2] animate-pulse" />
              <div className="h-6 w-32 rounded bg-[#E8ECF2] animate-pulse" />
              <div className="h-3 w-20 rounded bg-[#E8ECF2] animate-pulse" />
            </div>
          ))}
        </div>
      )}

      {/* Daily Report */}
      {daily && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Wallet size={16} className="text-[#2584E8]" />
            <h2 className="text-[15px] font-bold text-[#111827] m-0">
              Laporan Harian ({daily.date})
            </h2>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Penjualan Harian</div>
              <div className="text-[20px] font-bold text-[#111827] tabular mt-1">
                {rp(daily.total_sales)}
              </div>
              <div className="text-xs text-[#4B5563] mt-0.5 tabular">
                {fmtNum(daily.total_units_sold)} unit terjual
              </div>
            </div>

            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Total Modal (HPP)</div>
              <div className="text-[20px] font-bold text-[#111827] tabular mt-1">
                {rp(daily.total_cost)}
              </div>
              <div className="text-xs text-[#5B6472] mt-0.5">Moving Average</div>
            </div>

            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Laba Kotor Harian</div>
              <div className="text-[20px] font-bold text-[#16A34A] tabular mt-1">
                {rp(daily.gross_profit)}
              </div>
              <div className="text-xs text-[#5B6472] mt-0.5">Penjualan - HPP</div>
            </div>

            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Pengeluaran Harian</div>
              <div className="text-[20px] font-bold text-[#DC2626] tabular mt-1">
                {rp(daily.total_expenses)}
              </div>
              <div className="text-xs text-[#5B6472] mt-0.5">Operasional</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-[13px] font-bold text-[#111827] mb-2.5">
                Kas Masuk: Penjualan Baru vs Pelunasan Piutang
              </div>
              <div className="space-y-1.5 text-[12.5px]">
                <div className="flex justify-between text-[#4B5563]">
                  <span>Penjualan Baru — Tunai</span>
                  <span className="font-semibold text-[#111827] tabular">{rp(daily.new_sale_cash)}</span>
                </div>
                <div className="flex justify-between text-[#4B5563]">
                  <span>Penjualan Baru — Transfer</span>
                  <span className="font-semibold text-[#111827] tabular">{rp(daily.new_sale_transfer)}</span>
                </div>
                <div className="flex justify-between text-[#4B5563]">
                  <span>Penjualan Baru — QRIS</span>
                  <span className="font-semibold text-[#111827] tabular">{rp(daily.new_sale_qris)}</span>
                </div>
                <div className="border-t border-[#E8ECF2] my-1.5" />
                <div className="flex justify-between text-[#4B5563]">
                  <span>Pelunasan Piutang — Tunai</span>
                  <span className="font-semibold text-[#16A34A] tabular">{rp(daily.settlement_cash)}</span>
                </div>
                <div className="flex justify-between text-[#4B5563]">
                  <span>Pelunasan Piutang — Transfer</span>
                  <span className="font-semibold text-[#16A34A] tabular">{rp(daily.settlement_transfer)}</span>
                </div>
                <div className="flex justify-between text-[#4B5563]">
                  <span>Pelunasan Piutang — QRIS</span>
                  <span className="font-semibold text-[#16A34A] tabular">{rp(daily.settlement_qris)}</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] flex flex-col justify-between">
              <div>
                <div className="text-[13px] font-bold text-[#111827] mb-2.5">
                  Ringkasan Kas &amp; Piutang Harian
                </div>
                <div className="space-y-1.5 text-[12.5px]">
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Total Tunai Diterima</span>
                    <span className="font-semibold text-[#111827] tabular">{rp(daily.total_cash)}</span>
                  </div>
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Total Transfer Diterima</span>
                    <span className="font-semibold text-[#111827] tabular">{rp(daily.total_transfer)}</span>
                  </div>
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Total QRIS Diterima</span>
                    <span className="font-semibold text-[#111827] tabular">{rp(daily.total_qris)}</span>
                  </div>
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Piutang Baru (Belum Lunas)</span>
                    <span className="font-semibold text-[#D97706] tabular">{rp(daily.new_receivable)}</span>
                  </div>
                </div>
              </div>
              <div className="border-t border-[#E8ECF2] pt-2.5 mt-3 flex justify-between items-center">
                <span className="text-[12.5px] font-semibold text-[#111827]">Total Kas Masuk Hari Ini</span>
                <span className="text-[16px] font-bold text-[#2584E8] tabular">{rp(dailyTotalCashIn)}</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Monthly Report */}
      {monthly && (
        <section className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <TrendingUp size={16} className="text-[#16A34A]" />
            <h2 className="text-[15px] font-bold text-[#111827] m-0">
              Laporan Akhir Bulan ({monthly.month})
            </h2>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Omzet Bulanan</div>
              <div className="text-[20px] font-bold text-[#111827] tabular mt-1">
                {rp(monthly.total_sales)}
              </div>
              <div className="text-xs text-[#5B6472] mt-0.5">HPP: {rp(monthly.total_cost)}</div>
            </div>

            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Laba Kotor Bulanan</div>
              <div className="text-[20px] font-bold text-[#111827] tabular mt-1">
                {rp(monthly.gross_profit)}
              </div>
              <div className="text-xs text-[#5B6472] mt-0.5">Sebelum beban</div>
            </div>

            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Total Pengeluaran</div>
              <div className="text-[20px] font-bold text-[#DC2626] tabular mt-1">
                {rp(monthly.total_expenses)}
              </div>
              <div className="text-xs text-[#5B6472] mt-0.5">
                Piutang aktif: {rp(monthly.total_piutang)}
              </div>
            </div>

            <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
              <div className="text-xs font-medium text-[#5B6472]">Laba Bersih Bulanan</div>
              <div
                className={`text-[20px] font-bold tabular mt-1 ${
                  monthly.net_profit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                {rp(monthly.net_profit)}
              </div>
              <div className="text-xs text-[#5B6472] mt-0.5">Laba Kotor - Pengeluaran</div>
            </div>
          </div>

          <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
            <div className="text-[13px] font-bold text-[#111827] mb-3">
              Penjualan &amp; Laba Kotor per Kategori ({monthly.month})
            </div>
            {monthly.by_category.length === 0 ? (
              <div className="text-[12.5px] text-[#5B6472] py-4 text-center">
                Belum ada transaksi penjualan pada bulan ini.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-[#E8ECF2] text-xs text-[#5B6472]">
                        <th className="py-2 pr-3">Kategori</th>
                        <th className="py-2 px-3 text-right">Unit Terjual</th>
                        <th className="py-2 px-3 text-right">Total Penjualan</th>
                        <th className="py-2 pl-3 text-right">Laba Kotor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthly.by_category.map((c) => (
                        <tr key={c.category} className="border-b border-[#E8ECF2] last:border-none">
                          <td className="py-2.5 pr-3 font-medium text-[#111827]">{c.category}</td>
                          <td className="py-2.5 px-3 text-right tabular">{fmtNum(c.qty_sold)}</td>
                          <td className="py-2.5 px-3 text-right tabular font-medium">{rp(c.total_sales)}</td>
                          <td className="py-2.5 pl-3 text-right tabular font-semibold text-[#16A34A]">
                            {rp(c.gross_profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden space-y-2">
                  {monthly.by_category.map((c) => (
                    <div
                      key={c.category}
                      className="rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-[13px] font-bold text-[#111827]">{c.category}</div>
                        <div className="text-xs text-[#5B6472] tabular">
                          {fmtNum(c.qty_sold)} unit terjual
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[13px] font-bold tabular text-[#111827]">
                          {rp(c.total_sales)}
                        </div>
                        <div className="text-xs font-semibold tabular text-[#16A34A]">
                          +{rp(c.gross_profit)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
