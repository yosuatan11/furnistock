import React from 'react'
import { Modal } from './Modal'
import type { ActionItem } from './ActionMenu'

/**
 * Phone counterpart of a table row's buttons: tapping a row with no detail page opens this list of its actions.
 * Same items as the desktop ActionMenu, so both screens offer the same things.
 */
export const ActionSheet: React.FC<{
  open: boolean
  title: React.ReactNode
  subtitle?: React.ReactNode
  items: ActionItem[]
  onClose: () => void
}> = ({ open, title, subtitle, items, onClose }) => (
  <Modal open={open} onClose={onClose} title={title} subtitle={subtitle} size="sm">
    <div className="flex flex-col -mx-2" role="menu">
      {items
        .filter((i) => !i.hidden)
        .map((it) => (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose()
              it.onSelect()
            }}
            className={`w-full h-12 px-3 rounded-xl flex items-center gap-3 text-left text-[14px] cursor-pointer ${
              it.danger ? 'text-[#B91C1C] hover:bg-[#FEF2F2]' : 'text-[#16202A] hover:bg-[#F3F5F7]'
            }`}
          >
            <span className={it.danger ? '' : 'text-[#556270]'}>{it.icon}</span>
            {it.label}
          </button>
        ))}
    </div>
  </Modal>
)
