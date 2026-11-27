import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Copy,
  DatabaseBackup,
  Download,
  History,
  KeyRound,
  LogOut,
  Menu,
  Package,
  Pencil,
  Printer,
  Search,
  TimerOff,
  Trash2,
  Users,
} from 'lucide-react'
import { api, type Item, type Movement, type MovementType, type User } from './api'
import { FurnitureThumb } from './components/FurnitureThumb'
import { LoginView } from './components/LoginView'
import {
  ChangePasswordDrawer,
  CreateItemDrawer,
  DrawerShell,
  EditItemDrawer,
  MovementDrawer,
  OpnameDrawer,
  PrintDOModal,
  PrintLabelModal,
} from './components/Drawers'

type ViewTab = 'inventory' | 'movements' | 'slow-moving' | 'users'

const MOVEMENT_BADGE: Record<MovementType, { label: string; color: string }> = {
  in: { label: 'Masuk', color: 'text-[#15803D]' },
  out: { label: 'Keluar', color: 'text-[#B91C1C]' },
  reserve: { label: 'Booking', color: 'text-[#B45309]' },
  release: { label: 'Batal Booking', color: 'text-[#575652]' },
  transfer_showroom: { label: 'Ke Showroom', color: 'text-[#141413]' },
  transfer_warehouse: { label: 'Ke Gudang', color: 'text-[#141413]' },
  repair_in: { label: 'Masuk Servis', color: 'text-[#B45309]' },
  repair_done: { label: 'Selesai Servis', color: 'text-[#15803D]' },
  damaged: { label: 'Rusak', color: 'text-[#B91C1C]' },
  opname: { label: 'Opname', color: 'text-[#141413]' },
}

function daysSince(iso?: string): number | null {
  if (!iso) return null
  const ms = Date.now() - new Date(iso).getTime()
  if (Number.isNaN(ms)) return null
  return Math.floor(ms / (1000 * 60 * 60 * 24))
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' })
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [view, setView] = useState<ViewTab>('inventory')
  const [items, setItems] = useState<Item[]>([])
  const [movements, setMovements] = useState<Movement[]>([])
  const [loading, setLoading] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // Filters & table state
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [movFilter, setMovFilter] = useState('all')
  const [compact, setCompact] = useState(false)
  const [collapsedParents, setCollapsedParents] = useState<Record<number, boolean>>({})

  // Drawers & Modals
  const [createOpen, setCreateOpen] = useState(false)
  const [moveState, setMoveState] = useState<{
    open: boolean
    itemId?: number
    type: MovementType
  }>({ open: false, type: 'in' })
  const [opnameItem, setOpnameItem] = useState<Item | null>(null)
  const [printItem, setPrintItem] = useState<Item | null>(null)
  const [editItem, setEditItem] = useState<Item | null>(null)
  const [printDOMov, setPrintDOMov] = useState<Movement | null>(null)
  const [changePassOpen, setChangePassOpen] = useState(false)
  const [staffList, setStaffList] = useState<User[]>([])
  const [userDrawerOpen, setUserDrawerOpen] = useState(false)
  const [newUser, setNewUser] = useState({
    display_name: '',
    username: '',
    role: 'staff',
    password: '',
  })
  const [userErr, setUserErr] = useState('')
  const [userSaving, setUserSaving] = useState(false)

  // Toast
  const [toast, setToast] = useState<string | null>(null)
  const showToast = useCallback((msg: string) => {
    setToast(msg)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  const loadData = useCallback(async () => {
    try {
      const [it, mv] = await Promise.all([api.listItems(), api.listMovements('all', 80)])
      setItems(it)
      setMovements(mv)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  const loadUsers = useCallback(async () => {
    try {
      const list = await api.listUsers()
      setStaffList(list)
    } catch {
      // ignore if non-owner
    }
  }, [])

  useEffect(() => {
    api
      .me()
      .then((u) => {
        setUser(u)
        void loadData()
        if (u.role === 'owner') void loadUsers()
      })
      .catch(() => {
        setUser(null)
        setLoading(false)
      })
      .finally(() => setAuthChecking(false))
  }, [loadData, loadUsers])

  const handleLogout = async () => {
    await api.logout().catch(() => {})
    setUser(null)
    setItems([])
    setMovements([])
  }

  const childrenMap = useMemo(() => {
    const map = new Map<number, Item[]>()
    for (const it of items) {
      if (it.parent_id) {
        const arr = map.get(it.parent_id) || []
        arr.push(it)
        map.set(it.parent_id, arr)
      }
    }
    return map
  }, [items])

  const filteredParents = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((it) => {
      if (it.parent_id) return false
      const avail = Math.max(0, it.qty_on_hand - it.qty_allocated)
      const isLow = avail <= it.qty_min

      if (catFilter !== 'all' && it.category !== catFilter) return false
      if (statusFilter === 'low' && !isLow) return false
      if (statusFilter === 'ok' && isLow) return false
      if (statusFilter === 'showroom' && it.qty_showroom <= 0) return false
      if (statusFilter === 'repair' && it.qty_repair <= 0) return false

      if (!q) return true
      const children = childrenMap.get(it.id) || []
      const selfMatch =
        it.sku.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.rack_code.toLowerCase().includes(q) ||
        it.material.toLowerCase().includes(q)
      const childMatch = children.some(
        (c) => c.sku.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
      )
      return selfMatch || childMatch
    })
  }, [items, search, catFilter, statusFilter, childrenMap])

  const lowCount = useMemo(
    () =>
      items.filter((i) => !i.parent_id && Math.max(0, i.qty_on_hand - i.qty_allocated) <= i.qty_min)
        .length,
    [items]
  )

  const slowMovingItems = useMemo(() => {
    return items
      .filter((i) => !i.parent_id && i.qty_on_hand > 0)
      .map((i) => ({ item: i, days: daysSince(i.last_outbound_at) ?? 999 }))
      .filter((x) => x.days >= 45)
      .sort((a, b) => b.days - a.days)
  }, [items])

  const filteredMovements = useMemo(() => {
    if (movFilter === 'all') return movements
    return movements.filter((m) => m.type === movFilter)
  }, [movements, movFilter])

  const copySKU = (sku: string) => {
    navigator.clipboard?.writeText(sku).catch(() => {})
    showToast(`SKU ${sku} disalin`)
  }

  const toggleParent = (id: number) => {
    setCollapsedParents((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const handleCreateUser = async () => {
    if (!newUser.display_name.trim() || !newUser.username.trim() || newUser.password.length < 6) {
      setUserErr('Nama, username, dan password minimal 6 karakter wajib diisi')
      return
    }
    setUserSaving(true)
    setUserErr('')
    try {
      const created = await api.createUser(newUser)
      setUserDrawerOpen(false)
      setNewUser({ display_name: '', username: '', role: 'staff', password: '' })
      showToast(`Akun staf ${created.username} berhasil dibuat`)
      void loadUsers()
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Gagal menambah staf')
    } finally {
      setUserSaving(false)
    }
  }

  const pageTitle =
    view === 'inventory'
      ? 'Inventori Gudang'
      : view === 'movements'
        ? 'Riwayat Mutasi'
        : view === 'slow-moving'
          ? 'Stok Mengendap & Restock'
          : 'Manajemen Staf'

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[13px] text-[#8A8882]">
        Memeriksa sesi...
      </div>
    )
  }

  if (!user) {
    return (
      <LoginView
        onSuccess={(u) => {
          setUser(u)
          setLoading(true)
          void loadData()
          if (u.role === 'owner') void loadUsers()
        }}
      />
    )
  }

  return (
    <div className="min-h-screen flex bg-white text-[#141413]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#141413]/30 md:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Workspace Rail */}
      <aside
        className={`w-[224px] shrink-0 bg-[#F7F6F3] border-r border-[#E6E4DF] px-3 py-4 flex flex-col justify-between fixed md:sticky top-0 h-screen z-40 transition-transform duration-150 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          <div className="flex items-center gap-2.5 px-2 pb-4">
            <div className="w-[22px] h-[22px] rounded-[5px] bg-[#141413] text-white grid place-items-center text-[11px] font-bold">
              F
            </div>
            <span className="text-[14px] font-semibold tracking-tight">FurniStock</span>
          </div>

          <ul className="flex flex-col gap-0.5 list-none p-0 m-0">
            <li>
              <button
                type="button"
                onClick={() => {
                  setView('inventory')
                  setSidebarOpen(false)
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[13px] cursor-pointer transition-colors ${
                  view === 'inventory'
                    ? 'bg-[#ECEAE4] text-[#141413] font-semibold'
                    : 'text-[#575652] hover:bg-[#F5F4F0] hover:text-[#141413]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Package size={15} className={view === 'inventory' ? 'text-[#141413]' : 'text-[#8A8882]'} />
                  Inventori
                </span>
                <span className="font-mono-num text-[11px] text-[#8A8882]">
                  {items.filter((i) => !i.parent_id).length}
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setView('movements')
                  setSidebarOpen(false)
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[13px] cursor-pointer transition-colors ${
                  view === 'movements'
                    ? 'bg-[#ECEAE4] text-[#141413] font-semibold'
                    : 'text-[#575652] hover:bg-[#F5F4F0] hover:text-[#141413]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <History size={15} className={view === 'movements' ? 'text-[#141413]' : 'text-[#8A8882]'} />
                  Riwayat Mutasi
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setView('slow-moving')
                  setSidebarOpen(false)
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[13px] cursor-pointer transition-colors ${
                  view === 'slow-moving'
                    ? 'bg-[#ECEAE4] text-[#141413] font-semibold'
                    : 'text-[#575652] hover:bg-[#F5F4F0] hover:text-[#141413]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <TimerOff size={15} className={view === 'slow-moving' ? 'text-[#141413]' : 'text-[#8A8882]'} />
                  Slow-Moving &amp; Restock
                </span>
                {lowCount > 0 && (
                  <span className="font-mono-num text-[11px] text-[#B45309] font-medium">
                    {lowCount}
                  </span>
                )}
              </button>
            </li>
            {user.role === 'owner' && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setView('users')
                    setSidebarOpen(false)
                    void loadUsers()
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[13px] cursor-pointer transition-colors ${
                    view === 'users'
                      ? 'bg-[#ECEAE4] text-[#141413] font-semibold'
                      : 'text-[#575652] hover:bg-[#F5F4F0] hover:text-[#141413]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Users size={15} className={view === 'users' ? 'text-[#141413]' : 'text-[#8A8882]'} />
                    Manajemen Staf
                  </span>
                  <span className="font-mono-num text-[11px] text-[#8A8882]">
                    {staffList.length}
                  </span>
                </button>
              </li>
            )}
          </ul>
        </div>

        <div className="pt-3 border-t border-[#E6E4DF] px-1 flex flex-col gap-1">
          {user.role === 'owner' && (
            <a
              href="/api/backup"
              className="flex items-center gap-2 px-2 py-1.5 rounded-md text-[12px] text-[#575652] hover:bg-[#ECEAE4] hover:text-[#141413] no-underline"
            >
              <DatabaseBackup size={14} />
              Backup Database (.db)
            </a>
          )}
          <div className="flex items-center justify-between px-2 py-1.5 mt-1 border-t border-[#E6E4DF]">
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-[#141413] truncate">
                {user.display_name}
              </div>
              <div className="font-mono-num text-[10.5px] text-[#8A8882] uppercase">
                {user.role}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setChangePassOpen(true)}
                title="Ganti Password"
                className="p-1.5 rounded-md text-[#575652] hover:bg-[#ECEAE4] hover:text-[#141413] cursor-pointer"
              >
                <KeyRound size={14} />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                className="p-1.5 rounded-md text-[#575652] hover:bg-[#ECEAE4] hover:text-[#141413] cursor-pointer"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[52px] px-4 md:px-7 border-b border-[#E6E4DF] flex items-center justify-between gap-4 bg-white sticky top-0 z-20 no-print">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Buka menu"
              className="md:hidden w-8 h-8 rounded-md border border-[#E6E4DF] grid place-items-center cursor-pointer"
            >
              <Menu size={16} />
            </button>
            <h1 className="text-[14px] font-semibold tracking-tight m-0">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMoveState({ open: true, type: 'in' })}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium hover:bg-[#F5F4F0] cursor-pointer"
            >
              <ArrowDownLeft size={14} className="text-[#15803D]" />
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setMoveState({ open: true, type: 'out' })}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium hover:bg-[#F5F4F0] cursor-pointer"
            >
              <ArrowUpRight size={14} className="text-[#B91C1C]" />
              Keluar
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-3 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium hover:bg-[#2C2C2A] cursor-pointer"
            >
              + Input Barang
            </button>
          </div>
        </header>

        <main className="px-4 md:px-7 py-6 max-w-[1280px] w-full no-print">
          {loading ? (
            <div className="py-12 text-[13px] text-[#8A8882]">Memuat data inventori...</div>
          ) : (
            <>
              {/* VIEW 1: INVENTORI */}
              {view === 'inventory' && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6E4DF]">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-60">
                        <Search
                          size={14}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8A8882] pointer-events-none"
                        />
                        <input
                          type="search"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Cari SKU, nama, rak..."
                          className="w-full pl-8 pr-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[12.5px]"
                        />
                      </div>

                      <select
                        value={catFilter}
                        onChange={(e) => setCatFilter(e.target.value)}
                        aria-label="Filter kategori"
                        className="px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[12.5px] font-medium bg-white cursor-pointer"
                      >
                        <option value="all">Semua Kategori</option>
                        <option value="Kursi">Kursi</option>
                        <option value="Bangku">Bangku</option>
                        <option value="Lemari">Lemari</option>
                        <option value="Kasur">Kasur</option>
                        <option value="Meja">Meja</option>
                        <option value="Rak & Lainnya">Rak &amp; Lainnya</option>
                      </select>

                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        aria-label="Filter status"
                        className="px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[12.5px] font-medium bg-white cursor-pointer"
                      >
                        <option value="all">Semua Status</option>
                        <option value="low">Menipis &amp; Kritis ({lowCount})</option>
                        <option value="ok">Aman</option>
                        <option value="showroom">Ada di Showroom</option>
                        <option value="repair">Perlu Servis / Repolish</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <a
                        href="/api/export/items.csv"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E6E4DF] bg-white text-[12px] font-medium text-[#575652] hover:text-[#141413] hover:bg-[#F5F4F0] no-underline"
                      >
                        <Download size={13} />
                        Export CSV
                      </a>
                      <div className="inline-flex border border-[#E6E4DF] rounded-md overflow-hidden bg-[#F7F6F3]">
                      <button
                        type="button"
                        onClick={() => setCompact(false)}
                        className={`px-2.5 py-1 text-[11.5px] font-medium cursor-pointer ${
                          !compact ? 'bg-white text-[#141413] font-semibold' : 'text-[#575652]'
                        }`}
                      >
                        Longgar
                      </button>
                        <button
                          type="button"
                          onClick={() => setCompact(true)}
                          className={`px-2.5 py-1 text-[11.5px] font-medium cursor-pointer ${
                            compact ? 'bg-white text-[#141413] font-semibold' : 'text-[#575652]'
                          }`}
                        >
                          Ringkas
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#E6E4DF] text-[11.5px] font-medium text-[#8A8882]">
                          <th className="py-2 pr-3 pl-0 font-medium whitespace-nowrap">SKU</th>
                          <th className="py-2 px-3 font-medium">Furniture</th>
                          <th className="py-2 px-3 font-medium whitespace-nowrap">Lokasi</th>
                          <th className="py-2 px-2.5 font-medium text-right whitespace-nowrap">Fisik</th>
                          <th className="py-2 px-2.5 font-medium text-right whitespace-nowrap">Dipesan</th>
                          <th className="py-2 px-2.5 font-medium text-right whitespace-nowrap">Showroom</th>
                          <th className="py-2 px-2.5 font-medium text-right whitespace-nowrap">Servis</th>
                          <th className="py-2 px-2.5 font-medium text-right whitespace-nowrap">Tersedia</th>
                          <th className="py-2 px-3 font-medium whitespace-nowrap">Status</th>
                          <th className="py-2 pl-3 pr-0 font-medium text-right whitespace-nowrap">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredParents.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="py-10 text-center text-[13px] text-[#8A8882]">
                              Tidak ada furniture yang cocok dengan filter ini.
                            </td>
                          </tr>
                        ) : (
                          filteredParents.map((it) => {
                            const children = childrenMap.get(it.id) || []
                            const isCollapsed = !!collapsedParents[it.id]
                            const avail = Math.max(0, it.qty_on_hand - it.qty_allocated)
                            const isCrit = avail <= Math.floor(it.qty_min / 2)
                            const isLow = avail <= it.qty_min
                            const cellPy = compact ? 'py-1.5' : 'py-2.5'

                            return (
                              <React.Fragment key={it.id}>
                                <tr className="group border-b border-[#E6E4DF] hover:bg-[#F5F4F0]/70 text-[13px]">
                                  <td className={`${cellPy} pr-3 pl-0 whitespace-nowrap`}>
                                    <span className="inline-flex items-center gap-1">
                                      <span className="font-mono-num text-[12.5px]">{it.sku}</span>
                                      <button
                                        type="button"
                                        onClick={() => copySKU(it.sku)}
                                        title="Salin SKU"
                                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#8A8882] hover:text-[#141413] hover:bg-[#ECEAE4] cursor-pointer transition-opacity"
                                      >
                                        <Copy size={12} />
                                      </button>
                                    </span>
                                  </td>

                                  <td className={`${cellPy} px-3`}>
                                    <div className="flex items-center gap-2.5">
                                      <FurnitureThumb category={it.category} compact={compact} />
                                      <div>
                                        <div className="flex items-center gap-1.5">
                                          {children.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => toggleParent(it.id)}
                                              aria-label="Toggle varian"
                                              className="p-0.5 rounded hover:bg-[#ECEAE4] text-[#575652] cursor-pointer"
                                            >
                                              {isCollapsed ? (
                                                <ChevronRight size={13} />
                                              ) : (
                                                <ChevronDown size={13} />
                                              )}
                                            </button>
                                          )}
                                          <span className="font-medium text-[#141413]">{it.name}</span>
                                          {it.colli_count > 1 && (
                                            <span className="font-mono-num text-[10.5px] px-1.5 py-0.2 bg-[#F7F6F3] border border-[#E6E4DF] rounded text-[#575652]">
                                              {it.colli_count} koli
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11.5px] text-[#8A8882]">
                                          {[it.material, it.dimensions, children.length > 0 ? `${children.length} varian` : '']
                                            .filter(Boolean)
                                            .join(' · ')}
                                        </div>
                                      </div>
                                    </div>
                                  </td>

                                  <td className={`${cellPy} px-3 font-mono-num text-[12px] text-[#575652] whitespace-nowrap`}>
                                    {it.rack_code || '-'}
                                  </td>
                                  <td className={`${cellPy} px-2.5 font-mono-num text-right`}>{it.qty_on_hand}</td>
                                  <td className={`${cellPy} px-2.5 font-mono-num text-right text-[#8A8882]`}>
                                    {it.qty_allocated}
                                  </td>
                                  <td className={`${cellPy} px-2.5 font-mono-num text-right text-[#575652]`}>
                                    {it.qty_showroom}
                                  </td>
                                  <td className={`${cellPy} px-2.5 font-mono-num text-right text-[#B45309]`}>
                                    {it.qty_repair > 0 ? it.qty_repair : '—'}
                                  </td>
                                  <td
                                    className={`${cellPy} px-2.5 font-mono-num text-right font-semibold ${
                                      isCrit ? 'text-[#B91C1C]' : isLow ? 'text-[#B45309]' : 'text-[#141413]'
                                    }`}
                                  >
                                    {avail}
                                  </td>

                                  <td className={`${cellPy} px-3 whitespace-nowrap`}>
                                    {isCrit ? (
                                      <span className="inline-flex items-center gap-1.5 text-[12px] text-[#B91C1C] font-medium">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" />
                                        Kritis
                                      </span>
                                    ) : isLow ? (
                                      <span className="inline-flex items-center gap-1.5 text-[12px] text-[#B45309]">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#B45309]" />
                                        Menipis
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 text-[12px] text-[#575652]">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" />
                                        Aman
                                      </span>
                                    )}
                                  </td>

                                  <td className={`${cellPy} pl-3 pr-0 text-right whitespace-nowrap`}>
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setMoveState({ open: true, itemId: it.id, type: 'in' })}
                                        className="px-2 py-1 text-[11.5px] font-medium rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#15803D] hover:border-[#15803D]/40 hover:bg-[#F0FDF4] cursor-pointer"
                                      >
                                        + Masuk
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setMoveState({ open: true, itemId: it.id, type: 'out' })}
                                        className="px-2 py-1 text-[11.5px] font-medium rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 hover:bg-[#FEF2F2] cursor-pointer"
                                      >
                                        - Keluar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditItem(it)}
                                        title="Edit Barang"
                                        className="p-1.5 rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
                                      >
                                        <Pencil size={12.5} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setOpnameItem(it)}
                                        title="Stock Opname"
                                        className="p-1.5 rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
                                      >
                                        <ClipboardCheck size={12.5} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setPrintItem(it)}
                                        title="Cetak Label Rak"
                                        className="p-1.5 rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
                                      >
                                        <Printer size={12.5} />
                                      </button>
                                    </span>
                                  </td>
                                </tr>

                                {/* Child Variants */}
                                {!isCollapsed &&
                                  children.map((ch) => {
                                    const chAvail = Math.max(0, ch.qty_on_hand - ch.qty_allocated)
                                    return (
                                      <tr
                                        key={ch.id}
                                        className="border-b border-[#E6E4DF] bg-[#FAF9F7] text-[12.5px]"
                                      >
                                        <td className="py-1.5 pr-3 pl-0 font-mono-num text-[#8A8882] whitespace-nowrap">
                                          {ch.sku}
                                        </td>
                                        <td className="py-1.5 px-3">
                                          <div className="pl-11 flex items-center gap-1.5 text-[#575652]">
                                            <span className="font-mono-num text-[#8A8882]">└</span>
                                            <span>{ch.name}</span>
                                          </div>
                                        </td>
                                        <td className="py-1.5 px-3 font-mono-num text-[11.5px] text-[#8A8882]">
                                          {ch.rack_code || '-'}
                                        </td>
                                        <td className="py-1.5 px-2.5 font-mono-num text-right">{ch.qty_on_hand}</td>
                                        <td className="py-1.5 px-2.5 font-mono-num text-right text-[#8A8882]">
                                          {ch.qty_allocated}
                                        </td>
                                        <td className="py-1.5 px-2.5 font-mono-num text-right text-[#575652]">
                                          {ch.qty_showroom}
                                        </td>
                                        <td className="py-1.5 px-2.5 font-mono-num text-right text-[#B45309]">
                                          {ch.qty_repair > 0 ? ch.qty_repair : '—'}
                                        </td>
                                        <td className="py-1.5 px-2.5 font-mono-num text-right font-medium">
                                          {chAvail}
                                        </td>
                                        <td className="py-1.5 px-3" />
                                        <td className="py-1.5 pl-3 pr-0 text-right whitespace-nowrap">
                                          <span className="inline-flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setMoveState({ open: true, itemId: ch.id, type: 'in' })
                                              }
                                              className="px-1.5 py-0.5 text-[11px] rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#15803D] cursor-pointer"
                                            >
                                              + Masuk
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setMoveState({ open: true, itemId: ch.id, type: 'out' })
                                              }
                                              className="px-1.5 py-0.5 text-[11px] rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#B91C1C] cursor-pointer"
                                            >
                                              - Keluar
                                            </button>
                                          </span>
                                        </td>
                                      </tr>
                                    )
                                  })}
                              </React.Fragment>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* VIEW 2: RIWAYAT MUTASI */}
              {view === 'movements' && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6E4DF]">
                    <select
                      value={movFilter}
                      onChange={(e) => setMovFilter(e.target.value)}
                      className="px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[12.5px] font-medium bg-white cursor-pointer"
                    >
                      <option value="all">Semua Jenis Mutasi</option>
                      <option value="in">Barang Masuk</option>
                      <option value="out">Barang Keluar</option>
                      <option value="reserve">Booking Pesanan</option>
                      <option value="transfer_showroom">Transfer ke Showroom</option>
                      <option value="repair_in">Masuk Servis / Repolish</option>
                      <option value="opname">Stock Opname</option>
                    </select>
                    <a
                      href={`/api/export/movements.csv?type=${encodeURIComponent(movFilter)}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E6E4DF] bg-white text-[12px] font-medium text-[#575652] hover:text-[#141413] hover:bg-[#F5F4F0] no-underline"
                    >
                      <Download size={13} />
                      Export CSV
                    </a>
                  </div>

                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E6E4DF] text-[11.5px] font-medium text-[#8A8882]">
                          <th className="py-2 pr-3 pl-0 font-medium">Tanggal</th>
                          <th className="py-2 px-3 font-medium">Kode</th>
                          <th className="py-2 px-3 font-medium">Jenis</th>
                          <th className="py-2 px-3 font-medium">Furniture</th>
                          <th className="py-2 px-3 font-medium">Pihak / Referensi</th>
                          <th className="py-2 px-3 font-medium">Oleh</th>
                          <th className="py-2 px-3 font-medium text-right">Qty</th>
                          <th className="py-2 pl-2 pr-0 font-medium text-right">DO</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMovements.map((m) => {
                          const meta = MOVEMENT_BADGE[m.type] || {
                            label: m.type,
                            color: 'text-[#141413]',
                          }
                          const sign =
                            m.type === 'in' || m.type === 'repair_done' || m.type === 'transfer_warehouse'
                              ? '+'
                              : m.type === 'out' || m.type === 'damaged'
                                ? '-'
                                : ''
                          return (
                            <tr key={m.id} className="border-b border-[#E6E4DF] hover:bg-[#F5F4F0]/70">
                              <td className="py-2.5 pr-3 pl-0 font-mono-num text-[12px] text-[#575652]">
                                {formatDate(m.created_at)}
                              </td>
                              <td className="py-2.5 px-3 font-mono-num text-[12px]">{m.code}</td>
                              <td className={`py-2.5 px-3 text-[12.5px] font-medium ${meta.color}`}>
                                {meta.label}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-medium">{m.item_name}</div>
                                <div className="font-mono-num text-[11.5px] text-[#8A8882]">
                                  {m.item_sku}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-[12.5px] text-[#575652]">
                                {[m.party, m.reference_no, m.reason].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-[12px] text-[#8A8882]">
                                {m.created_by || '—'}
                              </td>
                              <td className={`py-2.5 px-3 font-mono-num text-right font-semibold ${meta.color}`}>
                                {sign}
                                {m.qty}
                              </td>
                              <td className="py-2.5 pl-2 pr-0 text-right">
                                <button
                                  type="button"
                                  onClick={() => setPrintDOMov(m)}
                                  title="Cetak Surat Jalan / Bukti"
                                  className="p-1.5 rounded border border-[#E6E4DF] bg-white text-[#575652] hover:text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
                                >
                                  <Printer size={12.5} />
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* VIEW 3: SLOW-MOVING & RESTOCK */}
              {view === 'slow-moving' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-9">
                  <div>
                    <h2 className="text-[13px] font-semibold mb-2">
                      Perlu Restock (Perhitungkan Lead Time Supplier)
                    </h2>
                    <div className="border-t border-[#E6E4DF]">
                      {items
                        .filter(
                          (i) =>
                            !i.parent_id &&
                            Math.max(0, i.qty_on_hand - i.qty_allocated) <= i.qty_min
                        )
                        .map((i) => {
                          const avail = Math.max(0, i.qty_on_hand - i.qty_allocated)
                          return (
                            <div
                              key={i.id}
                              className="flex items-center justify-between py-2.5 border-b border-[#E6E4DF]"
                            >
                              <div>
                                <div className="font-medium text-[13px]">{i.name}</div>
                                <div className="font-mono-num text-[11.5px] text-[#8A8882]">
                                  {i.sku} · Min {i.qty_min} · Lead time {i.lead_time_days} hari
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono-num text-[12.5px] font-semibold text-[#B91C1C]">
                                  Sisa {avail}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMoveState({ open: true, itemId: i.id, type: 'in' })
                                  }
                                  className="px-2 py-1 text-[11.5px] rounded border border-[#CFCBC3] hover:bg-[#F5F4F0] cursor-pointer"
                                >
                                  + Restock
                                </button>
                              </div>
                            </div>
                          )
                        })}
                    </div>
                  </div>

                  <div>
                    <h2 className="text-[13px] font-semibold mb-2">
                      Stok Mengendap (&gt;45 Hari Tanpa Pengeluaran)
                    </h2>
                    <div className="border-t border-[#E6E4DF]">
                      {slowMovingItems.length === 0 ? (
                        <div className="py-6 text-[13px] text-[#8A8882]">
                          Tidak ada stok mengendap saat ini.
                        </div>
                      ) : (
                        slowMovingItems.map(({ item, days }) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between py-2.5 border-b border-[#E6E4DF]"
                          >
                            <div>
                              <div className="font-medium text-[13px]">{item.name}</div>
                              <div className="font-mono-num text-[11.5px] text-[#8A8882]">
                                {item.sku} · Rak {item.rack_code || '-'} · {item.qty_on_hand} unit di gudang
                              </div>
                            </div>
                            <span className="font-mono-num text-[12px] text-[#B45309] font-medium">
                              {days >= 999 ? 'Belum pernah keluar' : `${days} hari`}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
              {/* VIEW 4: MANAJEMEN STAF (OWNER ONLY) */}
              {view === 'users' && user.role === 'owner' && (
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#E6E4DF]">
                    <span className="text-[12.5px] text-[#575652]">
                      Kelola akun staf gudang dan owner yang dapat mengakses FurniStock.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUserErr('')
                        setUserDrawerOpen(true)
                      }}
                      className="px-3 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium hover:bg-[#2C2C2A] cursor-pointer"
                    >
                      + Tambah Staf
                    </button>
                  </div>

                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E6E4DF] text-[11.5px] font-medium text-[#8A8882]">
                          <th className="py-2 pr-3 pl-0 font-medium">Nama Staf</th>
                          <th className="py-2 px-3 font-medium">Username</th>
                          <th className="py-2 px-3 font-medium">Role</th>
                          <th className="py-2 pl-3 pr-0 font-medium text-right">Terdaftar</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staffList.map((st) => (
                          <tr key={st.id} className="border-b border-[#E6E4DF] hover:bg-[#F5F4F0]/70">
                            <td className="py-2.5 pr-3 pl-0 font-medium">{st.display_name}</td>
                            <td className="py-2.5 px-3 font-mono-num text-[12.5px] text-[#575652]">
                              {st.username}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`font-mono-num text-[11px] uppercase px-2 py-0.5 rounded border ${
                                  st.role === 'owner'
                                    ? 'bg-[#141413] text-white border-[#141413]'
                                    : 'bg-[#F7F6F3] text-[#575652] border-[#E6E4DF]'
                                }`}
                              >
                                {st.role}
                              </span>
                            </td>
                            <td className="py-2.5 pl-3 pr-0 font-mono-num text-[12px] text-[#8A8882] text-right">
                              <span className="inline-flex items-center gap-2">
                                <span>{formatDate(st.created_at)}</span>
                                {st.id !== user.id && (
                                  <button
                                    type="button"
                                    title="Hapus akun staf"
                                    onClick={async () => {
                                      try {
                                        await api.deleteUser(st.id)
                                        showToast(`Akun ${st.username} dihapus`)
                                        void loadUsers()
                                      } catch (err) {
                                        showToast(
                                          err instanceof Error ? err.message : 'Gagal menghapus staf'
                                        )
                                      }
                                    }}
                                    className="p-1 rounded border border-[#E6E4DF] text-[#8A8882] hover:text-[#B91C1C] hover:border-[#FECACA] cursor-pointer"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Drawers & Print Modal */}
      <MovementDrawer
        open={moveState.open}
        items={items}
        initialItemId={moveState.itemId}
        initialType={moveState.type}
        onClose={() => setMoveState((s) => ({ ...s, open: false }))}
        onSuccess={(msg) => {
          showToast(msg)
          void loadData()
        }}
      />

      <CreateItemDrawer
        open={createOpen}
        items={items}
        onClose={() => setCreateOpen(false)}
        onSuccess={(msg) => {
          showToast(msg)
          void loadData()
        }}
      />

      <OpnameDrawer
        open={!!opnameItem}
        item={opnameItem}
        onClose={() => setOpnameItem(null)}
        onSuccess={(msg) => {
          showToast(msg)
          void loadData()
        }}
      />

      <PrintLabelModal item={printItem} onClose={() => setPrintItem(null)} />

      <EditItemDrawer
        item={editItem}
        onClose={() => setEditItem(null)}
        onSuccess={(msg) => {
          showToast(msg)
          void loadData()
        }}
      />

      <ChangePasswordDrawer
        open={changePassOpen}
        onClose={() => setChangePassOpen(false)}
        onSuccess={showToast}
      />

      <PrintDOModal
        movement={printDOMov}
        item={items.find((i) => i.id === printDOMov?.item_id)}
        onClose={() => setPrintDOMov(null)}
      />

      <DrawerShell
        open={userDrawerOpen}
        title="Tambah Akun Staf"
        onClose={() => setUserDrawerOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setUserDrawerOpen(false)}
              className="px-3 py-1.5 rounded-md border border-[#CFCBC3] text-[12.5px] font-medium text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={userSaving}
              onClick={handleCreateUser}
              className="px-3.5 py-1.5 rounded-md bg-[#141413] text-white text-[12.5px] font-medium hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
            >
              {userSaving ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          {userErr && (
            <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
              {userErr}
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="st-name">
              Nama Tampilan
            </label>
            <input
              id="st-name"
              type="text"
              value={newUser.display_name}
              onChange={(e) => setNewUser({ ...newUser, display_name: e.target.value })}
              placeholder="Staf Gudang B"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="st-uname">
              Username
            </label>
            <input
              id="st-uname"
              type="text"
              value={newUser.username}
              onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
              placeholder="gudang_b"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="st-role">
              Role
            </label>
            <select
              id="st-role"
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px] bg-white"
            >
              <option value="staff">Staff Gudang</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="st-pass">
              Password (min. 6 karakter)
            </label>
            <input
              id="st-pass"
              type="password"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              placeholder="••••••"
              className="w-full px-2.5 py-1.5 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>
        </div>
      </DrawerShell>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15 }}
            className="fixed right-5 bottom-5 z-60 bg-[#141413] text-white px-3.5 py-2 rounded-md text-[12.5px] font-medium no-print"
            role="status"
            aria-live="polite"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
