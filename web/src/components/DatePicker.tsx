import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Lang } from '../i18n'

const MONTHS: Record<Lang, string[]> = {
  id: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
}
const MONTHS_SHORT: Record<Lang, string[]> = {
  id: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
}
// Monday-first week.
const WEEKDAYS: Record<Lang, string[]> = {
  id: ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}

const pad = (n: number) => String(n).padStart(2, '0')
const toISO = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate()

function parseISO(v: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v)
  if (!match) return null
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: match[3] ? Number(match[3]) : 1 }
}

function todayParts() {
  const now = new Date()
  return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() }
}

const POPOVER_W = 296

/** Positions a fixed popover under (or above) its trigger so modals and scroll containers never clip it. */
function usePopover(open: boolean, setOpen: (v: boolean) => void) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 })

  const place = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const popH = popRef.current?.offsetHeight ?? 340
    const gap = 6
    const below = r.bottom + gap + popH <= window.innerHeight - 8
    const top = below ? r.bottom + gap : Math.max(8, r.top - gap - popH)
    const left = Math.min(Math.max(8, r.left), window.innerWidth - POPOVER_W - 8)
    setPos({ top, left })
  }, [])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!popRef.current?.contains(t) && !triggerRef.current?.contains(t)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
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
  }, [open, place, setOpen])

  return { triggerRef, popRef, pos }
}

const triggerBase =
  'relative w-full h-10 max-md:h-11 pl-3 pr-10 border border-[#C5CED8] rounded-[10px] bg-white text-left text-[13px] max-md:text-[14px] text-[#16202A] tabular cursor-pointer transition-[border-color,box-shadow] hover:border-[#8A96A3] focus:outline-none focus-visible:border-[#1769AA] focus-visible:ring-4 focus-visible:ring-[#1769AA]/12'
const popBase = 'fixed z-[60] w-[296px] rounded-2xl bg-white border border-[#E3E8EE] shadow-[0_20px_48px_-16px_rgba(22,32,42,0.35)] p-3'
const navBtn = 'w-8 h-8 rounded-lg grid place-items-center text-[#414D5A] hover:bg-[#F3F5F7] cursor-pointer'

interface DatePickerProps {
  value: string
  onChange: (value: string) => void
  lang: Lang
  id?: string
  className?: string
  ariaLabel?: string
}

export const DatePicker: React.FC<DatePickerProps> = ({ value, onChange, lang, id, className = '', ariaLabel }) => {
  const [open, setOpen] = useState(false)
  const { triggerRef, popRef, pos } = usePopover(open, setOpen)
  const sel = parseISO(value)
  const today = todayParts()
  const [view, setView] = useState(() => ({ y: (sel ?? today).y, m: (sel ?? today).m }))
  const [focusDay, setFocusDay] = useState((sel ?? today).d)
  const gridRef = useRef<HTMLDivElement>(null)

  // Re-sync the visible month whenever the picker opens.
  useEffect(() => {
    if (!open) return
    const base = parseISO(value) ?? todayParts()
    setView({ y: base.y, m: base.m })
    setFocusDay(base.d)
  }, [open, value])

  useEffect(() => {
    if (open) gridRef.current?.querySelector<HTMLButtonElement>('[data-focus="true"]')?.focus()
  }, [open, view, focusDay])

  const shiftMonth = (delta: number) => {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1)
      const next = { y: d.getFullYear(), m: d.getMonth() }
      setFocusDay((fd) => Math.min(fd, daysIn(next.y, next.m)))
      return next
    })
  }

  const pick = (y: number, m: number, d: number) => {
    onChange(toISO(y, m, d))
    setOpen(false)
    triggerRef.current?.focus()
  }

  const onGridKey = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in step) {
      e.preventDefault()
      const d = new Date(view.y, view.m, focusDay + step[e.key])
      setView({ y: d.getFullYear(), m: d.getMonth() })
      setFocusDay(d.getDate())
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      shiftMonth(e.key === 'PageUp' ? -1 : 1)
    }
  }

  const first = new Date(view.y, view.m, 1).getDay() // 0 = Sunday
  const lead = (first + 6) % 7
  const total = daysIn(view.y, view.m)
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  const label = sel ? `${sel.d} ${MONTHS_SHORT[lang][sel.m]} ${sel.y}` : lang === 'id' ? 'Pilih tanggal' : 'Pick a date'

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${label}` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`${triggerBase} ${open ? 'border-[#1769AA] ring-4 ring-[#1769AA]/12' : ''} ${className}`}
      >
        <span className={sel ? '' : 'text-[#7B8794]'}>{label}</span>
        <CalendarDays size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556270]" />
      </button>

      {open && (
        <div ref={popRef} role="dialog" aria-label={lang === 'id' ? 'Pilih tanggal' : 'Choose date'} className={popBase} style={{ top: pos.top, left: pos.left }}>
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label={lang === 'id' ? 'Bulan sebelumnya' : 'Previous month'} className={navBtn}>
              <ChevronLeft size={17} />
            </button>
            <div className="text-[14px] font-semibold text-[#16202A]" aria-live="polite">
              {MONTHS[lang][view.m]} {view.y}
            </div>
            <button type="button" onClick={() => shiftMonth(1)} aria-label={lang === 'id' ? 'Bulan berikutnya' : 'Next month'} className={navBtn}>
              <ChevronRight size={17} />
            </button>
          </div>

          <div className="grid grid-cols-7 mb-1">
            {WEEKDAYS[lang].map((w, i) => (
              <div key={w} className={`h-8 grid place-items-center text-[11.5px] font-medium ${i === 6 ? 'text-[#DC2626]/70' : 'text-[#7B8794]'}`}>
                {w}
              </div>
            ))}
          </div>

          <div ref={gridRef} role="grid" onKeyDown={onGridKey} className="grid grid-cols-7 gap-y-0.5">
            {cells.map((d, i) => {
              if (d === null) return <div key={`e${i}`} className="h-9" />
              const isSel = sel && sel.y === view.y && sel.m === view.m && sel.d === d
              const isToday = today.y === view.y && today.m === view.m && today.d === d
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  aria-selected={Boolean(isSel)}
                  aria-current={isToday ? 'date' : undefined}
                  tabIndex={d === focusDay ? 0 : -1}
                  data-focus={d === focusDay}
                  onClick={() => pick(view.y, view.m, d)}
                  className={`h-9 mx-auto w-9 rounded-lg text-[13px] tabular cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
                    isSel ? 'bg-[#1769AA] text-white font-semibold' : isToday ? 'text-[#1769AA] font-semibold bg-[#E3EFF8] hover:bg-[#D5E6F4]' : 'text-[#16202A] hover:bg-[#F3F5F7]'
                  }`}
                >
                  {d}
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between mt-3 pt-3 border-t border-[#E3E8EE]">
            <button
              type="button"
              onClick={() => pick(today.y, today.m, today.d)}
              className="h-8 px-3 rounded-lg border border-[#D3DAE2] bg-white text-[12.5px] font-medium text-[#16202A] hover:bg-[#F3F5F7] cursor-pointer"
            >
              {lang === 'id' ? 'Hari ini' : 'Today'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                triggerRef.current?.focus()
              }}
              className="h-8 px-3 rounded-lg text-[12.5px] font-medium text-[#556270] hover:bg-[#F3F5F7] cursor-pointer"
            >
              {lang === 'id' ? 'Tutup' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

interface MonthPickerProps {
  value: string // YYYY-MM
  onChange: (value: string) => void
  lang: Lang
  id?: string
  className?: string
  ariaLabel?: string
}

export const MonthPicker: React.FC<MonthPickerProps> = ({ value, onChange, lang, id, className = '', ariaLabel }) => {
  const [open, setOpen] = useState(false)
  const { triggerRef, popRef, pos } = usePopover(open, setOpen)
  const sel = parseISO(value)
  const today = todayParts()
  const [year, setYear] = useState((sel ?? today).y)

  useEffect(() => {
    if (open) setYear((parseISO(value) ?? todayParts()).y)
  }, [open, value])

  useEffect(() => {
    if (open) popRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"], [aria-current="date"]')?.focus()
  }, [open, popRef])

  const label = sel ? `${MONTHS[lang][sel.m]} ${sel.y}` : lang === 'id' ? 'Pilih bulan' : 'Pick a month'

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${label}` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`${triggerBase} ${open ? 'border-[#1769AA] ring-4 ring-[#1769AA]/12' : ''} ${className}`}
      >
        <span className={sel ? '' : 'text-[#7B8794]'}>{label}</span>
        <CalendarDays size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556270]" />
      </button>

      {open && (
        <div ref={popRef} role="dialog" aria-label={lang === 'id' ? 'Pilih bulan' : 'Choose month'} className={popBase} style={{ top: pos.top, left: pos.left }}>
          <div className="flex items-center justify-between mb-3">
            <button type="button" onClick={() => setYear((y) => y - 1)} aria-label={lang === 'id' ? 'Tahun sebelumnya' : 'Previous year'} className={navBtn}>
              <ChevronLeft size={17} />
            </button>
            <div className="text-[14px] font-semibold text-[#16202A] tabular" aria-live="polite">
              {year}
            </div>
            <button type="button" onClick={() => setYear((y) => y + 1)} aria-label={lang === 'id' ? 'Tahun berikutnya' : 'Next year'} className={navBtn}>
              <ChevronRight size={17} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS_SHORT[lang].map((mName, m) => {
              const isSel = sel && sel.y === year && sel.m === m
              const isNow = today.y === year && today.m === m
              return (
                <button
                  key={mName}
                  type="button"
                  aria-selected={Boolean(isSel)}
                  aria-current={isNow ? 'date' : undefined}
                  onClick={() => {
                    onChange(`${year}-${pad(m + 1)}`)
                    setOpen(false)
                    triggerRef.current?.focus()
                  }}
                  className={`h-10 rounded-lg text-[13px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
                    isSel ? 'bg-[#1769AA] text-white font-semibold' : isNow ? 'text-[#1769AA] font-semibold bg-[#E3EFF8] hover:bg-[#D5E6F4]' : 'text-[#16202A] hover:bg-[#F3F5F7]'
                  }`}
                >
                  {mName}
                </button>
              )
            })}
          </div>
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-[#E3E8EE]">
            <button
              type="button"
              onClick={() => {
                onChange(`${today.y}-${pad(today.m + 1)}`)
                setOpen(false)
                triggerRef.current?.focus()
              }}
              className="h-8 px-3 rounded-lg border border-[#D3DAE2] bg-white text-[12.5px] font-medium text-[#16202A] hover:bg-[#F3F5F7] cursor-pointer"
            >
              {lang === 'id' ? 'Bulan ini' : 'This month'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                triggerRef.current?.focus()
              }}
              className="h-8 px-3 rounded-lg text-[12.5px] font-medium text-[#556270] hover:bg-[#F3F5F7] cursor-pointer"
            >
              {lang === 'id' ? 'Tutup' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
