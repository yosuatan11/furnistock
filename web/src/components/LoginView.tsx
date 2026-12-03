import React, { useState } from 'react'
import { api, type User } from '../api'

export const LoginView: React.FC<{ onSuccess: (user: User) => void }> = ({ onSuccess }) => {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi')
      return
    }
    setLoading(true)
    setError('')
    try {
      const user = await api.login(username.trim(), password)
      onSuccess(user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-4">
      <div className="w-full max-w-[360px] bg-white border border-[#E8ECF2] rounded-2xl p-6 shadow-[0_2px_12px_rgba(17,24,39,0.04)]">
        <div className="flex items-center gap-2.5 mb-5">
          <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#4DA3FF] to-[#1D7AFC] text-white grid place-items-center text-[14px] font-bold">
            F
          </span>
          <span className="text-[16px] font-bold tracking-tight text-[#111827]">FurniStock</span>
        </div>

        <h1 className="text-[20px] font-bold tracking-tight text-[#111827] mb-1">Masuk ke Toko</h1>
        <p className="text-[12.5px] text-[#8892A2] mb-5">
          Sesi aktif 30 hari di HP &amp; Laptop.
        </p>

        {error && (
          <div className="mb-4 px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-[12.5px]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div>
            <label className="block text-[12px] font-medium text-[#4B5563] mb-1" htmlFor="login-u">
              Username <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="login-u"
              type="text"
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              className="w-full px-3 py-2 border border-[#D5DCE6] rounded-lg text-[13px]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#4B5563] mb-1" htmlFor="login-p">
              Password <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="login-p"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 border border-[#D5DCE6] rounded-lg text-[13px]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 w-full py-2.5 rounded-xl bg-gradient-to-br from-[#3B97F7] to-[#1B6EC8] text-white text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Memeriksa...' : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  )
}
