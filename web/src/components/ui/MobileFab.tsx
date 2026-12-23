import React from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * The page's main action on phones: a floating button just above the bottom
 * nav, where the thumb already is. Hidden from md up, where the same action
 * sits in the page header. Pair it with `max-md:hidden` on the header button.
 */
export const MobileFab: React.FC<{ icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean }> = ({ icon: Icon, label, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="md:hidden fixed right-4 bottom-[calc(92px+env(safe-area-inset-bottom))] z-30 h-12 pl-4 pr-5 rounded-full inline-flex items-center gap-2 bg-gradient-to-b from-[#2580C6] to-[#1769AA] text-white text-[14px] font-semibold shadow-[0_10px_24px_-8px_rgba(23,105,170,0.65)] active:scale-[0.97] transition-transform disabled:opacity-60 cursor-pointer print:hidden"
  >
    <Icon size={18} />
    {label}
  </button>
)
