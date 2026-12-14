import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Pencil, Tags, Trash2, X } from 'lucide-react'
import { api, daysPast, fmtNum, parseNum, rp, todayWIB, waUrl, type Expense, type ExpenseCategory, type Sale } from '../api'
import { dict, type Lang } from '../i18n'
import { ConfirmModal } from './ConfirmModal'
import { SavingLabel } from './Spinner'
import { registerDirty } from '../dirty'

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
  onError?: (msg: string) => void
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
  onError,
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
  const [delExpCatTarget, setDelExpCatTarget] = useState<ExpenseCategory | null>(null)

  useEffect(() => {
    if (expenseCategories.length > 0 && !expenseCategories.some((c) => c.name === expCat)) {
      setExpCat(expenseCategories[0].name)
    }
  }, [expenseCategories, expCat])

  const totalPiutang = receivables.reduce((s, r) => s + r.remaining, 0)

  // Piutang diurutkan paling mendesak: lewat jatuh tempo terlama dulu,
  // lalu yang tanpa jatuh tempo berdasarkan umur nota.
  const sortedReceivables = useMemo(() => {
    const overdueDays = (r: Sale) => (r.due_date ? daysPast(r.due_date) : -9999 + daysPast(r.sale_date))
    return [...receivables].sort((a, b) => overdueDays(b) - overdueDays(a))
  }, [receivables])

  const overdueBadge = (r: Sale) => {
    if (r.due_date) {
      const d = daysPast(r.due_date)
      if (d > 0)
        return (
          <span className="px-1.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#DC2626] text-white tabular">
            Lewat {d} hari
          </span>
        )
      if (d === 0)
        return (
          <span className="px-1.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#F59E0B] text-white">
            Jatuh tempo hari ini
          </span>
        )
      return <span className="text-xs text-[#5B6472] tabular">Jatuh tempo {r.due_date}</span>
    }
    const age = daysPast(r.sale_date)
    return age > 0 ? (
      <span className="text-xs text-[#5B6472] tabular">Umur piutang {age} hari</span>
    ) : null
  }

  const waReminder = (r: Sale) =>
    waUrl(
      r.customer_phone,
      `Halo ${r.customer_name || 'Bapak/Ibu'}, kami dari FurniStock mengingatkan sisa piutang nota ${r.invoice_no} sebesar ${rp(r.remaining)}${r.due_date ? ` dengan jatuh tempo ${r.due_date}` : ''}. Mohon konfirmasinya, terima kasih.`
    )

  const dirtyStateRef = useRef({ expDesc: '', expAmt: 0 })
  dirtyStateRef.current = { expDesc, expAmt }
  useEffect(
    () =>
      registerDirty(
        'finance',
        () => dirtyStateRef.current.expDesc.trim() !== '' || dirtyStateRef.current.expAmt > 0
      ),
    []
  )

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
      ;(onError ?? onToast)('Keterangan dan nominal wajib diisi')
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
      setExpDesc('')
      setExpAmt(0)
      onToast('Pengeluaran toko dicatat')
      void onRefresh()
    } catch (e) {
      ;(onError ?? onToast)(e instanceof Error ? e.message : 'Gagal mencatat pengeluaran')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#111827] m-0">
            {t.finance_title}
          </h1>
          <p className="text-[12.5px] text-[#5B6472] m-0 mt-0.5">
            {t.finance_subtitle}
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-full bg-[#FFFBEB] text-[#D97706] text-[12px] font-semibold tabular">
          Total Piutang: {rp(totalPiutang)}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4 items-start">
        {/* Piutang Pelanggan */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <h2 className="text-[14.5px] font-bold mb-3">Daftar Piutang / Kredit Pelanggan</h2>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E8ECF2] text-xs font-semibold text-[#5B6472]">
                  <th className="py-2.5 px-3">Nota</th>
                  <th className="py-2.5 px-3">Pelanggan</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Sisa Piutang</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {sortedReceivables.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#5B6472]">
                      Tidak ada piutang yang belum lunas.
                    </td>
                  </tr>
                ) : (
                  sortedReceivables.map((r) => (
                    <tr key={r.id} className="border-b border-[#E8ECF2]">
                      <td className="py-2.5 px-3 tabular font-medium">{r.invoice_no}</td>
                      <td className="py-2.5 px-3">
                        <div>{r.customer_name}</div>
                        <div className="text-xs text-[#5B6472] tabular">{r.sale_date}</div>
                        <div className="mt-0.5">{overdueBadge(r)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular">{rp(r.total_amount)}</td>
                      <td className="py-2.5 px-3 text-right tabular font-semibold text-[#DC2626]">
                        {rp(r.remaining)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <span className="inline-flex gap-1.5">
                          {r.customer_phone && (
                            <a
                              href={waReminder(r)}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-[#16A34A] text-white text-[12px] font-medium no-underline"
                            >
                              Ingatkan via WA
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openSettle(r)}
                            className="px-2.5 py-1 rounded-lg border border-[#8A94A6] text-[12px] font-medium hover:bg-[#F8FAFC] cursor-pointer"
                          >
                            Pelunasan
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile List Card View */}
          <div className="md:hidden space-y-2.5">
            {sortedReceivables.length === 0 ? (
              <div className="py-6 text-center text-[13px] text-[#5B6472]">
                Tidak ada piutang yang belum lunas.
              </div>
            ) : (
              sortedReceivables.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-bold text-[#111827]">{r.customer_name}</div>
                      <div className="text-xs text-[#5B6472] tabular">
                        {r.invoice_no} · {r.sale_date}
                      </div>
                      <div className="mt-0.5">{overdueBadge(r)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openSettle(r)}
                      className="px-3 py-1 rounded-lg border border-[#8A94A6] bg-white text-[12px] font-semibold text-[#2584E8] cursor-pointer"
                    >
                      Pelunasan
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[12px] pt-1 border-t border-[#E8ECF2]">
                    <span className="text-[#5B6472] tabular">Total: {rp(r.total_amount)}</span>
                    <span className="font-bold tabular text-[#DC2626]">
                      Sisa: {rp(r.remaining)}
                    </span>
                  </div>
                  {r.customer_phone && (
                    <a
                      href={waReminder(r)}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-center px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-[12px] font-semibold no-underline"
                    >
                      Ingatkan via WA
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Pengeluaran Toko */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <h2 className="text-[14.5px] font-bold mb-3">Catat Pengeluaran Toko</h2>
          <div className="grid grid-cols-2 gap-2.5 mb-2.5">
            <div>
              <label className="block text-[12px] text-[#4B5563] mb-1">Tanggal *</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[12.5px] tabular"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[12px] text-[#4B5563]">Kategori</label>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewCatName('')
                      setEditingCatId(null)
                      setCatModalOpen(true)
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2584E8] hover:underline bg-transparent border-0 cursor-pointer"
                  >
                    <Tags size={11} />
                    Kelola Kategori
                  </button>
                )}
              </div>
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[12.5px] bg-white"
              >
                {expenseCategories.length === 0 ? (
                  <option value="Operasional">Operasional</option>
                ) : (
                  expenseCategories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
          <div className="mb-2.5">
            <label className="block text-[12px] text-[#4B5563] mb-1">Keterangan *</label>
            <input
              type="text"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Bensin armada kirim + uang kuli"
              className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <div>
              <label className="block text-[12px] text-[#4B5563] mb-1">Nominal (Rp) *</label>
              <input
                type="text"
                  inputMode="numeric"
                value={fmtNum(expAmt)}
                onChange={(e) => setExpAmt(parseNum(e.target.value))}
                className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#4B5563] mb-1">Sumber Dana</label>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as 'cash' | 'transfer')}
                className="w-full px-2.5 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] bg-white"
              >
                <option value="cash">Cash / Tunai</option>
                <option value="transfer">Transfer Bank</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleAddExpense}
            className="w-full py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[13px] font-semibold mb-4 cursor-pointer"
          >
            <SavingLabel saving={saving} label="Simpan Pengeluaran" />
          </button>

          <div className="border-t border-[#E8ECF2] pt-3">
            <div className="text-[12px] font-semibold text-[#5B6472] mb-2">
              Riwayat Pengeluaran Terbaru
            </div>
            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
              {expenses.length === 0 ? (
                <div className="text-[12.5px] text-[#5B6472]">Belum ada pengeluaran.</div>
              ) : (
                expenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2]"
                  >
                    <div>
                      <div className="text-[12.5px] font-semibold">{ex.description}</div>
                      <div className="text-xs text-[#5B6472]">
                        {ex.category} · {ex.payment_method.toUpperCase()} · {ex.expense_date}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <strong className="text-[12.5px] tabular text-[#DC2626]">{rp(ex.amount)}</strong>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => setDelExpTarget(ex)}
                          className="text-xs text-[#5B6472] hover:text-[#DC2626] bg-transparent border-0 cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal Pelunasan Piutang */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[380px] p-5">
            <h3 className="text-[15px] font-bold mb-1">
              Pelunasan · {settleTarget.invoice_no}
            </h3>
            <p className="text-[12px] text-[#5B6472] mb-3">
              {settleTarget.customer_name} · Sisa piutang {rp(settleTarget.remaining)}
            </p>
            {err && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[12px]">
                {err}
              </div>
            )}
            <div className="flex flex-col gap-3">
              <div>
                <label className="block text-[12px] text-[#4B5563] mb-1">Tanggal Bayar *</label>
                <input
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                />
              </div>
              <div>
                <label className="block text-[12px] text-[#4B5563] mb-1">Metode *</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as 'cash' | 'transfer' | 'qris')}
                  className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] bg-white"
                >
                  <option value="transfer">Transfer Bank</option>
                  <option value="cash">Cash / Tunai</option>
                  <option value="qris">QRIS</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] text-[#4B5563] mb-1">Nominal Bayar (Rp) *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={fmtNum(settleAmt)}
                  onChange={(e) => setSettleAmt(parseNum(e.target.value))}
                  className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] tabular"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-[#8A94A6] text-[12.5px] font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSettle}
                className="px-4 py-2 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                <SavingLabel saving={saving} label="Simpan Pelunasan" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Kelola Kategori Pengeluaran (Owner, Soft Delete) */}
      {catModalOpen && isOwner && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[440px] p-5">
            <h3 className="text-[16px] font-bold m-0 mb-1">Kategori Pengeluaran</h3>
            <p className="text-[12px] text-[#5B6472] mb-3">
              Hapus bersifat soft delete: kategori hilang dari pilihan baru, histori pengeluaran lama tetap aman.
            </p>

            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const clean = newCatName.trim()
                if (!clean) return
                try {
                  await api.createExpenseCategory(clean)
                  setNewCatName('')
                  onToast(`Kategori "${clean}" ditambahkan`)
                  await onRefresh()
                } catch (err) {
                  (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal menambah kategori')
                }
              }}
              className="flex gap-2 mb-3"
            >
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nama kategori pengeluaran..."
                className="flex-1 px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Tambah
              </button>
            </form>

            <div className="divide-y divide-[#E8ECF2] border border-[#E8ECF2] rounded-xl max-h-60 overflow-y-auto">
              {expenseCategories.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
                  {editingCatId === c.id ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="text"
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        className="flex-1 px-2 py-1 border border-[#8A94A6] rounded text-[12.5px]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.updateExpenseCategory(c.id, editingCatName)
                            setEditingCatId(null)
                            onToast('Kategori diperbarui')
                            await onRefresh()
                          } catch (err) {
                            (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal mengubah kategori')
                          }
                        }}
                        className="p-1 rounded text-[#16A34A] hover:bg-[#ECFDF3] cursor-pointer"
                        title="Simpan"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCatId(null)}
                        className="p-1 rounded text-[#5B6472] hover:bg-[#F8FAFC] cursor-pointer"
                        title="Batal"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span>{c.name}</span>
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(c.id)
                            setEditingCatName(c.name)
                          }}
                          className="p-1 rounded text-[#5B6472] hover:text-[#2584E8] cursor-pointer"
                          title="Ubah nama kategori"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDelExpCatTarget(c)}
                          className="p-1 rounded text-[#5B6472] hover:text-[#DC2626] cursor-pointer"
                          title="Soft delete kategori"
                        >
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end mt-4">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="px-3.5 py-1.5 rounded-xl border border-[#8A94A6] text-[12.5px] font-medium cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(delExpTarget)}
        title="Hapus Pengeluaran?"
        message={
          delExpTarget
            ? `Pengeluaran "${delExpTarget.description}" (${rp(delExpTarget.amount)}) akan dihapus permanen.`
            : ''
        }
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
            (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal menghapus')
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
        message={
          delExpCatTarget
            ? `Kategori "${delExpCatTarget.name}" tidak akan muncul lagi di pilihan input baru, namun histori lama tetap aman.`
            : ''
        }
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
            (onError ?? onToast)(err instanceof Error ? err.message : 'Gagal menghapus kategori')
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
