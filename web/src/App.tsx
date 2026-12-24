import { useCallback, useEffect, useState } from 'react'
import {
  Armchair,
  BarChart3,
  Languages,
  ClipboardCheck,
  CreditCard,
  KeyRound,
  PackagePlus,
  Ellipsis,
  LayoutDashboard,
  LogOut,
  MoreVertical,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShoppingBag,
  Users,
} from 'lucide-react'
import { api, type Category, type Expense, type ExpenseCategory, type Product, type ProductVariant, type Sale, type User } from './api'
import { dict, getInitialLang, saveLang, type Lang } from './i18n'
import { ConfirmModal } from './components/ConfirmModal'
import { LoginView } from './components/LoginView'
import { GlobalSearch } from './components/GlobalSearch'
import { NotificationBell } from './components/NotificationBell'
import { DashboardView } from './components/DashboardView'
import { ItemsView } from './components/ItemsView'
import { SalesView } from './components/SalesView'
import { FinanceView } from './components/FinanceView'
import { ReportsView } from './components/ReportsView'
import { PurchasesView } from './components/PurchasesView'
import { StockOpnameView } from './components/StockOpnameView'
import { Field, Modal, btnPrimary, btnSecondary, inputCls } from './components/ui/Modal'
import { StaffView } from './components/StaffView'

type Tab = 'dashboard' | 'sales' | 'items' | 'purchases' | 'opname' | 'finance' | 'reports' | 'users'
const MOBILE_PRIMARY: Tab[] = ['dashboard', 'items', 'sales', 'purchases']
const VALID_TABS: Tab[] = ['dashboard', 'sales', 'items', 'purchases', 'opname', 'finance', 'reports', 'users']

/** /items/12 → 12: item detail pages get their own URL so Back, refresh and links work. */
function readItemIdFromPath(): number | null {
  const m = window.location.pathname.match(/^\/items\/(\d+)\/?$/)
  return m ? Number(m[1]) : null
}

function readTabFromPath(): Tab {
  const seg = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] as Tab
  if (VALID_TABS.includes(seg)) return seg
  const h = window.location.hash.replace('#', '') as Tab
  return VALID_TABS.includes(h) ? h : 'dashboard'
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [lang, setLang] = useState<Lang>(getInitialLang)
  const [tab, setTab] = useState<Tab>(readTabFromPath)
  const [moreOpen, setMoreOpen] = useState(false)

  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next: Lang = prev === 'id' ? 'en' : 'id'
      saveLang(next)
      return next
    })
  }, [])
  const t = dict[lang]

  const [itemsQuery, setItemsQuery] = useState('')
  const [itemDetail, setItemDetail] = useState<{ id: number; code?: string } | null>(() => {
    const id = readItemIdFromPath()
    return id ? { id } : null
  })
  const itemDetailId = tab === 'items' ? (itemDetail?.id ?? null) : null

  useEffect(() => {
    const targetPath = itemDetailId ? `/items/${itemDetailId}` : `/${tab}`
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath)
    }
  }, [tab, itemDetailId])

  const [itemsOpenSeq, setItemsOpenSeq] = useState(0)
  useEffect(() => {
    if (tab !== 'items') {
      setItemsQuery('')
      setItemDetail(null)
    }
  }, [tab])

  useEffect(() => {
    const onPop = () => {
      setTab(readTabFromPath())
      const id = readItemIdFromPath()
      setItemDetail(id ? { id } : null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const itemDetailName = itemDetailId ? (products.find((p) => p.id === itemDetailId)?.name ?? null) : null

  useEffect(() => {
    const labels: Record<Tab, string> = {
      dashboard: t.nav_dashboard,
      items: t.nav_items,
      sales: t.nav_sales,
      purchases: t.nav_purchases,
      opname: t.nav_opname,
      finance: t.nav_finance,
      reports: t.nav_reports,
      users: t.nav_users,
    }
    const page = itemDetailName ?? labels[tab]
    document.title = user ? `${page} · FurniStock` : `${t.login_submit} · FurniStock`
  }, [tab, t, user, itemDetailName])
  const [sales, setSales] = useState<Sale[]>([])
  const [receivables, setReceivables] = useState<Sale[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([])
  const [staff, setStaff] = useState<User[]>([])
  const [delStaffTarget, setDelStaffTarget] = useState<User | null>(null)
  const [pwOpen, setPwOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  // Below 1280px the sidebar is an icon rail; expanding it opens an overlay instead of squeezing content.
  const [isWide, setIsWide] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 1280px)').matches)
  const [railOverlayOpen, setRailOverlayOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('furnistock_sidebar') === 'collapsed'
    } catch {
      return false
    }
  })
  const [oldPw, setOldPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [toast, setToast] = useState<string | null>(null)

  const showToast = useCallback((msg: string) => setToast(msg), [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  const loadAll = useCallback(
    async (scope?: 'items' | 'sales' | 'finance') => {
      try {
        if (scope === 'items') {
          const [list, cats] = await Promise.all([api.listProducts(), api.listCategories()])
          setProducts(list)
          setCategories(cats)
          return
        }
        if (scope === 'sales') {
          const [list, sList, recList] = await Promise.all([api.listProducts(), api.listSales(), api.listSales('', true)])
          setProducts(list)
          setSales(sList)
          setReceivables(recList)
          return
        }
        if (scope === 'finance') {
          const [recList, sList, expList, expCats] = await Promise.all([api.listSales('', true), api.listSales(), api.listExpenses(), api.listExpenseCategories()])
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
        showToast(err instanceof Error ? err.message : 'Gagal memuat data')
      }
    },
    [showToast],
  )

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
      }),
    )
  }, [])

  const applyVariantDeleted = useCallback((variantId: number) => {
    setProducts((prev) => prev.map((p) => ({ ...p, variants: p.variants.filter((v) => v.id !== variantId) })).filter((p) => p.variants.length > 0))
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

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)')
    const onChange = () => {
      setIsWide(mq.matches)
      setRailOverlayOpen(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    setRailOverlayOpen(false)
    setMobileMenuOpen(false)
  }, [tab])

  useEffect(() => {
    if (!moreOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [moreOpen])

  useEffect(() => {
    if (!railOverlayOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRailOverlayOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [railOverlayOpen])

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F3F5F7]">
        <div className="bg-white border-b border-[#E3E8EE] h-[62px] px-5 flex items-center justify-between">
          <div className="h-6 w-36 rounded-lg bg-[#E3E8EE] animate-pulse" />
          <div className="h-8 w-28 rounded-full bg-[#E3E8EE] animate-pulse" />
        </div>
        <div className="max-w-[1320px] mx-auto px-5 py-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white border border-[#E3E8EE] rounded-2xl p-4 space-y-2">
              <div className="h-3.5 w-24 rounded bg-[#E3E8EE] animate-pulse" />
              <div className="h-6 w-32 rounded bg-[#E3E8EE] animate-pulse" />
              <div className="h-3 w-20 rounded bg-[#E3E8EE] animate-pulse" />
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

  const navGroups: { label: string; items: { id: Tab; label: string; icon: typeof LayoutDashboard }[] }[] = [
    {
      label: t.nav_group_store,
      items: [
        { id: 'dashboard', label: t.nav_dashboard, icon: LayoutDashboard },
        { id: 'items', label: t.nav_items, icon: Package },
        { id: 'sales', label: t.nav_sales, icon: ShoppingBag },
        { id: 'purchases', label: t.nav_purchases, icon: PackagePlus },
        { id: 'opname', label: t.nav_opname, icon: ClipboardCheck },
      ],
    },
    {
      label: t.nav_group_money,
      items: [
        { id: 'finance', label: t.nav_finance, icon: CreditCard },
        { id: 'reports', label: t.nav_reports, icon: BarChart3 },
      ],
    },
    ...(isOwner ? [{ label: t.nav_group_admin, items: [{ id: 'users' as Tab, label: t.nav_users, icon: Users }] }] : []),
  ]
  const flatNav = navGroups.flatMap((g) => g.items)
  const initials = user.display_name.slice(0, 2).toUpperCase()
  const openPwDialog = () => {
    setUserMenuOpen(false)
    setOldPw('')
    setNewPw('')
    setPwOpen(true)
  }
  /** Nav clicks always land on a section's front page, even when already in it. */
  const goTab = (id: Tab) => {
    if (id === 'items') setItemDetail(null)
    setTab(id)
  }
  const openItemFromSearch = (code: string) => {
    const upper = code.trim().toUpperCase()
    const p = products.find((x) => x.variants.some((v) => v.code.toUpperCase() === upper))
    if (p) {
      setItemDetail({ id: p.id, code: upper })
    } else {
      setItemDetail(null)
      setItemsQuery(code)
      setItemsOpenSeq((n) => n + 1)
    }
    setTab('items')
  }
  const toggleSidebar = () => {
    if (!isWide) {
      setRailOverlayOpen((v) => !v)
      return
    }
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('furnistock_sidebar', next ? 'collapsed' : 'open')
      } catch {
        // ignore storage errors
      }
      return next
    })
  }
  const railed = isWide ? sidebarCollapsed : !railOverlayOpen
  const sidebarW = railed ? 'md:w-[76px]' : 'md:w-[248px]'
  const contentPl = isWide && !sidebarCollapsed ? 'md:pl-[284px]' : 'md:pl-[112px]'

  return (
    <div className="min-h-screen bg-[#F3F5F7] text-[#16202A]">
      {/* Sidebar (tablet + desktop) */}
      {railOverlayOpen && !isWide && (
        <button
          type="button"
          aria-label={lang === 'id' ? 'Tutup menu' : 'Close menu'}
          onClick={() => setRailOverlayOpen(false)}
          className="hidden md:block fixed inset-0 z-[35] bg-[#16202A]/30 cursor-default print:hidden"
        />
      )}
      <aside
        className={`hidden md:flex fixed top-3 bottom-3 left-3 ${sidebarW} bg-[#1B2B38] text-[#DCE5EC] rounded-2xl flex-col z-40 print:hidden transition-[width] duration-200 ${
          railOverlayOpen && !isWide ? 'shadow-[0_24px_60px_-12px_rgba(22,32,42,0.5)]' : ''
        }`}
      >
        <div className={`pt-4 pb-3 ${railed ? 'px-3' : 'px-4'}`}>
          <div className={`flex items-center ${railed ? 'flex-col gap-3' : 'justify-between gap-2'}`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-b from-[#2A86CC] to-[#1769AA] text-white grid place-items-center shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                <Armchair size={20} strokeWidth={2.2} />
              </span>
              {!railed && <span className="text-[19px] font-bold tracking-tight text-white">FurniStock</span>}
            </div>
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={railed ? (lang === 'id' ? 'Lebarkan menu' : 'Expand menu') : lang === 'id' ? 'Ciutkan menu' : 'Collapse menu'}
              title={railed ? (lang === 'id' ? 'Lebarkan menu' : 'Expand menu') : lang === 'id' ? 'Ciutkan menu' : 'Collapse menu'}
              className="w-8 h-8 shrink-0 rounded-lg grid place-items-center text-[#8FA3B3] hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              {railed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
          </div>
          <div className="mt-4 border-t border-dashed border-white/15" />
        </div>

        <nav className={`flex-1 overflow-y-auto pb-4 flex flex-col gap-5 ${railed ? 'px-3' : 'px-4'}`} aria-label="Menu utama">
          {navGroups.map((group) => (
            <div key={group.label}>
              {railed ? (
                <div className="mx-auto mb-2 w-5 border-t border-white/15" aria-hidden="true" />
              ) : (
                <div className="px-2 mb-2 text-[12px] font-medium text-[#8FA3B3]">{group.label}</div>
              )}
              <div className="flex flex-col gap-1">
                {group.items.map(({ id, label, icon: Icon }) => {
                  const active = tab === id
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => goTab(id)}
                      aria-current={active ? 'page' : undefined}
                      aria-label={railed ? label : undefined}
                      title={railed ? label : undefined}
                      className={`w-full h-10 rounded-lg flex items-center gap-3 text-[14px] cursor-pointer transition-colors ${railed ? 'justify-center px-0' : 'px-3'} ${
                        active ? 'bg-white/[0.12] text-white font-semibold' : 'text-[#C8D5DF] font-medium hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <Icon size={18} className={active ? 'text-[#7DB9E8]' : ''} />
                      {!railed && <span>{label}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={`relative pb-3 ${railed ? 'px-3' : 'px-4'}`}>
          <div className="mb-3 border-t border-dashed border-white/15" />
          <button
            type="button"
            onClick={() => setUserMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={userMenuOpen}
            className={`w-full flex items-center gap-2.5 rounded-xl hover:bg-white/[0.06] cursor-pointer text-left ${railed ? 'justify-center p-1' : 'p-2'}`}
          >
            <span className="relative w-10 h-10 shrink-0 rounded-full bg-[#CFE3F3] text-[#125A93] grid place-items-center text-[13px] font-bold">
              {initials}
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#22C55E] border-2 border-[#1B2B38]" aria-hidden="true" />
            </span>
            {!railed && (
              <>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[14px] font-semibold text-white truncate">{user.display_name}</span>
                  <span className="block text-[12px] text-[#8FA3B3] truncate">
                    @{user.username} · <span className="capitalize">{user.role}</span>
                  </span>
                </span>
                <MoreVertical size={16} className="text-[#8FA3B3] shrink-0" />
              </>
            )}
          </button>

          {userMenuOpen && (
            <>
              <button type="button" aria-label={lang === 'id' ? 'Tutup menu' : 'Close menu'} onClick={() => setUserMenuOpen(false)} className="fixed inset-0 z-40 cursor-default" />
              <div
                role="menu"
                className={`absolute bottom-[calc(100%-4px)] z-50 w-[216px] rounded-xl bg-white text-[#16202A] border border-[#E3E8EE] shadow-[0_16px_40px_-12px_rgba(22,32,42,0.35)] p-1.5 ${
                  railed ? 'left-2' : 'left-4'
                }`}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={openPwDialog}
                  className="w-full h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-[13px] hover:bg-[#F3F5F7] cursor-pointer"
                >
                  <KeyRound size={15} className="text-[#556270]" />
                  {t.change_password}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false)
                    handleLogout()
                  }}
                  className="w-full h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-[13px] text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <LogOut size={15} />
                  {t.logout}
                </button>
              </div>
            </>
          )}
        </div>
      </aside>

      <div className={`${contentPl} md:pr-6 transition-[padding] duration-200`}>
        {/* Top Bar */}
        <header className="sticky top-0 md:top-3 z-30 md:mt-3 print:hidden bg-[#F3F5F7]/90 backdrop-blur-md md:bg-transparent md:backdrop-blur-none pt-[env(safe-area-inset-top)] md:pt-0">
          <div className="max-w-[1560px] mx-auto px-4 md:px-0">
            <div className="h-14 md:h-[68px] md:px-5 md:bg-white md:border md:border-[#E3E8EE] md:rounded-2xl flex items-center justify-between gap-3 border-b border-[#E3E8EE] md:shadow-[0_1px_2px_rgba(22,32,42,0.04)]">
              {/* Page titles live in each page; the bar holds only search and account tools. */}
              <div className="flex items-center gap-2.5 min-w-0 md:hidden">
                <span className="w-8 h-8 shrink-0 rounded-[10px] bg-gradient-to-b from-[#2A86CC] to-[#1769AA] text-white grid place-items-center">
                  <Armchair size={16} strokeWidth={2.2} />
                </span>
                <span className="text-[16px] font-bold tracking-tight text-[#16202A]">FurniStock</span>
              </div>
              <div className="hidden md:block flex-1 min-w-0 max-w-[560px]">
                <GlobalSearch products={products} sales={sales} lang={lang} onOpenItem={openItemFromSearch} onOpenSales={() => setTab('sales')} wide />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSearchOpen((v) => !v)}
                  aria-label={lang === 'id' ? 'Cari' : 'Search'}
                  aria-expanded={mobileSearchOpen}
                  className="md:hidden w-10 h-10 rounded-xl grid place-items-center text-[#414D5A] active:bg-[#E3E8EE] cursor-pointer"
                >
                  <Search size={16} />
                </button>
                <NotificationBell products={products} receivables={receivables} lang={lang} onOpenItem={openItemFromSearch} onOpenFinance={() => setTab('finance')} />
                <button
                  type="button"
                  onClick={toggleLang}
                  aria-label={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
                  title={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
                  className="hidden md:inline-flex items-center justify-center h-10 min-w-10 px-3 rounded-xl border border-[#E3E8EE] bg-white text-xs font-bold text-[#414D5A] hover:border-[#1769AA] cursor-pointer"
                >
                  {lang.toUpperCase()}
                </button>

                {/* Mobile account menu */}
                <div className="relative md:hidden">
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={mobileMenuOpen}
                    aria-label={lang === 'id' ? 'Menu akun' : 'Account menu'}
                    className="relative ml-1 w-9 h-9 rounded-full bg-[#CFE3F3] text-[#125A93] grid place-items-center text-[12px] font-bold cursor-pointer"
                  >
                    {initials}
                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#22C55E] border-2 border-[#F3F5F7]" aria-hidden="true" />
                  </button>
                  {mobileMenuOpen && (
                    <>
                      <button
                        type="button"
                        aria-label={lang === 'id' ? 'Tutup menu' : 'Close menu'}
                        onClick={() => setMobileMenuOpen(false)}
                        className="fixed inset-0 z-40 cursor-default"
                      />
                      <div
                        role="menu"
                        className="absolute right-0 top-[calc(100%+8px)] z-50 w-[240px] rounded-2xl bg-white border border-[#E3E8EE] shadow-[0_20px_48px_-16px_rgba(22,32,42,0.38)] p-1.5"
                      >
                        <div className="px-2.5 pt-2 pb-2.5 mb-1 border-b border-[#E3E8EE] leading-tight">
                          <div className="text-[14px] font-semibold text-[#16202A] truncate">{user.display_name}</div>
                          <div className="text-[12px] text-[#556270] truncate">
                            @{user.username} · <span className="capitalize">{user.role}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={toggleLang}
                          className="w-full h-10 px-2.5 rounded-lg flex items-center gap-2.5 text-[13.5px] hover:bg-[#F3F5F7] cursor-pointer"
                        >
                          <Languages size={16} className="text-[#556270]" />
                          <span className="flex-1 text-left">{lang === 'id' ? 'Bahasa' : 'Language'}</span>
                          <span className="px-1.5 h-5 inline-flex items-center rounded-md bg-[#F3F5F7] text-[11px] font-bold text-[#414D5A]">{lang.toUpperCase()}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMobileMenuOpen(false)
                            openPwDialog()
                          }}
                          className="w-full h-10 px-2.5 rounded-lg flex items-center gap-2.5 text-[13.5px] hover:bg-[#F3F5F7] cursor-pointer"
                        >
                          <KeyRound size={16} className="text-[#556270]" />
                          {t.change_password}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMobileMenuOpen(false)
                            handleLogout()
                          }}
                          className="w-full h-10 px-2.5 rounded-lg flex items-center gap-2.5 text-[13.5px] text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <LogOut size={16} />
                          {t.logout}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            {mobileSearchOpen && (
              <div className="md:hidden pb-3">
                <GlobalSearch
                  mobile
                  products={products}
                  sales={sales}
                  lang={lang}
                  onOpenItem={openItemFromSearch}
                  onOpenSales={() => setTab('sales')}
                  onClose={() => setMobileSearchOpen(false)}
                />
              </div>
            )}
          </div>
        </header>

        <div className="max-w-[1560px] mx-auto px-4 md:px-0 py-5 md:py-6 pb-32 md:pb-6">
          <main className="min-w-0">
            {tab === 'dashboard' && (
              <DashboardView
                userName={user.display_name}
                products={products}
                sales={sales}
                receivables={receivables}
                isOwner={isOwner}
                lang={lang}
                onNavigate={(t) => setTab(t)}
                onToast={showToast}
              />
            )}

            {tab === 'sales' && (
              <SalesView products={products} sales={sales} isOwner={isOwner} lang={lang} onSaleSaved={applySaleSaved} onRefresh={() => loadAll('sales')} onToast={showToast} />
            )}

            {tab === 'purchases' && <PurchasesView products={products} isOwner={isOwner} lang={lang} onRefresh={() => loadAll('items')} onToast={showToast} />}

            {tab === 'opname' && <StockOpnameView products={products} isOwner={isOwner} lang={lang} onRefresh={() => loadAll('items')} onToast={showToast} />}

            {tab === 'items' && (
              <ItemsView
                key={`${itemsQuery}#${itemsOpenSeq}`}
                initialSearch={itemsQuery}
                products={products}
                categories={categories}
                isOwner={isOwner}
                lang={lang}
                onProductCreated={applyProductCreated}
                onVariantSaved={applyVariantSaved}
                onVariantDeleted={applyVariantDeleted}
                onRefresh={() => loadAll('items')}
                onToast={showToast}
                detailId={itemDetailId}
                highlightCode={itemDetail?.code ?? null}
                onOpenDetail={(id, code) => setItemDetail({ id, code })}
                onCloseDetail={() => setItemDetail(null)}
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
              />
            )}

            {tab === 'users' && isOwner && <StaffView
                staff={staff}
                currentUserId={user.id}
                lang={lang}
                onChanged={(list) => {
                  setStaff(list)
                  const me = list.find((u) => u.id === user.id)
                  if (me) setUser(me)
                }}
                onDelete={setDelStaffTarget}
                onChangeOwnPassword={openPwDialog}
                onToast={showToast}
              />}

            {tab === 'reports' && <ReportsView isOwner={isOwner} lang={lang} onToast={showToast} />}
          </main>
        </div>
      </div>

      {/* Mobile "Lainnya": a bottom sheet with the remaining menus, grouped like the sidebar */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-[39] print:hidden" role="dialog" aria-modal="true" aria-label={t.nav_more}>
          <button
            type="button"
            aria-label={lang === 'id' ? 'Tutup' : 'Close'}
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 bg-[#16202A]/40 fs-fade-in cursor-default"
          />
          <div className="absolute left-0 right-0 bottom-0 bg-white rounded-t-3xl shadow-[0_-12px_40px_-12px_rgba(22,32,42,0.35)] pb-[calc(92px+env(safe-area-inset-bottom))] fs-sheet-up">
            <div className="pt-2.5 pb-1 grid place-items-center" aria-hidden="true">
              <span className="w-10 h-1 rounded-full bg-[#D5DCE3]" />
            </div>
            <div className="px-5 pt-1 pb-2 flex items-center justify-between">
              <span className="text-[15px] font-semibold text-[#16202A]">{lang === 'id' ? 'Menu lainnya' : 'More'}</span>
              <button type="button" onClick={() => setMoreOpen(false)} className="text-[13px] font-medium text-[#1769AA] cursor-pointer h-9 px-1">
                {lang === 'id' ? 'Tutup' : 'Close'}
              </button>
            </div>
            <div className="px-4 pb-2 max-h-[60vh] overflow-y-auto">
              {navGroups
                .map((g) => ({ ...g, items: g.items.filter((n) => !MOBILE_PRIMARY.includes(n.id)) }))
                .filter((g) => g.items.length > 0)
                .map((g) => (
                  <div key={g.label} className="mb-3">
                    <div className="px-1 mb-1.5 text-[12px] font-medium text-[#8A96A3]">{g.label}</div>
                    <div className="grid grid-cols-3 gap-2">
                      {g.items.map(({ id, label, icon: Icon }) => {
                        const on = tab === id
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setMoreOpen(false)
                              goTab(id)
                            }}
                            aria-current={on ? 'page' : undefined}
                            className={`h-[76px] rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-[12.5px] font-medium cursor-pointer transition-colors ${
                              on ? 'border-[#1769AA] bg-[#E3EFF8] text-[#0F4C7D]' : 'border-[#E3E8EE] bg-[#F8FAFC] text-[#16202A] active:bg-[#EEF1F4]'
                            }`}
                          >
                            <Icon size={20} strokeWidth={1.75} className={on ? 'text-[#1769AA]' : 'text-[#414D5A]'} />
                            {label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav aria-label="Menu utama" className="md:hidden fixed left-3 right-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 print:hidden">
        <div className="grid grid-cols-5 h-16 px-1 rounded-[22px] bg-white/95 backdrop-blur-md border border-[#E3E8EE] shadow-[0_12px_32px_-12px_rgba(22,32,42,0.28)]">
          {[...flatNav.filter((n) => MOBILE_PRIMARY.includes(n.id)), { id: 'more' as const, label: t.nav_more, icon: Ellipsis }].map(({ id, label, icon: Icon }) => {
            const active = id === 'more' ? moreOpen || !MOBILE_PRIMARY.includes(tab) : tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => (id === 'more' ? setMoreOpen((o) => !o) : (setMoreOpen(false), goTab(id)))}
                aria-current={active && id !== 'more' ? 'page' : undefined}
                aria-expanded={id === 'more' ? moreOpen : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 text-[11px] cursor-pointer transition-colors ${active ? 'text-[#1769AA] font-semibold' : 'text-[#7B8794] font-medium active:text-[#16202A]'}`}
              >
                <span className={`w-12 h-7 rounded-full grid place-items-center transition-colors ${active ? 'bg-[#E3EFF8]' : ''}`}>
                  <Icon size={19} strokeWidth={active ? 2.2 : 1.75} />
                </span>
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title={t.change_password}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setPwOpen(false)} className={btnSecondary}>
              {t.cancel}
            </button>
            <button type="submit" form="pw-form" className={btnPrimary}>
              {t.save}
            </button>
          </>
        }
      >
        <form
          id="pw-form"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api.changePassword(oldPw, newPw)
              setPwOpen(false)
              showToast(lang === 'id' ? 'Password berhasil diperbarui' : 'Password updated')
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Gagal mengubah password')
            }
          }}
          className="flex flex-col gap-4"
        >
          <Field label={t.old_password} required>
            {(id) => <input id={id} type="password" autoComplete="current-password" required value={oldPw} onChange={(e) => setOldPw(e.target.value)} className={inputCls} />}
          </Field>
          <Field label={t.new_password} required hint={lang === 'id' ? 'Minimal 4 karakter' : 'At least 4 characters'}>
            {(id) => (
              <input id={id} type="password" autoComplete="new-password" required minLength={4} value={newPw} onChange={(e) => setNewPw(e.target.value)} className={inputCls} />
            )}
          </Field>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(delStaffTarget)}
        title="Hapus Staf?"
        message={delStaffTarget ? `Akun ${delStaffTarget.display_name} (@${delStaffTarget.username}) akan dihapus.` : ''}
        confirmLabel="Ya, Hapus"
        onConfirm={async () => {
          if (!delStaffTarget) return
          try {
            await api.deleteUser(delStaffTarget.id)
            setStaff((prev) => prev.filter((x) => x.id !== delStaffTarget.id))
            showToast('Staf dihapus')
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Gagal menghapus staf')
          } finally {
            setDelStaffTarget(null)
          }
        }}
        onCancel={() => setDelStaffTarget(null)}
      />

      {toast && <div className="fixed right-4 top-[68px] z-50 pointer-events-none bg-[#16202A] text-white px-3.5 py-2 rounded-xl text-[12.5px] shadow-lg">{toast}</div>}
    </div>
  )
}
