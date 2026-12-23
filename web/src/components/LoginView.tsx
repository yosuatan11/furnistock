import React, { useState } from 'react'
import { Armchair, Check, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react'
import { api, type User } from '../api'
import { dict, type Lang } from '../i18n'

const REMEMBER_KEY = 'furnistock_remember'
const REMEMBER_USER_KEY = 'furnistock_remember_user'

interface LoginViewProps {
  onSuccess: (user: User) => void
  lang: Lang
  onToggleLang: () => void
}

export const LoginView: React.FC<LoginViewProps> = ({ onSuccess, lang, onToggleLang }) => {
  const t = dict[lang]
  // Only the username and the checkbox choice are kept in the browser, never the password.
  const [remember, setRemember] = useState(() => {
    try {
      return window.localStorage.getItem(REMEMBER_KEY) !== '0'
    } catch {
      return true
    }
  })
  const [username, setUsername] = useState(() => {
    try {
      return window.localStorage.getItem(REMEMBER_USER_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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
      const user = await api.login(username.trim(), password, remember)
      try {
        window.localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0')
        if (remember) window.localStorage.setItem(REMEMBER_USER_KEY, username.trim())
        else window.localStorage.removeItem(REMEMBER_USER_KEY)
      } catch {
        // ignore storage errors
      }
      onSuccess(user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk')
    } finally {
      setLoading(false)
    }
  }

  const stockRows = [
    { name: lang === 'id' ? 'Sofa L Minimalis' : 'Minimalist L Sofa', qty: 12, pct: 80, tone: 'bg-[#1769AA]' },
    { name: 'Springbed 160×200', qty: 5, pct: 35, tone: 'bg-[#D99A3E]' },
    { name: lang === 'id' ? 'Lemari 3 Pintu' : '3-Door Wardrobe', qty: 2, pct: 14, tone: 'bg-[#C2410C]' },
  ]
  const bars = [38, 52, 44, 70, 58, 86, 64]
  const days = lang === 'id' ? ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

  return (
    <div className="min-h-[100dvh] bg-white lg:bg-[#F3F5F7] lg:p-4 lg:grid lg:grid-cols-2 lg:gap-4">
      {/* Form */}
      <section className="min-h-[100dvh] lg:min-h-0 flex flex-col lg:items-center lg:justify-center lg:py-8">
        {/* Phones and tablets: the brand panel is hidden, so a short brand band sits above the form */}
        <div
          className="lg:hidden relative bg-[#1D4E6B] text-white px-6 pt-[max(20px,env(safe-area-inset-top))] pb-14"
          style={{
            backgroundImage: 'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        >
          <div className="max-w-[440px] mx-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 grid place-items-center">
                  <Armchair size={19} strokeWidth={2.2} />
                </span>
                <span className="text-[18px] font-bold tracking-tight">FurniStock</span>
              </div>
              <button
                type="button"
                onClick={onToggleLang}
                aria-label={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
                className="h-9 px-3 rounded-lg border border-white/25 bg-white/10 text-xs font-bold text-white cursor-pointer"
              >
                {lang === 'id' ? 'ID' : 'EN'}
              </button>
            </div>
            <p className="mt-8 mb-0 text-[22px] leading-[1.25] font-semibold tracking-tight max-w-[320px]">
              {lang === 'id' ? 'Stok, nota, dan laba toko furnitur dalam satu aplikasi' : 'Stock, invoices and profit for your furniture store in one app'}
            </p>
          </div>
        </div>

        <div className="relative flex-1 lg:flex-none -mt-7 lg:mt-0 w-full lg:max-w-[440px] bg-white rounded-t-[28px] lg:rounded-[20px] lg:border lg:border-[#E3E8EE] lg:p-1.5 lg:shadow-[0_20px_50px_-24px_rgba(22,32,42,0.25)]">
          <div className="max-w-[440px] mx-auto lg:rounded-[16px] lg:bg-gradient-to-b lg:from-[#E3EFF8] lg:to-white px-6 lg:px-8 pt-8 pb-[max(28px,env(safe-area-inset-bottom))] lg:pb-7">
            <div className="hidden lg:flex justify-end -mt-3 -mr-2">
              <button
                type="button"
                onClick={onToggleLang}
                aria-label={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
                className="h-8 px-2.5 rounded-lg border border-[#E3E8EE] bg-white/80 text-xs font-bold text-[#414D5A] hover:border-[#1769AA] cursor-pointer"
              >
                {lang === 'id' ? 'ID' : 'EN'}
              </button>
            </div>
            <div className="hidden lg:grid mx-auto w-[76px] h-[76px] rounded-full bg-[#CFE3F3] grid place-items-center">
              <span className="w-14 h-14 rounded-full bg-gradient-to-b from-[#2A86CC] to-[#125A93] text-white grid place-items-center shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
                <Armchair size={26} strokeWidth={2} />
              </span>
            </div>
            <h1 className="lg:mt-5 mb-0 lg:text-center text-[24px] lg:text-[28px] font-bold tracking-tight text-[#16202A]">
              {lang === 'id' ? 'Selamat Datang Kembali' : 'Welcome Back'}
            </h1>
            <p className="mt-1.5 mb-0 lg:text-center text-[14px] text-[#556270]">
              {lang === 'id' ? 'Masuk untuk mengelola stok & penjualan toko.' : 'Sign in to manage your store stock & sales.'}
            </p>

            {error && (
              <div role="alert" className="mt-5 px-3 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[13px]">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#16202A] mb-1.5" htmlFor="login-u">
                  {t.login_username}
                </label>
                <div className="relative">
                  <UserRound size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7B8794] pointer-events-none" />
                  <input
                    id="login-u"
                    type="text"
                    autoFocus={!username}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={lang === 'id' ? 'Masukkan username' : 'Enter your username'}
                    className="w-full h-12 lg:h-11 pl-10 pr-3 bg-white border border-[#D3DAE2] rounded-xl lg:rounded-[10px] text-[16px] lg:text-[14px] outline-none transition-shadow focus:border-[#1769AA] focus:ring-4 focus:ring-[#1769AA]/12"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[#16202A] mb-1.5" htmlFor="login-p">
                  {t.login_password}
                </label>
                <div className="relative">
                  <LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7B8794] pointer-events-none" />
                  <input
                    autoFocus={!!username}
                    id="login-p"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={lang === 'id' ? 'Masukkan password' : 'Enter your password'}
                    className="w-full h-12 lg:h-11 pl-10 pr-12 bg-white border border-[#D3DAE2] rounded-xl lg:rounded-[10px] text-[16px] lg:text-[14px] outline-none transition-shadow focus:border-[#1769AA] focus:ring-4 focus:ring-[#1769AA]/12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? (lang === 'id' ? 'Sembunyikan password' : 'Hide password') : lang === 'id' ? 'Tampilkan password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 w-12 lg:w-11 grid place-items-center text-[#556270] hover:text-[#16202A] cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 w-fit min-h-11 lg:min-h-0 cursor-pointer select-none group">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="peer sr-only" />
                <span
                  aria-hidden="true"
                  className="w-[18px] h-[18px] rounded-[5px] border border-[#C5CED8] bg-white grid place-items-center text-white transition-colors group-hover:border-[#8A96A3] peer-checked:bg-[#1769AA] peer-checked:border-[#1769AA] peer-focus-visible:ring-4 peer-focus-visible:ring-[#1769AA]/15"
                >
                  <Check size={13} strokeWidth={3} className={remember ? '' : 'invisible'} />
                </span>
                <span className="text-[13px] text-[#414D5A]">{lang === 'id' ? 'Ingat saya' : 'Remember me'}</span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 w-full h-12 lg:h-11 rounded-xl lg:rounded-[10px] text-[15px] lg:text-[14px] bg-gradient-to-b from-[#2580C6] to-[#125A93] text-white font-semibold shadow-[0_6px_16px_-6px_rgba(18,90,147,0.6),inset_0_1px_0_rgba(255,255,255,0.18)] hover:from-[#1769AA] hover:to-[#0F4C7D] disabled:opacity-50 cursor-pointer"
              >
                {loading ? t.login_checking : t.login_submit}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Brand panel */}
      <section
        className="hidden lg:flex relative overflow-hidden rounded-[20px] bg-[#1D4E6B] text-white flex-col px-12 pt-10 pb-12"
        style={{
          backgroundImage: 'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)',
          backgroundSize: '96px 96px',
        }}
      >
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 grid place-items-center">
            <Armchair size={21} strokeWidth={2.2} />
          </span>
          <span className="text-[21px] font-bold tracking-tight">FurniStock</span>
        </div>

        <div className="mt-12 text-center max-w-[560px] mx-auto">
          <h2 className="m-0 text-[34px] xl:text-[38px] leading-[1.15] font-bold tracking-tight">
            {lang === 'id' ? 'Kelola Toko Furnitur Tanpa Buku Catatan' : 'Run Your Furniture Store Without a Ledger'}
          </h2>
          <p className="mt-4 mb-0 text-[15.5px] leading-relaxed text-white/80">
            {lang === 'id'
              ? 'Pantau stok per varian, catat nota dengan harga nego dan pembayaran campur, lalu lihat laba harian langsung dari HP atau laptop.'
              : 'Track stock per variant, record invoices with negotiated prices and split payments, and see daily profit from your phone or laptop.'}
          </p>
        </div>

        {/* Product preview (decorative) */}
        <div className="relative my-auto mx-auto w-full max-w-[540px] pt-16" aria-hidden="true">
          <div className="absolute left-10 right-10 -bottom-8 h-16 rounded-2xl bg-white/15" />
          <div className="absolute left-5 right-5 -bottom-4 h-16 rounded-2xl bg-white/25" />

          <div className="relative rounded-2xl bg-white text-[#16202A] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.45)]">
            <div className="px-5 py-3.5 border-b border-[#E8EDF2] flex items-center gap-2">
              <span className="text-[14px] font-semibold">{lang === 'id' ? 'Omzet Minggu Ini' : 'Revenue This Week'}</span>
              <span className="text-[12px] font-semibold text-[#15803D] bg-[#ECFDF3] px-2 py-0.5 rounded-md">+12,4%</span>
            </div>
            <div className="px-5 pt-4 pb-4">
              <div className="text-[24px] font-bold tracking-tight tabular">Rp 48,6jt</div>
              <div className="mt-4 h-[150px] flex gap-3">
                {bars.map((h, i) => (
                  <div key={i} className="flex-1 h-full flex flex-col items-center gap-1.5">
                    <div className="w-full flex-1 flex items-end">
                      <div className={`w-full rounded-md ${i === 5 ? 'bg-[#1769AA]' : 'bg-[#D5E6F4]'}`} style={{ height: `${h}%` }} />
                    </div>
                    <span className={`text-[11px] ${i === 5 ? 'text-[#16202A] font-semibold' : 'text-[#7B8794]'}`}>{days[i]}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="absolute top-0 -right-10 w-[250px] rounded-xl bg-white text-[#16202A] p-3.5 shadow-[0_20px_40px_-14px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[12.5px] font-semibold">{lang === 'id' ? 'Sisa Stok' : 'Stock Left'}</span>
              <span className="text-[11px] text-[#7B8794]">{lang === 'id' ? 'unit' : 'units'}</span>
            </div>
            <div className="flex flex-col gap-2.5">
              {stockRows.map((r) => (
                <div key={r.name}>
                  <div className="flex justify-between text-[11.5px] mb-1">
                    <span className="text-[#414D5A]">{r.name}</span>
                    <span className="font-semibold tabular">{r.qty}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F3F5F7]">
                    <div className={`h-full rounded-full ${r.tone}`} style={{ width: `${r.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
