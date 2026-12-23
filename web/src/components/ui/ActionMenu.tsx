import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'

export interface ActionItem {
  label: string
  icon?: React.ReactNode
  onSelect: () => void
  danger?: boolean
  hidden?: boolean
}

interface ActionMenuProps {
  items: ActionItem[]
  label: string
}

const MENU_W = 212

/** Row "⋯" menu. Fixed-positioned so table overflow containers never clip it. */
export const ActionMenu: React.FC<ActionMenuProps> = ({ items, label }) => {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const visible = items.filter((i) => !i.hidden)

  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    const h = menuRef.current?.offsetHeight ?? visible.length * 38 + 12
    const below = r.bottom + 6 + h <= window.innerHeight - 8
    setPos({
      top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - h),
      left: Math.min(Math.max(8, r.right - MENU_W), window.innerWidth - MENU_W - 8),
    })
  }, [visible.length])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus({ preventScroll: true })
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        btnRef.current?.focus()
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const list = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? [])
        const i = list.indexOf(document.activeElement as HTMLButtonElement)
        list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus({ preventScroll: true })
      }
    }
    // Follow the trigger on scroll/resize instead of closing: phones scroll a lot.
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`w-8 h-8 rounded-lg grid place-items-center border cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1769AA] ${
          open ? 'border-[#D3DAE2] bg-[#EEF1F4] text-[#16202A]' : 'border-[#E3E8EE] bg-white text-[#414D5A] hover:bg-[#F3F5F7] hover:text-[#16202A] hover:border-[#D3DAE2]'
        }`}
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          style={{ top: pos.top, left: pos.left, width: MENU_W }}
          className="fixed z-[55] rounded-xl bg-white border border-[#E3E8EE] shadow-[0_16px_40px_-12px_rgba(22,32,42,0.35)] p-1.5"
        >
          {visible.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                it.onSelect()
              }}
              className={`w-full h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-left text-[13px] cursor-pointer focus:outline-none ${
                it.danger ? 'text-[#B91C1C] hover:bg-[#FEF2F2] focus-visible:bg-[#FEF2F2]' : 'text-[#16202A] hover:bg-[#F3F5F7] focus-visible:bg-[#F3F5F7]'
              }`}
            >
              <span className={it.danger ? '' : 'text-[#556270]'}>{it.icon}</span>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
