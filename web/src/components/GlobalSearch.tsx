import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Package, ReceiptText, Search, X } from 'lucide-react'
import type { Product, Sale } from '../api'
import type { Lang } from '../i18n'

type Result = { kind: 'variant'; key: string; title: string; sub: string; code: string } | { kind: 'sale'; key: string; title: string; sub: string }

interface GlobalSearchProps {
  products: Product[]
  sales: Sale[]
  lang: Lang
  onOpenItem: (code: string) => void
  onOpenSales: () => void
  /** Full-width variant for the mobile header row. */
  mobile?: boolean
  /** Fill the parent's width (desktop top bar). */
  wide?: boolean
  onClose?: () => void
}

const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID')

export const GlobalSearch: React.FC<GlobalSearchProps> = ({ products, sales, lang, onOpenItem, onOpenSales, mobile = false, wide = false, onClose }) => {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Ctrl/Cmd+K focuses the search box (desktop only).
  useEffect(() => {
    if (mobile) {
      inputRef.current?.focus()
      return
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobile])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const results = useMemo<Result[]>(() => {
    const term = q.trim().toLowerCase()
    if (!term) return []
    const out: Result[] = []
    for (const p of products) {
      for (const v of p.variants) {
        const hay = `${v.code} ${p.name} ${v.variant_name} ${p.brand} ${p.category}`.toLowerCase()
        if (hay.includes(term)) {
          const variant = v.variant_name && v.variant_name !== 'Standard' ? ` · ${v.variant_name}` : ''
          out.push({
            kind: 'variant',
            key: `v${v.id}`,
            title: `${p.name}${variant}`,
            sub: `${v.code} · ${lang === 'id' ? 'Stok' : 'Stock'} ${v.current_stock} ${p.unit}`,
            code: v.code,
          })
        }
        if (out.length >= 6) break
      }
      if (out.length >= 6) break
    }
    let saleCount = 0
    for (const s of sales) {
      if (saleCount >= 5) break
      const hay = `${s.invoice_no} ${s.customer_name}`.toLowerCase()
      if (hay.includes(term)) {
        saleCount++
        out.push({
          kind: 'sale',
          key: `s${s.id}`,
          title: s.invoice_no,
          sub: `${s.customer_name || (lang === 'id' ? 'Pelanggan Umum' : 'Walk-in')} · ${rp(s.total_amount)}`,
        })
      }
    }
    return out
  }, [q, products, sales, lang])

  useEffect(() => setActive(0), [q])

  const choose = (r: Result) => {
    if (r.kind === 'variant') onOpenItem(r.code)
    else onOpenSales()
    setQ('')
    setOpen(false)
    inputRef.current?.blur()
    onClose?.()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false)
      inputRef.current?.blur()
      onClose?.()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault()
      choose(results[active])
    }
  }

  const showPanel = open && q.trim().length > 0
  const variants = results.filter((r) => r.kind === 'variant')
  const salesRes = results.filter((r) => r.kind === 'sale')

  const renderRow = (r: Result) => {
    const idx = results.indexOf(r)
    const Icon = r.kind === 'variant' ? Package : ReceiptText
    return (
      <li key={r.key} role="option" aria-selected={idx === active}>
        <button
          type="button"
          onMouseEnter={() => setActive(idx)}
          onClick={() => choose(r)}
          className={`w-full px-3 py-2 rounded-lg flex items-center gap-3 text-left cursor-pointer ${idx === active ? 'bg-[#E3EFF8]' : ''}`}
        >
          <span className="w-8 h-8 shrink-0 rounded-lg bg-[#F3F5F7] text-[#556270] grid place-items-center">
            <Icon size={15} />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-[#16202A] truncate">{r.title}</span>
            <span className="block text-[12px] text-[#556270] truncate">{r.sub}</span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <div ref={wrapRef} className={`relative ${mobile || wide ? 'w-full' : 'w-[280px] lg:w-[340px]'}`}>
      <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7B8794] pointer-events-none" />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls="global-search-results"
        aria-label={lang === 'id' ? 'Cari barang atau nota' : 'Search items or invoices'}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={lang === 'id' ? 'Cari barang, kode, atau nota…' : 'Search items, codes, invoices…'}
        className="w-full h-10 pl-10 pr-3 rounded-xl border border-[#E3E8EE] bg-[#F8FAFC] text-[13px] placeholder:text-[#7B8794] [&::-webkit-search-cancel-button]:hidden"
      />
      {mobile ? (
        <button
          type="button"
          onClick={onClose}
          aria-label={lang === 'id' ? 'Tutup pencarian' : 'Close search'}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 grid place-items-center text-[#556270] cursor-pointer"
        >
          <X size={16} />
        </button>
      ) : null}

      {showPanel && (
        <div
          id="global-search-results"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-xl bg-white border border-[#E3E8EE] shadow-[0_16px_40px_-12px_rgba(22,32,42,0.3)] p-1.5 max-h-[60vh] overflow-y-auto"
        >
          {results.length === 0 ? (
            <div className="px-3 py-6 text-center text-[13px] text-[#556270]">{lang === 'id' ? `Tidak ada hasil untuk "${q.trim()}"` : `No results for "${q.trim()}"`}</div>
          ) : (
            <ul role="listbox" className="list-none m-0 p-0">
              {variants.length > 0 && (
                <li className="px-3 pt-1.5 pb-1 text-[11.5px] font-medium text-[#7B8794]" role="presentation">
                  {lang === 'id' ? 'Barang' : 'Items'}
                </li>
              )}
              {variants.map(renderRow)}
              {salesRes.length > 0 && (
                <li className="px-3 pt-2.5 pb-1 text-[11.5px] font-medium text-[#7B8794]" role="presentation">
                  {lang === 'id' ? 'Nota Penjualan' : 'Sales Invoices'}
                </li>
              )}
              {salesRes.map(renderRow)}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
