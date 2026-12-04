import React, { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, CreditCard, Package, TrendingUp, Wallet } from 'lucide-react'
import { api, rp, todayWIB, type DailyReport, type MonthlyReport, type Product, type Sale } from '../api'
import { dict, type Lang } from '../i18n'

interface DashboardViewProps {
  products: Product[]
  sales: Sale[]
  receivables: Sale[]
  isOwner: boolean
  lang: Lang
  onNavigate: (tab: 'items' | 'sales' | 'finance' | 'reports') => void
}

const todayISO = todayWIB

export const DashboardView: React.FC<DashboardViewProps> = ({
  products,
  sales,
  receivables,
  isOwner,
  lang,
  onNavigate,
}) => {
  const t = dict[lang]
  const today = todayISO()
  const month = today.slice(0, 7)

  const [daily, setDaily] = useState<DailyReport | null>(null)
  const [monthly, setMonthly] = useState<MonthlyReport | null>(null)

  useEffect(() => {
    if (!isOwner) return
    let cancelled = false
    Promise.all([api.getDailyReport(today), api.getMonthlyReport(month)])
      .then(([d, m]) => {
        if (!cancelled) {
          setDaily(d)
          setMonthly(m)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isOwner, today, month])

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
    () => receivables.reduce((acc, s) => acc + s.remaining, 0),
    [receivables]
  )

  const todaySalesFallback = useMemo(
    () =>
      sales
        .filter((s) => s.status !== 'void' && s.sale_date === today)
        .reduce((acc, s) => acc + s.total_amount, 0),
    [sales, today]
  )

  const totalVariants = useMemo(
    () => products.reduce((acc, p) => acc + p.variants.length, 0),
    [products]
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#111827] m-0">
            {t.title_dashboard}
          </h1>
          <p className="text-[12.5px] text-[#5B6472] m-0 mt-0.5">
            {t.dash_subtitle} ({today}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
        >
          {t.dash_new_sale}
        </button>
      </div>

      {/* KPI Bento Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#5B6472]">
            <span>{t.dash_today_sales}</span>
            <Wallet size={14} className="text-[#2584E8]" />
          </div>
          <div className="text-[20px] font-bold text-[#111827] tabular mt-1">
            {isOwner && !daily ? (
              <span className="inline-block h-6 w-28 rounded bg-[#E8ECF2] animate-pulse" />
            ) : (
              rp(isOwner && daily ? daily.total_sales : todaySalesFallback)
            )}
          </div>
          <div className="text-xs text-[#5B6472] mt-0.5">
            {isOwner && daily ? `${daily.total_units_sold} unit` : `${today}`}
          </div>
        </button>

        {isOwner ? (
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#5B6472]">
              <span>{t.dash_month_sales}</span>
              <TrendingUp size={14} className="text-[#16A34A]" />
            </div>
            <div className="text-[20px] font-bold text-[#111827] tabular mt-1">
              {monthly ? (
                rp(monthly.total_sales)
              ) : (
                <span className="inline-block h-6 w-28 rounded bg-[#E8ECF2] animate-pulse" />
              )}
            </div>
            <div className="text-xs text-[#16A34A] font-medium mt-0.5 tabular">
              <span className="block sm:inline">{t.dash_net_profit}: </span>
              {monthly ? (
                <span className="font-semibold">{rp(monthly.net_profit)}</span>
              ) : (
                <span className="inline-block h-3.5 w-20 rounded bg-[#E8ECF2] animate-pulse align-middle" />
              )}
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('items')}
            className="text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#5B6472]">
              <span>{t.dash_total_items}</span>
              <Package size={14} className="text-[#2584E8]" />
            </div>
            <div className="text-[20px] font-bold text-[#111827] tabular mt-1">
              {products.length}
            </div>
            <div className="text-xs text-[#5B6472] mt-0.5">{totalVariants} variants</div>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#5B6472]">
            <span>{t.dash_receivables}</span>
            <CreditCard size={14} className="text-[#D97706]" />
          </div>
          <div className="text-[20px] font-bold text-[#D97706] tabular mt-1">
            {rp(totalReceivable)}
          </div>
          <div className="text-xs text-[#5B6472] mt-0.5">
            {receivables.length} {t.dash_active_invoices}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('items')}
          className="text-left bg-white border border-[#E8ECF2] hover:border-[#1E63C6] transition-colors rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)] cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#5B6472]">
            <span>{t.dash_low_stock}</span>
            <AlertTriangle size={14} className="text-[#DC2626]" />
          </div>
          <div className="text-[20px] font-bold text-[#DC2626] tabular mt-1">
            {lowStockVariants.length}
          </div>
          <div className="text-xs text-[#5B6472] mt-0.5">{t.dash_restock_soon}</div>
        </button>
      </div>

      {/* Bento 2-col: Low Stock & Active Receivables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-bold text-[#111827] m-0">{t.dash_low_stock_title}</h2>
            <button
              type="button"
              onClick={() => onNavigate('items')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2584E8] bg-transparent border-0 cursor-pointer"
            >
              {t.dash_manage_items} <ArrowRight size={13} />
            </button>
          </div>
          {lowStockVariants.length === 0 ? (
            <div className="text-[12.5px] text-[#5B6472] py-4 text-center">
              {t.dash_all_stock_safe}
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {lowStockVariants.slice(0, 8).map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2]"
                >
                  <div>
                    <div className="text-[12.5px] font-semibold text-[#111827]">
                      {v.productName} — {v.variantName}
                    </div>
                    <div className="text-xs text-[#5B6472]">{v.code}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-bold tabular ${
                      v.stock <= 0 ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#FFFBEB] text-[#D97706]'
                    }`}
                  >
                    Sisa {v.stock} {v.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-4 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-bold text-[#111827] m-0">{t.dash_receivables_title}</h2>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2584E8] bg-transparent border-0 cursor-pointer"
            >
              {t.dash_view_receivables} <ArrowRight size={13} />
            </button>
          </div>
          {receivables.length === 0 ? (
            <div className="text-[12.5px] text-[#5B6472] py-4 text-center">
              {t.dash_no_receivables}
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {receivables.slice(0, 8).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2]"
                >
                  <div>
                    <div className="text-[12.5px] font-semibold text-[#111827]">
                      {s.customer_name || 'Pelanggan'}
                    </div>
                    <div className="text-xs text-[#5B6472]">
                      {s.invoice_no} · {s.sale_date}
                    </div>
                  </div>
                  <strong className="text-[12.5px] text-[#D97706] tabular">
                    {rp(s.remaining)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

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
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2584E8] bg-transparent border-0 cursor-pointer"
            >
              {t.dash_detail_report} <ArrowRight size={13} />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {monthly.by_category.map((c) => (
              <div key={c.category} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2]">
                <div className="text-[12px] font-semibold text-[#111827]">{c.category}</div>
                <div className="text-[14px] font-bold text-[#2584E8] tabular mt-0.5">
                  {rp(c.total_sales)}
                </div>
                <div className="text-xs text-[#5B6472] tabular space-y-0.5 sm:space-y-0">
                  <span className="block sm:inline">{c.qty_sold} unit</span>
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
