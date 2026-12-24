import React, { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: React.ReactNode
  subtitle?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  closeLabel?: string
  /** Stack above another open modal (e.g. a confirm dialog). */
  elevated?: boolean
  /** Print only the body (e.g. a receipt): header, footer and backdrop are hidden on paper. */
  printable?: boolean
}

/** Open modals, newest last: Esc only closes the top one. */
const modalStack: symbol[] = []

const widths = { sm: 'sm:max-w-[400px]', md: 'sm:max-w-[480px]', lg: 'sm:max-w-[640px]', xl: 'sm:max-w-[760px]' }

/**
 * Shared dialog shell: Esc and backdrop close it, focus moves to the first field,
 * the body scrolls inside the dialog, and on phones it docks to the bottom as a sheet.
 */
export const Modal: React.FC<ModalProps> = ({ open, onClose, title, subtitle, children, footer, size = 'md', closeLabel = 'Tutup', elevated = false, printable = false }) => {
  const pr = (cls: string) => (printable ? ` ${cls}` : '')
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const prevFocus = document.activeElement as HTMLElement | null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const first = panelRef.current?.querySelector<HTMLElement>('[data-autofocus], input:not([type=hidden]):not([disabled]), select, textarea')
    ;(first ?? panelRef.current)?.focus()

    const me = Symbol('modal')
    modalStack.push(me)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === me) {
        e.stopPropagation()
        onCloseRef.current()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      modalStack.splice(modalStack.indexOf(me), 1)
      document.body.style.overflow = prevOverflow
      prevFocus?.focus?.()
    }
  }, [open])

  if (!open) return null

  return (
    <div className={`fixed inset-0 ${elevated ? 'z-[60]' : 'z-50'} flex items-end sm:items-center justify-center sm:p-4${pr('print:static print:block print:p-0')}`}>
      <button type="button" aria-label={closeLabel} tabIndex={-1} onClick={onClose} className={`absolute inset-0 bg-[#16202A]/45 cursor-default${pr('print:hidden')}`} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative w-full ${widths[size]} max-h-[92vh] sm:max-h-[88vh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl border border-[#E3E8EE] shadow-[0_24px_64px_-20px_rgba(22,32,42,0.45)] focus:outline-none${pr('print:max-w-none print:max-h-none print:border-0 print:shadow-none')}`}
      >
        <div className={`flex items-start justify-between gap-3 px-5 pt-4 pb-3.5 border-b border-[#E3E8EE]${pr('print:hidden')}`}>
          <div className="min-w-0">
            <h2 id={titleId} className="m-0 text-[16px] font-semibold text-[#16202A]">
              {title}
            </h2>
            {subtitle && <div className="mt-0.5 text-[12.5px] text-[#556270]">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="-mr-1.5 w-8 h-8 shrink-0 rounded-lg grid place-items-center text-[#556270] hover:bg-[#F3F5F7] hover:text-[#16202A] cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>
        <div className={`flex-1 overflow-y-auto px-5 py-4${pr('print:overflow-visible print:p-0')}`}>{children}</div>
        {footer && (
          <div
            className={`flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-[#E3E8EE] bg-[#F8FAFC] rounded-b-2xl pb-[max(14px,env(safe-area-inset-bottom))]${pr('print:hidden')}`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 h-10 max-md:h-11 px-4 rounded-xl bg-gradient-to-b from-[#2580C6] to-[#1769AA] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:from-[#1F74B6] hover:to-[#125A93] text-white text-[13px] font-semibold disabled:opacity-50 cursor-pointer'
export const btnSecondary =
  'inline-flex items-center justify-center gap-1.5 h-10 max-md:h-11 px-3.5 rounded-xl border border-[#D3DAE2] bg-white hover:bg-[#F3F5F7] text-[#16202A] text-[13px] font-medium disabled:opacity-50 cursor-pointer'
export const btnDanger =
  'inline-flex items-center justify-center gap-1.5 h-10 max-md:h-11 px-3.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] text-[13px] font-semibold disabled:opacity-50 cursor-pointer'
/** Outlined destructive action that sits next to normal buttons (cancel / void a document). */
export const btnDangerOutline =
  'inline-flex items-center justify-center gap-1.5 h-10 max-md:h-11 px-3.5 rounded-xl border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-semibold disabled:opacity-50 cursor-pointer'
export const inputCls =
  'w-full h-10 max-md:h-11 px-3 border border-[#C5CED8] rounded-[10px] bg-white text-[13px] text-[#16202A] placeholder:text-[#8A96A3] disabled:bg-[#F3F5F7] disabled:text-[#556270]'

interface FieldProps {
  label: React.ReactNode
  required?: boolean
  hint?: React.ReactNode
  className?: string
  children: (id: string) => React.ReactNode
}

/** Label wired to its control via a generated id. */
export const Field: React.FC<FieldProps> = ({ label, required, hint, className = '', children }) => {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[12.5px] font-medium text-[#414D5A] mb-1.5">
        {label}
        {required && <span className="text-[#DC2626]"> *</span>}
      </label>
      {children(id)}
      {hint && <div className="mt-1 text-[11.5px] text-[#556270]">{hint}</div>}
    </div>
  )
}

interface MoneyInputProps {
  id?: string
  value: number
  onChange: (value: number) => void
  placeholder?: string
  disabled?: boolean
  'aria-label'?: string
}

/** Rupiah input with live thousand separators, so a missing zero is easy to spot. */
export const MoneyInput: React.FC<MoneyInputProps> = ({ id, value, onChange, placeholder = '0', disabled, 'aria-label': ariaLabel }) => (
  <div className="relative">
    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-[#556270] pointer-events-none">Rp</span>
    <input
      id={id}
      aria-label={ariaLabel}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      disabled={disabled}
      value={value > 0 ? value.toLocaleString('id-ID') : ''}
      placeholder={placeholder}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 13)
        onChange(digits ? Number(digits) : 0)
      }}
      className={`${inputCls} pl-9 tabular`}
    />
  </div>
)

interface QtyInputProps {
  id?: string
  value: number
  onChange: (value: number) => void
  min?: number
  suffix?: string
  'aria-label'?: string
}

export const QtyInput: React.FC<QtyInputProps> = ({ id, value, onChange, min = 0, suffix, 'aria-label': ariaLabel }) => (
  <div className="relative">
    <input
      id={id}
      aria-label={ariaLabel}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={Number.isFinite(value) && (value > 0 || min === 0) ? String(value) : ''}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
        onChange(digits ? Number(digits) : 0)
      }}
      onFocus={(e) => e.target.select()}
      className={`${inputCls} tabular ${suffix ? 'pr-14' : ''}`}
    />
    {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12.5px] text-[#556270] pointer-events-none">{suffix}</span>}
  </div>
)

/**
 * Save bar pinned to the bottom of a long form (new sale, purchase, stock count).
 * On phones it sits just above the floating nav; the strip below it hides the form scrolling behind the nav.
 */
export const stickyBarCls =
  "sticky bottom-[80px] md:bottom-0 z-10 max-md:shadow-[0_-8px_20px_-12px_rgba(22,32,42,0.25)] px-4 md:px-5 py-3 bg-white border-t border-[#E3E8EE] rounded-b-2xl flex items-center gap-3 max-md:before:content-[''] max-md:before:absolute max-md:before:-left-[17px] max-md:before:-right-[17px] max-md:before:top-full max-md:before:h-[80px] max-md:before:bg-[#F3F5F7]"
