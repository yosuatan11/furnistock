import React, { useState } from 'react'
import { ChevronRight, Eye, EyeOff, KeyRound, Pencil, Trash2, UserPlus } from 'lucide-react'
import { api, type User } from '../api'
import { MobileFab } from './ui/MobileFab'
import type { Lang } from '../i18n'
import { Field, Modal, btnPrimary, btnSecondary, inputCls } from './ui/Modal'
import { ActionMenu } from './ui/ActionMenu'
import { IconButton } from './ui/IconButton'
import { ActionTh, RowActions, mobileRowCls, rowHoverCls, tableCls, theadRowCls } from './ui/Table'
import { ActionSheet } from './ui/ActionSheet'
import { cardCls, chipCls, pageHeaderCls, pageSubtitleCls, pageTitleCls } from './ui/primitives'

/** Store accounts: a list, with adding behind a button like the other pages. */

const card = cardCls
const empty = { username: '', display_name: '', role: 'staff' as 'staff' | 'owner', password: '' }

export const StaffView: React.FC<{
  staff: User[]
  currentUserId: number
  lang: Lang
  onChanged: (list: User[]) => void
  onDelete: (u: User) => void
  onChangeOwnPassword: () => void
  onToast: (msg: string) => void
}> = ({ staff, currentUserId, lang, onChanged, onDelete, onChangeOwnPassword, onToast }) => {
  const tr = (id: string, en: string) => (lang === 'id' ? id : en)
  const [open, setOpen] = useState(false)
  /** null: adding a new account; a user: editing that one. */
  const [editing, setEditing] = useState<User | null>(null)
  const isSelf = editing?.id === currentUserId
  const [sheetUser, setSheetUser] = useState<User | null>(null)
  const [form, setForm] = useState(empty)
  const [showPw, setShowPw] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const owners = staff.filter((s) => s.role === 'owner').length

  const openAdd = () => {
    setEditing(null)
    setForm(empty)
    setShowPw(false)
    setErr('')
    setOpen(true)
  }
  const openEdit = (u: User) => {
    setEditing(u)
    setForm({ username: u.username, display_name: u.display_name, role: u.role === 'owner' ? 'owner' : 'staff', password: '' })
    setShowPw(false)
    setErr('')
    setOpen(true)
  }
  const saveEdit = async (u: User) => {
    if (!form.display_name.trim()) {
      setErr(tr('Nama wajib diisi', 'Name is required'))
      return
    }
    if (form.password && form.password.length < 6) {
      setErr(tr('Password baru minimal 6 karakter', 'New password needs at least 6 characters'))
      return
    }
    setSaving(true)
    setErr('')
    try {
      await api.updateUser(u.id, { display_name: form.display_name.trim(), role: form.role, password: form.password })
      onChanged(await api.listUsers())
      onToast(
        form.password
          ? tr(`Akun ${form.display_name.trim()} disimpan, password baru berlaku`, `${form.display_name.trim()} saved with the new password`)
          : tr(`Akun ${form.display_name.trim()} disimpan`, `${form.display_name.trim()} saved`),
      )
      setOpen(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('Gagal menyimpan akun', 'Failed to save account'))
    } finally {
      setSaving(false)
    }
  }
  const save = async () => {
    if (editing) return saveEdit(editing)
    if (!form.display_name.trim() || !form.username.trim() || !form.password) {
      setErr(tr('Nama, username, dan password wajib diisi', 'Name, username and password are required'))
      return
    }
    setSaving(true)
    setErr('')
    try {
      await api.createUser({ ...form, display_name: form.display_name.trim(), username: form.username.trim() })
      onChanged(await api.listUsers())
      onToast(tr(`Akun ${form.display_name.trim()} ditambahkan`, `${form.display_name.trim()} added`))
      setOpen(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('Gagal menambah akun', 'Failed to add account'))
    } finally {
      setSaving(false)
    }
  }

  const roleChip = (u: User) =>
    u.role === 'owner' ? (
      <span className={chipCls('info')}>Owner</span>
    ) : (
      <span className={chipCls('neutral')}>{tr('Kasir', 'Cashier')}</span>
    )
  const avatar = (u: User) => (
    <span className="w-8 h-8 rounded-full bg-[#E3EFF8] text-[#125A93] grid place-items-center text-[11.5px] font-bold shrink-0">{u.display_name.slice(0, 2).toUpperCase()}</span>
  )
  const menuItems = (u: User) => {
    const self = u.id === currentUserId
    return [
      { label: tr('Ganti password saya', 'Change my password'), icon: <KeyRound size={15} />, hidden: !self, onSelect: onChangeOwnPassword },
      { label: tr('Hapus staf', 'Delete staff'), icon: <Trash2 size={15} />, danger: true, hidden: self, onSelect: () => onDelete(u) },
    ]
  }
  const actions = (u: User) => (
    <>
      <IconButton label={tr('Edit akun', 'Edit account')} onClick={() => openEdit(u)}>
        <Pencil size={15} />
      </IconButton>
      <ActionMenu label={tr(`Aksi untuk ${u.display_name}`, `Actions for ${u.display_name}`)} items={menuItems(u)} />
    </>
  )

  return (
    <div>
      <MobileFab icon={UserPlus} label={tr('Tambah staf', 'Add staff')} onClick={openAdd} />
      <div className={pageHeaderCls}>
        <div>
          <h1 className={pageTitleCls}>{tr('Staf', 'Staff')}</h1>
          <p className={pageSubtitleCls}>
            {staff.length} {tr('akun', 'accounts')} · {owners} owner · {staff.length - owners} {tr('kasir', 'cashiers')}
          </p>
        </div>
        <button type="button" onClick={openAdd} className={`${btnPrimary} max-md:hidden`}>
          <UserPlus size={15} />
          {tr('Tambah staf', 'Add staff')}
        </button>
      </div>

      <section className={card}>
        <table className={`hidden md:table ${tableCls}`}>
          <thead>
            <tr className={theadRowCls}>
              <th className="py-2.5 pl-5 pr-3 font-medium">{tr('Nama', 'Name')}</th>
              <th className="py-2.5 px-3 font-medium">Username</th>
              <th className="py-2.5 px-3 font-medium">{tr('Peran', 'Role')}</th>
              <th className="py-2.5 px-3 font-medium">{tr('Bisa akses', 'Access')}</th>
              <ActionTh label={tr('Aksi', 'Action')} />
            </tr>
          </thead>
          <tbody>
            {staff.map((u) => (
              <tr key={u.id} className={rowHoverCls}>
                <td className="py-3 pl-5 pr-3">
                  <span className="flex items-center gap-2.5">
                    {avatar(u)}
                    <span className="font-medium text-[#16202A]">{u.display_name}</span>
                  </span>
                </td>
                <td className="py-3 px-3 text-[#414D5A]">@{u.username}</td>
                <td className="py-3 px-3">{roleChip(u)}</td>
                <td className="py-3 px-3 text-[12.5px] text-[#556270]">
                  {u.role === 'owner'
                    ? tr('Semua menu, termasuk modal & laba', 'Everything, including cost and profit')
                    : tr('Semua menu kecuali Staf; modal & laba disembunyikan', 'All but Staff; cost and profit hidden')}
                </td>
                <RowActions>{actions(u)}</RowActions>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="md:hidden list-none m-0 p-0">
          {staff.map((u) => (
            <li key={u.id} className="border-b border-[#EEF1F4] last:border-b-0">
              <button type="button" onClick={() => setSheetUser(u)} className={mobileRowCls}>
              {avatar(u)}
              <span className="flex-1 min-w-0">
                <span className="block text-[13.5px] font-medium text-[#16202A] truncate">{u.display_name}</span>
                <span className="block text-[11.5px] text-[#556270]">@{u.username}</span>
              </span>
              {roleChip(u)}
              <ChevronRight size={18} className="text-[#A4AFBB] shrink-0" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <ActionSheet
        open={Boolean(sheetUser)}
        title={sheetUser?.display_name ?? ''}
        subtitle={sheetUser ? `@${sheetUser.username}` : undefined}
        items={
          sheetUser
            ? [{ label: tr('Edit akun', 'Edit account'), icon: <Pencil size={15} />, onSelect: () => openEdit(sheetUser) }, ...menuItems(sheetUser)]
            : []
        }
        onClose={() => setSheetUser(null)}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? tr('Edit akun', 'Edit account') : tr('Tambah staf', 'Add staff')}
        subtitle={editing ? `@${editing.username}` : tr('Buat akun untuk login ke FurniStock', 'Create a login for FurniStock')}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className={btnSecondary}>
              {tr('Batal', 'Cancel')}
            </button>
            <button type="button" disabled={saving} onClick={() => void save()} className={btnPrimary}>
              {saving ? tr('Menyimpan...', 'Saving...') : editing ? tr('Simpan', 'Save') : tr('Tambah', 'Add')}
            </button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
          className="flex flex-col gap-3"
        >
          {err && <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-[12.5px]">{err}</div>}
          <Field label={tr('Nama lengkap', 'Full name')} required>
            {(id) => (
              <input
                id={id}
                value={form.display_name}
                onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                placeholder={tr('mis. Rina', 'e.g. Rina')}
                className={inputCls}
                autoFocus
              />
            )}
          </Field>
          {editing && !isSelf && (
            <Field label={tr('Password baru', 'New password')} hint={tr('Kosongkan jika tidak diganti. Staf ini perlu login ulang setelah diganti.', 'Leave empty to keep it. They will need to log in again.')}>
              {(id) => (
                <div className="relative">
                  <input
                    id={id}
                    type={showPw ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    autoComplete="new-password"
                    placeholder={tr('Minimal 6 karakter', 'At least 6 characters')}
                    className={`${inputCls} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? tr('Sembunyikan password', 'Hide password') : tr('Tampilkan password', 'Show password')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-md text-[#556270] hover:text-[#16202A] cursor-pointer"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              )}
            </Field>
          )}
          {!editing && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Username" required hint={tr('Dipakai untuk login', 'Used to log in')}>
              {(id) => (
                <input
                  id={id}
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '') })}
                  placeholder="rina"
                  autoComplete="off"
                  className={inputCls}
                />
              )}
            </Field>
            <Field label="Password" required hint={tr('Berikan ke staf ybs', 'Share it with them')}>
              {(id) => (
                <div className="relative">
                  <input
                    id={id}
                    type={showPw ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    autoComplete="new-password"
                    className={`${inputCls} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? tr('Sembunyikan password', 'Hide password') : tr('Tampilkan password', 'Show password')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-md text-[#556270] hover:text-[#16202A] cursor-pointer"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              )}
            </Field>
          </div>
          )}
          {isSelf ? (
            <p className="m-0 text-[12px] text-[#556270]">
              {tr('Peran akun sendiri tidak bisa diubah. Password diganti lewat menu', 'You cannot change your own role. Change your password from')}{' '}
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onChangeOwnPassword()
                }}
                className="font-medium text-[#1769AA] cursor-pointer"
              >
                {tr('Ganti password', 'Change password')}
              </button>
              .
            </p>
          ) : (
          <div>
            <div className="text-[12.5px] font-medium text-[#414D5A] mb-1.5">{tr('Peran', 'Role')}</div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {(
                [
                  ['staff', tr('Kasir', 'Cashier'), tr('Tidak bisa lihat modal & laba', 'Cannot see cost or profit')],
                  ['owner', 'Owner', tr('Akses penuh', 'Full access')],
                ] as const
              ).map(([key, label, hint]) => {
                const on = form.role === key
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setForm({ ...form, role: key })}
                    className={`text-left px-3 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                      on ? 'border-[#1769AA] bg-[#E3EFF8] ring-1 ring-[#1769AA]' : 'border-[#D5DCE3] bg-white hover:border-[#A4AFBB]'
                    }`}
                  >
                    <span className={`block text-[13px] font-semibold ${on ? 'text-[#0F4C7D]' : 'text-[#16202A]'}`}>{label}</span>
                    <span className="block text-[11.5px] text-[#556270] mt-0.5">{hint}</span>
                  </button>
                )
              })}
            </div>
          </div>
          )}
          <button type="submit" hidden />
        </form>
      </Modal>
    </div>
  )
}
