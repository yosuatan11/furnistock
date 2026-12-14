import React from 'react'
import { Spinner } from './Spinner'

interface ConfirmModalProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Ya, Lanjutkan',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[60] bg-[#111827]/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[380px] p-5 shadow-lg">
        <h3 className="text-[16px] font-bold text-[#111827] m-0 mb-1.5">{title}</h3>
        <p className="text-[13px] text-[#4B5563] m-0 mb-4">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-xl border border-[#8A94A6] bg-white text-[12.5px] font-medium cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-1.5 rounded-xl text-white text-[12.5px] font-semibold cursor-pointer ${
              danger
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-gradient-to-br from-[#1E63C6] to-[#154FA6]'
            }`}
          >
            {loading ? (<span className="inline-flex items-center gap-1.5"><Spinner /> Memproses…</span>) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
