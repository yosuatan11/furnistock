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
    <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center px-4">
      <div className="w-full max-w-[320px]">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-6 h-6 rounded-[5px] bg-[#141413] text-white grid place-items-center text-[12px] font-bold">
            F
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-[#141413]">FurniStock</span>
        </div>

        <h1 className="text-[18px] font-semibold tracking-tight text-[#141413] mb-1">
          Masuk ke Gudang
        </h1>
        <p className="text-[12.5px] text-[#8A8882] mb-5">
          Gunakan akun staf yang terdaftar.
        </p>

        {error && (
          <div className="mb-4 px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="login-user">
              Username
            </label>
            <input
              id="login-user"
              type="text"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              className="w-full px-3 py-2 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#575652] mb-1" htmlFor="login-pass">
              Password
            </label>
            <input
              id="login-pass"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 border border-[#CFCBC3] rounded-md text-[13px]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 w-full py-2 rounded-md bg-[#141413] text-white text-[13px] font-medium hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Memeriksa...' : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  )
}
