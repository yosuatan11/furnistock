import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Printer,
  Search,
  Trash2,
} from 'lucide-react'
import { api, type Item, type Movement, type MovementType, type User } from './api'
import { FurnitureThumb } from './components/FurnitureThumb'
import { LoginView } from './components/LoginView'
import { ItemInspectorDrawer } from './components/ItemInspectorDrawer'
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
  transfer_showroom: { label: 'Ke Showroom', color: 'text-[#161513]' },
  transfer_warehouse: { label: 'Ke Gudang', color: 'text-[#161513]' },
  repair_in: { label: 'Masuk Servis', color: 'text-[#B45309]' },
  repair_done: { label: 'Selesai Servis', color: 'text-[#15803D]' },
  damaged: { label: 'Rusak', color: 'text-[#B91C1C]' },
  opname: { label: 'Opname', color: 'text-[#161513]' },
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
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  // Filters & table state
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [movFilter, setMovFilter] = useState('all')
  const [collapsedParents, setCollapsedParents] = useState<Record<number, boolean>>({})

  // Drawers & Modals
  const [inspectItem, setInspectItem] = useState<Item | null>(null)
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

  // Staff management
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

  const [toast, setToast] = useState<string | null>(null)
  const showToast = useCallback((msg: string) => setToast(msg), [])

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
    setUserMenuOpen(false)
    await api.logout().catch(() => {})
    setUser(null)
    setItems([])
    setMovements([])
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

  const copySKU = (e: React.MouseEvent, sku: string) => {
    e.stopPropagation()
    navigator.clipboard?.writeText(sku).catch(() => {})
    showToast(`SKU ${sku} disalin`)
  }

  const toggleParent = (e: React.MouseEvent, id: number) => {
    e.stopPropagation()
    setCollapsedParents((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const totalUnits = useMemo(
    () => items.filter((i) => !i.parent_id).reduce((acc, i) => acc + i.qty_on_hand, 0),
    [items]
  )

  const totalModels = useMemo(
    () => items.filter((i) => !i.parent_id).length,
    [items]
  )

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center text-[13px] text-[#7A7770]">
        Memuat...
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

  const pageHeading =
    view === 'inventory'
      ? 'Katalog & Stok Gudang'
      : view === 'movements'
        ? 'Riwayat Mutasi'
        : view === 'slow-moving'
          ? 'Restock & Stok Mengendap'
          : 'Manajemen Staf'

  return (
    <div className="min-h-screen bg-[#F5F1EB] text-[#1C1917]">
      {/* Deep Walnut Top Navigation Bar */}
      <header className="bg-[#1C1917] text-[#F5F1EB] sticky top-0 z-20 no-print">
        <div className="max-w-[1140px] mx-auto px-4 md:px-6 h-[56px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-7 overflow-x-auto">
            <span className="font-editorial text-[22px] tracking-tight text-[#FAF7F2] shrink-0">
              FurniStock
            </span>

            <nav className="flex items-center gap-1" aria-label="Navigasi">
              <button
                type="button"
                onClick={() => setView('inventory')}
                className={`px-3 py-4 text-[13px] border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  view === 'inventory'
                    ? 'border-[#D9774A] text-white font-medium'
                    : 'border-transparent text-[#A8A29E] hover:text-[#F5F1EB]'
                }`}
              >
                Inventori
              </button>
              <button
                type="button"
                onClick={() => setView('movements')}
                className={`px-3 py-4 text-[13px] border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  view === 'movements'
                    ? 'border-[#D9774A] text-white font-medium'
                    : 'border-transparent text-[#A8A29E] hover:text-[#F5F1EB]'
                }`}
              >
                Mutasi
              </button>
              <button
                type="button"
                onClick={() => setView('slow-moving')}
                className={`px-3 py-4 text-[13px] border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  view === 'slow-moving'
                    ? 'border-[#D9774A] text-white font-medium'
                    : 'border-transparent text-[#A8A29E] hover:text-[#F5F1EB]'
                }`}
              >
                Restock{lowCount > 0 ? ` (${lowCount})` : ''}
              </button>
              {user.role === 'owner' && (
                <button
                  type="button"
                  onClick={() => {
                    setView('users')
                    void loadUsers()
                  }}
                  className={`px-3 py-4 text-[13px] border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    view === 'users'
                      ? 'border-[#D9774A] text-white font-medium'
                      : 'border-transparent text-[#A8A29E] hover:text-[#F5F1EB]'
                  }`}
                >
                  Staf
                </button>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMoveState({ open: true, type: 'in' })}
              className="hidden sm:inline-flex px-2.5 py-1.5 rounded-md border border-[#44403C] bg-[#292524] text-[12.5px] font-medium text-[#F5F1EB] hover:bg-[#373230] cursor-pointer"
            >
              Catat Mutasi
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-3 py-1.5 rounded-md bg-[#B4532A] text-white text-[12.5px] font-medium hover:bg-[#9C4420] cursor-pointer"
            >
              + Barang
            </button>

            {/* User Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((o) => !o)}
                className="px-2.5 py-1.5 rounded-md text-[12.5px] text-[#D6D3D1] hover:bg-[#292524] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <span className="hidden md:inline">{user.display_name}</span>
                <span className="md:hidden font-mono-num uppercase">{user.username}</span>
                <ChevronDown size={13} />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-48 bg-white border border-[#E2DDD5] rounded-md shadow-md py-1 z-40 text-[12.5px] text-[#1C1917]">
                    <div className="px-3 py-1.5 border-b border-[#E6E4DF]">
                      <div className="font-medium text-[#1C1917]">{user.display_name}</div>
                      <div className="font-mono-num text-[11px] text-[#78716C] uppercase">
                        {user.role}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false)
                        setChangePassOpen(true)
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#F5F1EB] text-[#44403C] cursor-pointer"
                    >
                      Ganti Password
                    </button>
                    {user.role === 'owner' && (
                      <a
                        href="/api/backup"
                        onClick={() => setUserMenuOpen(false)}
                        className="block px-3 py-1.5 hover:bg-[#F5F1EB] text-[#44403C] no-underline"
                      >
                        Download Backup (.db)
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#FEF2F2] text-[#B91C1C] border-t border-[#E6E4DF] cursor-pointer"
                    >
                      Keluar
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Centered Sheet Workspace */}
      <main className="max-w-[1140px] mx-auto px-4 md:px-6 py-7 no-print">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h1 className="font-editorial text-[30px] leading-tight tracking-tight text-[#1C1917] m-0">
            {pageHeading}
          </h1>
          <div className="font-mono-num text-[12px] text-[#78716C]">
            {totalModels} model · {totalUnits} unit fisik{lowCount > 0 ? ` · ${lowCount} perlu restock` : ''}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-[13px] text-[#78716C]">Memuat data inventori...</div>
        ) : (
          <div className="bg-white border border-[#E2DDD5] rounded-lg overflow-hidden">
            {/* VIEW 1: INVENTORI */}
            {view === 'inventory' && (
              <div>
                <div className="px-4 py-3 border-b border-[#E6E4DF] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-56">
                      <Search
                        size={14}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8A8882] pointer-events-none"
                      />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari SKU, nama, rak..."
                        className="w-full pl-8 pr-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[12.5px]"
                      />
                    </div>

                    <select
                      value={catFilter}
                      onChange={(e) => setCatFilter(e.target.value)}
                      aria-label="Filter kategori"
                      className="px-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[12.5px] bg-white cursor-pointer"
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
                      className="px-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[12.5px] bg-white cursor-pointer"
                    >
                      <option value="all">Semua Status</option>
                      <option value="low">Menipis &amp; Kritis ({lowCount})</option>
                      <option value="ok">Aman</option>
                      <option value="showroom">Di Showroom</option>
                      <option value="repair">Perlu Servis</option>
                    </select>
                  </div>

                  <a
                    href="/api/export/items.csv"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E6E4DF] text-[12px] font-medium text-[#575652] hover:text-[#161513] hover:bg-[#F5F4F0] no-underline"
                  >
                    <Download size={13} />
                    CSV
                  </a>
                </div>

                <div className="w-full overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E6E4DF] bg-[#FAF9F6] text-[11.5px] font-medium text-[#7A7770]">
                        <th className="py-2.5 px-4 font-medium">Furniture</th>
                        <th className="py-2.5 px-3 font-medium">Rak</th>
                        <th className="py-2.5 px-3 font-medium text-right">Fisik</th>
                        <th className="py-2.5 px-3 font-medium text-right">Siap Jual</th>
                        <th className="py-2.5 px-3 font-medium">Kondisi</th>
                        <th className="py-2.5 px-4 font-medium text-right" />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredParents.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-[13px] text-[#7A7770]">
                            Tidak ada furniture yang cocok.
                          </td>
                        </tr>
                      ) : (
                        filteredParents.map((it) => {
                          const children = childrenMap.get(it.id) || []
                          const isCollapsed = !!collapsedParents[it.id]
                          const avail = Math.max(0, it.qty_on_hand - it.qty_allocated)
                          const isCrit = avail <= Math.floor(it.qty_min / 2)
                          const isLow = avail <= it.qty_min

                          return (
                            <React.Fragment key={it.id}>
                              <tr
                                onClick={() => setInspectItem(it)}
                                className="group border-b border-[#E6E4DF] last:border-b-0 hover:bg-[#FAF9F6] text-[13px] cursor-pointer"
                              >
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-3">
                                    <FurnitureThumb category={it.category} />
                                    <div>
                                      <div className="flex items-center gap-1.5">
                                        {children.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={(e) => toggleParent(e, it.id)}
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
                                        <span className="font-medium text-[#161513]">{it.name}</span>
                                        {it.colli_count > 1 && (
                                          <span className="font-mono-num text-[11px] text-[#7A7770]">
                                            ({it.colli_count} koli)
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2 text-[11.5px] text-[#7A7770] mt-0.5">
                                        <span className="font-mono-num">{it.sku}</span>
                                        <button
                                          type="button"
                                          onClick={(e) => copySKU(e, it.sku)}
                                          title="Salin SKU"
                                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#ECEAE4] text-[#7A7770] hover:text-[#161513] cursor-pointer"
                                        >
                                          <Copy size={11} />
                                        </button>
                                        {it.dimensions && <span>· {it.dimensions}</span>}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className="py-3 px-3 font-mono-num text-[12px] text-[#575652] whitespace-nowrap">
                                  {it.rack_code || '-'}
                                </td>

                                <td className="py-3 px-3 font-mono-num text-right">
                                  {it.qty_on_hand}
                                </td>

                                <td className="py-3 px-3 font-mono-num text-right">
                                  <div className="inline-flex flex-col items-end">
                                    <span
                                      className={`font-semibold ${
                                        isCrit
                                          ? 'text-[#B91C1C]'
                                          : isLow
                                            ? 'text-[#B45309]'
                                            : 'text-[#1C1917]'
                                      }`}
                                    >
                                      {avail}
                                    </span>
                                    <span className="w-12 h-1 rounded-full bg-[#EAE5DD] overflow-hidden mt-1">
                                      <span
                                        className={`block h-full rounded-full ${
                                          isCrit
                                            ? 'bg-[#B91C1C]'
                                            : isLow
                                              ? 'bg-[#D97706]'
                                              : 'bg-[#2F6F4E]'
                                        }`}
                                        style={{
                                          width: `${Math.min(100, Math.round((avail / Math.max(1, it.qty_min * 2)) * 100))}%`,
                                        }}
                                      />
                                    </span>
                                    {it.qty_allocated > 0 && (
                                      <span className="text-[10.5px] text-[#78716C] mt-0.5">
                                        {it.qty_allocated} dipesan
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td className="py-3 px-3 whitespace-nowrap text-[12px]">
                                  {isCrit ? (
                                    <span className="text-[#B91C1C] font-medium">Kritis</span>
                                  ) : isLow ? (
                                    <span className="text-[#B45309]">Menipis</span>
                                  ) : (
                                    <span className="text-[#66635C]">Aman</span>
                                  )}
                                  {(it.qty_showroom > 0 || it.qty_repair > 0) && (
                                    <span className="block text-[11px] text-[#7A7770]">
                                      {[
                                        it.qty_showroom > 0 ? `${it.qty_showroom} showroom` : '',
                                        it.qty_repair > 0 ? `${it.qty_repair} servis` : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </span>
                                  )}
                                </td>

                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setMoveState({ open: true, itemId: it.id, type: 'in' })
                                    }}
                                    className="px-2.5 py-1 rounded border border-[#E6E4DF] text-[12px] text-[#44423D] hover:bg-[#F5F4F0] cursor-pointer"
                                  >
                                    Mutasi
                                  </button>
                                </td>
                              </tr>

                              {/* Child Variants */}
                              {!isCollapsed &&
                                children.map((ch) => {
                                  const chAvail = Math.max(0, ch.qty_on_hand - ch.qty_allocated)
                                  return (
                                    <tr
                                      key={ch.id}
                                      onClick={() => setInspectItem(ch)}
                                      className="border-b border-[#E6E4DF] bg-[#FAF9F6]/70 hover:bg-[#F5F4F0] text-[12.5px] cursor-pointer"
                                    >
                                      <td className="py-2 px-4">
                                        <div className="pl-12 flex items-center gap-2 text-[#575652]">
                                          <span className="font-mono-num text-[#8A8882]">└</span>
                                          <span>{ch.name}</span>
                                          <span className="font-mono-num text-[11px] text-[#8A8882]">
                                            {ch.sku}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="py-2 px-3 font-mono-num text-[11.5px] text-[#8A8882]">
                                        {ch.rack_code || '-'}
                                      </td>
                                      <td className="py-2 px-3 font-mono-num text-right">
                                        {ch.qty_on_hand}
                                      </td>
                                      <td className="py-2 px-3 font-mono-num text-right font-medium">
                                        {chAvail}
                                      </td>
                                      <td className="py-2 px-3 text-[11.5px] text-[#7A7770]">
                                        {ch.qty_repair > 0 ? `${ch.qty_repair} servis` : '—'}
                                      </td>
                                      <td className="py-2 px-4 text-right">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            setMoveState({ open: true, itemId: ch.id, type: 'in' })
                                          }}
                                          className="px-2 py-0.5 rounded border border-[#E6E4DF] bg-white text-[11.5px] text-[#44423D] hover:bg-[#F5F4F0] cursor-pointer"
                                        >
                                          Mutasi
                                        </button>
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
                <div className="px-4 py-3 border-b border-[#E6E4DF] flex flex-wrap items-center justify-between gap-3">
                  <select
                    value={movFilter}
                    onChange={(e) => setMovFilter(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[12.5px] bg-white cursor-pointer"
                  >
                    <option value="all">Semua Mutasi</option>
                    <option value="in">Barang Masuk</option>
                    <option value="out">Barang Keluar</option>
                    <option value="reserve">Booking Pesanan</option>
                    <option value="transfer_showroom">Transfer ke Showroom</option>
                    <option value="repair_in">Masuk Servis</option>
                    <option value="opname">Stock Opname</option>
                  </select>
                  <a
                    href={`/api/export/movements.csv?type=${encodeURIComponent(movFilter)}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E6E4DF] text-[12px] font-medium text-[#575652] hover:text-[#161513] hover:bg-[#F5F4F0] no-underline"
                  >
                    <Download size={13} />
                    CSV
                  </a>
                </div>

                <div className="w-full overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[#E6E4DF] bg-[#FAF9F6] text-[11.5px] font-medium text-[#7A7770]">
                        <th className="py-2.5 px-4 font-medium">Tanggal</th>
                        <th className="py-2.5 px-3 font-medium">Jenis</th>
                        <th className="py-2.5 px-3 font-medium">Furniture</th>
                        <th className="py-2.5 px-3 font-medium">Keterangan</th>
                        <th className="py-2.5 px-3 font-medium">Oleh</th>
                        <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                        <th className="py-2.5 px-4 font-medium text-right" />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMovements.map((m) => {
                        const meta = MOVEMENT_BADGE[m.type] || {
                          label: m.type,
                          color: 'text-[#161513]',
                        }
                        const sign =
                          m.type === 'in' || m.type === 'repair_done' || m.type === 'transfer_warehouse'
                            ? '+'
                            : m.type === 'out' || m.type === 'damaged'
                              ? '-'
                              : ''
                        return (
                          <tr key={m.id} className="border-b border-[#E6E4DF] last:border-b-0 hover:bg-[#FAF9F6]">
                            <td className="py-2.5 px-4 font-mono-num text-[12px] text-[#575652]">
                              {formatDate(m.created_at)}
                            </td>
                            <td className={`py-2.5 px-3 text-[12.5px] font-medium ${meta.color}`}>
                              {meta.label}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium">{m.item_name}</div>
                              <div className="font-mono-num text-[11px] text-[#7A7770]">
                                {m.item_sku} · {m.code}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-[12.5px] text-[#575652]">
                              {[m.party, m.reference_no].filter(Boolean).join(' · ') || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-[12px] text-[#7A7770]">
                              {m.created_by || '—'}
                            </td>
                            <td className={`py-2.5 px-3 font-mono-num text-right font-semibold ${meta.color}`}>
                              {sign}
                              {m.qty}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setPrintDOMov(m)}
                                title="Cetak Surat Jalan"
                                className="p-1.5 rounded border border-[#E6E4DF] text-[#575652] hover:text-[#161513] hover:bg-[#F5F4F0] cursor-pointer"
                              >
                                <Printer size={13} />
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

            {/* VIEW 3: RESTOCK & SLOW-MOVING */}
            {view === 'slow-moving' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#E6E4DF]">
                <div className="p-5">
                  <h2 className="text-[13.5px] font-semibold mb-3">
                    Perlu Restock (Memperhitungkan Lead Time)
                  </h2>
                  <div className="divide-y divide-[#E6E4DF] border-t border-[#E6E4DF]">
                    {items
                      .filter(
                        (i) =>
                          !i.parent_id &&
                          Math.max(0, i.qty_on_hand - i.qty_allocated) <= i.qty_min
                      )
                      .map((i) => {
                        const avail = Math.max(0, i.qty_on_hand - i.qty_allocated)
                        return (
                          <div key={i.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <div className="font-medium text-[13px]">{i.name}</div>
                              <div className="font-mono-num text-[11.5px] text-[#7A7770]">
                                {i.sku} · Min {i.qty_min} · Lead {i.lead_time_days} hari
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-mono-num text-[12.5px] font-semibold text-[#B91C1C]">
                                Sisa {avail}
                              </span>
                              <button
                                type="button"
                                onClick={() => setMoveState({ open: true, itemId: i.id, type: 'in' })}
                                className="px-2.5 py-1 text-[12px] rounded border border-[#D8D5CD] hover:bg-[#F5F4F0] cursor-pointer"
                              >
                                + Restock
                              </button>
                            </div>
                          </div>
                        )
                      })}
                  </div>
                </div>

                <div className="p-5">
                  <h2 className="text-[13.5px] font-semibold mb-3">
                    Stok Mengendap (&gt;45 Hari Tanpa Pengeluaran)
                  </h2>
                  <div className="divide-y divide-[#E6E4DF] border-t border-[#E6E4DF]">
                    {slowMovingItems.length === 0 ? (
                      <div className="py-6 text-[13px] text-[#7A7770]">
                        Tidak ada stok mengendap saat ini.
                      </div>
                    ) : (
                      slowMovingItems.map(({ item, days }) => (
                        <div key={item.id} className="flex items-center justify-between py-2.5">
                          <div>
                            <div className="font-medium text-[13px]">{item.name}</div>
                            <div className="font-mono-num text-[11.5px] text-[#7A7770]">
                              {item.sku} · Rak {item.rack_code || '-'} · {item.qty_on_hand} unit
                            </div>
                          </div>
                          <span className="font-mono-num text-[12px] text-[#B45309] font-medium">
                            {days >= 999 ? 'Belum keluar' : `${days} hari`}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* VIEW 4: MANAJEMEN STAF (OWNER) */}
            {view === 'users' && user.role === 'owner' && (
              <div>
                <div className="px-4 py-3 border-b border-[#E6E4DF] flex items-center justify-between">
                  <span className="text-[12.5px] text-[#575652]">
                    Akun staf yang dapat mengakses FurniStock.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setUserErr('')
                      setUserDrawerOpen(true)
                    }}
                    className="px-3 py-1.5 rounded-md bg-[#161513] text-white text-[12.5px] font-medium hover:bg-[#2E2C28] cursor-pointer"
                  >
                    + Tambah Staf
                  </button>
                </div>

                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E6E4DF] bg-[#FAF9F6] text-[11.5px] font-medium text-[#7A7770]">
                      <th className="py-2.5 px-4 font-medium">Nama Staf</th>
                      <th className="py-2.5 px-3 font-medium">Username</th>
                      <th className="py-2.5 px-3 font-medium">Role</th>
                      <th className="py-2.5 px-4 font-medium text-right">Terdaftar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staffList.map((st) => (
                      <tr key={st.id} className="border-b border-[#E6E4DF] last:border-b-0">
                        <td className="py-2.5 px-4 font-medium">{st.display_name}</td>
                        <td className="py-2.5 px-3 font-mono-num text-[12.5px] text-[#575652]">
                          {st.username}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[11.5px] uppercase text-[#575652]">
                          {st.role}
                        </td>
                        <td className="py-2.5 px-4 font-mono-num text-[12px] text-[#7A7770] text-right">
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
                                className="p-1 rounded border border-[#E6E4DF] text-[#7A7770] hover:text-[#B91C1C] cursor-pointer"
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
            )}
          </div>
        )}
      </main>

      {/* Inspector + Action Drawers */}
      <ItemInspectorDrawer
        item={inspectItem}
        onClose={() => setInspectItem(null)}
        onMove={(it, type) => setMoveState({ open: true, itemId: it.id, type })}
        onEdit={(it) => setEditItem(it)}
        onOpname={(it) => setOpnameItem(it)}
        onPrintLabel={(it) => setPrintItem(it)}
      />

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

      <PrintLabelModal item={printItem} onClose={() => setPrintItem(null)} />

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
              className="px-3 py-1.5 rounded-md border border-[#D8D5CD] text-[12.5px] font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={userSaving}
              onClick={handleCreateUser}
              className="px-3.5 py-1.5 rounded-md bg-[#161513] text-white text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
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
              Nama Tampilan <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="st-name"
              type="text"
              value={newUser.display_name}
              onChange={(e) => setNewUser({ ...newUser, display_name: e.target.value })}
              placeholder="Staf Gudang B"
              className="w-full px-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="st-uname">
              Username <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="st-uname"
              type="text"
              value={newUser.username}
              onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
              placeholder="gudang_b"
              className="w-full px-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[13px] font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="st-role">
              Role <span className="text-[#B91C1C]">*</span>
            </label>
            <select
              id="st-role"
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[13px] bg-white"
            >
              <option value="staff">Staff Gudang</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="st-pass">
              Password (min. 6 karakter) <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="st-pass"
              type="password"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              placeholder="••••••"
              className="w-full px-2.5 py-1.5 border border-[#D8D5CD] rounded-md text-[13px]"
            />
          </div>
        </div>
      </DrawerShell>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15 }}
            className="fixed right-5 bottom-5 z-60 bg-[#161513] text-white px-3.5 py-2 rounded-md text-[12.5px] font-medium no-print"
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
