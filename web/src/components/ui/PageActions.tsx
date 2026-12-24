import React from 'react'
import type { LucideIcon } from 'lucide-react'
import { ActionMenu, type ActionItem } from './ActionMenu'
import { MobileFab } from './MobileFab'
import { btnDangerOutline, btnPrimary, btnSecondary } from './Modal'

export interface PagePrimary {
  label: string
  icon: LucideIcon
  onClick: () => void
}

/**
 * Actions of a detail page, placed the same way on every page:
 * - Desktop: buttons at the right of the header, secondary first and the one primary action last (rightmost).
 * - Phone: the primary action floats above the bottom nav (thumb zone, like the "Tambah" button on lists),
 *   and every other action, destructive ones included, sits in the ⋯ menu at the top right, away from the thumb.
 * Put it as the last child of the header row, next to the title block.
 */
export const PageActions: React.FC<{
  primary?: PagePrimary | null
  secondary?: ActionItem[]
  menuLabel: string
}> = ({ primary, secondary = [], menuLabel }) => {
  const visible = secondary.filter((i) => !i.hidden)
  return (
    <>
      <div className="max-md:hidden flex gap-2 shrink-0">
        {visible.map((it) => (
          <button key={it.label} type="button" onClick={it.onSelect} className={it.danger ? btnDangerOutline : btnSecondary}>
            {it.icon}
            {it.label}
          </button>
        ))}
        {primary && (
          <button type="button" onClick={primary.onClick} className={btnPrimary}>
            <primary.icon size={15} />
            {primary.label}
          </button>
        )}
      </div>
      {visible.length > 0 && (
        <div className="md:hidden shrink-0">
          <ActionMenu label={menuLabel} items={visible} />
        </div>
      )}
      {primary && <MobileFab icon={primary.icon} label={primary.label} onClick={primary.onClick} />}
    </>
  )
}

/** Header row of a detail page: title block on the left (it shrinks), actions on the right. */
export const detailHeaderCls = 'flex items-center justify-between gap-3 mb-4'
