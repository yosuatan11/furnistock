import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Bell, CheckCheck, ChevronRight, PackageX, Package, Wallet } from 'lucide-react'
import type { Product, Sale } from '../api'
import type { Lang } from '../i18n'

/** Same threshold the dashboard and items table use for "Menipis". */
const LOW_STOCK = 2
const READ_KEY = 'furnistock_notif_read'

type Kind = 'stock' | 'receivable'
interface Notif {
  /** Changes whenever the underlying condition changes, so a new state notifies again. */
  id: string
  kind: Kind
  tone: 'danger' | 'warning' | 'info'
  title: string
  detail: string
  meta: string
  code?: string
}

interface NotificationBellProps {
  products: Product[]
  receivables: Sale[]
  lang: Lang
  onOpenItem: (code: string) => void
  onOpenFinance: () => void
}

const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID')

function daysSince(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return 0
  const then = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.max(0, Math.round((today.getTime() - then.getTime()) / 86400000))
}

function loadRead(): Set<string> {
  try {
    const raw = window.localStorage.getItem(READ_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

const toneStyles: Record<Notif['tone'], string> = {
  danger: 'bg-[#FEF2F2] text-[#DC2626]',
  warning: 'bg-[#FFFBEB] text-[#B45309]',
  info: 'bg-[#E3EFF8] text-[#1769AA]',
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ products, receivables, lang, onOpenItem, onOpenFinance }) => {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState<'all' | Kind>('all')
  const [read, setRead] = useState<Set<string>>(loadRead)
  const wrapRef = useRef<HTMLDivElement>(null)
  const id = lang === 'id'

  const notifs = useMemo<Notif[]>(() => {
    const out: Notif[] = []
    for (const p of products) {
      for (const v of p.variants) {
        if (v.current_stock > LOW_STOCK) continue
        const empty = v.current_stock <= 0
        const variant = v.variant_name && v.variant_name !== 'Standard' ? ` · ${v.variant_name}` : ''
        out.push({
          id: `stock:${v.id}:${v.current_stock}`,
          kind: 'stock',
          tone: empty ? 'danger' : 'warning',
          title: empty ? (id ? 'Stok habis' : 'Out of stock') : id ? 'Stok menipis' : 'Low stock',
          detail: `${p.name}${variant}`,
          meta: `${v.code} · ${id ? 'Sisa' : 'Left'} ${v.current_stock} ${p.unit}`,
          code: v.code,
        })
      }
    }
    // Out-of-stock first, then lowest stock.
    out.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'danger' ? -1 : 1))

    const ar = receivables.filter((s) => s.status !== 'void' && s.remaining > 0).sort((a, b) => a.sale_date.localeCompare(b.sale_date))
    for (const s of ar) {
      const age = daysSince(s.sale_date)
      out.push({
        id: `ar:${s.id}:${s.remaining}`,
        kind: 'receivable',
        tone: age >= 30 ? 'danger' : 'info',
        title: id ? `Piutang ${rp(s.remaining)}` : `Receivable ${rp(s.remaining)}`,
        detail: `${s.customer_name || (id ? 'Pelanggan Umum' : 'Walk-in')} · ${s.invoice_no}`,
        meta: age === 0 ? (id ? 'Nota hari ini' : 'Invoice today') : id ? `Belum lunas ${age} hari` : `Unpaid for ${age} days`,
      })
    }
    return out
  }, [products, receivables, id])

  const unread = notifs.filter((n) => !read.has(n.id))
  const shown = notifs.filter((n) => filter === 'all' || n.kind === filter)
  const counts = {
    all: notifs.length,
    stock: notifs.filter((n) => n.kind === 'stock').length,
    receivable: notifs.filter((n) => n.kind === 'receivable').length,
  }

  // Forget read markers for conditions that no longer exist.
  useEffect(() => {
    const live = new Set(notifs.map((n) => n.id))
    setRead((prev) => {
      const next = new Set([...prev].filter((k) => live.has(k)))
      return next.size === prev.size ? prev : next
    })
  }, [notifs])

  useEffect(() => {
    try {
      window.localStorage.setItem(READ_KEY, JSON.stringify([...read]))
    } catch {
      // ignore storage errors
    }
  }, [read])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const markRead = (ids: string[]) => setRead((prev) => new Set([...prev, ...ids]))

  const openNotif = (n: Notif) => {
    markRead([n.id])
    setOpen(false)
    if (n.kind === 'stock' && n.code) onOpenItem(n.code)
    else onOpenFinance()
  }

  const tabs: { key: 'all' | Kind; label: string }[] = [
    { key: 'all', label: id ? 'Semua' : 'All' },
    { key: 'stock', label: id ? 'Stok' : 'Stock' },
    { key: 'receivable', label: id ? 'Piutang' : 'Receivables' },
  ]

  const badge = unread.length > 99 ? '99+' : String(unread.length)

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread.length ? (id ? `Notifikasi, ${unread.length} belum dibaca` : `Notifications, ${unread.length} unread`) : id ? 'Notifikasi' : 'Notifications'}
        className={`relative w-10 h-10 rounded-xl max-md:border-transparent max-md:bg-transparent md:border md:bg-white grid place-items-center cursor-pointer transition-colors ${
          open ? 'border-[#1769AA] text-[#1769AA] max-md:!bg-[#E3EFF8]' : 'border-[#E3E8EE] text-[#414D5A] hover:border-[#C5CED8] max-md:active:!bg-[#E3E8EE]'
        }`}
      >
        <Bell size={17} />
        {unread.length > 0 && (
          <span className="absolute -top-1.5 -right-1.5 max-md:top-0.5 max-md:right-0.5 max-md:ring-[#F3F5F7] min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10.5px] font-bold leading-[18px] text-center ring-2 ring-white tabular">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={id ? 'Notifikasi' : 'Notifications'}
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[72px] sm:top-[calc(100%+8px)] z-50 sm:w-[380px] rounded-2xl bg-white border border-[#E3E8EE] shadow-[0_24px_56px_-18px_rgba(22,32,42,0.38)] overflow-hidden"
        >
          <div className="px-4 pt-4 pb-3 border-b border-[#E3E8EE]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-[#16202A]">{id ? 'Notifikasi' : 'Notifications'}</h2>
                {unread.length > 0 && (
                  <span className="px-1.5 h-5 inline-flex items-center rounded-md bg-[#FEF2F2] text-[#DC2626] text-[11px] font-semibold tabular">
                    {unread.length} {id ? 'baru' : 'new'}
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={unread.length === 0}
                onClick={() => markRead(notifs.map((n) => n.id))}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1769AA] disabled:text-[#A4AFBB] disabled:cursor-default cursor-pointer"
              >
                <CheckCheck size={14} />
                {id ? 'Tandai semua dibaca' : 'Mark all read'}
              </button>
            </div>
            <div className="mt-3 flex gap-1 p-1 rounded-lg bg-[#F3F5F7]" role="tablist">
              {tabs.map((tb) => (
                <button
                  key={tb.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === tb.key}
                  onClick={() => setFilter(tb.key)}
                  className={`flex-1 h-7 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    filter === tb.key ? 'bg-white text-[#16202A] shadow-[0_1px_2px_rgba(22,32,42,0.08)]' : 'text-[#556270] hover:text-[#16202A]'
                  }`}
                >
                  {tb.label}
                  <span className="text-[11px] text-[#7B8794] tabular">{counts[tb.key]}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[min(420px,60vh)] overflow-y-auto">
            {shown.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <span className="mx-auto w-11 h-11 rounded-full bg-[#ECFDF3] text-[#15803D] grid place-items-center">
                  <CheckCheck size={20} />
                </span>
                <p className="mt-3 mb-0 text-[13.5px] font-medium text-[#16202A]">
                  {filter === 'stock'
                    ? id
                      ? 'Semua stok aman'
                      : 'All stock is healthy'
                    : filter === 'receivable'
                      ? id
                        ? 'Tidak ada piutang'
                        : 'No receivables'
                      : id
                        ? 'Semua beres'
                        : 'All caught up'}
                </p>
                <p className="mt-1 mb-0 text-[12.5px] text-[#556270]">
                  {id ? 'Notifikasi stok menipis dan piutang akan muncul di sini.' : 'Low stock and receivable alerts will show up here.'}
                </p>
              </div>
            ) : (
              <ul className="list-none m-0 p-1.5">
                {shown.map((n) => {
                  const isUnread = !read.has(n.id)
                  const Icon = n.kind === 'receivable' ? Wallet : n.tone === 'danger' ? PackageX : Package
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => openNotif(n)}
                        className={`group w-full px-2.5 py-2.5 rounded-xl flex items-start gap-3 text-left cursor-pointer hover:bg-[#F3F5F7] ${isUnread ? '' : 'opacity-70'}`}
                      >
                        <span className={`w-9 h-9 shrink-0 rounded-lg grid place-items-center ${toneStyles[n.tone]}`}>
                          <Icon size={17} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="text-[13px] font-semibold text-[#16202A] truncate">{n.title}</span>
                            {isUnread && <span className="w-2 h-2 shrink-0 rounded-full bg-[#1769AA]" aria-label={id ? 'belum dibaca' : 'unread'} />}
                          </span>
                          <span className="block text-[12.5px] text-[#414D5A] truncate">{n.detail}</span>
                          <span className="block text-[11.5px] text-[#7B8794] mt-0.5 truncate">{n.meta}</span>
                        </span>
                        <ChevronRight size={16} className="mt-2.5 shrink-0 text-[#A4AFBB] group-hover:text-[#556270]" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {notifs.length > 0 && (
            <div className="px-4 py-2.5 border-t border-[#E3E8EE] bg-[#F8FAFC] flex items-center justify-between text-[12px]">
              <span className="text-[#556270]">{id ? `Stok ≤ ${LOW_STOCK} unit dianggap menipis` : `Stock ≤ ${LOW_STOCK} counts as low`}</span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onOpenFinance()
                }}
                className="font-medium text-[#1769AA] cursor-pointer"
              >
                {id ? 'Lihat piutang' : 'View receivables'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
