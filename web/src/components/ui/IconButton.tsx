import React from 'react'

interface IconButtonProps {
  label: string
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void
  children: React.ReactNode
  /** Tooltip side; tables use 'top' so it does not cover the next row. */
  tip?: 'top' | 'bottom'
}

/** Square icon action used in table rows. The label shows as a tooltip on hover and keyboard focus. */
export const iconBtnCls =
  'w-8 h-8 rounded-lg grid place-items-center border border-[#E3E8EE] bg-white text-[#414D5A] cursor-pointer transition-colors hover:bg-[#F3F5F7] hover:text-[#16202A] hover:border-[#D3DAE2] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1769AA]'

export const IconButton: React.FC<IconButtonProps> = ({ label, onClick, children, tip = 'top' }) => (
  <span className="relative inline-flex group/tip">
    <button type="button" aria-label={label} onClick={onClick} className={iconBtnCls}>
      {children}
    </button>
    <span
      role="presentation"
      className={`pointer-events-none absolute right-0 ${
        tip === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      } z-20 whitespace-nowrap rounded-md bg-[#16202A] px-2 py-1 text-[11.5px] font-medium text-white opacity-0 transition-opacity group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100`}
    >
      {label}
    </span>
  </span>
)
