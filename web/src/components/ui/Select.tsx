import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
}

interface SelectProps {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  id?: string
  ariaLabel?: string
  /** Shown when no option matches `value` (e.g. "Pilih..."). */
  placeholder?: string
  /** Wrapper classes, e.g. a width. The trigger fills the wrapper. */
  className?: string
  /** Amber border for a value that still needs choosing. */
  attention?: boolean
  compact?: boolean
  disabled?: boolean
}

/**
 * Dropdown that matches the other fields (DatePicker, MonthPicker) instead of the browser's own menu.
 * Keyboard: arrows move, Enter/Space picks, Esc closes, typing a letter jumps to the next match.
 * The list is portalled and fixed-positioned, so cards and modals never clip it.
 */
export const Select: React.FC<SelectProps> = ({ value, onChange, options, id, ariaLabel, placeholder, className = 'w-full', attention, compact, disabled }) => {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()
  const selectedIdx = options.findIndex((o) => o.value === value)
  const selected = selectedIdx >= 0 ? options[selectedIdx] : null

  const place = useCallback(() => {
    const r = triggerRef.current?.getBoundingClientRect()
    if (!r) return
    const h = Math.min(listRef.current?.offsetHeight ?? 280, 280)
    const below = r.bottom + 6 + h <= window.innerHeight - 8
    const width = Math.max(r.width, 180)
    setPos({ top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - h), left: Math.min(Math.max(8, r.left), window.innerWidth - width - 8), width })
  }, [])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!listRef.current?.contains(t) && !triggerRef.current?.contains(t)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const openList = () => {
    setActive(selectedIdx >= 0 ? selectedIdx : 0)
    setOpen(true)
  }
  const pick = (i: number) => {
    const o = options[i]
    if (o) onChange(o.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return
    const key = e.key
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') {
        e.preventDefault()
        openList()
      }
      return
    }
    if (key === 'Escape' || key === 'Tab') {
      if (key === 'Escape') {
        e.preventDefault()
        // Keep an enclosing Modal open: only the list closes.
        e.nativeEvent.stopImmediatePropagation()
        e.stopPropagation()
      }
      setOpen(false)
      return
    }
    if (key === 'ArrowDown') setActive((a) => Math.min(options.length - 1, a + 1))
    else if (key === 'ArrowUp') setActive((a) => Math.max(0, a - 1))
    else if (key === 'Home') setActive(0)
    else if (key === 'End') setActive(options.length - 1)
    else if (key === 'Enter' || key === ' ') pick(active)
    else if (key.length === 1) {
      const ch = key.toLowerCase()
      const n = options.length
      for (let k = 1; k <= n; k++) {
        const i = (active + k) % n
        if (options[i].label.toLowerCase().startsWith(ch)) {
          setActive(i)
          break
        }
      }
      return
    } else return
    e.preventDefault()
  }

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={`w-full ${compact ? 'h-9' : 'h-10 max-md:h-11 max-md:text-[14px]'} pl-3 pr-10 border rounded-[10px] bg-white text-left text-[13px] whitespace-nowrap overflow-hidden text-ellipsis cursor-pointer transition-[border-color,box-shadow] focus:outline-none focus-visible:border-[#1769AA] focus-visible:ring-4 focus-visible:ring-[#1769AA]/12 disabled:bg-[#F3F5F7] disabled:text-[#556270] disabled:cursor-not-allowed ${
          open ? 'border-[#1769AA] ring-4 ring-[#1769AA]/12' : attention ? 'border-[#FCD34D]' : 'border-[#C5CED8] hover:border-[#8A96A3]'
        } ${selected ? 'text-[#16202A]' : 'text-[#8A96A3]'}`}
      >
        {selected?.label ?? placeholder ?? ''}
        <ChevronDown size={16} aria-hidden="true" className={`absolute right-3.5 top-1/2 -translate-y-1/2 text-[#556270] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            style={{ top: pos.top, left: pos.left, width: pos.width }}
            className="fixed z-[70] m-0 p-1 list-none max-h-[280px] overflow-y-auto rounded-xl bg-white border border-[#E3E8EE] shadow-[0_20px_48px_-16px_rgba(22,32,42,0.35)] fs-fade-in"
          >
            {options.map((o, i) => {
              const isSel = o.value === value
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={isSel}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(i)}
                  className={`flex items-center justify-between gap-2 min-h-10 px-2.5 rounded-lg text-[13px] cursor-pointer ${i === active ? 'bg-[#F3F5F7]' : ''} ${
                    isSel ? 'text-[#0F4C7D] font-medium' : 'text-[#16202A]'
                  }`}
                >
                  <span className="truncate">{o.label}</span>
                  {isSel && <Check size={15} className="shrink-0 text-[#1769AA]" />}
                </li>
              )
            })}
          </ul>,
          document.body,
        )}
    </div>
  )
}
