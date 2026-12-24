import React, { useEffect, useMemo, useState } from 'react'
import { BadgeCheck, Check, ChevronRight, MessageCircle, Pencil, Plus, Tags, Trash2, Wallet, X } from 'lucide-react'
import { api, daysPast, rp, todayWIB, waUrl, type Expense, type ExpenseCategory, type Sale } from '../api'
import { MobileFab } from './ui/MobileFab'
import { Tabs } from './ui/Tabs'
import { EmptyState } from './ui/EmptyState'
import { dict, type Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { DatePicker } from './DatePicker'
import { SettleModal } from './SettleModal'
import { Field, Modal, MoneyInput, btnPrimary, btnSecondary, inputCls } from './ui/Modal'
import { Select } from './ui/Select'
import { IconButton } from './ui/IconButton'
import { ActionMenu } from './ui/ActionMenu'
import { ActionTh, RowActions, mobileRowCls, rowHoverCls, tableCls, theadRowCls } from './ui/Table'
import { ActionSheet } from './ui/ActionSheet'
import { cardCls, pageHeaderCls, pageSubtitleCls, pageTitleCls } from './ui/primitives'

const iconBtn = 'w-9 h-9 rounded-lg grid place-items-center text-[#556270] hover:bg-[#F3F5F7] hover:text-[#16202A] cursor-pointer'

interface FinanceViewProps {
  receivables: Sale[]
  expenses: Expense[]
  expenseCategories: ExpenseCategory[]
  isOwner: boolean
  lang: Lang
  onSaleSaved?: (s: Sale) => void
  onExpenseCreated?: (ex: Expense) => void
  onExpenseDeleted?: (id: number) => void
  onRefresh: () => Promise<void> | void
  onToast: (msg: string) => void
}

const todayStr = todayWIB

export const FinanceView: React.FC<FinanceViewProps> = ({
  receivables,
  expenses,
  expenseCategories,
  isOwner,
  lang,
  onSaleSaved,
  onExpenseCreated,
  onExpenseDeleted,
  onRefresh,
  onToast,
}) => {
  const t = dict[lang]
  const [settleTarget, setSettleTarget] = useState<Sale | null>(null)

  const [expDate, setExpDate] = useState(todayStr)
  const [expCat, setExpCat] = useState('Operasional')
  const [expDesc, setExpDesc] = useState('')
  const [expAmt, setExpAmt] = useState(0)
  const [expMethod, setExpMethod] = useState<'cash' | 'transfer'>('cash')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [editingCatId, setEditingCatId] = useState<number | null>(null)
  const [editingCatName, setEditingCatName] = useState('')
  const [delExpTarget, setDelExpTarget] = useState<Expense | null>(null)
  const [sheetExp, setSheetExp] = useState<Expense | null>(null)
  const [tab, setTab] = useState<'receivables' | 'expenses'>('receivables')
  const [expOpen, setExpOpen] = useState(false)
  const [delExpCatTarget, setDelExpCatTarget] = useState<ExpenseCategory | null>(null)

  useEffect(() => {
    if (expenseCategories.length > 0 && !expenseCategories.some((c) => c.name === expCat)) {
      setExpCat(expenseCategories[0].name)
    }
  }, [expenseCategories, expCat])

  const totalPiutang = receivables.reduce((s, r) => s + r.remaining, 0)

  const sortedReceivables = useMemo(() => {
    const overdueDays = (r: Sale) => (r.due_date ? daysPast(r.due_date) : -9999 + daysPast(r.sale_date))
    return [...receivables].sort((a, b) => overdueDays(b) - overdueDays(a))
  }, [receivables])

  const overdueBadge = (r: Sale) => {
    if (r.due_date) {
      const d = daysPast(r.due_date)
      if (d > 0)
        return (
          <span className="inline-block px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold bg-[#DC2626] text-white tabular">
            {lang === 'id' ? `Lewat ${d} hari` : `${d}d overdue`}
          </span>
        )
      if (d === 0)
        return (
          <span className="inline-block px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold bg-[#F59E0B] text-white">
            {lang === 'id' ? 'Jatuh tempo hari ini' : 'Due today'}
          </span>
        )
      return (
        <span className="text-[11px] text-[#556270] tabular">
          {lang === 'id' ? `Jatuh tempo ${r.due_date}` : `Due ${r.due_date}`}
        </span>
      )
    }
    const age = daysPast(r.sale_date)
    return age > 0 ? (
      <span className="text-[11px] text-[#556270] tabular">
        {lang === 'id' ? `Umur piutang ${age} hari` : `Age ${age}d`}
      </span>
    ) : null
  }

  const waReminder = (r: Sale) =>
    waUrl(
      r.customer_phone,
      `Halo ${r.customer_name || 'Bapak/Ibu'}, kami dari FurniStock mengingatkan sisa piutang nota ${r.invoice_no} sebesar ${rp(r.remaining)}${r.due_date ? ` dengan jatuh tempo ${r.due_date}` : ''}. Mohon konfirmasinya, terima kasih.`,
    )

  const openSettle = (s: Sale) => setSettleTarget(s)

  const handleAddExpense = async () => {
    if (!expDesc.trim() || expAmt <= 0) {
      setErr('Keterangan dan nominal wajib diisi')
      return
    }
    setSaving(true)
    setErr('')
    try {
      const created = await api.createExpense({
        expense_date: expDate,
        category: expCat,
        description: expDesc.trim(),
        amount: expAmt,
        payment_method: expMethod,
      })
      onExpenseCreated?.(created)
      setExpOpen(false)
      setTab('expenses')
      setExpDesc('')
      setExpAmt(0)
      onToast('Pengeluaran toko dicatat')
      void onRefresh()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal mencatat pengeluaran')
    } finally {
      setSaving(false)
    }
  }

  const card = cardCls
  const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const METHOD: Record<string, string> = { cash: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }
  const month = todayStr().slice(0, 7)
  const expMonth = expenses.filter((e) => e.expense_date.startsWith(month)).reduce((s, e) => s + e.amount, 0)
  const openExpense = () => {
    setExpDate(todayStr())
    setExpDesc('')
    setExpAmt(0)
    setExpMethod('cash')
    setErr('')
    setExpOpen(true)
  }
  const expenseItems = (ex: Expense) => [
    { label: lang === 'id' ? 'Hapus pengeluaran' : 'Delete expense', icon: <Trash2 size={15} />, danger: true, onSelect: () => setDelExpTarget(ex) },
  ]
  const expenseMenu = (ex: Expense) => (
    <ActionMenu label={lang === 'id' ? `Aksi untuk ${ex.description}` : `Actions for ${ex.description}`} items={expenseItems(ex)} />
  )
  return (
    <div>
      {!(tab === 'expenses' && expenses.length === 0) && <MobileFab icon={Plus} label={lang === 'id' ? 'Catat pengeluaran' : 'Add expense'} onClick={openExpense} />}
      <div className={pageHeaderCls}>
        <div>
          <h1 className={pageTitleCls}>{t.finance_title}</h1>
          <p className={pageSubtitleCls}>
            {lang === 'id' ? 'Belum dibayar pelanggan' : 'Owed by customers'} <span className="font-medium text-[#B45309] tabular">{rp(totalPiutang)}</span> ·{' '}
            {lang === 'id' ? 'pengeluaran bulan ini' : 'spent this month'} <span className="font-medium text-[#16202A] tabular">{rp(expMonth)}</span>
          </p>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          {tab === 'expenses' && isOwner && (
            <button
              type="button"
              onClick={() => {
                setNewCatName('')
                setEditingCatId(null)
                setCatModalOpen(true)
              }}
              className={`${btnSecondary} max-sm:flex-1 max-sm:justify-center`}
            >
              <Tags size={15} />
              {lang === 'id' ? 'Kelola kategori' : 'Manage categories'}
            </button>
          )}
          <button type="button" onClick={openExpense} className={`${btnPrimary} max-md:hidden`}>
            <Plus size={15} />
            {lang === 'id' ? 'Catat pengeluaran' : 'Add expense'}
          </button>
        </div>
      </div>

      <section className={card}>
        <Tabs
          label={lang === 'id' ? 'Piutang dan pengeluaran' : 'Receivables and expenses'}
          value={tab}
          onChange={setTab}
          items={[
            { key: 'receivables', label: lang === 'id' ? 'Piutang pelanggan' : 'Receivables', count: receivables.length },
            { key: 'expenses', label: lang === 'id' ? 'Pengeluaran' : 'Expenses', count: expenses.length },
          ]}
        />

        {tab === 'receivables' ? (
          receivables.length === 0 ? (
            <EmptyState
              tone="done"
              icon={BadgeCheck}
              title={lang === 'id' ? 'Semua nota sudah lunas' : 'Every note is paid'}
              description={lang === 'id' ? 'Nota dengan DP atau bayar nanti akan muncul di sini sampai dilunasi.' : 'Deposit and pay-later notes show here until settled.'}
            />
          ) : (
            <>
              <table className={`hidden md:table ${tableCls}`}>
                <thead>
                  <tr className={theadRowCls}>
                    <th className="py-2.5 pl-5 pr-3 font-medium">{lang === 'id' ? 'Tanggal' : 'Date'}</th>
                    <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Pelanggan' : 'Customer'}</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium text-right max-lg:hidden">{lang === 'id' ? 'Sudah dibayar' : 'Paid'}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{lang === 'id' ? 'Sisa' : 'Remaining'}</th>
                    <ActionTh label={lang === 'id' ? 'Aksi' : 'Action'} />
                  </tr>
                </thead>
                <tbody>
                  {sortedReceivables.map((r) => (
                    <tr key={r.id} className={rowHoverCls}>
                      <td className="py-3 pl-5 pr-3 tabular text-[#414D5A] whitespace-nowrap">{fmtDate(r.sale_date)}</td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#16202A]">{r.customer_name || (lang === 'id' ? 'Pelanggan umum' : 'Walk-in')}</div>
                        <div className="text-[11.5px] text-[#556270] font-mono">{r.invoice_no}</div>
                        {overdueBadge(r) && <div className="mt-0.5">{overdueBadge(r)}</div>}
                      </td>
                      <td className="py-3 px-3 text-right tabular text-[#414D5A]">{rp(r.total_amount)}</td>
                      <td className="py-3 px-3 text-right tabular text-[#414D5A] max-lg:hidden">{rp(r.paid_amount)}</td>
                      <td className="py-3 px-3 text-right tabular font-semibold text-[#B45309]">{rp(r.remaining)}</td>
                      <RowActions>
                        {r.customer_phone && (
                          <a
                            href={waReminder(r)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={lang === 'id' ? 'Ingatkan via WA' : 'Remind via WA'}
                            title={lang === 'id' ? 'Ingatkan via WA' : 'Remind via WA'}
                            className="w-8 h-8 rounded-lg grid place-items-center bg-[#ECFDF3] text-[#15803D] hover:bg-[#DCFCE7] no-underline"
                          >
                            <MessageCircle size={15} />
                          </a>
                        )}
                        <IconButton label={lang === 'id' ? 'Catat pembayaran' : 'Record payment'} onClick={() => openSettle(r)}>
                          <Wallet size={15} />
                        </IconButton>
                      </RowActions>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="md:hidden list-none m-0 p-0">
                {sortedReceivables.map((r) => (
                  <li key={r.id} className="border-b border-[#EEF1F4] last:border-b-0 flex items-center">
                    <button type="button" onClick={() => openSettle(r)} className={`${mobileRowCls} flex-1 min-w-0`}>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-medium text-[#16202A] truncate">{r.customer_name || (lang === 'id' ? 'Pelanggan umum' : 'Walk-in')}</span>
                        <span className="block text-[11.5px] text-[#556270]">
                          {fmtDate(r.sale_date)} · {lang === 'id' ? 'sisa' : 'due'} <span className="font-semibold text-[#B45309] tabular">{rp(r.remaining)}</span>
                        </span>
                        {overdueBadge(r) && <span className="block mt-0.5">{overdueBadge(r)}</span>}
                      </span>
                      <ChevronRight size={18} className="text-[#A4AFBB] shrink-0" aria-hidden="true" />
                    </button>
                    {r.customer_phone && (
                      <a
                        href={waReminder(r)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={lang === 'id' ? 'Ingatkan via WA' : 'Remind via WA'}
                        className="mr-3 shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#16A34A] text-white text-[12px] font-semibold no-underline"
                      >
                        <MessageCircle size={14} />
                        WA
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )
        ) : expenses.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title={lang === 'id' ? 'Belum ada pengeluaran' : 'No expenses yet'}
            description={
              lang === 'id'
                ? 'Catat biaya toko seperti bensin, listrik, atau upah kuli supaya laba bersih di laporan akurat.'
                : 'Record store costs so net profit in reports is accurate.'
            }
            action={
              <button type="button" onClick={openExpense} className={btnPrimary}>
                <Plus size={15} />
                {lang === 'id' ? 'Catat pengeluaran' : 'Add expense'}
              </button>
            }
          />
        ) : (
          <>
            <table className={`hidden md:table ${tableCls}`}>
              <thead>
                <tr className={theadRowCls}>
                  <th className="py-2.5 pl-5 pr-3 font-medium">{lang === 'id' ? 'Tanggal' : 'Date'}</th>
                  <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Keterangan' : 'Description'}</th>
                  <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Kategori' : 'Category'}</th>
                  <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Dibayar dari' : 'Paid from'}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{lang === 'id' ? 'Nominal' : 'Amount'}</th>
                  {isOwner && <ActionTh label={lang === 'id' ? 'Aksi' : 'Action'} />}
                </tr>
              </thead>
              <tbody>
                {expenses.map((ex) => (
                  <tr key={ex.id} className={rowHoverCls}>
                    <td className="py-3 pl-5 pr-3 tabular text-[#414D5A] whitespace-nowrap">{fmtDate(ex.expense_date)}</td>
                    <td className="py-3 px-3 text-[#16202A]">{ex.description}</td>
                    <td className="py-3 px-3 text-[#414D5A]">{ex.category}</td>
                    <td className="py-3 px-3 text-[#414D5A]">{METHOD[ex.payment_method] ?? ex.payment_method}</td>
                    <td className="py-3 px-3 text-right tabular font-medium text-[#16202A]">{rp(ex.amount)}</td>
                    {isOwner && (
                      <RowActions>{expenseMenu(ex)}</RowActions>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="md:hidden list-none m-0 p-0">
              {expenses.map((ex) => (
                <li key={ex.id} className="border-b border-[#EEF1F4] last:border-b-0">
                  <button type="button" disabled={!isOwner} onClick={() => setSheetExp(ex)} className={`${mobileRowCls} disabled:cursor-default disabled:hover:bg-transparent`}>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] text-[#16202A] truncate">{ex.description}</span>
                    <span className="block text-[11.5px] text-[#556270] truncate">
                      {fmtDate(ex.expense_date)} · {ex.category} · {METHOD[ex.payment_method] ?? ex.payment_method}
                    </span>
                  </span>
                  <span className="text-[13px] font-medium tabular text-[#16202A] shrink-0">{rp(ex.amount)}</span>
                  {isOwner && <ChevronRight size={18} className="text-[#A4AFBB] shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <ActionSheet
        open={Boolean(sheetExp)}
        title={sheetExp?.description ?? ''}
        subtitle={sheetExp ? `${fmtDate(sheetExp.expense_date)} · ${rp(sheetExp.amount)}` : undefined}
        items={sheetExp ? expenseItems(sheetExp) : []}
        onClose={() => setSheetExp(null)}
      />

      {/* Catat pengeluaran */}
      <Modal
        open={expOpen}
        onClose={() => setExpOpen(false)}
        title={lang === 'id' ? 'Catat pengeluaran' : 'Add expense'}
        subtitle={lang === 'id' ? 'Biaya toko seperti bensin, listrik, atau upah kuli' : 'Store costs such as fuel, power or labour'}
        footer={
          <>
            <button type="button" onClick={() => setExpOpen(false)} className={btnSecondary}>
              {lang === 'id' ? 'Batal' : 'Cancel'}
            </button>
            <button type="button" disabled={saving} onClick={() => void handleAddExpense()} className={btnPrimary}>
              {saving ? (lang === 'id' ? 'Menyimpan...' : 'Saving...') : lang === 'id' ? 'Simpan' : 'Save'}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {err && <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-[12.5px]">{err}</div>}
          <Field label={lang === 'id' ? 'Keterangan' : 'Description'} required>
            {(id) => (
              <>
                <input
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  id={id}
                  placeholder={lang === 'id' ? 'mis. Bensin mobil kirim' : 'e.g. Delivery fuel'}
                  className={inputCls}
                  autoFocus
                />
              </>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={lang === 'id' ? 'Nominal' : 'Amount'} required>
              {(id) => (
                <>
                  <MoneyInput id={id} value={expAmt} onChange={setExpAmt} aria-label={lang === 'id' ? 'Nominal' : 'Amount'} />
                </>
              )}
            </Field>
            <Field label={lang === 'id' ? 'Tanggal' : 'Date'} required>
              {(id) => (
                <>
                  <DatePicker value={expDate} onChange={setExpDate} lang={lang} ariaLabel={lang === 'id' ? 'Tanggal' : 'Date'} />
                </>
              )}
            </Field>
          </div>
          <Field label={lang === 'id' ? 'Kategori' : 'Category'}>
            {(id) => (
              <>
                <Select
                  id={id}
                  value={expCat}
                  onChange={setExpCat}
                  options={expenseCategories.length === 0 ? [{ value: 'Operasional', label: 'Operasional' }] : expenseCategories.map((c) => ({ value: c.name, label: c.name }))}
                />
              </>
            )}
          </Field>
          <div>
            <div className="text-[12.5px] font-medium text-[#414D5A] mb-1.5">{lang === 'id' ? 'Dibayar dari' : 'Paid from'}</div>
            <div className="flex gap-2" role="radiogroup">
              {(
                [
                  ['cash', lang === 'id' ? 'Kas tunai' : 'Cash'],
                  ['transfer', lang === 'id' ? 'Rekening (transfer)' : 'Bank transfer'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={expMethod === key}
                  onClick={() => setExpMethod(key)}
                  className={`h-9 px-4 rounded-[10px] border text-[13px] font-medium cursor-pointer transition-colors ${
                    expMethod === key ? 'border-[#1769AA] bg-[#E3EFF8] text-[#0F4C7D]' : 'border-[#D5DCE3] bg-white text-[#414D5A] hover:border-[#A4AFBB]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Catat pembayaran piutang */}
      <SettleModal
        sale={settleTarget}
        lang={lang}
        onClose={() => setSettleTarget(null)}
        onSaved={(settled) => {
          onSaleSaved?.(settled)
          onToast(lang === 'id' ? `Pembayaran ${settled.invoice_no} dicatat` : `Payment for ${settled.invoice_no} recorded`)
          setSettleTarget(null)
          void onRefresh()
        }}
      />

      {/* Expense categories (owner). Deleting hides a category from new entries; old expenses keep it. */}
      <Modal
        open={catModalOpen && isOwner}
        onClose={() => {
          setCatModalOpen(false)
          setEditingCatId(null)
        }}
        title={lang === 'id' ? 'Kategori pengeluaran' : 'Expense categories'}
        subtitle={lang === 'id' ? 'Kategori yang dihapus hilang dari pilihan, pengeluaran lama tetap aman.' : 'Deleted categories disappear from the picker; past expenses stay.'}
        size="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const clean = newCatName.trim()
            if (!clean) return
            try {
              await api.createExpenseCategory(clean)
              setNewCatName('')
              onToast(lang === 'id' ? `Kategori "${clean}" ditambahkan` : `Category "${clean}" added`)
              await onRefresh()
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Gagal menambah kategori')
            }
          }}
          className="flex gap-2 mb-3"
        >
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={lang === 'id' ? 'mis. Bensin' : 'e.g. Fuel'}
            aria-label={lang === 'id' ? 'Nama kategori baru' : 'New category name'}
            className={`${inputCls} flex-1`}
          />
          <button type="submit" disabled={!newCatName.trim()} className={btnPrimary}>
            <Plus size={15} />
            {lang === 'id' ? 'Tambah' : 'Add'}
          </button>
        </form>

        <ul className="m-0 p-0 list-none divide-y divide-[#E3E8EE] border border-[#E3E8EE] rounded-xl">
          {expenseCategories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 pl-3 pr-1.5 min-h-12 text-[13px]">
              {editingCatId === c.id ? (
                <form
                  className="flex items-center gap-1.5 flex-1 py-1.5"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    try {
                      await api.updateExpenseCategory(c.id, editingCatName)
                      setEditingCatId(null)
                      onToast(lang === 'id' ? 'Kategori diperbarui' : 'Category updated')
                      await onRefresh()
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Gagal mengubah kategori')
                    }
                  }}
                >
                  <input
                    type="text"
                    value={editingCatName}
                    onChange={(e) => setEditingCatName(e.target.value)}
                    aria-label={lang === 'id' ? 'Nama kategori' : 'Category name'}
                    className={`${inputCls} flex-1 !h-9`}
                  />
                  <button type="submit" aria-label={lang === 'id' ? 'Simpan' : 'Save'} className={iconBtn}>
                    <Check size={15} />
                  </button>
                  <button type="button" onClick={() => setEditingCatId(null)} aria-label={lang === 'id' ? 'Batal' : 'Cancel'} className={iconBtn}>
                    <X size={15} />
                  </button>
                </form>
              ) : (
                <>
                  <span className="text-[#16202A]">{c.name}</span>
                  <span className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(c.id)
                        setEditingCatName(c.name)
                      }}
                      aria-label={lang === 'id' ? `Ubah ${c.name}` : `Rename ${c.name}`}
                      className={iconBtn}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDelExpCatTarget(c)}
                      aria-label={lang === 'id' ? `Hapus ${c.name}` : `Delete ${c.name}`}
                      className={`${iconBtn} hover:!text-[#B91C1C]`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      </Modal>

      <ConfirmModal
        open={Boolean(delExpTarget)}
        title="Hapus pengeluaran?"
        message={delExpTarget ? `Pengeluaran "${delExpTarget.description}" (${rp(delExpTarget.amount)}) akan dihapus permanen.` : ''}
        confirmLabel="Ya, hapus"
        loading={saving}
        onConfirm={async () => {
          if (!delExpTarget) return
          setSaving(true)
          try {
            await api.deleteExpense(delExpTarget.id)
            onExpenseDeleted?.(delExpTarget.id)
            onToast('Pengeluaran dihapus')
            setDelExpTarget(null)
            void onRefresh()
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Gagal menghapus')
            setDelExpTarget(null)
          } finally {
            setSaving(false)
          }
        }}
        onCancel={() => setDelExpTarget(null)}
      />

      <ConfirmModal
        open={Boolean(delExpCatTarget)}
        title="Nonaktifkan kategori?"
        message={delExpCatTarget ? `Kategori "${delExpCatTarget.name}" tidak akan muncul lagi di pilihan input baru, namun histori lama tetap aman.` : ''}
        confirmLabel="Ya, nonaktifkan"
        loading={saving}
        onConfirm={async () => {
          if (!delExpCatTarget) return
          setSaving(true)
          try {
            await api.deleteExpenseCategory(delExpCatTarget.id)
            onToast(`Kategori "${delExpCatTarget.name}" dinonaktifkan`)
            setDelExpCatTarget(null)
            await onRefresh()
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Gagal menghapus kategori')
            setDelExpCatTarget(null)
          } finally {
            setSaving(false)
          }
        }}
        onCancel={() => setDelExpCatTarget(null)}
      />
    </div>
  )
}
