import React from 'react'
import { ClipboardCheck, Pencil, Printer } from 'lucide-react'
import type { Item, MovementType } from '../api'
import { DrawerShell } from './Drawers'

interface ItemInspectorDrawerProps {
  item: Item | null
  onClose: () => void
  onMove: (item: Item, type: MovementType) => void
  onEdit: (item: Item) => void
  onOpname: (item: Item) => void
  onPrintLabel: (item: Item) => void
}

export const ItemInspectorDrawer: React.FC<ItemInspectorDrawerProps> = ({
  item,
  onClose,
  onMove,
  onEdit,
  onOpname,
  onPrintLabel,
}) => {
  if (!item) return null
  const avail = Math.max(0, item.qty_on_hand - item.qty_allocated)

  return (
    <DrawerShell
      open={!!item}
      title={item.sku}
      onClose={onClose}
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose()
                onEdit(item)
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E2DFD7] text-[12px] font-medium text-[#44423D] hover:bg-[#F5F4F0] cursor-pointer"
            >
              <Pencil size={13} />
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpname(item)
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E2DFD7] text-[12px] font-medium text-[#44423D] hover:bg-[#F5F4F0] cursor-pointer"
            >
              <ClipboardCheck size={13} />
              Opname
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onPrintLabel(item)
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E2DFD7] text-[12px] font-medium text-[#44423D] hover:bg-[#F5F4F0] cursor-pointer"
            >
              <Printer size={13} />
              Label
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md bg-[#161513] text-white text-[12px] font-medium cursor-pointer"
          >
            Tutup
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div>
          <div className="text-[11.5px] text-[#7A7770] mb-1">
            {item.category} · {item.location_zone} · Rak {item.rack_code || '-'}
          </div>
          <h3 className="text-[17px] font-semibold text-[#161513] m-0">{item.name}</h3>
          <p className="text-[12.5px] text-[#66635C] mt-1">
            {[item.material, item.finishing, item.dimensions].filter(Boolean).join(' · ') || 'Belum ada spesifikasi'}
          </p>
        </div>

        {/* Stock Breakdown */}
        <div className="border border-[#E6E4DF] rounded-md divide-y divide-[#E6E4DF]">
          <div className="grid grid-cols-3 divide-x divide-[#E6E4DF]">
            <div className="p-3">
              <div className="text-[11px] text-[#7A7770]">Fisik Gudang</div>
              <div className="font-mono-num text-[18px] font-semibold mt-0.5">{item.qty_on_hand}</div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-[#7A7770]">Dipesan (DP)</div>
              <div className="font-mono-num text-[18px] font-semibold mt-0.5 text-[#7A7770]">
                {item.qty_allocated}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-[#7A7770]">Siap Jual</div>
              <div className="font-mono-num text-[18px] font-semibold mt-0.5">{avail}</div>
            </div>
          </div>
          <div className="grid grid-cols-3 divide-x divide-[#E6E4DF] bg-[#FAF9F6]">
            <div className="p-3">
              <div className="text-[11px] text-[#7A7770]">Showroom</div>
              <div className="font-mono-num text-[14px] font-medium mt-0.5">{item.qty_showroom}</div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-[#7A7770]">Servis / Repolish</div>
              <div className="font-mono-num text-[14px] font-medium mt-0.5 text-[#B45309]">
                {item.qty_repair}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-[#7A7770]">Rusak / Afkir</div>
              <div className="font-mono-num text-[14px] font-medium mt-0.5 text-[#B91C1C]">
                {item.qty_damaged}
              </div>
            </div>
          </div>
        </div>

        {/* Metadata */}
        <div className="grid grid-cols-3 gap-2 text-[12px] py-2 border-y border-[#E6E4DF]">
          <div>
            <span className="text-[#7A7770] block">Min. Stok</span>
            <span className="font-mono-num font-medium">{item.qty_min} unit</span>
          </div>
          <div>
            <span className="text-[#7A7770] block">Koli / Unit</span>
            <span className="font-mono-num font-medium">{item.colli_count} koli</span>
          </div>
          <div>
            <span className="text-[#7A7770] block">Lead Time</span>
            <span className="font-mono-num font-medium">{item.lead_time_days} hari</span>
          </div>
        </div>

        {/* Quick Actions */}
        <div>
          <div className="text-[12px] font-medium text-[#575652] mb-2">Catat Mutasi</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose()
                onMove(item, 'in')
              }}
              className="px-3 py-2 rounded-md border border-[#D8D5CD] text-[12.5px] font-medium text-[#15803D] hover:bg-[#F0FDF4] text-left cursor-pointer"
            >
              + Barang Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onMove(item, 'out')
              }}
              className="px-3 py-2 rounded-md border border-[#D8D5CD] text-[12.5px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2] text-left cursor-pointer"
            >
              - Barang Keluar
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onMove(item, 'reserve')
              }}
              className="px-3 py-2 rounded-md border border-[#E6E4DF] text-[12.5px] font-medium text-[#44423D] hover:bg-[#F5F4F0] text-left cursor-pointer"
            >
              Booking Pesanan (DP)
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onMove(item, 'transfer_showroom')
              }}
              className="px-3 py-2 rounded-md border border-[#E6E4DF] text-[12.5px] font-medium text-[#44423D] hover:bg-[#F5F4F0] text-left cursor-pointer"
            >
              Transfer ke Showroom
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onMove(item, 'repair_in')
              }}
              className="px-3 py-2 rounded-md border border-[#E6E4DF] text-[12.5px] font-medium text-[#44423D] hover:bg-[#F5F4F0] text-left cursor-pointer"
            >
              Masuk Servis / Repolish
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onMove(item, 'damaged')
              }}
              className="px-3 py-2 rounded-md border border-[#E6E4DF] text-[12.5px] font-medium text-[#44423D] hover:bg-[#F5F4F0] text-left cursor-pointer"
            >
              Catat Rusak / Afkir
            </button>
          </div>
        </div>
      </div>
    </DrawerShell>
  )
}
