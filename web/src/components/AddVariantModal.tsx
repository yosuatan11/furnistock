import React, { useMemo, useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { api, type Product, type ProductVariant } from '../api'
import { abbr, comboKey, comboName, hasOptions, isStandard, valuesOf } from './VariantOptions'
import { Field, Modal, MoneyInput, QtyInput, btnPrimary, btnSecondary, inputCls } from './ui/Modal'

/**
 * Add one variant at a time. The owner answers three things (which colour or
 * size, the selling price, the opening stock); the code and cost are filled in
 * from the closest existing variant and stay folded away unless needed.
 */

interface Props {
  open: boolean
  product: Product
  allCodes: Set<string>
  isOwner: boolean
  lang: 'id' | 'en'
  onClose: () => void
  onSaved: (created: ProductVariant, renamed?: ProductVariant) => void
  onOpenOptions: () => void
}

const COLOURS = ['putih', 'hitam', 'abu', 'coklat', 'cokelat', 'krem', 'merah', 'biru', 'hijau', 'kuning', 'natural', 'walnut', 'oak', 'grey', 'cream', 'navy', 'maroon']
const guessName = (names: string[]) => {
  if (!names.length) return ''
  if (names.every((n) => /^\d/.test(n))) return 'Ukuran'
  if (names.every((n) => COLOURS.some((c) => n.toLowerCase().includes(c)))) return 'Warna'
  return ''
}
const natural = (a: string, b: string) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const valueCode = (v: string) => /^\d+/.exec(v.trim())?.[0] ?? abbr(v, 3)
/** Most common code stem once the per-variant tail is dropped: one segment per option (SPR-KUA-180-FS → SPR-KUA). */
const sharedStem = (codes: string[], tail = 1) => {
  const counts = new Map<string, number>()
  for (const c of codes) {
    const parts = c.toUpperCase().split('-')
    if (parts.length > tail) {
      const stem = parts.slice(0, -tail).join('-')
      counts.set(stem, (counts.get(stem) ?? 0) + 1)
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

const chip = (on: boolean) =>
  `inline-flex items-center h-9 px-3 rounded-[10px] border text-[13px] cursor-pointer transition-colors ${
    on ? 'border-[#1769AA] bg-[#E3EFF8] text-[#0F4C7D] font-medium' : 'border-[#D5DCE3] bg-white text-[#414D5A] hover:border-[#A4AFBB]'
  }`

export const AddVariantModal: React.FC<Props> = (props) => (props.open ? <Inner {...props} /> : null)

const Inner: React.FC<Props> = ({ product, allCodes, isOwner, lang, onClose, onSaved, onOpenOptions }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const withOptions = hasOptions(product)
  const opts = product.options ?? []
  const unit = product.unit || 'Unit'
  const freeNames = product.variants.map((v) => v.variant_name.trim()).filter((n) => n && !isStandard(n))
  const onlyStandard = !withOptions && product.variants.length === 1 && isStandard(product.variants[0].variant_name)
  const label = (i: number) => (withOptions ? opts[i].name : guessName(freeNames) || tr('Nama varian', 'Variant name'))

  // One value per choice; a single text field for items without options.
  const [vals, setVals] = useState<string[]>(() => (withOptions ? opts.map(() => '') : ['']))
  const [typing, setTyping] = useState<Record<number, boolean>>({})
  const [oldName, setOldName] = useState('')
  const [sell, setSell] = useState<number | null>(null)
  const [cost, setCost] = useState<number | null>(null)
  const [stock, setStock] = useState(0)
  const [code, setCode] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const existingKeys = useMemo(() => new Set(product.variants.map((v) => (withOptions ? comboKey(valuesOf(v)) : v.variant_name.trim().toLowerCase()))), [product, withOptions])
  const filled = vals.every((v) => v.trim())
  const duplicate = filled && existingKeys.has(withOptions ? comboKey(vals.map((v) => v.trim())) : vals[0].trim().toLowerCase())

  // Closest existing variant: shares the most chosen values (e.g. same size → same price).
  const sibling = useMemo(() => {
    let best = product.variants[0]
    let score = -1
    for (const v of product.variants) {
      const s = withOptions ? valuesOf(v).filter((x, i) => vals[i] && same(x, vals[i])).length : 0
      if (s > score) {
        best = v
        score = s
      }
    }
    return best
  }, [product, vals, withOptions])

  const autoCode = useMemo(() => {
    const stem = product.variants.length > 1 ? sharedStem(product.variants.map((v) => v.code), Math.max(1, opts.length)) : ''
    const base = [stem || [abbr(product.category), abbr(product.name)].filter(Boolean).join('-'), ...vals.filter((v) => v.trim()).map(valueCode)].filter(Boolean).join('-')
    let c = base
    for (let i = 2; allCodes.has(c); i++) c = `${base}-${i}`
    return c
  }, [product, vals, allCodes])

  const sellNow = sell ?? sibling?.default_sell_price ?? 0
  const costNow = cost ?? sibling?.cost_price ?? 0
  const codeNow = (code ?? autoCode).trim().toUpperCase()

  const reset = () => {
    setVals(withOptions ? opts.map(() => '') : [''])
    setTyping({})
    setSell(null)
    setCost(null)
    setStock(0)
    setCode(null)
    setErr('')
  }

  const save = async (again: boolean) => {
    setErr('')
    const name = comboName(vals.map((v) => v.trim()))
    if (!filled) return setErr(tr(`Pilih atau isi ${vals.map((_, i) => label(i).toLowerCase()).join(' dan ')} dulu`, 'Choose a value first'))
    if (duplicate) return setErr(tr(`${name} sudah ada`, `${name} already exists`))
    if (onlyStandard && !oldName.trim()) return setErr(tr('Beri nama varian yang sudah ada dulu', 'Name the existing variant first'))
    if (!(sellNow > 0)) return setErr(tr('Harga jual belum diisi', 'Enter a selling price'))
    if (!codeNow) return setErr(tr('Kode wajib diisi', 'Code is required'))
    if (allCodes.has(codeNow)) return setErr(tr(`Kode ${codeNow} sudah dipakai`, `Code ${codeNow} is taken`))
    setSaving(true)
    try {
      let created: ProductVariant
      let renamed: ProductVariant | undefined
      if (withOptions) {
        const clean = vals.map((v, i) => opts[i].values.find((x) => same(x, v)) ?? v.trim())
        if (clean.some((v, i) => !opts[i].values.includes(v))) {
          await api.setProductOptions(product.id, {
            options: opts.map((o, i) => ({ name: o.name, values: o.values.includes(clean[i]) ? o.values : [...o.values, clean[i]], from: i, renames: {} })),
          })
        }
        ;[created] = await api.createVariants(product.id, [
          { code: codeNow, option_values: clean, cost_price: isOwner ? costNow : 0, default_sell_price: sellNow, initial_stock: stock },
        ])
      } else {
        if (onlyStandard) {
          const old = product.variants[0]
          renamed = await api.updateVariant(old.id, {
            product_name: '',
            category: '',
            brand: product.brand,
            unit: product.unit,
            variant_name: oldName.trim(),
            cost_price: old.cost_price,
            default_sell_price: old.default_sell_price,
          })
        }
        created = await api.createVariant({
          product_id: product.id,
          code: codeNow,
          variant_name: vals[0].trim(),
          cost_price: isOwner ? costNow : 0,
          default_sell_price: sellNow,
          initial_stock: stock,
        })
      }
      onSaved(created, renamed)
      if (again) reset()
      else onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('Gagal menyimpan', 'Failed to save'))
    } finally {
      setSaving(false)
    }
  }

  const valueField = (i: number) => {
    // Items without options: just type the name; show what exists so it is not typed twice.
    if (!withOptions)
      return (
        <Field
          key={i}
          label={label(i)}
          required
          hint={freeNames.length ? tr(`Sudah ada: ${[...freeNames].sort(natural).join(', ')}`, `Existing: ${freeNames.join(', ')}`) : undefined}
        >
          {(id) => (
            <input
              id={id}
              autoFocus
              value={vals[0]}
              onChange={(e) => setVals([e.target.value])}
              placeholder={label(i) === 'Warna' ? tr('mis. Merah', 'e.g. Red') : label(i) === 'Ukuran' ? tr('mis. 200×200', 'e.g. 200×200') : tr('mis. Merah', 'e.g. Red')}
              className={`${inputCls} ${duplicate ? 'border-[#F59E0B]' : ''}`}
            />
          )}
        </Field>
      )
    const values = [...opts[i].values].sort(natural)
    const isNew = typing[i] || (vals[i] && !values.some((x) => same(x, vals[i])))
    return (
      <div key={i}>
        <div className="text-[12.5px] font-medium text-[#414D5A] mb-1.5">
          {opts[i].name} <span className="text-[#DC2626]">*</span>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={opts[i].name}>
          {values.map((x) => (
            <button
              key={x}
              type="button"
              role="radio"
              aria-checked={same(vals[i], x) && !typing[i]}
              onClick={() => {
                setVals((v) => v.map((y, j) => (j === i ? x : y)))
                setTyping((t) => ({ ...t, [i]: false }))
              }}
              className={chip(same(vals[i], x) && !typing[i])}
            >
              {x}
            </button>
          ))}
          {isNew ? (
            <input
              autoFocus
              value={vals[i]}
              onChange={(e) => setVals((v) => v.map((y, j) => (j === i ? e.target.value : y)))}
              placeholder={tr(`${opts[i].name} baru`, `New ${opts[i].name}`)}
              aria-label={tr(`${opts[i].name} baru`, `New ${opts[i].name}`)}
              className={`${inputCls} h-9 w-[180px]`}
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTyping((t) => ({ ...t, [i]: true }))
                setVals((v) => v.map((y, j) => (j === i ? '' : y)))
              }}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-[10px] border border-dashed border-[#A4AFBB] text-[13px] text-[#556270] hover:text-[#16202A] cursor-pointer"
            >
              <Plus size={14} />
              {tr('Baru', 'New')}
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={tr('Tambah varian', 'Add variant')}
      subtitle={product.name}
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" onClick={() => void save(true)} disabled={saving} className={`${btnSecondary} whitespace-nowrap`}>
            {tr('Simpan & tambah lagi', 'Save & add another')}
          </button>
          <button type="button" onClick={() => void save(false)} disabled={saving} className={btnPrimary}>
            {saving ? tr('Menyimpan...', 'Saving...') : tr('Simpan', 'Save')}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {(withOptions ? opts.map((_, i) => i) : [0]).map(valueField)}
        {duplicate && <p className="m-0 -mt-2 text-[12px] text-[#B45309]">{tr(`${comboName(vals.map((v) => v.trim()))} sudah ada`, 'Already exists')}</p>}

        {onlyStandard && (
          <Field label={tr(`Nama varian yang sudah ada (${product.variants[0].code})`, `Name of the existing variant (${product.variants[0].code})`)} required>
            {(id) => <input id={id} value={oldName} onChange={(e) => setOldName(e.target.value)} placeholder={tr('mis. Putih', 'e.g. White')} className={inputCls} />}
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={tr('Harga jual', 'Selling price')} required>
            {(id) => <MoneyInput id={id} value={sellNow} onChange={setSell} />}
          </Field>
          <Field label={tr('Stok awal', 'Opening stock')} hint={tr('Boleh 0', 'Can be 0')}>
            {(id) => <QtyInput id={id} value={stock} onChange={setStock} suffix={unit} />}
          </Field>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setMore((m) => !m)}
            aria-expanded={more}
            className="inline-flex items-center gap-1 text-[12.5px] text-[#556270] hover:text-[#16202A] cursor-pointer"
          >
            <ChevronDown size={14} className={`transition-transform ${more ? 'rotate-180' : ''}`} />
            {tr('Kode', 'Code')} <span className="font-mono text-[#16202A]">{codeNow || '-'}</span>
            {isOwner && (
              <>
                {' '}
                · {tr('modal', 'cost')} {costNow ? `Rp${costNow.toLocaleString('id-ID')}` : '-'}
              </>
            )}
          </button>
          {more && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label={tr('Kode', 'Code')} hint={tr('Dibuat otomatis', 'Generated')}>
                {(id) => <input id={id} value={code ?? autoCode} onChange={(e) => setCode(e.target.value.toUpperCase())} className={`${inputCls} font-mono uppercase`} />}
              </Field>
              {isOwner && (
                <Field label={tr('Harga modal', 'Cost price')} hint={sibling ? tr(`Diambil dari ${sibling.code}`, `From ${sibling.code}`) : undefined}>
                  {(id) => <MoneyInput id={id} value={costNow} onChange={setCost} />}
                </Field>
              )}
            </div>
          )}
        </div>

        {err && (
          <p role="alert" className="m-0 text-[12.5px] font-medium text-[#B91C1C]">
            {err}
          </p>
        )}
        <div className="pt-3 border-t border-[#EEF1F4] flex">
          <button type="button" onClick={onOpenOptions} className="self-start text-[12.5px] text-[#556270] hover:text-[#16202A] cursor-pointer text-left">
            {withOptions ? tr('Butuh variasi lain, mis. Warna?', 'Need another choice?') : tr('Punya ukuran dan warna sekaligus?', 'Size and colour at once?')}{' '}
            <span className="font-medium text-[#1769AA]">{tr('Atur variasi', 'Set up choices')}</span>
          </button>
        </div>
      </div>
    </Modal>
  )
}
