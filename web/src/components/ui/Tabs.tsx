import React from 'react'

export interface TabItem<K extends string> {
  key: K
  label: string
  /** Shown as a small count chip; null hides it (e.g. not loaded yet). */
  count?: number | null
}

/**
 * Underlined tabs that switch between views of one card (Aktif / Arsip, Piutang / Pengeluaran).
 * Filters inside a view use the grey segmented control instead, so the two never look alike.
 * Put it as the first row of a card; `right` holds a small action for the current view.
 */
export function Tabs<K extends string>({
  items,
  value,
  onChange,
  label,
  right,
}: {
  items: TabItem<K>[]
  value: K
  onChange: (key: K) => void
  label: string
  right?: React.ReactNode
}) {
  return (
    <div className="flex items-end justify-between gap-2 px-4 pt-2 border-b border-[#E3E8EE]">
      <div role="tablist" aria-label={label} className="flex items-end gap-1 min-w-0 -mb-px overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map(({ key, label: text, count }) => {
          const on = value === key
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(key)}
              className={`relative shrink-0 inline-flex items-center gap-1.5 h-11 px-3 text-[13.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                on ? 'text-[#1769AA]' : 'text-[#556270] hover:text-[#16202A]'
              }`}
            >
              {text}
              {count != null && (
                <span
                  className={`min-w-5 h-5 px-1.5 rounded-md text-[11px] font-semibold grid place-items-center tabular ${on ? 'bg-[#E3EFF8] text-[#125A93]' : 'bg-[#F3F5F7] text-[#556270]'}`}
                >
                  {count}
                </span>
              )}
              {on && <span aria-hidden="true" className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-[#1769AA]" />}
            </button>
          )
        })}
      </div>
      {right && <div className="pb-1.5 shrink-0">{right}</div>}
    </div>
  )
}
