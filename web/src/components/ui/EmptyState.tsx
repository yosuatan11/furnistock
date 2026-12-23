import React from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * One empty state for every list: an icon on a small stack of cards (the
 * "nothing here yet" pile), a title that says what is missing, one line on
 * what to do, and at most one or two actions.
 *
 * tone="done" is for lists that are empty because the work is finished
 * (no receivables, everything counted), so it reads as good news.
 */
export const EmptyState: React.FC<{
  icon: LucideIcon
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  tone?: 'neutral' | 'done'
  size?: 'md' | 'sm'
}> = ({ icon: Icon, title, description, action, tone = 'neutral', size = 'md' }) => {
  const done = tone === 'done'
  const sm = size === 'sm'
  return (
    <div className={`flex flex-col items-center text-center ${sm ? 'px-6 py-8' : 'px-6 py-14'}`}>
      <div className={`relative ${sm ? 'w-12 h-12 mb-3' : 'w-16 h-16 mb-4'}`} aria-hidden="true">
        {/* two cards fanned out behind */}
        <span
          className={`absolute inset-0 rounded-2xl border -rotate-[14deg] -translate-x-3 translate-y-0.5 ${done ? 'bg-[#E6F6EC] border-[#C7E8D2]' : 'bg-[#E8F0F8] border-[#D0DDEA]'}`}
        />
        <span
          className={`absolute inset-0 rounded-2xl border rotate-[12deg] translate-x-3 translate-y-0.5 ${done ? 'bg-[#F0FAF4] border-[#D3EEDC]' : 'bg-[#F1F6FB] border-[#DCE6F0]'}`}
        />
        <span
          className={`absolute inset-0 rounded-2xl border grid place-items-center shadow-[0_2px_6px_rgba(22,32,42,0.06)] ${
            done ? 'bg-white border-[#BFE5CC] text-[#15803D]' : 'bg-white border-[#CFDDEB] text-[#1769AA]'
          }`}
        >
          <Icon size={sm ? 20 : 26} strokeWidth={1.75} />
        </span>
      </div>
      <div className={`font-semibold text-[#16202A] ${sm ? 'text-[13.5px]' : 'text-[15px]'}`}>{title}</div>
      {description && <p className={`m-0 mt-1 max-w-[360px] text-[#556270] ${sm ? 'text-[12px]' : 'text-[12.5px]'} leading-relaxed`}>{description}</p>}
      {action && <div className={`flex flex-wrap justify-center gap-2 ${sm ? 'mt-3' : 'mt-5'}`}>{action}</div>}
    </div>
  )
}
