import React, { useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { type Product, type ProductOption, type ProductVariant } from '../api'
import { MoneyInput, QtyInput, inputCls } from './ui/Modal'

export const MAX_OPTIONS = 3

/** "Kursi Kayu Jati" → "KKJ"; "Springbed" → "SPR". Used to suggest item codes. */
export function abbr(text: string, len = 3): string {
  const words = text
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return ''
  if (words.length === 1) {
    const w = words[0]
    const consonants = w[0] + w.slice(1).replace(/[AEIOU]/g, '')
    return (consonants.length >= len ? consonants : w).slice(0, len)
  }
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, len + 1)
}

export const isStandard = (name: string) => !name || name.trim().toLowerCase() === 'standard'

/** A value being edited; `orig` is its saved spelling, so a changed text is a rename. */
export interface DraftValue {
  text: string
  orig: string | null
}
export interface DraftOption {
  key: string
  name: string
  values: DraftValue[]
  /** Index of the saved option this continues; null for a new one. */
  from: number | null
}

let keySeq = 0
export const newKey = () => `opt${++keySeq}`

export const draftFromOptions = (opts: ProductOption[] | null | undefined): DraftOption[] =>
  (opts ?? []).map((o, i) => ({ key: newKey(), name: o.name, values: o.values.map((v) => ({ text: v, orig: v })), from: i }))

/** Clean option list (trimmed, blanks dropped) from drafts. */
export const optionsFromDraft = (d: DraftOption[]): ProductOption[] => d.map((o) => ({ name: o.name.trim(), values: o.values.map((v) => v.text.trim()).filter(Boolean) }))

export const draftProblem = (d: DraftOption[], id: boolean): string | null => {
  const names = new Set<string>()
  for (const o of d) {
    const n = o.name.trim()
    if (!n) return id ? 'Nama opsi belum diisi' : 'An option has no name'
    if (names.has(n.toLowerCase())) return id ? `Opsi "${n}" dobel` : `Option "${n}" is duplicated`
    names.add(n.toLowerCase())
    const vals = o.values.map((v) => v.text.trim()).filter(Boolean)
    if (vals.length === 0) return id ? `Opsi ${n} belum punya nilai` : `Option ${n} has no values`
    if (new Set(vals.map((v) => v.toLowerCase())).size !== vals.length) return id ? `Ada nilai dobel di ${n}` : `Duplicate value in ${n}`
  }
  return null
}

export const comboKey = (vals: string[]) => vals.map((v) => v.toLowerCase()).join('\u001f')
export const comboName = (vals: string[]) => (vals.length ? vals.join(' · ') : 'Standard')

/** Every combination of the options' values, in option order. */
export function cartesian(opts: ProductOption[]): string[][] {
  if (opts.length === 0) return []
  return opts.reduce<string[][]>((acc, o) => acc.flatMap((prefix) => o.values.map((v) => [...prefix, v])), [[]])
}

export const hasOptions = (p: Product | null | undefined) => Boolean(p?.options && p.options.length > 0)
export const valuesOf = (v: ProductVariant) => v.option_values ?? []

/** Sort key: position of each value in its option, so variants follow the option order. */
export function optionOrder(opts: ProductOption[], v: ProductVariant): number[] {
  const vals = valuesOf(v)
  return opts.map((o, i) => {
    const idx = o.values.findIndex((x) => x.toLowerCase() === (vals[i] ?? '').toLowerCase())
    return idx < 0 ? 999 : idx
  })
}

/** Common furniture options, offered as one-tap suggestions. */
const SUGGESTED_NAMES = ['Ukuran', 'Tipe', 'Warna', 'Bahan']
const SUGGESTED_VALUES: Record<string, string[]> = {
  ukuran: ['90×200', '100×200', '120×200', '160×200', '180×200', '200×200'],
  tipe: ['Kasur saja', 'Full set'],
  warna: ['Putih', 'Hitam', 'Abu-abu', 'Coklat', 'Krem'],
  bahan: ['Kain', 'Kulit sintetis', 'Kayu jati', 'Kayu mahoni'],
}

interface OptionsEditorProps {
  value: DraftOption[]
  onChange: (next: DraftOption[]) => void
  lang: 'id' | 'en'
}

/** Up to three options, each a name plus value chips. Chips are editable in place (a rename). */
export const OptionsEditor: React.FC<OptionsEditorProps> = ({ value, onChange, lang }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const update = (key: string, fn: (o: DraftOption) => DraftOption) => onChange(value.map((o) => (o.key === key ? fn(o) : o)))
  const addValues = (key: string, raw: string) => {
    const parts = raw
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length === 0) return
    update(key, (o) => {
      const have = new Set(o.values.map((v) => v.text.trim().toLowerCase()))
      const add = parts.filter((p) => !have.has(p.toLowerCase()) && (have.add(p.toLowerCase()), true))
      return { ...o, values: [...o.values, ...add.map((text) => ({ text, orig: null }))] }
    })
    setDrafts((d) => ({ ...d, [key]: '' }))
  }
  const usedNames = new Set(value.map((o) => o.name.trim().toLowerCase()))

  return (
    <div className="flex flex-col gap-3">
      {value.map((o, oi) => {
        const suggestions = (SUGGESTED_VALUES[o.name.trim().toLowerCase()] ?? []).filter((s) => !o.values.some((v) => v.text.trim().toLowerCase() === s.toLowerCase()))
        return (
          <div key={o.key} className="rounded-xl border border-[#E3E8EE] bg-[#F8FAFC] p-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 shrink-0 rounded-md bg-white border border-[#E3E8EE] grid place-items-center text-[11.5px] font-semibold text-[#556270]">{oi + 1}</span>
              <input
                value={o.name}
                onChange={(e) => update(o.key, (x) => ({ ...x, name: e.target.value }))}
                placeholder={tr('Nama opsi, mis. Ukuran', 'Option name, e.g. Size')}
                aria-label={tr(`Nama opsi ${oi + 1}`, `Option ${oi + 1} name`)}
                className={`${inputCls} h-9 bg-white font-medium`}
              />
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x.key !== o.key))}
                aria-label={tr(`Hapus opsi ${o.name || oi + 1}`, `Remove option ${o.name || oi + 1}`)}
                className="w-9 h-9 shrink-0 rounded-lg grid place-items-center text-[#556270] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
              >
                <Trash2 size={15} />
              </button>
            </div>
            {!o.name.trim() && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SUGGESTED_NAMES.filter((n) => !usedNames.has(n.toLowerCase())).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => update(o.key, (x) => ({ ...x, name: n }))}
                    className="h-7 px-2.5 rounded-full border border-dashed border-[#C5CED8] bg-white text-[12px] text-[#414D5A] hover:border-[#1769AA] hover:text-[#1769AA] cursor-pointer"
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {o.values.map((v, vi) => (
                <span key={vi} className="inline-flex items-center h-8 rounded-lg border border-[#C5CED8] bg-white pl-2 pr-0.5 focus-within:border-[#1769AA]">
                  <input
                    value={v.text}
                    onChange={(e) => update(o.key, (x) => ({ ...x, values: x.values.map((y, j) => (j === vi ? { ...y, text: e.target.value } : y)) }))}
                    aria-label={tr(`Nilai ${vi + 1} ${o.name}`, `${o.name} value ${vi + 1}`)}
                    size={Math.max(3, v.text.length + 1)}
                    className="bg-transparent text-[12.5px] text-[#16202A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => update(o.key, (x) => ({ ...x, values: x.values.filter((_, j) => j !== vi) }))}
                    aria-label={tr(`Hapus ${v.text}`, `Remove ${v.text}`)}
                    className="w-6 h-6 rounded-md grid place-items-center text-[#8A96A3] hover:text-[#DC2626] cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
              <input
                value={drafts[o.key] ?? ''}
                onChange={(e) => {
                  const t = e.target.value
                  if (t.includes(',')) addValues(o.key, t)
                  else setDrafts((d) => ({ ...d, [o.key]: t }))
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addValues(o.key, drafts[o.key] ?? '')
                  } else if (e.key === 'Backspace' && !(drafts[o.key] ?? '') && o.values.length > 0 && o.values[o.values.length - 1].orig === null) {
                    update(o.key, (x) => ({ ...x, values: x.values.slice(0, -1) }))
                  }
                }}
                onBlur={() => addValues(o.key, drafts[o.key] ?? '')}
                placeholder={o.values.length ? tr('+ nilai lain', '+ another') : tr('Ketik nilai, tekan Enter', 'Type a value, press Enter')}
                aria-label={tr(`Tambah nilai ${o.name}`, `Add ${o.name} value`)}
                className="h-8 min-w-[150px] flex-1 px-2 rounded-lg border border-dashed border-[#C5CED8] bg-white text-[12.5px] focus:outline-none focus:border-[#1769AA]"
              />
            </div>
            {suggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] text-[#8A96A3]">{tr('Saran:', 'Suggestions:')}</span>
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => addValues(o.key, s)}
                    className="h-6 px-2 rounded-md text-[11.5px] text-[#1769AA] bg-[#E3EFF8] hover:bg-[#D2E5F4] cursor-pointer"
                  >
                    + {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
      {value.length < MAX_OPTIONS && (
        <button
          type="button"
          onClick={() => onChange([...value, { key: newKey(), name: '', values: [], from: null }])}
          className="inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-dashed border-[#C5CED8] text-[13px] font-medium text-[#1769AA] hover:bg-[#F3F8FC] cursor-pointer"
        >
          <Plus size={15} />
          {value.length === 0 ? tr('Tambah opsi (mis. Ukuran)', 'Add an option (e.g. Size)') : tr('Tambah opsi lain', 'Add another option')}
          <span className="font-normal text-[#8A96A3]">
            ({value.length}/{MAX_OPTIONS})
          </span>
        </button>
      )}
    </div>
  )
}

export interface ComboRow {
  include: boolean
  code: string
  codeTouched: boolean
  cost: number
  sell: number
  stock: number
}

interface ComboTableProps {
  combos: string[][]
  rows: Record<string, ComboRow>
  onChange: (next: Record<string, ComboRow>) => void
  showCost: boolean
  unit: string
  codeError: (code: string, key: string) => string | null
  lang: 'id' | 'en'
}

/** One row per combination: include it, then code, prices and opening stock; plus a fill-all row. */
export const ComboTable: React.FC<ComboTableProps> = ({ combos, rows, onChange, showCost, unit, codeError, lang }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [bulk, setBulk] = useState({ cost: 0, sell: 0, stock: 0 })
  const keys = combos.map(comboKey)
  const included = keys.filter((k) => rows[k]?.include).length
  const set = (k: string, patch: Partial<ComboRow>) => onChange({ ...rows, [k]: { ...rows[k], ...patch } })
  const applyAll = (patch: Partial<ComboRow>) => {
    const next = { ...rows }
    for (const k of keys) if (next[k]?.include) next[k] = { ...next[k], ...patch }
    onChange(next)
  }
  const toggleAll = (on: boolean) => {
    const next = { ...rows }
    for (const k of keys) next[k] = { ...next[k], include: on }
    onChange(next)
  }

  if (combos.length === 0) return null
  return (
    <div className="rounded-xl border border-[#E3E8EE] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F8FAFC] border-b border-[#E3E8EE] text-[12.5px]">
        <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#16202A]">
          <input
            type="checkbox"
            checked={included === keys.length}
            ref={(el) => {
              if (el) el.indeterminate = included > 0 && included < keys.length
            }}
            onChange={(e) => toggleAll(e.target.checked)}
            className="w-4 h-4 accent-[#1769AA]"
          />
          {tr(`${included} dari ${keys.length} kombinasi dipilih`, `${included} of ${keys.length} combinations selected`)}
        </label>
      </div>
      {included > 1 && (
        <div className={`grid ${showCost ? 'grid-cols-[1fr_1fr_0.7fr]' : 'grid-cols-[1fr_0.7fr]'} gap-2 items-end px-3 py-2.5 border-b border-[#E3E8EE] bg-[#F3F8FC]`}>
          {showCost && (
            <div>
              <div className="text-[11px] font-medium text-[#556270] mb-1">{tr('Modal untuk semua', 'Cost for all')}</div>
              <div className="flex gap-1">
                <MoneyInput value={bulk.cost} onChange={(n) => setBulk((b) => ({ ...b, cost: n }))} aria-label={tr('Modal untuk semua', 'Cost for all')} />
                <button
                  type="button"
                  onClick={() => applyAll({ cost: bulk.cost })}
                  className="h-10 px-2.5 rounded-lg bg-[#1769AA] text-white text-[12px] font-medium cursor-pointer shrink-0"
                >
                  {tr('Isi', 'Fill')}
                </button>
              </div>
            </div>
          )}
          <div>
            <div className="text-[11px] font-medium text-[#556270] mb-1">{tr('Harga jual untuk semua', 'Price for all')}</div>
            <div className="flex gap-1">
              <MoneyInput value={bulk.sell} onChange={(n) => setBulk((b) => ({ ...b, sell: n }))} aria-label={tr('Harga jual untuk semua', 'Price for all')} />
              <button
                type="button"
                onClick={() => applyAll({ sell: bulk.sell })}
                className="h-10 px-2.5 rounded-lg bg-[#1769AA] text-white text-[12px] font-medium cursor-pointer shrink-0"
              >
                {tr('Isi', 'Fill')}
              </button>
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[#556270] mb-1">{tr('Stok awal semua', 'Stock for all')}</div>
            <div className="flex gap-1">
              <QtyInput value={bulk.stock} onChange={(n) => setBulk((b) => ({ ...b, stock: n }))} aria-label={tr('Stok awal semua', 'Stock for all')} />
              <button
                type="button"
                onClick={() => applyAll({ stock: bulk.stock })}
                className="h-10 px-2.5 rounded-lg bg-[#1769AA] text-white text-[12px] font-medium cursor-pointer shrink-0"
              >
                {tr('Isi', 'Fill')}
              </button>
            </div>
          </div>
        </div>
      )}
      <ul className="list-none m-0 p-0 divide-y divide-[#EEF1F4] max-h-[46vh] overflow-y-auto">
        {combos.map((vals, i) => {
          const k = keys[i]
          const r = rows[k]
          if (!r) return null
          const err = r.include ? codeError(r.code, k) : null
          return (
            <li key={k} className={`px-3 py-2.5 ${r.include ? '' : 'bg-[#FAFBFC]'}`}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={r.include} onChange={(e) => set(k, { include: e.target.checked })} className="w-4 h-4 accent-[#1769AA]" />
                <span className={`text-[13px] font-semibold ${r.include ? 'text-[#16202A]' : 'text-[#8A96A3]'}`}>{comboName(vals)}</span>
              </label>
              {r.include && (
                <div className={`mt-2 grid grid-cols-2 ${showCost ? 'sm:grid-cols-[1.3fr_1fr_1fr_0.8fr]' : 'sm:grid-cols-[1.3fr_1fr_0.8fr]'} gap-2 pl-6`}>
                  <div className="col-span-2 sm:col-span-1">
                    <input
                      value={r.code}
                      onChange={(e) => set(k, { code: e.target.value.toUpperCase(), codeTouched: true })}
                      aria-label={tr(`Kode ${comboName(vals)}`, `${comboName(vals)} code`)}
                      className={`${inputCls} font-mono uppercase text-[12.5px] ${err ? 'border-[#FCA5A5]' : ''}`}
                    />
                    {err && <div className="mt-0.5 text-[11px] text-[#B91C1C]">{err}</div>}
                  </div>
                  {showCost && <MoneyInput value={r.cost} onChange={(n) => set(k, { cost: n })} aria-label={tr(`Modal ${comboName(vals)}`, `${comboName(vals)} cost`)} />}
                  <MoneyInput value={r.sell} onChange={(n) => set(k, { sell: n })} aria-label={tr(`Harga jual ${comboName(vals)}`, `${comboName(vals)} price`)} />
                  <QtyInput
                    value={r.stock}
                    onChange={(n) => set(k, { stock: n })}
                    suffix={unit}
                    aria-label={tr(`Stok awal ${comboName(vals)}`, `${comboName(vals)} opening stock`)}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="px-3 py-2 border-t border-[#E3E8EE] bg-[#F8FAFC] text-[11.5px] text-[#556270]">
        {showCost
          ? tr('Kolom: kode · modal · harga jual · stok awal', 'Columns: code · cost · price · opening stock')
          : tr('Kolom: kode · harga jual · stok awal', 'Columns: code · price · opening stock')}
      </div>
    </div>
  )
}
