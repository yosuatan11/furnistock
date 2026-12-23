export interface User {
  id: number
  username: string
  display_name: string
  role: 'owner' | 'staff'
  created_at: string
}

export interface Category {
  id: number
  name: string
  product_count: number
  created_at: string
}

export interface ProductVariant {
  id: number
  product_id: number
  product_name?: string
  category?: string
  brand?: string
  unit?: string
  code: string
  variant_name: string
  /** One value per product option, in option order; empty/null for free-text variants. */
  option_values?: string[] | null
  cost_price: number
  default_sell_price: number
  initial_stock: number
  stock_in: number
  stock_out: number
  current_stock: number
  created_at: string
}

export interface Product {
  id: number
  name: string
  category: string
  brand: string
  unit: string
  created_at: string
  /** Variation dimensions (e.g. Ukuran, Tipe). Empty for free-text variants. */
  options?: ProductOption[] | null
  variants: ProductVariant[]
}

export interface ProductOption {
  name: string
  values: string[]
}

export interface NewVariantRow {
  code: string
  variant_name?: string
  option_values?: string[]
  cost_price: number
  default_sell_price: number
  initial_stock: number
}

export interface OptionEdit {
  name: string
  values: string[]
  /** Index of the existing option this continues; null for a new option. */
  from: number | null
  renames?: Record<string, string>
}

export interface SetOptionsPayload {
  options: OptionEdit[]
  /** variant id → one value per option */
  assign?: Record<number, string[]>
}

export interface CreateProductPayload {
  name: string
  category: string
  brand: string
  unit: string
  code: string
  variant_name: string
  cost_price: number
  default_sell_price: number
  initial_stock: number
  options?: ProductOption[]
  variants?: NewVariantRow[]
}

export interface CreateVariantPayload {
  product_id: number
  code: string
  variant_name: string
  cost_price: number
  default_sell_price: number
  initial_stock: number
}

export interface UpdateVariantPayload {
  product_name: string
  category: string
  brand: string
  unit: string
  variant_name: string
  option_values?: string[]
  cost_price: number
  default_sell_price: number
}

export interface PurchaseItem {
  id: number
  variant_id: number
  variant_code: string
  item_name: string
  qty: number
  unit_cost: number
}

export interface Purchase {
  id: number
  purchase_no: string
  purchase_date: string
  supplier: string
  supplier_ref: string
  total_amount: number
  notes: string
  created_by: string
  created_at: string
  voided_at: string
  void_reason: string
  voided_by: string
  items: PurchaseItem[]
}

export interface CreatePurchasePayload {
  purchase_date: string
  supplier: string
  supplier_ref: string
  notes: string
  items: { variant_id: number; qty: number; unit_cost: number }[]
}

export interface StockOpnameItem {
  variant_id: number
  variant_code: string
  item_name: string
  system_qty: number
  counted_qty: number
  unit_cost: number
}

export interface StockOpname {
  id: number
  opname_no: string
  opname_date: string
  notes: string
  created_by: string
  created_at: string
  items: StockOpnameItem[]
}

export interface OpnameDraft {
  id: number
  opname_date: string
  notes: string
  /** variant id → counted quantity; keys arrive as strings from JSON */
  counts: Record<string, number>
  created_by: string
  created_at: string
  updated_by: string
  updated_at: string
}

export interface RecordStockPayload {
  variant_id: number
  type: 'in' | 'out'
  qty: number
  unit_cost: number
  update_cost_price: boolean
  reference: string
  notes: string
}

export interface SaleItem {
  id: number
  sale_id: number
  variant_id: number
  variant_code: string
  product_name: string
  variant_name: string
  unit: string
  qty: number
  sell_price: number
  cost_price: number
  subtotal_sell: number
  subtotal_cost: number
  gross_profit: number
}

export interface SalePayment {
  id: number
  sale_id: number
  payment_date: string
  method: 'cash' | 'transfer' | 'qris'
  payment_type: string
  amount: number
  notes: string
  created_by: string
  created_at: string
}

export interface Sale {
  id: number
  invoice_no: string
  sale_date: string
  customer_name: string
  customer_phone: string
  due_date: string
  total_amount: number
  total_cost: number
  gross_profit: number
  paid_amount: number
  remaining: number
  status: 'paid' | 'partial' | 'credit' | 'void'
  notes: string
  created_by: string
  created_at: string
  items: SaleItem[]
  payments: SalePayment[]
}

export interface CreateSalePayload {
  sale_date: string
  customer_name: string
  customer_phone: string
  due_date: string
  notes: string
  items: Array<{ variant_id: number; qty: number; sell_price: number }>
  payments: Array<{ method: string; payment_type: string; amount: number; notes: string }>
}

export interface Expense {
  id: number
  expense_date: string
  category: string
  description: string
  amount: number
  payment_method: 'cash' | 'transfer'
  created_by: string
  created_at: string
}

export interface CreateExpensePayload {
  expense_date: string
  category: string
  description: string
  amount: number
  payment_method: string
}

export const fmtNum = (n: number | string | null | undefined) => {
  if (n === null || n === undefined || n === '') return ''
  const num = typeof n === 'number' ? n : Number(String(n).replace(/[^0-9-]/g, ''))
  return Number.isNaN(num) ? String(n) : Math.round(num).toLocaleString('id-ID')
}

export const parseNum = (raw: string) => {
  const digits = String(raw || '').replace(/\D/g, '')
  return digits === '' ? 0 : Number(digits)
}

export const rp = (n: number) => 'Rp ' + fmtNum(Math.round(n || 0))

export const todayWIB = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })

export const waUrl = (phone: string, text: string) => {
  let digits = String(phone || '').replace(/\D/g, '')
  if (digits.startsWith('0')) digits = '62' + digits.slice(1)
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

// Selisih hari tanggal (YYYY-MM-DD) terhadap hari ini WIB; positif = lewat.
export const daysPast = (dateStr: string) => {
  if (!dateStr) return 0
  const a = Date.parse(dateStr + 'T00:00:00Z')
  const b = Date.parse(todayWIB() + 'T00:00:00Z')
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.round((b - a) / 86400000)
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `HTTP ${res.status}`)
  }
  return data as T
}

export const api = {
  me: () => request<User>('/api/auth/me'),
  login: (username: string, password: string, remember = false) =>
    request<User>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, remember }),
    }),
  logout: () => request<{ status: string }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (old_password: string, new_password: string) =>
    request<{ status: string }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ old_password, new_password }),
    }),
  listUsers: () => request<User[]>('/api/users'),
  createUser: (payload: { username: string; display_name: string; role: string; password: string }) =>
    request<User>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  deleteUser: (id: number) => request<{ status: string }>(`/api/users/${id}`, { method: 'DELETE' }),

  listCategories: () => request<Category[]>('/api/categories'),
  createCategory: (name: string) => request<Category>('/api/categories', { method: 'POST', body: JSON.stringify({ name }) }),
  updateCategory: (id: number, name: string) => request<Category>(`/api/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  deleteCategory: (id: number) => request<{ status: string }>(`/api/categories/${id}`, { method: 'DELETE' }),
  listProducts: () => request<Product[]>('/api/products'),
  createProduct: (payload: CreateProductPayload) => request<Product>('/api/products', { method: 'POST', body: JSON.stringify(payload) }),
  createVariant: (payload: CreateVariantPayload) => request<ProductVariant>('/api/variants', { method: 'POST', body: JSON.stringify(payload) }),
  createVariants: (productId: number, variants: NewVariantRow[]) =>
    request<ProductVariant[]>(`/api/products/${productId}/variants`, { method: 'POST', body: JSON.stringify({ variants }) }),
  setProductOptions: (productId: number, payload: SetOptionsPayload) =>
    request<{ status: string }>(`/api/products/${productId}/options`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateVariant: (id: number, payload: UpdateVariantPayload) => request<ProductVariant>(`/api/variants/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteVariant: (id: number) => request<{ status: string }>(`/api/variants/${id}`, { method: 'DELETE' }),
  listPurchases: (month = '') => request<Purchase[]>(`/api/purchases${month ? `?month=${month}` : ''}`),
  createPurchase: (payload: CreatePurchasePayload) => request<Purchase>('/api/purchases', { method: 'POST', body: JSON.stringify(payload) }),
  voidPurchase: (id: number, reason: string) => request<Purchase>(`/api/purchases/${id}/void`, { method: 'POST', body: JSON.stringify({ reason }) }),
  listStockOpnames: () => request<StockOpname[]>('/api/stock-opnames'),
  listOpnameDrafts: () => request<OpnameDraft[]>('/api/stock-opname-drafts'),
  createOpnameDraft: (opname_date: string) => request<OpnameDraft>('/api/stock-opname-drafts', { method: 'POST', body: JSON.stringify({ opname_date }) }),
  updateOpnameDraft: (id: number, payload: { opname_date: string; notes: string; counts: Record<number, number> }) =>
    request<OpnameDraft>(`/api/stock-opname-drafts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteOpnameDraft: (id: number) => request<{ ok: boolean }>(`/api/stock-opname-drafts/${id}`, { method: 'DELETE' }),
  applyOpnameDraft: (id: number) => request<StockOpname>(`/api/stock-opname-drafts/${id}/apply`, { method: 'POST' }),
  createStockOpname: (payload: { opname_date: string; notes: string; items: { variant_id: number; counted_qty: number }[] }) =>
    request<StockOpname>('/api/stock-opnames', { method: 'POST', body: JSON.stringify(payload) }),
  listArchivedVariants: () => request<ProductVariant[]>('/api/variants/archived'),
  restoreVariant: (id: number) => request<ProductVariant>(`/api/variants/${id}/restore`, { method: 'POST' }),
  recordStock: (payload: RecordStockPayload) =>
    request<{ variant: ProductVariant }>('/api/stock-movements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSales: (date = '', receivable = false) => {
    const q = new URLSearchParams()
    if (date) q.set('date', date)
    if (receivable) q.set('receivable', '1')
    return request<Sale[]>(`/api/sales?${q.toString()}`)
  },
  createSale: (payload: CreateSalePayload) => request<Sale>('/api/sales', { method: 'POST', body: JSON.stringify(payload) }),
  addSalePayment: (saleId: number, payload: { payment_date: string; method: string; amount: number; notes: string }) =>
    request<Sale>(`/api/sales/${saleId}/payments`, { method: 'POST', body: JSON.stringify(payload) }),
  voidSale: (saleId: number, reason: string) => request<Sale>(`/api/sales/${saleId}/void`, { method: 'POST', body: JSON.stringify({ reason }) }),

  listExpenses: (month = '') => request<Expense[]>(`/api/expenses${month ? `?month=${encodeURIComponent(month)}` : ''}`),
  createExpense: (payload: CreateExpensePayload) => request<Expense>('/api/expenses', { method: 'POST', body: JSON.stringify(payload) }),
  deleteExpense: (id: number) => request<{ status: string }>(`/api/expenses/${id}`, { method: 'DELETE' }),
  listExpenseCategories: () => request<ExpenseCategory[]>('/api/expense-categories'),
  createExpenseCategory: (name: string) =>
    request<ExpenseCategory>('/api/expense-categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  updateExpenseCategory: (id: number, name: string) =>
    request<ExpenseCategory>(`/api/expense-categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),
  deleteExpenseCategory: (id: number) => request<{ status: string }>(`/api/expense-categories/${id}`, { method: 'DELETE' }),

  listStockMovements: (variantId: number) => request<StockMovement[]>(`/api/variants/${variantId}/movements`),

  getDashboard: (date: string, month: string) => request<DashboardData>(`/api/dashboard?date=${encodeURIComponent(date)}&month=${encodeURIComponent(month)}`),
  setMonthlyTarget: (target: number) =>
    request<{ monthly_target: number }>('/api/dashboard/target', {
      method: 'PUT',
      body: JSON.stringify({ target }),
    }),
  getDailyReport: (date: string) => request<DailyReport>(`/api/reports/daily?date=${encodeURIComponent(date)}`),
  getMonthlyReport: (month: string) => request<MonthlyReport>(`/api/reports/monthly?month=${encodeURIComponent(month)}`),
}

export interface ExpenseCategory {
  id: number
  name: string
  created_at: string
}

export interface StockMovement {
  id: number
  variant_id: number
  variant_code: string
  item_name: string
  type: 'initial' | 'in' | 'out' | 'return'
  qty: number
  unit_cost: number
  reference: string
  notes: string
  created_by: string
  created_at: string
}

export interface CategorySales {
  category: string
  qty_sold: number
  total_sales: number
  gross_profit: number
}

export interface DailyReport {
  date: string
  total_sales: number
  total_units_sold: number
  total_cost: number
  gross_profit: number
  new_sale_cash: number
  new_sale_transfer: number
  new_sale_qris: number
  settlement_cash: number
  settlement_transfer: number
  settlement_qris: number
  total_cash: number
  total_transfer: number
  total_qris: number
  new_receivable: number
  total_expenses: number
}

export interface MonthlyReport {
  month: string
  total_sales: number
  total_cost: number
  gross_profit: number
  total_cash: number
  total_transfer: number
  total_qris: number
  total_piutang: number
  total_expenses: number
  net_profit: number
  by_category: CategorySales[]
}

export interface MonthlyTrendPoint {
  month: string
  label: string
  stock_in_qty: number
  stock_out_qty: number
  sales_amount: number
}

export interface TopProductItem {
  variant_id: number
  product_name: string
  variant_name: string
  code: string
  qty_sold: number
  total_sales: number
}

export interface RecentActivityItem {
  id: string
  kind: 'stock_in' | 'stock_out' | 'sale' | 'dp' | 'settlement'
  title: string
  subtitle: string
  time_label: string
}

export interface DashboardData {
  date: string
  month: string
  today_sales: number
  today_invoice_count: number
  today_gross_profit: number
  yesterday_sales: number
  month_sales: number
  month_invoice_count: number
  monthly_target: number
  monthly_target_set: boolean
  total_stock_value: number
  total_stock_units: number
  total_product_count: number
  total_receivable: number
  receivable_count: number
  low_stock_count: number
  out_of_stock_count: number
  today_cash: number
  today_transfer: number
  today_qris: number
  today_expenses: number
  monthly_trend: MonthlyTrendPoint[]
  top_products: TopProductItem[]
  top_products_scope: 'month' | 'all'
  recent_activities: RecentActivityItem[]
}
