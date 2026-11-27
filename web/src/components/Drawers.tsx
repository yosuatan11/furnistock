import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { X, Printer } from 'lucide-react'
import {
  api,
  type CreateItemPayload,
  type Item,
  type Movement,
  type MovementType,
} from '../api'

const FieldLabel: React.FC<{ htmlFor?: string; required?: boolean; children: React.ReactNode }> = ({
  htmlFor,
  required,
  children,
}) => (
  <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor={htmlFor}>
    {children}{' '}
    {required ? (
      <span className="text-[#B91C1C]" title="Wajib diisi">*</span>
    ) : (
      <span className="text-[11px] font-normal text-[#8A8882]">(Opsional)</span>
    )}
  </label>
)

interface DrawerShellProps {
  open: boolean
  title: string
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
}

export const DrawerShell: React.FC<DrawerShellProps> = ({
  open,
  title,
  onClose,
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex justify-end bg-[#141413]/35 no-print"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            className="w-full max-w-[440px] h-full bg-white border-l border-[#E6E4DF] flex flex-col"
            initial={{ x: 28, opacity: 0.8 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 28, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="px-5 py-4 border-b border-[#E6E4DF] flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#141413] m-0">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="w-7 h-7 rounded-md border border-[#E6E4DF] grid place-items-center text-[#575652] hover:bg-[#F5F4F0] hover:text-[#141413] cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">{children}</div>

            {footer && (
              <div className="px-5 py-3.5 border-t border-[#E6E4DF] flex justify-end gap-2">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const MOVEMENT_LABELS: Record<MovementType, string> = {
  in: 'Barang Masuk (Supplier / Workshop)',
  out: 'Barang Keluar (Pengiriman / DO)',
  reserve: 'Booking / Alokasi Pesanan (DP)',
  release: 'Batal Booking (Kembalikan ke Tersedia)',
  transfer_showroom: 'Transfer Gudang → Display Showroom',
  transfer_warehouse: 'Transfer Showroom → Gudang Utama',
  repair_in: 'Masuk Servis / Repolish',
  repair_done: 'Selesai Servis → Layak Jual',
  damaged: 'Catat Rusak / Afkir',
  opname: 'Stock Opname',
}

interface MovementDrawerProps {
  open: boolean
  items: Item[]
  initialItemId?: number
  initialType?: MovementType
  onClose: () => void
  onSuccess: (msg: string) => void
}

export const MovementDrawer: React.FC<MovementDrawerProps> = ({
  open,
  items,
  initialItemId,
  initialType = 'in',
  onClose,
  onSuccess,
}) => {
  const [itemId, setItemId] = useState<number>(initialItemId || items[0]?.id || 0)
  const [movType, setMovType] = useState<MovementType>(initialType)
  const [qty, setQty] = useState<number>(1)
  const [party, setParty] = useState('')
  const [referenceNo, setReferenceNo] = useState('')
  const [reason, setReason] = useState('Pengiriman Pelanggan')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setItemId(initialItemId || items[0]?.id || 0)
      setMovType(initialType)
      setQty(1)
      setParty('')
      setReferenceNo('')
      setNotes('')
      setError('')
    }
  }, [open, initialItemId, initialType, items])

  const selected = items.find((i) => i.id === itemId) || items[0]
  const avail = selected ? Math.max(0, selected.qty_on_hand - selected.qty_allocated) : 0

  const previewText = (() => {
    if (!selected) return { formula: '-', result: '-', valid: true }
    const q = Math.max(0, qty || 0)
    switch (movType) {
      case 'in':
        return {
          formula: `Fisik ${selected.qty_on_hand} + ${q}`,
          result: `Saldo baru: ${selected.qty_on_hand + q}`,
          valid: true,
        }
      case 'out': {
        const next = selected.qty_on_hand - q
        return {
          formula: `Fisik ${selected.qty_on_hand} - ${q}`,
          result: next < 0 ? `Stok kurang (${next})` : `Saldo baru: ${next}`,
          valid: next >= 0,
        }
      }
      case 'reserve': {
        const nextAvail = avail - q
        return {
          formula: `Tersedia ${avail} - ${q}`,
          result: nextAvail < 0 ? `Tersedia kurang (${nextAvail})` : `Tersedia baru: ${nextAvail}`,
          valid: nextAvail >= 0,
        }
      }
      case 'release': {
        const nextAlloc = selected.qty_allocated - q
        return {
          formula: `Dipesan ${selected.qty_allocated} - ${q}`,
          result: nextAlloc < 0 ? `Melebihi dipesan (${nextAlloc})` : `Dipesan baru: ${nextAlloc}`,
          valid: nextAlloc >= 0,
        }
      }
      case 'transfer_showroom': {
        const nextAvail = avail - q
        return {
          formula: `Gudang ${selected.qty_on_hand} - ${q} → Showroom ${selected.qty_showroom} + ${q}`,
          result: nextAvail < 0 ? 'Stok tersedia kurang' : `Showroom: ${selected.qty_showroom + q}`,
          valid: nextAvail >= 0,
        }
      }
      case 'transfer_warehouse': {
        const nextShow = selected.qty_showroom - q
        return {
          formula: `Showroom ${selected.qty_showroom} - ${q} → Gudang ${selected.qty_on_hand} + ${q}`,
          result: nextShow < 0 ? 'Stok showroom kurang' : `Gudang: ${selected.qty_on_hand + q}`,
          valid: nextShow >= 0,
        }
      }
      case 'repair_in': {
        const nextAvail = avail - q
        return {
          formula: `Tersedia ${avail} - ${q} → Servis ${selected.qty_repair} + ${q}`,
          result: nextAvail < 0 ? 'Stok tersedia kurang' : `Servis: ${selected.qty_repair + q}`,
          valid: nextAvail >= 0,
        }
      }
      case 'repair_done': {
        const nextRep = selected.qty_repair - q
        return {
          formula: `Servis ${selected.qty_repair} - ${q} → Gudang ${selected.qty_on_hand} + ${q}`,
          result: nextRep < 0 ? 'Unit servis kurang' : `Gudang: ${selected.qty_on_hand + q}`,
          valid: nextRep >= 0,
        }
      }
      case 'damaged': {
        const nextAvail = avail - q
        return {
          formula: `Tersedia ${avail} - ${q} → Rusak ${selected.qty_damaged} + ${q}`,
          result: nextAvail < 0 ? 'Stok tersedia kurang' : `Rusak: ${selected.qty_damaged + q}`,
          valid: nextAvail >= 0,
        }
      }
      default:
        return { formula: '-', result: '-', valid: true }
    }
  })()

  const handleSubmit = async () => {
    if (!selected) return
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Jumlah wajib diisi dan minimal 1 unit')
      return
    }
    if ((movType === 'in' || movType === 'out') && !party.trim()) {
      setError(
        movType === 'in'
          ? 'Nama supplier / pengrajin wajib diisi untuk barang masuk'
          : 'Nama pelanggan / tujuan wajib diisi untuk barang keluar'
      )
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await api.recordMovement({
        item_id: selected.id,
        type: movType,
        qty,
        party,
        reference_no: referenceNo,
        reason,
        notes,
      })
      onSuccess(`Mutasi ${selected.sku} (${qty} unit) berhasil dicatat`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan mutasi')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DrawerShell
      open={open}
      title="Catat Mutasi & Status Stok"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting || !previewText.valid}
            onClick={handleSubmit}
            className="px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Mutasi'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        {error && (
          <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
            {error}
          </div>
        )}

        <div>
          <FieldLabel htmlFor="mov-item" required>Furniture (SKU)</FieldLabel>
          <select
            id="mov-item"
            value={itemId}
            onChange={(e) => setItemId(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] bg-white"
          >
            {items.map((it) => (
              <option key={it.id} value={it.id}>
                {it.sku} — {it.name} (Fisik: {it.qty_on_hand})
              </option>
            ))}
          </select>
        </div>

        <div>
          <FieldLabel htmlFor="mov-type" required>Jenis Mutasi / Status</FieldLabel>
          <select
            id="mov-type"
            value={movType}
            onChange={(e) => setMovType(e.target.value as MovementType)}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] bg-white"
          >
            {(Object.keys(MOVEMENT_LABELS) as MovementType[])
              .filter((t) => t !== 'opname')
              .map((t) => (
                <option key={t} value={t}>
                  {MOVEMENT_LABELS[t]}
                </option>
              ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <FieldLabel htmlFor="mov-qty" required>Jumlah (Unit)</FieldLabel>
            <input
              id="mov-qty"
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <FieldLabel htmlFor="mov-ref">No. Surat Jalan / DO</FieldLabel>
            <input
              id="mov-ref"
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder={movType === 'in' ? 'SJ-2026-091' : 'DO-314'}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
        </div>

        {/* Live Balance Preview */}
        <div className="flex items-center justify-between px-3 py-2.5 rounded-md bg-[#F7F6F3] border border-[#E6E4DF] text-[12px]">
          <span className="font-mono-num text-[#575652]">{previewText.formula}</span>
          <span
            className={`font-mono-num font-semibold ${
              previewText.valid ? 'text-[#141413]' : 'text-[#B91C1C]'
            }`}
          >
            {previewText.result}
          </span>
        </div>

        {selected && selected.colli_count > 1 && (
          <div className="px-3 py-2 rounded-md bg-[#FAF9F7] border border-[#E6E4DF] text-[12px] text-[#575652]">
            Catatan Koli: 1 unit = <strong className="text-[#141413]">{selected.colli_count} koli/dus</strong> (Total{' '}
            <span className="font-mono-num font-semibold">{selected.colli_count * Math.max(0, qty)}</span> koli)
          </div>
        )}

        <div>
          <FieldLabel htmlFor="mov-party" required={movType === 'in' || movType === 'out'}>
            {movType === 'in' ? 'Supplier / Pengrajin' : 'Pelanggan / Lokasi Tujuan'}
          </FieldLabel>
          <input
            id="mov-party"
            type="text"
            value={party}
            onChange={(e) => setParty(e.target.value)}
            placeholder={movType === 'in' ? 'Workshop Kayu Jepara' : 'Ibu Sari — Pondok Indah / Showroom Lt. 1'}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
          />
        </div>

        {movType === 'out' && (
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="mov-reason">
              Alasan Pengeluaran
            </label>
            <select
              id="mov-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] bg-white"
            >
              <option>Pengiriman Pelanggan</option>
              <option>Penjualan Showroom</option>
              <option>Retur ke Supplier</option>
              <option>Lainnya</option>
            </select>
          </div>
        )}

        <div>
          <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="mov-notes">
            Catatan Kondisi / Pengiriman
          </label>
          <textarea
            id="mov-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Opsional (mis. QC lulus, armada L300)"
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] min-h-[64px]"
          />
        </div>
      </div>
    </DrawerShell>
  )
}

interface CreateItemDrawerProps {
  open: boolean
  items: Item[]
  onClose: () => void
  onSuccess: (msg: string) => void
}

export const CreateItemDrawer: React.FC<CreateItemDrawerProps> = ({
  open,
  items,
  onClose,
  onSuccess,
}) => {
  const parentCandidates = items.filter((i) => !i.parent_id)
  const [form, setForm] = useState<CreateItemPayload>({
    parent_id: null,
    sku: '',
    name: '',
    category: 'Kursi',
    material: '',
    finishing: '',
    dimensions: '',
    location_zone: 'Gudang Utama',
    rack_code: '',
    colli_count: 1,
    lead_time_days: 14,
    qty_on_hand: 0,
    qty_min: 5,
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setError('')
    }
  }, [open])

  const handleSubmit = async () => {
    if (!form.name.trim() || !form.sku.trim()) {
      setError('Nama furniture dan kode SKU wajib diisi')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const created = await api.createItem(form)
      onSuccess(`Master barang ${created.sku} ditambahkan`)
      onClose()
      setForm((f) => ({ ...f, sku: '', name: '', finishing: '', qty_on_hand: 0 }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan barang')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DrawerShell
      open={open}
      title="Input Barang Baru"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Barang'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && (
          <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
            {error}
          </div>
        )}

        <div>
          <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-parent">
            Induk Model (Opsional — isi jika ini varian finishing/ukuran)
          </label>
          <select
            id="new-parent"
            value={form.parent_id ?? ''}
            onChange={(e) =>
              setForm({ ...form, parent_id: e.target.value ? Number(e.target.value) : null })
            }
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] bg-white"
          >
            <option value="">Model Utama Baru (Bukan Varian)</option>
            {parentCandidates.map((p) => (
              <option key={p.id} value={p.id}>
                Varian dari: {p.sku} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <FieldLabel htmlFor="new-name" required>Nama Furniture / Varian</FieldLabel>
          <input
            id="new-name"
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Kursi Santai Jati + Cushion"
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <FieldLabel htmlFor="new-sku" required>Kode SKU</FieldLabel>
            <input
              id="new-sku"
              type="text"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              placeholder="KRS-JTI-015"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num uppercase"
            />
          </div>
          <div>
            <FieldLabel htmlFor="new-cat" required>Kategori</FieldLabel>
            <select
              id="new-cat"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] bg-white"
            >
              <option>Kursi</option>
              <option>Bangku</option>
              <option>Lemari</option>
              <option>Kasur</option>
              <option>Meja</option>
              <option>Rak &amp; Lainnya</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-mat">
              Material
            </label>
            <input
              id="new-mat"
              type="text"
              value={form.material}
              onChange={(e) => setForm({ ...form, material: e.target.value })}
              placeholder="Kayu Jati Solid"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-fin">
              Finishing / Kain
            </label>
            <input
              id="new-fin"
              type="text"
              value={form.finishing}
              onChange={(e) => setForm({ ...form, finishing: e.target.value })}
              placeholder="Natural Matte"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-dim">
              Dimensi (P × L × T)
            </label>
            <input
              id="new-dim"
              type="text"
              value={form.dimensions}
              onChange={(e) => setForm({ ...form, dimensions: e.target.value })}
              placeholder="65 × 70 × 78 cm"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-rack">
              Lokasi Rak
            </label>
            <input
              id="new-rack"
              type="text"
              value={form.rack_code}
              onChange={(e) => setForm({ ...form, rack_code: e.target.value })}
              placeholder="A-02-01"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-colli">
              Jumlah Koli / Dus per Unit
            </label>
            <input
              id="new-colli"
              type="number"
              min={1}
              value={form.colli_count}
              onChange={(e) => setForm({ ...form, colli_count: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-lead">
              Lead Time Produksi (Hari)
            </label>
            <input
              id="new-lead"
              type="number"
              min={0}
              value={form.lead_time_days}
              onChange={(e) => setForm({ ...form, lead_time_days: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-stock">
              Stok Awal
            </label>
            <input
              id="new-stock"
              type="number"
              min={0}
              value={form.qty_on_hand}
              onChange={(e) => setForm({ ...form, qty_on_hand: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="new-min">
              Batas Minimum
            </label>
            <input
              id="new-min"
              type="number"
              min={0}
              value={form.qty_min}
              onChange={(e) => setForm({ ...form, qty_min: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
        </div>
      </div>
    </DrawerShell>
  )
}

interface OpnameDrawerProps {
  open: boolean
  item: Item | null
  onClose: () => void
  onSuccess: (msg: string) => void
}

export const OpnameDrawer: React.FC<OpnameDrawerProps> = ({
  open,
  item,
  onClose,
  onSuccess,
}) => {
  const [actualQty, setActualQty] = useState(0)
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open && item) {
      setActualQty(item.qty_on_hand)
      setNotes('')
      setError('')
    }
  }, [open, item])

  if (!item) return null
  const diff = actualQty - item.qty_on_hand

  const handleSubmit = async () => {
    setSubmitting(true)
    setError('')
    try {
      await api.recordOpname({ item_id: item.id, actual_qty: actualQty, notes })
      onSuccess(`Stock Opname ${item.sku} disimpan (selisih ${diff >= 0 ? `+${diff}` : diff})`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan opname')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DrawerShell
      open={open}
      title="Stock Opname Cepat"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Menyimpan...' : 'Sesuaikan Stok'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        {error && (
          <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
            {error}
          </div>
        )}

        <div className="p-3 rounded-md bg-[#F7F6F3] border border-[#E6E4DF]">
          <div className="font-mono-num text-[12px] text-[#575652]">{item.sku} · Rak {item.rack_code || '-'}</div>
          <div className="font-semibold text-[13.5px] text-[#141413] mt-0.5">{item.name}</div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <span className="block text-[12px] font-medium text-[#575652] mb-1">Stok Sistem</span>
            <div className="px-2.5 py-1.5 border border-[#E6E4DF] rounded-md bg-[#FAF9F7] font-mono-num text-[13px]">
              {item.qty_on_hand} unit
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="opn-actual">
              Hasil Hitung Fisik
            </label>
            <input
              id="opn-actual"
              type="number"
              min={0}
              value={actualQty}
              onChange={(e) => setActualQty(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
        </div>

        <div className="flex items-center justify-between px-3 py-2 rounded-md bg-[#F7F6F3] border border-[#E6E4DF] text-[12.5px]">
          <span className="text-[#575652]">Selisih Opname</span>
          <span
            className={`font-mono-num font-semibold ${
              diff === 0 ? 'text-[#575652]' : diff > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {diff > 0 ? `+${diff}` : diff} unit
          </span>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="opn-notes">
            Catatan Selisih
          </label>
          <textarea
            id="opn-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Misal: 1 unit ditemukan di area packing"
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] min-h-[72px]"
          />
        </div>
      </div>
    </DrawerShell>
  )
}

interface PrintLabelModalProps {
  item: Item | null
  onClose: () => void
}

export const PrintLabelModal: React.FC<PrintLabelModalProps> = ({ item, onClose }) => {
  if (!item) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-white rounded-lg border border-[#E6E4DF] w-full max-w-[400px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E6E4DF] flex items-center justify-between no-print">
          <span className="text-[13.5px] font-semibold">Preview Label Rak &amp; Koli</span>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md border border-[#E6E4DF] grid place-items-center text-[#575652] cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        <div className="p-5">
          <div className="border-2 border-[#141413] p-4 rounded-sm">
            <div className="flex items-start justify-between border-b border-[#141413] pb-2 mb-2.5">
              <div>
                <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#575652]">
                  FURNISTOCK // {item.location_zone}
                </div>
                <div className="font-mono-num text-[18px] font-bold tracking-tight text-[#141413]">
                  {item.sku}
                </div>
              </div>
              <div className="px-2 py-0.5 bg-[#141413] text-white font-mono-num text-[12px] font-semibold">
                {item.rack_code || 'NO-RACK'}
              </div>
            </div>

            <div className="text-[14px] font-semibold text-[#141413] mb-1">{item.name}</div>
            <div className="text-[12px] text-[#575652] mb-3">
              {[item.material, item.finishing, item.dimensions].filter(Boolean).join(' · ')}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-dashed border-[#CFCBC3] font-mono-num text-[11.5px]">
              <span>KATEGORI: {item.category.toUpperCase()}</span>
              <span>{item.colli_count} KOLI / UNIT</span>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[#E6E4DF] flex justify-end gap-2 no-print">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium cursor-pointer"
          >
            <Printer size={14} />
            Cetak Label
          </button>
        </div>
      </div>
    </div>
  )
}

interface EditItemDrawerProps {
  item: Item | null
  onClose: () => void
  onSuccess: (msg: string) => void
}

export const EditItemDrawer: React.FC<EditItemDrawerProps> = ({ item, onClose, onSuccess }) => {
  const [name, setName] = useState('')
  const [category, setCategory] = useState('Kursi')
  const [material, setMaterial] = useState('')
  const [finishing, setFinishing] = useState('')
  const [dimensions, setDimensions] = useState('')
  const [rackCode, setRackCode] = useState('')
  const [colliCount, setColliCount] = useState(1)
  const [leadTimeDays, setLeadTimeDays] = useState(7)
  const [qtyMin, setQtyMin] = useState(5)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (item) {
      setName(item.name)
      setCategory(item.category)
      setMaterial(item.material)
      setFinishing(item.finishing)
      setDimensions(item.dimensions)
      setRackCode(item.rack_code)
      setColliCount(item.colli_count)
      setLeadTimeDays(item.lead_time_days)
      setQtyMin(item.qty_min)
      setError('')
    }
  }, [item])

  if (!item) return null

  const handleSave = async () => {
    if (!name.trim()) {
      setError('Nama furniture wajib diisi')
      return
    }
    setSaving(true)
    setError('')
    try {
      await api.updateItem(item.id, {
        name,
        category,
        material,
        finishing,
        dimensions,
        location_zone: item.location_zone || 'Gudang Utama',
        rack_code: rackCode,
        colli_count: colliCount,
        lead_time_days: leadTimeDays,
        qty_min: qtyMin,
      })
      onSuccess(`Data ${item.sku} diperbarui`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui barang')
    } finally {
      setSaving(false)
    }
  }

  return (
    <DrawerShell
      open={!!item}
      title={`Edit Barang · ${item.sku}`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && (
          <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
            {error}
          </div>
        )}
        <div>
          <FieldLabel htmlFor="ed-name" required>Nama Furniture</FieldLabel>
          <input
            id="ed-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <FieldLabel htmlFor="ed-cat" required>Kategori</FieldLabel>
            <select
              id="ed-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] bg-white"
            >
              <option>Kursi</option>
              <option>Bangku</option>
              <option>Lemari</option>
              <option>Kasur</option>
              <option>Meja</option>
              <option>Rak &amp; Lainnya</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="ed-rack">Lokasi Rak</FieldLabel>
            <input
              id="ed-rack"
              type="text"
              value={rackCode}
              onChange={(e) => setRackCode(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <FieldLabel htmlFor="ed-mat">Material</FieldLabel>
            <input
              id="ed-mat"
              type="text"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>
          <div>
            <FieldLabel htmlFor="ed-fin">Finishing</FieldLabel>
            <input
              id="ed-fin"
              type="text"
              value={finishing}
              onChange={(e) => setFinishing(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="ed-dim">Dimensi (P × L × T)</FieldLabel>
          <input
            id="ed-dim"
            type="text"
            value={dimensions}
            onChange={(e) => setDimensions(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <FieldLabel htmlFor="ed-colli">Koli</FieldLabel>
            <input
              id="ed-colli"
              type="number"
              min={1}
              value={colliCount}
              onChange={(e) => setColliCount(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <FieldLabel htmlFor="ed-lead">Lead (Hari)</FieldLabel>
            <input
              id="ed-lead"
              type="number"
              min={0}
              value={leadTimeDays}
              onChange={(e) => setLeadTimeDays(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <FieldLabel htmlFor="ed-min">Min Stok</FieldLabel>
            <input
              id="ed-min"
              type="number"
              min={0}
              value={qtyMin}
              onChange={(e) => setQtyMin(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
        </div>
      </div>
    </DrawerShell>
  )
}

interface ChangePasswordDrawerProps {
  open: boolean
  onClose: () => void
  onSuccess: (msg: string) => void
}

export const ChangePasswordDrawer: React.FC<ChangePasswordDrawerProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const [oldPass, setOldPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setOldPass('')
      setNewPass('')
      setConfirmPass('')
      setError('')
    }
  }, [open])

  const handleSave = async () => {
    if (!oldPass || !newPass) {
      setError('Password lama dan password baru wajib diisi')
      return
    }
    if (newPass.length < 6) {
      setError('Password baru minimal 6 karakter')
      return
    }
    if (newPass !== confirmPass) {
      setError('Konfirmasi password baru tidak cocok')
      return
    }
    setSaving(true)
    setError('')
    try {
      await api.changePassword(oldPass, newPass)
      onSuccess('Password berhasil diperbarui')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti password')
    } finally {
      setSaving(false)
    }
  }

  return (
    <DrawerShell
      open={open}
      title="Ganti Password"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan Password'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && (
          <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
            {error}
          </div>
        )}
        <div>
          <FieldLabel htmlFor="cp-old" required>Password Lama</FieldLabel>
          <input
            id="cp-old"
            type="password"
            value={oldPass}
            onChange={(e) => setOldPass(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
          />
        </div>
        <div>
          <FieldLabel htmlFor="cp-new" required>Password Baru (min. 6 karakter)</FieldLabel>
          <input
            id="cp-new"
            type="password"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
          />
        </div>
        <div>
          <FieldLabel htmlFor="cp-conf" required>Ulangi Password Baru</FieldLabel>
          <input
            id="cp-conf"
            type="password"
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
          />
        </div>
      </div>
    </DrawerShell>
  )
}

interface PrintDOModalProps {
  movement: Movement | null
  item?: Item
  onClose: () => void
}

export const PrintDOModal: React.FC<PrintDOModalProps> = ({ movement, item, onClose }) => {
  if (!movement) return null
  const colli = item?.colli_count ?? 1
  const totalColli = colli * Math.abs(movement.qty)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-white rounded-lg border border-[#E6E4DF] w-full max-w-[540px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E6E4DF] flex items-center justify-between no-print">
          <span className="text-[13.5px] font-semibold">Surat Jalan / Bukti Pengiriman</span>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md border border-[#E6E4DF] grid place-items-center text-[#575652] cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        <div className="p-6 text-[12.5px] text-[#141413]">
          <div className="flex items-start justify-between border-b-2 border-[#141413] pb-3 mb-4">
            <div>
              <div className="text-[16px] font-bold tracking-tight">FURNISTOCK</div>
              <div className="text-[11.5px] text-[#575652]">Surat Jalan / Tanda Terima Barang</div>
            </div>
            <div className="text-right font-mono-num">
              <div className="font-semibold">{movement.reference_no || movement.code}</div>
              <div className="text-[11px] text-[#575652]">
                {new Date(movement.created_at).toLocaleDateString('id-ID')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4 text-[12px]">
            <div>
              <div className="text-[#8A8882]">Tujuan / Pelanggan</div>
              <div className="font-semibold">{movement.party || '—'}</div>
            </div>
            <div>
              <div className="text-[#8A8882]">Keterangan</div>
              <div className="font-medium">{movement.reason || movement.type}</div>
            </div>
          </div>

          <table className="w-full border-collapse border border-[#141413] mb-4">
            <thead>
              <tr className="bg-[#F7F6F3] text-left">
                <th className="p-2 border border-[#141413]">SKU</th>
                <th className="p-2 border border-[#141413]">Nama Furniture</th>
                <th className="p-2 border border-[#141413] text-right">Qty</th>
                <th className="p-2 border border-[#141413] text-right">Total Koli</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="p-2 border border-[#141413] font-mono-num">{movement.item_sku}</td>
                <td className="p-2 border border-[#141413]">{movement.item_name}</td>
                <td className="p-2 border border-[#141413] text-right font-mono-num">{movement.qty} unit</td>
                <td className="p-2 border border-[#141413] text-right font-mono-num">{totalColli} koli</td>
              </tr>
            </tbody>
          </table>

          {movement.notes && (
            <div className="mb-5 text-[12px] text-[#575652]">
              Catatan: {movement.notes}
            </div>
          )}

          <div className="grid grid-cols-3 gap-4 pt-6 text-center text-[11.5px]">
            <div>
              <div className="mb-10 text-[#575652]">Petugas Gudang</div>
              <div className="border-t border-[#141413] pt-1">{movement.created_by || '________'}</div>
            </div>
            <div>
              <div className="mb-10 text-[#575652]">Sopir / Armada</div>
              <div className="border-t border-[#141413] pt-1">( ____________ )</div>
            </div>
            <div>
              <div className="mb-10 text-[#575652]">Penerima</div>
              <div className="border-t border-[#141413] pt-1">( ____________ )</div>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[#E6E4DF] flex justify-end gap-2 no-print">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium cursor-pointer"
          >
            <Printer size={14} />
            Cetak Surat Jalan
          </button>
        </div>
      </div>
    </div>
  )
}
