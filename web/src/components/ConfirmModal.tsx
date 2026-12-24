import React from 'react'
import { Modal, btnPrimary, btnSecondary } from './ui/Modal'

interface ConfirmModalProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
  /** Extra content under the message, e.g. a notes field. */
  extra?: React.ReactNode
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({ open, title, message, confirmLabel = 'Ya, lanjutkan', danger = true, loading = false, onConfirm, onCancel, extra }) => (
  <Modal
    open={open}
    onClose={() => {
      if (!loading) onCancel()
    }}
    size="sm"
    elevated
    title={title}
    footer={
      <>
        <button type="button" disabled={loading} onClick={onCancel} className={btnSecondary}>
          Batal
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onConfirm}
          data-autofocus
          className={
            danger
              ? 'inline-flex items-center justify-center h-10 px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[13px] font-semibold disabled:opacity-50 cursor-pointer'
              : btnPrimary
          }
        >
          {loading ? 'Memproses...' : confirmLabel}
        </button>
      </>
    }
  >
    <p className="m-0 text-[13px] leading-relaxed text-[#414D5A]">{message}</p>
    {extra}
  </Modal>
)
