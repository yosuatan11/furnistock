import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { Product, ProductVariant } from '../api'
import { isStandard } from './VariantOptions'

/** Search box that lists matching variants (name, variant or code) and returns the one picked. */

interface Props {
  products: Product[]
  onPick: (v: ProductVariant, p: Product) => void
  /** Variants already on the list, shown as added. */
  picked?: Set<number>
  placeholder: string
  lang: 'id' | 'en'
}

export const variantTitle = (p: Product, v: ProductVariant) => (isStandard(v.variant_name) ? p.name : `${p.name} — ${v.variant_name}`)

export const VariantPicker: React.FC<Props> = ({ products, onPick, picked, placeholder, lang }) => {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const all = products.flatMap((p) => p.variants.map((v) => ({ p, v, hay: `${p.name} ${v.variant_name} ${v.code} ${p.brand}`.toLowerCase() })))
    return (words.length ? all.filter((r) => words.every((w) => r.hay.includes(w))) : all).slice(0, 40)
  }, [products, q])

  const pick = (i: number) => {
    const r = results[i]
    if (!r) return
    onPick(r.v, r.p)
    setQ('')
    setActive(0)
    setOpen(false)
  }

  return (
    <div className="relative" ref={ref}>
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#556270] pointer-events-none" />
      <input
        type="search"
        value={q}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, results.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            pick(active)
          } else if (e.key === 'Escape') setOpen(false)
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        role="combobox"
        aria-expanded={open}
        aria-controls="variant-picker-list"
        className="w-full h-10 max-md:h-11 pl-9 pr-3 border border-[#C5CED8] rounded-[10px] bg-white text-[13px] focus:outline-none focus:border-[#1769AA] focus:ring-4 focus:ring-[#1769AA]/12"
      />
      {open && (
        <ul
          id="variant-picker-list"
          role="listbox"
          className="absolute left-0 right-0 mt-1 z-30 max-h-80 overflow-y-auto list-none m-0 p-1 bg-white border border-[#E3E8EE] rounded-xl shadow-[0_20px_48px_-16px_rgba(22,32,42,0.35)]"
        >
          {results.length === 0 && <li className="px-3 py-3 text-[12.5px] text-[#556270]">{lang === 'id' ? 'Barang tidak ditemukan' : 'No items found'}</li>}
          {results.map((r, i) => {
            const added = picked?.has(r.v.id)
            return (
              <li
                key={r.v.id}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(i)
                }}
                className={`px-3 py-2 rounded-lg flex items-center justify-between gap-3 cursor-pointer ${i === active ? 'bg-[#F3F5F7]' : ''}`}
              >
                <span className="min-w-0">
                  <span className="block text-[13px] text-[#16202A] truncate">{variantTitle(r.p, r.v)}</span>
                  <span className="block text-[11.5px] text-[#556270] font-mono">{r.v.code}</span>
                </span>
                <span className="shrink-0 text-[12px] text-[#556270] tabular">
                  {added ? (lang === 'id' ? 'Sudah di daftar' : 'On the list') : `${lang === 'id' ? 'stok' : 'stock'} ${r.v.current_stock}`}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
