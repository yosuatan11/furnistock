export interface User {
  id: number
  username: string
  display_name: string
  role: 'owner' | 'staff'
  created_at: string
}

export interface Item {
  id: number
  parent_id?: number | null
  sku: string
  name: string
  category: string
  material: string
  finishing: string
  dimensions: string
  location_zone: string
  rack_code: string
  colli_count: number
  lead_time_days: number
  qty_on_hand: number
  qty_allocated: number
  qty_showroom: number
  qty_repair: number
  qty_damaged: number
  qty_min: number
  last_outbound_at?: string
  created_at: string
  updated_at: string
}

export interface Movement {
  id: number
  code: string
  item_id: number
  item_sku: string
  item_name: string
  type: MovementType
  qty: number
  party: string
  reference_no: string
  reason: string
  notes: string
  created_by?: string
  created_at: string
}

export type MovementType =
  | 'in'
  | 'out'
  | 'reserve'
  | 'release'
  | 'transfer_showroom'
  | 'transfer_warehouse'
  | 'repair_in'
  | 'repair_done'
  | 'damaged'
  | 'opname'

export interface CreateItemPayload {
  parent_id?: number | null
  sku: string
  name: string
  category: string
  material: string
  finishing: string
  dimensions: string
  location_zone: string
  rack_code: string
  colli_count: number
  lead_time_days: number
  qty_on_hand: number
  qty_min: number
}

export interface UpdateItemPayload {
  name: string
  category: string
  material: string
  finishing: string
  dimensions: string
  location_zone: string
  rack_code: string
  colli_count: number
  lead_time_days: number
  qty_min: number
}

export interface RecordMovementPayload {
  item_id: number
  type: MovementType
  qty: number
  party: string
  reference_no: string
  reason: string
  notes: string
}

export interface OpnamePayload {
  item_id: number
  actual_qty: number
  notes: string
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
  login: (username: string, password: string) =>
    request<User>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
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
  listItems: () => request<Item[]>('/api/items'),
  createItem: (payload: CreateItemPayload) =>
    request<Item>('/api/items', { method: 'POST', body: JSON.stringify(payload) }),
  updateItem: (id: number, payload: UpdateItemPayload) =>
    request<Item>(`/api/items/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  listMovements: (type = 'all', limit = 60) =>
    request<Movement[]>(`/api/movements?type=${encodeURIComponent(type)}&limit=${limit}`),
  recordMovement: (payload: RecordMovementPayload) =>
    request<{ movement: Movement; item: Item }>('/api/movements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recordOpname: (payload: OpnamePayload) =>
    request<{ movement: Movement; item: Item }>('/api/opname', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
}
