export type Lang = 'id' | 'en'

const LANG_KEY = 'furnistock_lang'

export function getInitialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(LANG_KEY)
    if (saved === 'en' || saved === 'id') return saved
  } catch {
    // ignore storage errors
  }
  return 'id'
}

export function saveLang(lang: Lang) {
  try {
    window.localStorage.setItem(LANG_KEY, lang)
  } catch {
    // ignore storage errors
  }
}

export const dict = {
  id: {
    // Nav & Page Titles
    nav_dashboard: 'Dashboard',
    nav_items: 'Barang',
    nav_sales: 'Penjualan',
    nav_purchases: 'Pembelian',
    nav_opname: 'Stok opname',
    nav_more: 'Lainnya',
    nav_finance: 'Piutang',
    nav_reports: 'Laporan',
    nav_users: 'Staf',
    nav_group_store: 'Toko',
    nav_group_money: 'Keuangan',
    nav_group_admin: 'Pengaturan',
    title_dashboard: 'Dashboard',
    title_items: 'Barang',
    title_sales: 'Penjualan harian',
    title_finance: 'Piutang',
    title_reports: 'Laporan',
    title_users: 'Staf',
    change_password: 'Ganti password',
    logout: 'Keluar',
    old_password: 'Password lama',
    new_password: 'Password baru',
    cancel: 'Batal',
    save: 'Simpan',
    close: 'Tutup',

    // Login
    login_subtitle: 'Sesi aktif 30 hari di HP & Laptop.',
    login_username: 'Username',
    login_password: 'Password',
    login_submit: 'Masuk',
    login_checking: 'Memeriksa...',

    // Dashboard
    dash_subtitle: 'Pantau omzet, stok menipis, dan piutang aktif hari ini',
    dash_new_sale: '+ Buat Penjualan Baru',
    dash_today_sales: 'Omzet hari ini',
    dash_month_sales: 'Omzet bulan ini',
    dash_net_profit: 'Laba bersih',
    dash_total_items: 'Total barang',
    dash_receivables: 'Piutang belum lunas',
    dash_active_invoices: 'nota aktif',
    dash_low_stock: 'Stok menipis (≤ 2)',
    dash_restock_soon: 'Perlu restock segera',
    dash_low_stock_title: 'Peringatan stok menipis',
    dash_manage_items: 'Kelola barang',
    dash_all_stock_safe: 'Semua stok varian aman (> 2).',
    dash_receivables_title: 'Piutang aktif terbaru',
    dash_view_receivables: 'Lihat piutang',
    dash_no_receivables: 'Tidak ada piutang belum lunas.',
    dash_top_cat: 'Kategori terlaris',
    dash_detail_report: 'Detail laporan',

    // Items
    items_subtitle: 'Kelola barang, varian, harga modal, harga jual, dan stok.',
    items_export: 'Ekspor Excel',
    items_manage_cat: 'Kelola kategori',
    items_add: 'Tambah barang',
    items_search_ph: 'Cari kode, nama, merek...',
    items_all_cat: 'Semua kategori',
    items_reset: 'Reset daftar',
    items_models: 'model barang',

    // Sales
    sales_subtitle: 'Cari & tap barang, atur harga jual fleksibel, lalu pilih cara bayar.',
    sales_hide_cost: 'Sembunyikan modal',
    sales_show_cost: 'Tampilkan modal',
    sales_save_btn: 'Simpan nota penjualan',

    // Finance
    finance_title: 'Piutang & pengeluaran',
    finance_subtitle: 'Catat pelunasan kredit/DP pelanggan dan kelola biaya operasional harian.',
    finance_total_rec: 'Total piutang belum lunas',
    finance_save_exp: 'Simpan pengeluaran',

    // Reports
    reports_subtitle: 'Ringkasan omzet harian, pelunasan piutang, laba bersih bulanan & backup database.',
    reports_export: 'Ekspor Excel',
    reports_backup: 'Backup data',
    reports_restricted_title: 'Akses terbatas',
    reports_restricted_desc: 'Laporan laba rugi, HPP, dan ekspor Excel khusus untuk akun Owner.',
    reports_daily: 'Hari ini',
    reports_monthly: 'Bulan ini',
    reports_net_profit: 'Laba bersih',
  },
  en: {
    // Nav & Page Titles
    nav_dashboard: 'Dashboard',
    nav_items: 'Items',
    nav_sales: 'Sales',
    nav_purchases: 'Purchases',
    nav_opname: 'Stock count',
    nav_more: 'More',
    nav_finance: 'Finance',
    nav_reports: 'Reports',
    nav_users: 'Staff',
    nav_group_store: 'Store',
    nav_group_money: 'Money',
    nav_group_admin: 'Admin',
    title_dashboard: 'Dashboard',
    title_items: 'Items',
    title_sales: 'Daily sales (POS)',
    title_finance: 'Finance',
    title_reports: 'Reports',
    title_users: 'Staff management',
    change_password: 'Change password',
    logout: 'Sign out',
    old_password: 'Current password',
    new_password: 'New password',
    cancel: 'Cancel',
    save: 'Save',
    close: 'Close',

    // Login
    login_subtitle: '30-day active session on mobile & desktop.',
    login_username: 'Username',
    login_password: 'Password',
    login_submit: 'Sign in',
    login_checking: 'Checking...',

    // Dashboard
    dash_subtitle: 'Track daily revenue, low stock alerts, and active receivables',
    dash_new_sale: '+ New sale',
    dash_today_sales: "Today's Revenue",
    dash_month_sales: 'Monthly revenue',
    dash_net_profit: 'Net profit',
    dash_total_items: 'Total items',
    dash_receivables: 'Unpaid receivables',
    dash_active_invoices: 'active invoices',
    dash_low_stock: 'Low stock (≤ 2)',
    dash_restock_soon: 'Restock soon',
    dash_low_stock_title: 'Low stock alerts',
    dash_manage_items: 'Manage items',
    dash_all_stock_safe: 'All variant stock levels are safe (> 2).',
    dash_receivables_title: 'Recent active receivables',
    dash_view_receivables: 'View receivables',
    dash_no_receivables: 'No unpaid receivables.',
    dash_top_cat: 'Top categories',
    dash_detail_report: 'View reports',

    // Items
    items_subtitle: 'Manage products, variants, average cost, default price, and stock.',
    items_export: 'Export Excel',
    items_manage_cat: 'Manage categories',
    items_add: 'Add item',
    items_search_ph: 'Search code, name, brand...',
    items_all_cat: 'All categories',
    items_reset: 'Reset daftar',
    items_models: 'product models',

    // Sales
    sales_subtitle: 'Search & tap items, set flexible sell price, and choose payment method.',
    sales_hide_cost: 'Hide cost',
    sales_show_cost: 'Show cost',
    sales_save_btn: 'Save sales invoice',

    // Finance
    finance_title: 'Receivables & expenses',
    finance_subtitle: 'Record customer credit settlements and daily operating expenses.',
    finance_total_rec: 'Total unpaid receivables',
    finance_save_exp: 'Save expense',

    // Reports
    reports_subtitle: 'Daily sales summary, receivable settlements, monthly net profit & DB backup.',
    reports_export: 'Export report (.xlsx)',
    reports_backup: 'Backup data',
    reports_restricted_title: 'Restricted access',
    reports_restricted_desc: 'Profit & loss reports, COGS, and Excel exports are owner-only.',
    reports_daily: 'Daily report',
    reports_monthly: 'Monthly report',
    reports_net_profit: 'Monthly net profit',
  },
} as const

export type DictKey = keyof typeof dict.id
