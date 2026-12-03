import React, { useState } from 'react'
import { api, rp, type Expense, type Sale } from '../api'

interface FinanceViewProps {
  receivables: Sale[]
  expenses: Expense[]
  isOwner: boolean
  onRefresh: () => void
  onToast: (msg: string) => void
}

const todayStr = () => new Date().toISOString().slice(0, 10)

export const FinanceView: React.FC<FinanceViewProps> = ({
  receivables,
  expenses,
  isOwner,
  onRefresh,
  onToast,
}) => {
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
      await api.addSalePayment(settleTarget.id, {
        payment_date: settleDate,
        method: settleMethod,
        amount: settleAmt,
        notes: 'Pelunasan piutang',
      })
      onToast(`Pelunasan ${settleTarget.invoice_no} dicatat`)
      setSettleTarget(null)
      onRefresh()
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
      await api.createExpense({
        expense_date: expDate,
        category: expCat,
        description: expDesc.trim(),
        amount: expAmt,
        payment_method: expMethod,
      })
      setExpDesc('')
      setExpAmt(0)
      onToast('Pengeluaran toko dicatat')
      onRefresh()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal mencatat pengeluaran')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#111827] m-0">
            Piutang &amp; Pengeluaran Toko
          </h1>
          <p className="text-[12.5px] text-[#8892A2] m-0 mt-0.5">
            Catat pelunasan kredit/DP pelanggan dan kelola biaya operasional harian.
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
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E8ECF2] text-[11.5px] font-semibold text-[#8892A2]">
                  <th className="py-2.5 px-3">Nota</th>
                  <th className="py-2.5 px-3">Pelanggan</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Sisa Piutang</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {receivables.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#8892A2]">
                      Tidak ada piutang yang belum lunas.
                    </td>
                  </tr>
                ) : (
                  receivables.map((r) => (
                    <tr key={r.id} className="border-b border-[#E8ECF2]">
                      <td className="py-2.5 px-3 tabular font-medium">{r.invoice_no}</td>
                      <td className="py-2.5 px-3">
                        <div>{r.customer_name}</div>
                        <div className="text-[11px] text-[#8892A2]">{r.sale_date}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular">{rp(r.total_amount)}</td>
                      <td className="py-2.5 px-3 text-right tabular font-semibold text-[#DC2626]">
                        {rp(r.remaining)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => openSettle(r)}
                          className="px-2.5 py-1 rounded-lg border border-[#D5DCE6] text-[12px] font-medium hover:bg-[#F8FAFC] cursor-pointer"
                        >
                          Pelunasan
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pengeluaran Toko */}
        <div className="bg-white border border-[#E8ECF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
          <h2 className="text-[14.5px] font-bold mb-3">Catat Pengeluaran Toko</h2>
          {err && !settleTarget && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] text-[12px]">
              {err}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 mb-2.5">
            <div>
              <label className="block text-[12px] text-[#4B5563] mb-1">Tanggal *</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#D5DCE6] rounded-lg text-[12.5px] tabular"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#4B5563] mb-1">Kategori</label>
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#D5DCE6] rounded-lg text-[12.5px] bg-white"
              >
                <option>Operasional</option>
                <option>Ongkir / BBM</option>
                <option>Kuli / Rakit</option>
                <option>Servis / Repolish</option>
                <option>Listrik / Sewa</option>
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
              className="w-full px-3 py-1.5 border border-[#D5DCE6] rounded-lg text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <div>
              <label className="block text-[12px] text-[#4B5563] mb-1">Nominal (Rp) *</label>
              <input
                type="number"
                min={0}
                value={expAmt}
                onChange={(e) => setExpAmt(Number(e.target.value))}
                className="w-full px-3 py-1.5 border border-[#D5DCE6] rounded-lg text-[13px] tabular"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#4B5563] mb-1">Sumber Dana</label>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as 'cash' | 'transfer')}
                className="w-full px-2.5 py-1.5 border border-[#D5DCE6] rounded-lg text-[13px] bg-white"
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
            className="w-full py-2 rounded-xl bg-gradient-to-br from-[#3B97F7] to-[#1B6EC8] text-white text-[13px] font-semibold mb-4 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan Pengeluaran'}
          </button>

          <div className="border-t border-[#E8ECF2] pt-3">
            <div className="text-[12px] font-semibold text-[#8892A2] mb-2">
              Riwayat Pengeluaran Terbaru
            </div>
            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
              {expenses.length === 0 ? (
                <div className="text-[12.5px] text-[#8892A2]">Belum ada pengeluaran.</div>
              ) : (
                expenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E8ECF2]"
                  >
                    <div>
                      <div className="text-[12.5px] font-semibold">{ex.description}</div>
                      <div className="text-[11px] text-[#8892A2]">
                        {ex.category} · {ex.payment_method.toUpperCase()} · {ex.expense_date}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <strong className="text-[12.5px] tabular text-[#DC2626]">{rp(ex.amount)}</strong>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.deleteExpense(ex.id)
                              onToast('Pengeluaran dihapus')
                              onRefresh()
                            } catch (err) {
                              onToast(err instanceof Error ? err.message : 'Gagal menghapus')
                            }
                          }}
                          className="text-[11px] text-[#8892A2] hover:text-[#DC2626] bg-transparent border-0 cursor-pointer"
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
            <p className="text-[12px] text-[#8892A2] mb-3">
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
                  className="w-full px-3 py-1.5 border border-[#D5DCE6] rounded-lg text-[13px] tabular"
                />
              </div>
              <div>
                <label className="block text-[12px] text-[#4B5563] mb-1">Metode *</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as 'cash' | 'transfer' | 'qris')}
                  className="w-full px-3 py-1.5 border border-[#D5DCE6] rounded-lg text-[13px] bg-white"
                >
                  <option value="transfer">Transfer Bank</option>
                  <option value="cash">Cash / Tunai</option>
                  <option value="qris">QRIS</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] text-[#4B5563] mb-1">Nominal Bayar (Rp) *</label>
                <input
                  type="number"
                  min={1}
                  value={settleAmt}
                  onChange={(e) => setSettleAmt(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-[#D5DCE6] rounded-lg text-[13px] tabular"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-[#D5DCE6] text-[12.5px] font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSettle}
                className="px-4 py-2 rounded-xl bg-gradient-to-br from-[#3B97F7] to-[#1B6EC8] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Pelunasan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
