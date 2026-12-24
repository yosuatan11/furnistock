/**
 * Grey segmented filter inside a card (Semua / Menipis / Habis, Semua / Lunas / Piutang / Dibatalkan).
 * Underlined Tabs switch whole views; this one only filters the list below it.
 * On phones it spans the full width; options keep their full label and the row scrolls sideways if it is too narrow.
 */
export interface SegmentItem<K extends string> {
  key: K
  label: string
  /** Count chip; null or undefined hides it. */
  count?: number | null
  /** warn/danger colour the count (stock running low / out); default is grey. */
  tone?: 'neutral' | 'warn' | 'danger'
  /** Hide the count when it is 0 (used for warning counts). */
  hideZero?: boolean
}

const toneCls = {
  neutral: (on: boolean) => (on ? 'bg-[#EEF1F4] text-[#414D5A]' : 'bg-[#E9EDF1] text-[#556270]'),
  warn: () => 'bg-[#FEF3C7] text-[#B45309]',
  danger: () => 'bg-[#FEE2E2] text-[#B91C1C]',
}

export function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
  className = '',
}: {
  items: SegmentItem<K>[]
  value: K
  onChange: (key: K) => void
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex w-full sm:w-fit max-w-full p-1 rounded-[10px] bg-[#F3F5F7] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>
      {items.map(({ key, label: text, count, tone = 'neutral', hideZero }) => {
        const on = value === key
        const showCount = count != null && !(hideZero && count === 0)
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(key)}
            className={`flex-auto shrink-0 sm:flex-none inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-3 rounded-lg text-[12.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              on ? 'bg-white text-[#16202A] shadow-[0_1px_2px_rgba(22,32,42,0.1)]' : 'text-[#556270] hover:text-[#16202A]'
            }`}
          >
            <span>{text}</span>
            {showCount && (
              <span className={`min-w-5 h-5 px-1 rounded-md text-[11px] font-semibold grid place-items-center tabular shrink-0 ${toneCls[tone](on)}`}>{count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
