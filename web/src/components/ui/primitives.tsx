import React from 'react'
import { ArrowLeft } from 'lucide-react'

/**
 * Small shared building blocks. Every page uses these instead of its own copy,
 * so cards, page titles, status chips and back links look the same everywhere.
 */

export const cardCls = 'bg-white border border-[#E3E8EE] rounded-2xl shadow-[0_1px_2px_rgba(22,32,42,0.04)]'
/** Page header row: title block left, actions right, both centred on one line. */
export const pageHeaderCls = 'flex flex-wrap items-center justify-between gap-3 mb-4'
export const pageTitleCls = 'text-[24px] font-bold tracking-tight text-[#16202A] m-0'
export const pageSubtitleCls = 'text-[12.5px] text-[#556270] m-0 mt-0.5'

export type ChipTone = 'success' | 'warn' | 'danger' | 'info' | 'neutral'
const chipTone: Record<ChipTone, string> = {
  success: 'border-[#BBF7D0] bg-[#ECFDF3] text-[#15803D]',
  warn: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
  danger: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
  info: 'border-[#C7DDF0] bg-[#E3EFF8] text-[#125A93]',
  neutral: 'border-[#E3E8EE] bg-[#F3F5F7] text-[#414D5A]',
}
/** Status chip classes: one size and one border style for every status in the app. */
export const chipCls = (tone: ChipTone) =>
  `inline-flex items-center h-5 px-1.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${chipTone[tone]}`

export const Chip: React.FC<{ tone: ChipTone; children: React.ReactNode }> = ({ tone, children }) => <span className={chipCls(tone)}>{children}</span>

/** "← Section" link above a detail page or form. */
export const BackLink: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 h-8 -ml-1 px-1 mb-1 rounded-md text-[13px] font-medium text-[#556270] hover:text-[#1769AA] cursor-pointer">
    <ArrowLeft size={15} />
    {children}
  </button>
)
