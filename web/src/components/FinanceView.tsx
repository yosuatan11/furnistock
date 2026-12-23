import React, { useEffect, useState } from 'react'
import { BadgeCheck, Check, Pencil, Plus, Tags, Trash2, Wallet, X } from 'lucide-react'
import { api, rp, todayWIB, type Expense, type ExpenseCategory, type Sale } from '../api'
import { MobileFab } from './ui/MobileFab'
import { Tabs } from './ui/Tabs'
import { EmptyState } from './ui/EmptyState'
import { dict, type Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { DatePicker } from './DatePicker'
import { Field, Modal, MoneyInput, btnPrimary, btnSecondary, inputCls } from './ui/Modal'
import { Select } from './ui/Select'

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
  const [settleMethod, setSettleMethod] = useState<'cash' | 'transfer' | 'qris'>('transfer')
  const [settleAmt, setSettleAmt] = useState(0)
  const [settleDate, setSettleDate] = useState(todayStr)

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
  const [tab, setTab] = useState<'receivables' | 'expenses'>('receivables')
  const [expOpen, setExpOpen] = useState(false)
  const [delExpCatTarget, setDelExpCatTarget] = useState<ExpenseCategory | null>(null)

  useEffect(() => {
    if (expenseCategories.length > 0 && !expenseCategories.some((c) => c.name === expCat)) {
      setExpCat(expenseCategories[0].name)
    }
  }, [expenseCategories, expCat])

  const totalPiutang = receivables.reduce((s, r) => s + r.remaining, 0)

  const openSettle = (s: Sale) => {
    setSettleTarget(s)
    setSettleAmt(s.remaining)
    setSettleMethod('transfer')
    setSettleDate(todayStr())
    setErr('')
  }

  const handleSettle = async () => {
    if (!settleTarget || settleAmt <= 0) {
      setErr('Nominal bayar harus > 0')
      return
    }
    setSaving(true)
    setErr('')
    try {
      const settled = await api.addSalePayment(settleTarget.id, {
        payment_date: settleDate,
        method: settleMethod,
        amount: settleAmt,
        notes: 'Pelunasan piutang',
      })
      onSaleSaved?.(settled)
      onToast(`Pelunasan ${settleTarget.invoice_no} dicatat`)
      setSettleTarget(null)
      void onRefresh()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan pelunasan')
    } finally {
      setSaving(false)
    }
  }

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

  const card = 'bg-white border border-[#E3E8EE] rounded-2xl shadow-[0_1px_2px_rgba(22,32,42,0.04)]'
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
  return (
    <div>
      {!(tab === 'expenses' && expenses.length === 0) && <MobileFab icon={Plus} label={lang === 'id' ? 'Catat pengeluaran' : 'Add expense'} onClick={openExpense} />}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#16202A] m-0">{t.finance_title}</h1>
          <p className="text-[12.5px] text-[#556270] m-0 mt-0.5">
            {lang === 'id' ? 'Belum dibayar pelanggan' : 'Owed by customers'} <span className="font-medium text-[#B45309] tabular">{rp(totalPiutang)}</span> ·{' '}
            {lang === 'id' ? 'pengeluaran bulan ini' : 'spent this month'} <span className="font-medium text-[#16202A] tabular">{rp(expMonth)}</span>
          </p>
        </div>
        <button type="button" onClick={openExpense} className={`${btnPrimary} max-md:hidden`}>
          <Plus size={15} />
          {lang === 'id' ? 'Catat pengeluaran' : 'Add expense'}
        </button>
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
          right={
            tab === 'expenses' &&
            isOwner && (
              <button
                type="button"
                onClick={() => {
                  setNewCatName('')
                  setEditingCatId(null)
                  setCatModalOpen(true)
                }}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[12.5px] font-medium text-[#1769AA] hover:bg-[#E3EFF8] cursor-pointer"
              >
                <Tags size={14} />
                {lang === 'id' ? 'Kelola kategori' : 'Categories'}
              </button>
            )
          }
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
              <table className="hidden md:table w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[12px] text-[#556270] bg-[#F8FAFC] border-b border-[#E3E8EE]">
                    <th className="py-2.5 pl-5 pr-3 font-medium">{lang === 'id' ? 'Tanggal' : 'Date'}</th>
                    <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Pelanggan' : 'Customer'}</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium text-right">{lang === 'id' ? 'Sudah dibayar' : 'Paid'}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{lang === 'id' ? 'Sisa' : 'Remaining'}</th>
                    <th className="py-2.5 pl-3 pr-5" aria-label={lang === 'id' ? 'Aksi' : 'Action'} />
                  </tr>
                </thead>
                <tbody>
                  {receivables.map((r) => (
                    <tr key={r.id} className="border-b border-[#EEF1F4] last:border-b-0 hover:bg-[#F8FAFC]">
                      <td className="py-3 pl-5 pr-3 tabular text-[#414D5A] whitespace-nowrap">{fmtDate(r.sale_date)}</td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#16202A]">{r.customer_name || (lang === 'id' ? 'Pelanggan umum' : 'Walk-in')}</div>
                        <div className="text-[11.5px] text-[#556270] font-mono">{r.invoice_no}</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular text-[#414D5A]">{rp(r.total_amount)}</td>
                      <td className="py-3 px-3 text-right tabular text-[#414D5A]">{rp(r.paid_amount)}</td>
                      <td className="py-3 px-3 text-right tabular font-semibold text-[#B45309]">{rp(r.remaining)}</td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => openSettle(r)}
                          className="h-8 px-3 rounded-lg text-[12.5px] font-medium text-[#1769AA] hover:bg-[#E3EFF8] cursor-pointer whitespace-nowrap"
                        >
                          {lang === 'id' ? 'Catat bayar' : 'Record payment'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="md:hidden list-none m-0 p-0">
                {receivables.map((r) => (
                  <li key={r.id} className="px-4 py-3 border-b border-[#EEF1F4] last:border-b-0 flex items-center gap-3">
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13.5px] font-medium text-[#16202A] truncate">{r.customer_name || (lang === 'id' ? 'Pelanggan umum' : 'Walk-in')}</span>
                      <span className="block text-[11.5px] text-[#556270]">
                        {fmtDate(r.sale_date)} · {lang === 'id' ? 'sisa' : 'due'} <span className="font-semibold text-[#B45309] tabular">{rp(r.remaining)}</span>
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openSettle(r)}
                      className="h-8 px-3 rounded-lg border border-[#D5DCE3] text-[12.5px] font-medium text-[#1769AA] cursor-pointer shrink-0"
                    >
                      {lang === 'id' ? 'Catat bayar' : 'Record'}
                    </button>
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
            <table className="hidden md:table w-full text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-[#556270] bg-[#F8FAFC] border-b border-[#E3E8EE]">
                  <th className="py-2.5 pl-5 pr-3 font-medium">{lang === 'id' ? 'Tanggal' : 'Date'}</th>
                  <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Keterangan' : 'Description'}</th>
                  <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Kategori' : 'Category'}</th>
                  <th className="py-2.5 px-3 font-medium">{lang === 'id' ? 'Dibayar dari' : 'Paid from'}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{lang === 'id' ? 'Nominal' : 'Amount'}</th>
                  {isOwner && <th className="py-2.5 pl-3 pr-5 w-[52px]" aria-label={lang === 'id' ? 'Aksi' : 'Action'} />}
                </tr>
              </thead>
              <tbody>
                {expenses.map((ex) => (
                  <tr key={ex.id} className="border-b border-[#EEF1F4] last:border-b-0 hover:bg-[#F8FAFC]">
                    <td className="py-3 pl-5 pr-3 tabular text-[#414D5A] whitespace-nowrap">{fmtDate(ex.expense_date)}</td>
                    <td className="py-3 px-3 text-[#16202A]">{ex.description}</td>
                    <td className="py-3 px-3 text-[#414D5A]">{ex.category}</td>
                    <td className="py-3 px-3 text-[#414D5A]">{METHOD[ex.payment_method] ?? ex.payment_method}</td>
                    <td className="py-3 px-3 text-right tabular font-medium text-[#16202A]">{rp(ex.amount)}</td>
                    {isOwner && (
                      <td className="py-3 pl-3 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => setDelExpTarget(ex)}
                          aria-label={lang === 'id' ? `Hapus ${ex.description}` : `Delete ${ex.description}`}
                          className="w-8 h-8 inline-grid place-items-center rounded-lg text-[#556270] hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="md:hidden list-none m-0 p-0">
              {expenses.map((ex) => (
                <li key={ex.id} className="px-4 py-3 border-b border-[#EEF1F4] last:border-b-0 flex items-center gap-3">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] text-[#16202A] truncate">{ex.description}</span>
                    <span className="block text-[11.5px] text-[#556270] truncate">
                      {fmtDate(ex.expense_date)} · {ex.category} · {METHOD[ex.payment_method] ?? ex.payment_method}
                    </span>
                  </span>
                  <span className="text-[13px] font-medium tabular text-[#16202A] shrink-0">{rp(ex.amount)}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setDelExpTarget(ex)}
                      aria-label={lang === 'id' ? `Hapus ${ex.description}` : `Delete ${ex.description}`}
                      className="w-8 h-8 grid place-items-center rounded-lg text-[#556270] hover:text-[#B91C1C] cursor-pointer shrink-0"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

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
          {err && !settleTarget && <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-[12.5px]">{err}</div>}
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
      <Modal
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        size="sm"
        title={lang === 'id' ? 'Catat pembayaran' : 'Record payment'}
        subtitle={
          settleTarget ? `${settleTarget.customer_name || 'Pelanggan umum'} · ${settleTarget.invoice_no} · ${lang === 'id' ? 'sisa' : 'due'} ${rp(settleTarget.remaining)}` : ''
        }
        footer={
          <>
            <button type="button" onClick={() => setSettleTarget(null)} className={btnSecondary}>
              {lang === 'id' ? 'Batal' : 'Cancel'}
            </button>
            <button type="button" disabled={saving} onClick={() => void handleSettle()} className={btnPrimary}>
              {saving ? (lang === 'id' ? 'Menyimpan...' : 'Saving...') : lang === 'id' ? 'Simpan pembayaran' : 'Save payment'}
            </button>
          </>
        }
      >
        {settleTarget && (
          <div className="flex flex-col gap-3">
            {err && <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-[12.5px]">{err}</div>}
            <Field
              label={lang === 'id' ? 'Nominal' : 'Amount'}
              required
              hint={settleAmt === settleTarget.remaining ? (lang === 'id' ? 'Nota jadi lunas' : 'Note becomes paid') : undefined}
            >
              {(id) => (
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <MoneyInput id={id} value={settleAmt} onChange={setSettleAmt} aria-label={lang === 'id' ? 'Nominal' : 'Amount'} />
                  <button
                    type="button"
                    onClick={() => setSettleAmt(settleTarget.remaining)}
                    className="h-10 px-3 rounded-[10px] border border-[#D5DCE3] bg-white text-[12.5px] font-medium text-[#414D5A] hover:border-[#A4AFBB] cursor-pointer"
                  >
                    {lang === 'id' ? 'Lunasi' : 'Pay all'}
                  </button>
                </div>
              )}
            </Field>
            <div>
              <div className="text-[12.5px] font-medium text-[#414D5A] mb-1.5">{lang === 'id' ? 'Bayar pakai' : 'Paid with'}</div>
              <div className="flex gap-2" role="radiogroup">
                {(['cash', 'transfer', 'qris'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={settleMethod === m}
                    onClick={() => setSettleMethod(m)}
                    className={`h-9 px-4 rounded-[10px] border text-[13px] font-medium cursor-pointer transition-colors ${
                      settleMethod === m ? 'border-[#1769AA] bg-[#E3EFF8] text-[#0F4C7D]' : 'border-[#D5DCE3] bg-white text-[#414D5A] hover:border-[#A4AFBB]'
                    }`}
                  >
                    {METHOD[m]}
                  </button>
                ))}
              </div>
            </div>
            <Field label={lang === 'id' ? 'Tanggal bayar' : 'Payment date'} required>
              {(id) => (
                <>
                  <DatePicker value={settleDate} onChange={setSettleDate} lang={lang} ariaLabel={lang === 'id' ? 'Tanggal bayar' : 'Payment date'} />
                </>
              )}
            </Field>
          </div>
        )}
      </Modal>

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
        title="Hapus Pengeluaran?"
        message={delExpTarget ? `Pengeluaran "${delExpTarget.description}" (${rp(delExpTarget.amount)}) akan dihapus permanen.` : ''}
        confirmLabel="Ya, Hapus"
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
        title="Nonaktifkan Kategori?"
        message={delExpCatTarget ? `Kategori "${delExpCatTarget.name}" tidak akan muncul lagi di pilihan input baru, namun histori lama tetap aman.` : ''}
        confirmLabel="Ya, Nonaktifkan"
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
