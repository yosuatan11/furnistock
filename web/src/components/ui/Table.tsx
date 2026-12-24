import React from 'react'

/**
 * One look for every data table in the app. Use these instead of writing table classes per page,
 * so headers, rows and the action column stay identical everywhere.
 * First and last cells get the wider 20px edge automatically.
 */
export const tableCls = 'w-full border-collapse text-left text-[13px]'
export const theadRowCls = 'bg-[#F8FAFC] border-b border-[#E3E8EE] text-left text-[12px] font-medium text-[#556270]'
export const thCls = 'py-2.5 px-3 first:pl-5 last:pr-5 font-medium'
export const rowCls = 'border-b border-[#EEF1F4] last:border-b-0'
export const rowHoverCls = `${rowCls} hover:bg-[#F8FAFC]`
/** A row that opens its detail on click. */
export const rowLinkCls = `${rowCls} group hover:bg-[#F8FAFC] cursor-pointer`

/**
 * The action column has one fixed width in every table (room for two 32px buttons),
 * so it lines up the same whether a row has one button or two.
 */
const actionColCls = 'pl-3 pr-5 w-[104px] min-w-[104px]'

/** Header cell of the action column: always last. */
export const ActionTh: React.FC<{ label: string }> = ({ label }) => (
  <th className={`py-2.5 ${actionColCls}`}>
    <span className="sr-only">{label}</span>
  </th>
)

/**
 * Action cell: at most one primary IconButton plus an ActionMenu (⋯) for the rest.
 * Destructive actions (delete, void, archive) go in the menu, never as a bare row button.
 * Clicks here never reach a clickable row.
 */
export const RowActions: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <td className={`py-2 ${actionColCls}`} onClick={(e) => e.stopPropagation()}>
    <div className="flex items-center justify-end gap-2">{children}</div>
  </td>
)

/** Phone list row: the whole card is one tap target that ends in a chevron, like the other lists. */
export const mobileRowCls =
  'w-full px-4 py-3 flex items-center gap-3 text-left cursor-pointer hover:bg-[#F8FAFC] focus:outline-none focus-visible:bg-[#F3F5F7]'
