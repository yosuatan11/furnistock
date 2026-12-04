# Rencana Implementasi FurniStock (Bertahap)

> Stack: **Go (`chi/v5`) + SQLite (`modernc.org/sqlite`, WAL Mode) + `excelize/v2` + React/TypeScript/Vite/Tailwind (`//go:embed`)**
> Target desain: **Inter + Soft Bento** sesuai mockup yang sudah disetujui, *mobile-first* untuk HP & Laptop.

---

## Tahap 1 — Fondasi Backend, Database & Autentikasi *(Selesai)*
- [x] Buat interface repository (`internal/store/store.go`) agar logika bisnis terpisah dari SQLite (siap migrasi ke PostgreSQL jika dibutuhkan).
- [x] Implementasi `SQLiteStore` (`internal/store/sqlite.go`) dengan `WAL mode`, foreign key, dan tabel:
  - `users`, `sessions` (sesi `HttpOnly` 30 hari)
  - `products` (induk barang) & `product_variants` (jenis/varian, kode, harga modal, harga acuan, stok awal/akhir)
  - `stock_movements` (riwayat stok awal, masuk, keluar)
  - `sales`, `sale_items` (snapshot `cost_price`), `sale_payments` (split payment & pelunasan)
  - `expenses` (pengeluaran toko)
- [x] Endpoint Auth & User (`internal/api/handlers.go`):
  - `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PUT /api/auth/password`
  - `GET/POST/DELETE /api/users` (khusus `owner`)
- [x] Verifikasi: `go test -v ./...` lolos (`TestPhase1AuthAndUsers` PASS).

---

## Tahap 2 — Data Barang (Induk + Jenis) & Setup Frontend *(Selesai)*
- [x] Endpoint Kategori, Barang & Stok (`internal/store/product_store.go`, `internal/api/product_handlers.go`):
  - `GET/POST/DELETE /api/categories` (kelola kategori dinamis: tampilkan jumlah barang per kategori & tolak hapus jika masih dipakai barang)
  - `GET /api/products` (mengembalikan induk beserta daftar varian & ringkasan `awal / masuk / keluar / akhir`, harga modal otomatis disembunyikan untuk `staff`)
  - `POST /api/products`, `POST /api/variants`, `PUT /api/variants/{id}`
  - `POST /api/stock-movements` (catat stok masuk kulakan + opsi update harga modal, atau stok keluar manual)
- [x] Setup project frontend (`web/`): Vite + React + TypeScript + Tailwind v4 + font **Inter** + komponen **Soft Bento**.
- [x] Implementasi Layar **Login** & Layar **Data Barang & Stok** (search, filter kategori, baris Induk + Jenis, aksi `+ Jenis`, `+ Masuk`, `Edit`).
- [x] Verifikasi: `go test -v ./...` lolos (`TestPhase1AuthAndUsers` & `TestPhase2ProductsAndStock`), live di `https://furnistock.yosua.web.id` (`HTTP 200`).

---

## Tahap 3 — Penjualan Harian (POS Cepat), Split Payment, Piutang & Pengeluaran *(Selesai)*
- [x] Endpoint Transaksi & Keuangan (`internal/store/sales_store.go`, `internal/api/sales_handlers.go`):
  - `POST /api/sales` (multi-item, harga jual fleksibel, snapshot harga modal, multi-row `sale_payments`, hitung `paid_amount` & status `paid`/`partial`/`credit`, kurangi stok secara atomik)
  - `GET /api/sales`, `POST /api/sales/{id}/payments` (pelunasan bertahap), `POST /api/sales/{id}/void` (retur & kembalikan stok)
  - `GET/POST /api/expenses` (pengeluaran operasional toko)
- [x] Implementasi Layar **Penjualan Harian** ([SalesView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/SalesView.tsx)):
  - Smart Search Picker + sisa stok + 3 chip cepat
  - Stepper `-` `+` jumlah, harga jual fleksibel + peringatan di bawah modal, toggle `Sembunyikan Modal`
  - Preset pembayaran 1-tap (`Lunas Cash`, `Transfer`, `QRIS`, `Cash + Transfer`, `DP`, `Kredit`) + multi-baris pembayaran
  - Modal **Nota Siap Kirim (Salin Teks WA & Cetak)** + daftar transaksi & tombol `Retur`
- [x] Implementasi Layar **Piutang & Pengeluaran Toko** ([FinanceView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/FinanceView.tsx)).
- [x] Verifikasi: `go test -v ./...` lolos (`TestPhase3SalesPaymentsAndExpenses` PASS) & live di `https://furnistock.yosua.web.id`.

---

## Tahap 4 — Moving Average Cost, Laporan Harian/Bulanan, Ekspor `.xlsx` & Deploy
- [x] **Moving Average Cost**: Hitung rata-rata tertimbang harga modal otomatis saat **Stok Masuk** (`((stok_lama * modal_lama) + (qty_masuk * harga_beli)) / (stok_lama + qty_masuk)`).
- [x] Endpoint Laporan & Ekspor Excel (`internal/store/report_store.go`, `internal/api/report_handlers.go`, `internal/api/excel.go`):
  - `GET /api/reports/daily?date=YYYY-MM-DD` (omzet, barang terjual, modal keluar, laba kotor, rincian kas `penjualan baru` vs `pelunasan piutang lama`, piutang baru, pengeluaran toko)
  - `GET /api/reports/monthly?month=YYYY-MM` (omzet, modal, laba kotor, laba bersih setelah pengeluaran, total per metode bayar, rekap terjual per kategori)
  - `GET /api/export/items.xlsx`, `GET /api/export/report.xlsx` (file `.xlsx` asli via `excelize/v2`)
  - `GET /api/backup` (download `furnistock.db`, khusus `owner`)
- [x] Implementasi Layar **Laporan & Excel** (`ReportsView.tsx`), preview Moving Average Cost di `ItemsView.tsx`, serta Manajemen Staf (`+ Tambah Staf` & `Hapus`) di `App.tsx`.
- [x] Build single binary (`npm run build` + `go build`), aktifkan `furnistock.service` (`systemd`), verifikasi live di `https://furnistock.yosua.web.id`, dan push ke GitHub.

---

## Tahap 5 — Dashboard Ringkasan Bento, Kartu Stok, Ganti Password & Hapus Pengeluaran *(Selesai)*
- [x] **Kartu Stok Varian**: `ListStockMovements(ctx, variantID)` + `GET /api/variants/{id}/movements` + modal riwayat mutasi stok di `ItemsView.tsx`.
- [x] **Hapus Pengeluaran**: `DeleteExpense(ctx, id)` + `DELETE /api/expenses/{id}` (khusus `owner`) + tombol hapus di `FinanceView.tsx`.
- [x] **Dashboard Ringkasan Bento** (`DashboardView.tsx`): KPI hari/bulan ini, stok menipis (`<= 2`), piutang aktif, dan rekap kategori bulan berjalan.
- [x] **Ganti Password di UI** (`App.tsx`): modal ubah password untuk Owner & Staff via `PUT /api/auth/password`.
- [x] Verifikasi `go test -v ./...`, build single binary, restart `furnistock.service`, uji live, dan push ke GitHub.

---

## Tahap 6 — CRUD Kategori Pengeluaran (Soft Delete) *(Selesai)*
- [x] **Tabel `expense_categories`** di SQLite (`id`, `name`, `deleted_at` NULLABLE, `created_at`) + seed 5 kategori awal (`Operasional`, `Ongkir / BBM`, `Kuli / Rakit`, `Servis / Repolish`, `Listrik / Sewa`).
- [x] **Store & API Kategori Pengeluaran** (khusus `owner` untuk Create/Update/Delete):
  - `GET /api/expense-categories` (hanya yang aktif `deleted_at IS NULL`).
  - `POST /api/expense-categories` (tambah baru; otomatis restore jika nama sama pernah di-soft-delete).
  - `PUT /api/expense-categories/{id}` (Opsi A: rename master untuk input ke depan, histori lama tetap sesuai saat dicatat).
  - `DELETE /api/expense-categories/{id}` (**soft delete**: isi `deleted_at`, histori di tabel `expenses` tetap aman & terbaca seperti biasa).
- [x] **UI Kelola Kategori Pengeluaran** di [FinanceView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/FinanceView.tsx): dropdown dinamis + modal Kelola Kategori (khusus Owner).
- [x] Verifikasi: unit test Go (`go test -v ./...`), Playwright E2E (`TC-09`), build & deploy.

---

## Tahap 7 — Sticky Page Title, Mobile Bottom Nav Icons & Multibahasa (ID / EN) *(Selesai)*
- [x] **Sticky Page Title di Top Bar** ([App.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/App.tsx)): tampilkan judul halaman aktif di sebelah logo **FurniStock** pada header `sticky top-0`.
- [x] **Ikon di Mobile Bottom Nav** ([App.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/App.tsx)): tampilkan ikon Lucide (`LayoutDashboard`, `Package`, `ShoppingBag`, `CreditCard`, `BarChart3`, dan `Users` khusus Owner) di atas label pada navigasi bawah HP.
- [x] **Sistem Multibahasa (`ID` / `EN`)**:
  - Kamus terjemahan di `web/src/i18n.ts` (`id` default, `en` English) + `localStorage` persistence.
  - Tombol switch bahasa (`ID | EN`) di top bar & halaman Login.
  - Terjemahan UI di `LoginView`, `App`, `DashboardView`, `ItemsView`, `SalesView`, `FinanceView`, dan `ReportsView`.
- [x] Verifikasi: build single binary, Playwright E2E (`TC-01`–`TC-10`), restart `furnistock.service`, dan push ke GitHub.

---

## Tahap 8 — Mobile List Card View untuk Semua Tabel *(Selesai)*
- [x] **Pola Responsif**: Di layar HP (`md:hidden`), tabel berubah menjadi **Soft Bento List Card** tanpa scroll horizontal; di layar tablet/desktop (`hidden md:block`), tetap tampil sebagai tabel penuh.
- [x] **Daftar Tabel yang Diubah ke Card di Mobile**:
  1. [ItemsView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/ItemsView.tsx): Kartu produk + varian (`Kode`, stok badge, modal/jual, tombol `+ Masuk`, `Edit`, `Riwayat`, `+ Jenis`) & Kartu Stok modal.
  2. [SalesView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/SalesView.tsx): Kartu daftar transaksi penjualan (`Invoice`, tanggal, pelanggan, item, total, status badge, tombol `Nota WA` & `Retur`).
  3. [FinanceView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/FinanceView.tsx): Kartu daftar piutang pelanggan (`Nota`, pelanggan, total, sisa piutang, tombol `Pelunasan`).
  4. [ReportsView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/ReportsView.tsx): Kartu penjualan & laba kotor per kategori.
  5. [App.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/App.tsx): Kartu daftar staf pada Manajemen Staf.
- [x] Verifikasi: build, Playwright E2E (desktop & mobile `390×844`), deploy & push ke GitHub.

---

## Tahap 9 — Perbaikan Bug QA & Peningkatan UX *(Selesai)*
### Prioritas Tinggi
- [x] **Fix BUG-2 (Blank screen saat simpan Penjualan Kredit)**: Pastikan slice `Payments` & `Items` di `Sale` (`sales_store.go`) selalu di-serialize sebagai `[]` (bukan `null`), serta beri guard `waSale.payments ?? []` di `SalesView.tsx`.
- [x] **Fix BUG-1 (List tidak langsung refresh setelah aksi)**: Pastikan `onRefresh` di-`await` pada semua aksi simpan/hapus (`ItemsView`, `SalesView`, `FinanceView`, `App.tsx`).
- [x] **Fix BUG-3 & Konfirmasi Hapus (ganti `window.confirm` dengan `ConfirmModal`)**:
  - Tombol **Retur** di Riwayat Penjualan memakai `ConfirmModal` kustom (desktop & mobile).
  - Dialog konfirmasi sebelum hapus Kategori Barang, Kategori Pengeluaran, Pengeluaran, Staf, dan Barang.
- [x] **Fix GAP-1 (Hapus Barang / Varian)**: Endpoint `DELETE /api/variants/{id}` (khusus `owner`, ditolak jika stok > 0 atau pernah ada penjualan) + tombol `Hapus Barang` di modal Edit Barang.

### Prioritas Sedang (UX)
- [x] **Sidebar Desktop + Label**: Hapus teks `(Tahap 3)` / `(Tahap 4)` di tooltip/title navigasi.
- [x] **Feedback Export Excel**: Toast `"File Excel sedang diunduh..."` saat klik Export Excel.
- [x] **Edit Nama Kategori Barang**: Aksi Rename/Edit nama pada modal Kelola Kategori Barang (`PUT /api/categories/{id}`).
- [x] **Form Tambah/Edit Barang di HP**: Ubah grid 3 kolom menjadi `grid-cols-1 sm:grid-cols-3`.
- [x] **Loading State Dashboard**: Tampilkan `...` saat memuat data awal (bukan angka `Rp 0`).
- [x] **Audit & Fix Mobile Horizontal Overflow**: Verifikasi otomatis di Playwright `TC-11` (`scrollWidth <= innerWidth` di semua 6 menu pada `390×844`).
- [x] **Keuntungan di Baris Baru (Line Baru)**: Nominal laba (`Laba: +Rp ...`) di baris terpisah pada card penjualan harian mobile (`SalesView.tsx`).

---

## Tahap 10 — Polish Hasil Verifikasi Ulang QA *(Selesai)*
- [x] **Refresh Instan sebelum Modal Tutup**: `await onRefresh()` dijalankan sebelum `setOpen(false)` / `setTarget(null)` di `ItemsView`, `SalesView`, `FinanceView`, dan `App.tsx`, sehingga daftar langsung berubah begitu modal tertutup.
- [x] **Arsip / Soft Delete Barang (`deleted_at` pada `product_variants`)**: Jika varian belum pernah terjual & stok 0 → hapus permanen; jika sudah pernah terjual atau masih ada stok → di-**Arsipkan (soft delete)** agar hilang dari daftar barang & kasir, sementara histori nota & laporan tetap utuh.
- [x] **Sidebar Desktop Berlabel Teks**: Sidebar kiri desktop (`w-[164px]`) menampilkan ikon + teks (`Ringkas`, `Barang`, `Jual`, `Piutang`, `Laporan`, `Staf`).
- [x] **Form Tambah/Edit Barang 1 Kolom di HP + Placeholder Contoh**: Grid modal diubah ke `grid-cols-1 sm:grid-cols-...`, dan placeholder diganti contoh yang jelas (`Contoh: Kursi Kayu Jati`, `Contoh: KRS-JAT-01`).
- [x] **Skeleton Loader di Dashboard**: Placeholder `...` diganti animasi skeleton `animate-pulse` saat memuat data awal.
- [x] **Bersihkan Data TEST QA** (`TEST-001`, `TEST-RET-01`, `INV-1203-1086`, `INV-1203-7705`, `INV-1203-6940`) dari database produksi `furnistock.db`.

---

## Tahap 11 — Clean URL, Optimistic Refresh (<100ms), Skeleton, Dashboard Clickable & Polish QA *(Selesai)*
- [x] **Optimistic / Targeted Refresh (<100ms)**: Update state `products`, `sales`, `receivables`, `expenses` langsung dari response API saat simpan/hapus (lalu sync selektif di background), sehingga daftar langsung berubah seketika.
- [x] **Clean URL Path tanpa `#`**: Ganti `window.location.hash` ke History API (`/dashboard`, `/items`, `/sales`, `/finance`, `/reports`, `/users`).
- [x] **Skeleton Loader di Laporan & Layar Boot**: Ganti teks `"Memuat laporan..."` dan layar boot `"Memuat..."` dengan skeleton Bento.
- [x] **Kartu Ringkasan Dashboard Bisa Diklik**: Klik Omzet → Laporan, Piutang → Piutang, Stok Menipis → Barang.
- [x] **Badge Status Stok di Tabel Desktop Barang**: Tambahkan badge `Aman` / `Menipis` / `Habis` di kolom `Akhir`.
- [x] **Pencatatan Retur di `stock_movements`**: Retur dicatat sebagai tipe `return` (mengurangi `Keluar`, bukan menambah `Masuk`).
- [x] Verifikasi Playwright E2E (termasuk layout 1-kolom modal Tambah Barang pada `390×844`), build, deploy, dan push ke GitHub.

---

## Tahap 12 — Perbaikan Aksesibilitas WCAG, Kontras & Standar RYUX *(Selesai)*
- [x] **Format Rupiah (`RX-CD-02`)**: Ubah `rp()` di `web/src/api.ts` menjadi `Rp1.250.000` (tanpa spasi).
- [x] **Kontras WCAG (`RX-A11Y-01`) & Reduced Motion (`RX-A11Y-08`)**: Gelapkan teks muted (`#8892A2` → `#5B6472`, rasio 5.8:1), border input (`#D5DCE6` → `#8A94A6`, rasio >3:1), serta gradasi biru primer (`#1E63C6` → `#154FA6`, rasio >5.6:1), plus aturan `prefers-reduced-motion` di `index.css`.
- [x] **Tipografi Minimal `12px` (`RX-A11Y-02`)**: Tingkatkan teks `10px–11.5px` menjadi `text-xs` (`12px`) di seluruh komponen.
- [x] Verifikasi ulang `ryux scan src` (**0 fail**), `ryux scan http://127.0.0.1:8080` (**0 fail, 2 warn**), `npm run test:e2e` (**11/11 PASS**), build & deploy.

---

## Tahap 13 — Zona Waktu WIB, Tab Arsip & Pulihkan Barang, Toast & Laporan Mobile *(Rencana / Diskusi)*
- [ ] **Fix Tanggal Default ke WIB (`Asia/Jakarta`)**: Ganti `new Date().toISOString().slice(0, 10)` (UTC) dengan `new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })` di `SalesView`, `FinanceView`, `DashboardView`, dan `ReportsView` (agar transaksi dini hari 00:00–06:59 WIB tetap bertanggal hari WIB yang benar).
- [ ] **Tab Arsip & Pulihkan Barang** (`GET /api/variants/archived`, `POST /api/variants/{id}/restore` khusus Owner):
  - Tambah toggle **Aktif | Arsip** di [ItemsView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/ItemsView.tsx) untuk melihat varian yang diarsipkan dan tombol **Pulihkan**.
- [ ] **Toast Tidak Menutupi Judul di HP**: Posisikan toast di `top-[68px]` (di bawah sticky header, dengan `pointer-events-none`) atau `bottom-20` di HP agar judul halaman tidak pernah tertutup.
- [ ] **Filter Tanggal/Bulan Laporan di HP**: Ubah input tanggal & bulan di [ReportsView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/ReportsView.tsx) menjadi `w-full sm:w-auto` agar `"Desember 2026"` tidak terpotong di layar HP.
- [x] Verifikasi `go test -v ./...`, `npm run test:e2e` (**12/12 PASS**), build, deploy & push ke GitHub.

---

## Tahap 14 — Polish Tampilan Mobile *(Selesai)*
- [x] **Header Mobile Lebih Jelas**: Tambahkan `aria-label` + label responsif pada tombol kunci & keluar tanpa memotong judul halaman sticky di layar `320px–390px`.
- [x] **Dashboard Mobile**: Susun `Laba Bersih` & rincian unit kategori di baris terpisah (`block sm:inline`) agar angka Rupiah tidak terpotong di tengah baris pada layar HP.
- [x] **Tombol Laporan Mobile** ([ReportsView.tsx](file:///home/ubuntu/projects/orca-test/furnistock/web/src/components/ReportsView.tsx)): Buat tombol `Export Laporan (.xlsx)` & `Backup DB` sejajar penuh (`flex-1 sm:flex-initial`) di layar HP.
- [x] Verifikasi ulang di Playwright mobile viewport (`390×844`), build, deploy & push ke GitHub.
