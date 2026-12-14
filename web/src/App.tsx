import { useCallback, useEffect, useState } from 'react'
import { BarChart3, CreditCard, KeyRound, LayoutDashboard, LogOut, Package, ShoppingBag, Users } from 'lucide-react'
import { api, type Category, type Expense, type ExpenseCategory, type Product, type ProductVariant, type Sale, type User } from './api'
import { dict, getInitialLang, saveLang, type Lang } from './i18n'
import { ConfirmModal } from './components/ConfirmModal'
import { LoginView } from './components/LoginView'
import { DashboardView } from './components/DashboardView'
import { ItemsView } from './components/ItemsView'
import { SalesView } from './components/SalesView'
import { FinanceView } from './components/FinanceView'
import { ReportsView } from './components/ReportsView'
import { anyDirty } from './dirty'
import { SavingLabel } from './components/Spinner'

type Tab = 'dashboard' | 'sales' | 'items' | 'finance' | 'reports' | 'users'
const VALID_TABS: Tab[] = ['dashboard', 'sales', 'items', 'finance', 'reports', 'users']

function readTabFromPath(): Tab {
  const seg = window.location.pathname.replace(/^\/+|\/+$/g, '') as Tab
  if (VALID_TABS.includes(seg)) return seg
  const h = window.location.hash.replace('#', '') as Tab
  return VALID_TABS.includes(h) ? h : 'dashboard'
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [lang, setLang] = useState<Lang>(getInitialLang)
  const [tab, setTab] = useState<Tab>(readTabFromPath)

  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next: Lang = prev === 'id' ? 'en' : 'id'
      saveLang(next)
      return next
    })
  }, [])
  const t = dict[lang]

  useEffect(() => {
    const targetPath = `/${tab}`
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath)
    }
  }, [tab])

  useEffect(() => {
    const onPop = () => setTab(readTabFromPath())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [receivables, setReceivables] = useState<Sale[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([])
  const [staff, setStaff] = useState<User[]>([])
  const [newStaff, setNewStaff] = useState({ username: '', display_name: '', role: 'staff', password: '' })
  const [delStaffTarget, setDelStaffTarget] = useState<User | null>(null)
  const [pwOpen, setPwOpen] = useState(false)
  const [oldPw, setOldPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pendingTab, setPendingTab] = useState<Tab | null>(null)
  const [savingStaff, setSavingStaff] = useState(false)
  const [savingPw, setSavingPw] = useState(false)

  const showToast = useCallback((msg: string) => setToast(msg), [])
  const showError = useCallback((msg: string) => setErrorMsg(msg), [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  // Pindah menu melewati guard form belum tersimpan.
  const switchTab = useCallback(
    (next: Tab) => {
      if (next === tab) return
      if (anyDirty()) {
        setPendingTab(next)
        return
      }
      setTab(next)
    },
    [tab]
  )

  const loadAll = useCallback(async (scope?: 'items' | 'sales' | 'finance') => {
    try {
      if (scope === 'items') {
        const [list, cats] = await Promise.all([api.listProducts(), api.listCategories()])
        setProducts(list)
        setCategories(cats)
        return
      }
      if (scope === 'sales') {
        const [list, sList, recList] = await Promise.all([
          api.listProducts(),
          api.listSales(),
          api.listSales('', true),
        ])
        setProducts(list)
        setSales(sList)
        setReceivables(recList)
        return
      }
      if (scope === 'finance') {
        const [recList, sList, expList, expCats] = await Promise.all([
          api.listSales('', true),
          api.listSales(),
          api.listExpenses(),
          api.listExpenseCategories(),
        ])
        setReceivables(recList)
        setSales(sList)
        setExpenses(expList)
        setExpenseCategories(expCats)
        return
      }
      const [list, cats, sList, recList, expList, expCats] = await Promise.all([
        api.listProducts(),
        api.listCategories(),
        api.listSales(),
        api.listSales('', true),
        api.listExpenses(),
        api.listExpenseCategories(),
      ])
      setProducts(list)
      setCategories(cats)
      setSales(sList)
      setReceivables(recList)
      setExpenses(expList)
      setExpenseCategories(expCats)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Gagal memuat data')
    }
  }, [showError])

  const applyProductCreated = useCallback((p: Product) => {
    setProducts((prev) => [p, ...prev])
  }, [])

  const applyVariantSaved = useCallback((v: ProductVariant) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== v.product_id) return p
        const exists = p.variants.some((x) => x.id === v.id)
        return {
          ...p,
          name: v.product_name || p.name,
          category: v.category || p.category,
          brand: v.brand ?? p.brand,
          unit: v.unit || p.unit,
          variants: exists ? p.variants.map((x) => (x.id === v.id ? v : x)) : [...p.variants, v],
        }
      })
    )
  }, [])

  const applyVariantDeleted = useCallback((variantId: number) => {
    setProducts((prev) =>
      prev
        .map((p) => ({ ...p, variants: p.variants.filter((v) => v.id !== variantId) }))
        .filter((p) => p.variants.length > 0)
    )
  }, [])

  const applySaleSaved = useCallback((s: Sale) => {
    setSales((prev) => {
      const exists = prev.some((x) => x.id === s.id)
      return exists ? prev.map((x) => (x.id === s.id ? s : x)) : [s, ...prev]
    })
    setReceivables((prev) => {
      const rest = prev.filter((x) => x.id !== s.id)
      if (s.status !== 'void' && s.remaining > 0) {
        return [s, ...rest]
      }
      return rest
    })
  }, [])

  const applyExpenseCreated = useCallback((ex: Expense) => {
    setExpenses((prev) => [ex, ...prev])
  }, [])

  const applyExpenseDeleted = useCallback((id: number) => {
    setExpenses((prev) => prev.filter((x) => x.id !== id))
  }, [])

  const loadUsers = useCallback(async () => {
    try {
      const list = await api.listUsers()
      setStaff(list)
    } catch {
      // ignore for non-owner
    }
  }, [])

  useEffect(() => {
    api
      .me()
      .then((u) => {
        setUser(u)
        void loadAll()
        if (u.role === 'owner') void loadUsers()
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecking(false))
  }, [loadAll, loadUsers])

  const handleLogout = async () => {
    await api.logout().catch(() => {})
    setUser(null)
    setProducts([])
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F3F5F8]">
        <div className="bg-white border-b border-[#E8ECF2] h-[62px] px-5 flex items-center justify-between">
          <div className="h-6 w-36 rounded-lg bg-[#E8ECF2] animate-pulse" />
          <div className="h-8 w-28 rounded-full bg-[#E8ECF2] animate-pulse" />
        </div>
        <div className="max-w-[1320px] mx-auto px-5 py-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white border border-[#E8ECF2] rounded-2xl p-4 space-y-2">
              <div className="h-3.5 w-24 rounded bg-[#E8ECF2] animate-pulse" />
              <div className="h-6 w-32 rounded bg-[#E8ECF2] animate-pulse" />
              <div className="h-3 w-20 rounded bg-[#E8ECF2] animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <LoginView
        lang={lang}
        onToggleLang={toggleLang}
        onSuccess={(u) => {
          setUser(u)
          void loadAll()
          if (u.role === 'owner') void loadUsers()
        }}
      />
    )
  }

  const isOwner = user.role === 'owner'
  const pageTitleMap: Record<Tab, string> = {
    dashboard: t.title_dashboard,
    items: t.title_items,
    sales: t.title_sales,
    finance: t.title_finance,
    reports: t.title_reports,
    users: t.title_users,
  }
  const pageTitle = pageTitleMap[tab]

  return (
    <div className="min-h-screen bg-[#F3F5F8] text-[#111827]">
      {/* Top Bar */}
      <header className="bg-white border-b border-[#E8ECF2] sticky top-0 z-30 print:hidden">
        <div className="max-w-[1320px] mx-auto px-4 md:px-5 h-[62px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-[30px] h-[30px] shrink-0 rounded-full bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white grid place-items-center text-[14px] font-bold">
              F
            </span>
            <span className="font-bold text-[16px] tracking-tight hidden sm:inline">FurniStock</span>
            <span className="text-[#8A94A6] hidden sm:inline">/</span>
            <span className="text-[13px] sm:text-[14px] font-semibold text-[#154FA6] truncate">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              aria-label={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
              title={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
              className="px-2.5 h-9 rounded-full border border-[#E8ECF2] bg-white text-xs font-bold text-[#4B5563] hover:bg-[#F8FAFC] cursor-pointer"
            >
              {lang.toUpperCase()}
            </button>
            <div className="flex items-center gap-2 px-2 sm:px-2.5 py-1 rounded-full bg-[#F8FAFC] border border-[#E8ECF2]">
              <span className="w-7 h-7 rounded-full bg-[#1E293B] text-white grid place-items-center text-xs font-bold">
                {user.display_name.slice(0, 2).toUpperCase()}
              </span>
              <div className="leading-tight hidden sm:block">
                <span className="block text-xs text-[#5B6472] uppercase">{user.role}</span>
                <span className="text-[12px] font-semibold">{user.display_name}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOldPw('')
                setNewPw('')
                setPwOpen(true)
              }}
              aria-label={t.change_password}
              title={t.change_password}
              className="h-9 px-2.5 sm:px-3 rounded-full border border-[#E8ECF2] bg-white inline-flex items-center gap-1.5 text-xs font-medium text-[#5B6472] hover:text-[#2584E8] cursor-pointer"
            >
              <KeyRound size={15} />
              <span className="hidden md:inline">{t.change_password}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label={t.logout}
              title={t.logout}
              className="h-9 px-2.5 sm:px-3 rounded-full border border-[#E8ECF2] bg-white inline-flex items-center gap-1.5 text-xs font-medium text-[#5B6472] hover:text-[#DC2626] cursor-pointer"
            >
              <LogOut size={15} />
              <span className="hidden md:inline">{t.logout}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Shell Body: Labeled Sidebar + Content */}
      <div className="max-w-[1320px] mx-auto px-4 md:px-5 py-5 pb-24 flex gap-4 items-start">
        <aside className="hidden md:flex w-[164px] shrink-0 bg-white border border-[#E8ECF2] rounded-2xl p-2 flex-col gap-1 shadow-[0_2px_12px_rgba(17,24,39,0.035)] sticky top-[82px]">
          <button
            type="button"
            onClick={() => switchTab('dashboard')}
            title="Ringkasan Toko"
            className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer ${
              tab === 'dashboard'
                ? 'bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white shadow-[0_4px_10px_rgba(37,132,232,0.22)]'
                : 'text-[#4B5563] hover:bg-[#F8FAFC]'
            }`}
          >
            <LayoutDashboard size={16} />
            <span>{t.nav_dashboard}</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('items')}
            title="Data Barang & Stok"
            className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer ${
              tab === 'items'
                ? 'bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white shadow-[0_4px_10px_rgba(37,132,232,0.22)]'
                : 'text-[#4B5563] hover:bg-[#F8FAFC]'
            }`}
          >
            <Package size={16} />
            <span>{t.nav_items}</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('sales')}
            title="Penjualan Harian"
            className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer ${
              tab === 'sales'
                ? 'bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white shadow-[0_4px_10px_rgba(37,132,232,0.22)]'
                : 'text-[#4B5563] hover:bg-[#F8FAFC]'
            }`}
          >
            <ShoppingBag size={16} />
            <span>{t.nav_sales}</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('finance')}
            title="Piutang & Pengeluaran"
            className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer ${
              tab === 'finance'
                ? 'bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white shadow-[0_4px_10px_rgba(37,132,232,0.22)]'
                : 'text-[#4B5563] hover:bg-[#F8FAFC]'
            }`}
          >
            <CreditCard size={16} />
            <span>{t.nav_finance}</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('reports')}
            title="Laporan & Excel"
            className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer ${
              tab === 'reports'
                ? 'bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white shadow-[0_4px_10px_rgba(37,132,232,0.22)]'
                : 'text-[#4B5563] hover:bg-[#F8FAFC]'
            }`}
          >
            <BarChart3 size={16} />
            <span>{t.nav_reports}</span>
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => switchTab('users')}
              title="Manajemen Staf"
              className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer ${
                tab === 'users'
                  ? 'bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white shadow-[0_4px_10px_rgba(37,132,232,0.22)]'
                  : 'text-[#4B5563] hover:bg-[#F8FAFC]'
              }`}
            >
              <Users size={16} />
              <span>{t.nav_users}</span>
            </button>
          )}
        </aside>

        <main className="flex-1 min-w-0">
          {tab === 'dashboard' && (
            <DashboardView
              userName={user.display_name}
              products={products}
              sales={sales}
              receivables={receivables}
              isOwner={isOwner}
              lang={lang}
              onNavigate={(t) => switchTab(t)}
              onToast={showToast}
              onError={showError}
            />
          )}

          {tab === 'sales' && (
            <SalesView
              products={products}
              sales={sales}
              isOwner={isOwner}
              lang={lang}
              onSaleSaved={applySaleSaved}
              onRefresh={() => loadAll('sales')}
              onToast={showToast}
              onError={showError}
            />
          )}

          {tab === 'items' && (
            <ItemsView
              products={products}
              categories={categories}
              isOwner={isOwner}
              lang={lang}
              onProductCreated={applyProductCreated}
              onVariantSaved={applyVariantSaved}
              onVariantDeleted={applyVariantDeleted}
              onRefresh={() => loadAll('items')}
              onToast={showToast}
              onError={showError}
            />
          )}

          {tab === 'finance' && (
            <FinanceView
              receivables={receivables}
              expenses={expenses}
              expenseCategories={expenseCategories}
              isOwner={isOwner}
              lang={lang}
              onSaleSaved={applySaleSaved}
              onExpenseCreated={applyExpenseCreated}
              onExpenseDeleted={applyExpenseDeleted}
              onRefresh={() => loadAll('finance')}
              onToast={showToast}
              onError={showError}
            />
          )}

          {tab === 'users' && isOwner && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E8ECF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(17,24,39,0.035)]">
                <h1 className="text-[20px] font-bold mb-3">Manajemen Staf</h1>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    setSavingStaff(true)
                    try {
                      await api.createUser(newStaff)
                      setNewStaff({ username: '', display_name: '', role: 'staff', password: '' })
                      const uList = await api.listUsers()
                      setStaff(uList)
                      showToast('Staf berhasil ditambahkan')
                    } catch (err) {
                      showError(err instanceof Error ? err.message : 'Gagal menambah staf')
                    } finally {
                      setSavingStaff(false)
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-5 gap-2 mb-4"
                >
                  <input
                    type="text"
                    required
                    placeholder="Nama Lengkap"
                    value={newStaff.display_name}
                    onChange={(e) => setNewStaff({ ...newStaff, display_name: e.target.value })}
                    className="px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Username"
                    value={newStaff.username}
                    onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })}
                    className="px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                  />
                  <input
                    type="password"
                    required
                    placeholder="Password"
                    value={newStaff.password}
                    onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                    className="px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
                  />
                  <select
                    value={newStaff.role}
                    onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
                    className="px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px] bg-white"
                  >
                    <option value="staff">Staff / Kasir</option>
                    <option value="owner">Owner</option>
                  </select>
                  <button
                    type="submit"
                    disabled={savingStaff}
                    className="px-3.5 py-1.5 rounded-lg bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <SavingLabel saving={savingStaff} label="+ Tambah Staf" />
                  </button>
                </form>

                <table className="hidden md:table w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E8ECF2] text-xs text-[#5B6472]">
                      <th className="py-2">Nama</th>
                      <th className="py-2">Username</th>
                      <th className="py-2">Role</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staff.map((s) => (
                      <tr key={s.id} className="border-b border-[#E8ECF2]">
                        <td className="py-2.5 font-medium">{s.display_name}</td>
                        <td className="py-2.5">{s.username}</td>
                        <td className="py-2.5 uppercase text-xs font-semibold">{s.role}</td>
                        <td className="py-2.5 text-right">
                          {s.id !== user.id && (
                            <button
                              type="button"
                              onClick={() => setDelStaffTarget(s)}
                              className="text-[12px] text-[#DC2626] hover:underline bg-transparent border-0 cursor-pointer"
                            >
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="md:hidden space-y-2">
                  {staff.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl bg-[#F8FAFC] border border-[#E8ECF2] p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-[13px] font-bold text-[#111827]">{s.display_name}</div>
                        <div className="text-xs text-[#5B6472]">
                          @{s.username} · <span className="uppercase font-semibold">{s.role}</span>
                        </div>
                      </div>
                      {s.id !== user.id && (
                        <button
                          type="button"
                          onClick={() => setDelStaffTarget(s)}
                          className="px-2.5 py-1 rounded-lg border border-[#E8ECF2] bg-white text-[12px] text-[#DC2626] cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'reports' && <ReportsView isOwner={isOwner} lang={lang} onToast={showToast} onError={showError} />}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        className={`md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-[#E8ECF2] grid z-40 print:hidden ${
          isOwner ? 'grid-cols-6' : 'grid-cols-5'
        }`}
      >
        <button
          type="button"
          onClick={() => switchTab('dashboard')}
          className={`py-2 flex flex-col items-center gap-0.5 text-xs font-medium ${
            tab === 'dashboard' ? 'text-[#2584E8] font-bold' : 'text-[#5B6472]'
          }`}
        >
          <LayoutDashboard size={16} />
          <span>{t.nav_dashboard}</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('items')}
          className={`py-2 flex flex-col items-center gap-0.5 text-xs font-medium ${
            tab === 'items' ? 'text-[#2584E8] font-bold' : 'text-[#5B6472]'
          }`}
        >
          <Package size={16} />
          <span>{t.nav_items}</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('sales')}
          className={`py-2 flex flex-col items-center gap-0.5 text-xs font-medium ${
            tab === 'sales' ? 'text-[#2584E8] font-bold' : 'text-[#5B6472]'
          }`}
        >
          <ShoppingBag size={16} />
          <span>{t.nav_sales}</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('finance')}
          className={`py-2 flex flex-col items-center gap-0.5 text-xs font-medium ${
            tab === 'finance' ? 'text-[#2584E8] font-bold' : 'text-[#5B6472]'
          }`}
        >
          <CreditCard size={16} />
          <span>{t.nav_finance}</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('reports')}
          className={`py-2 flex flex-col items-center gap-0.5 text-xs font-medium ${
            tab === 'reports' ? 'text-[#2584E8] font-bold' : 'text-[#5B6472]'
          }`}
        >
          <BarChart3 size={16} />
          <span>{t.nav_reports}</span>
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => switchTab('users')}
            className={`py-2 flex flex-col items-center gap-0.5 text-xs font-medium ${
              tab === 'users' ? 'text-[#2584E8] font-bold' : 'text-[#5B6472]'
            }`}
          >
            <Users size={16} />
            <span>{t.nav_users}</span>
          </button>
        )}
      </nav>

      {pwOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/40 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setSavingPw(true)
              try {
                await api.changePassword(oldPw, newPw)
                setPwOpen(false)
                showToast('Password berhasil diperbarui')
              } catch (err) {
                showError(err instanceof Error ? err.message : 'Gagal mengubah password')
              } finally {
                setSavingPw(false)
              }
            }}
            className="bg-white rounded-2xl border border-[#E8ECF2] w-full max-w-[360px] p-5 space-y-3"
          >
            <h2 className="text-[17px] font-bold m-0">Ganti Password</h2>
            <div>
              <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Password Lama</label>
              <input
                type="password"
                required
                value={oldPw}
                onChange={(e) => setOldPw(e.target.value)}
                className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#4B5563] mb-1">Password Baru</label>
              <input
                type="password"
                required
                minLength={4}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="w-full px-3 py-1.5 border border-[#8A94A6] rounded-lg text-[13px]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPwOpen(false)}
                className="px-3.5 py-1.5 rounded-xl border border-[#8A94A6] text-[12.5px] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPw}
                className="px-4 py-1.5 rounded-xl bg-gradient-to-br from-[#1E63C6] to-[#154FA6] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
              >
                <SavingLabel saving={savingPw} label="Simpan" />
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(delStaffTarget)}
        title="Hapus Staf?"
        message={
          delStaffTarget
            ? `Akun ${delStaffTarget.display_name} (@${delStaffTarget.username}) akan dihapus.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        onConfirm={async () => {
          if (!delStaffTarget) return
          try {
            await api.deleteUser(delStaffTarget.id)
            setStaff((prev) => prev.filter((x) => x.id !== delStaffTarget.id))
            showToast('Staf dihapus')
          } catch (err) {
            showError(err instanceof Error ? err.message : 'Gagal menghapus staf')
          } finally {
            setDelStaffTarget(null)
          }
        }}
        onCancel={() => setDelStaffTarget(null)}
      />

      <ConfirmModal
        open={pendingTab !== null}
        title="Perubahan Belum Tersimpan"
        message="Form yang sedang diisi belum disimpan. Pindah menu akan membuang perubahan tersebut."
        confirmLabel="Buang & Pindah"
        onConfirm={() => {
          if (pendingTab) setTab(pendingTab)
          setPendingTab(null)
        }}
        onCancel={() => setPendingTab(null)}
      />

      {errorMsg && (
        <div
          role="alert"
          className="fixed bottom-36 md:bottom-24 right-4 md:right-6 z-[80] flex items-start gap-2.5 bg-[#7F1D1D] text-white text-sm font-medium pl-4 pr-2 py-3 rounded-xl shadow-2xl border border-red-400/50 max-w-[calc(100vw-2rem)]"
        >
          <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-500 text-[11px] font-bold">!</span>
          <span className="pt-0.5">{errorMsg}</span>
          <button
            type="button"
            aria-label="Tutup pesan error"
            onClick={() => setErrorMsg(null)}
            className="shrink-0 rounded-lg px-2 py-0.5 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-[70] flex items-start gap-2.5 bg-[#111827] text-white text-sm font-medium pl-4 pr-2 py-3 rounded-xl shadow-2xl border border-emerald-400/40 max-w-[calc(100vw-2rem)]"
        >
          <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold">✓</span>
          <span className="pt-0.5">{toast}</span>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setToast(null)}
            className="shrink-0 rounded-lg px-2 py-0.5 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  )
}
