# FurniStock — Spesifikasi Aplikasi Pencatatan Jual-Beli & Stok Furniture

> Aplikasi web *mobile-friendly* (nyaman diakses dari **HP** maupun **Laptop**) untuk mencatat data barang & stok, penjualan harian dengan harga jual fleksibel, pembayaran campuran (*split payment*), piutang/DP, pengeluaran toko, laporan harian/bulanan, dan ekspor Excel.

---

## 1. Tujuan & Masalah yang Diselesaikan

Menggantikan pencatatan manual agar pemilik toko dan tim dapat:
1. Memantau **stok awal, stok masuk, stok keluar, dan stok akhir** per barang secara akurat.
2. Mencatat **penjualan harian** dengan **harga jual fleksibel** (bisa tawar-menawar di toko) sambil tetap menghitung **harga modal (HPP)** dan **laba kotor** secara otomatis.
3. Menerima **pembayaran campuran dalam 1 nota** (misal: sebagian Cash + sebagian Transfer, atau DP dulu lalu Pelunasan nanti) dan memantau **piutang pelanggan**.
4. Mencatat **pengeluaran toko** harian agar di akhir hari dan akhir bulan langsung terlihat **Laba Kotor** maupun **Laba Bersih**.
5. Mengakses semuanya langsung dari **HP** (browser / *Add to Home Screen*) dan **ekspor laporan ke Excel**.

---

## 2. Solusi Desain untuk Kebutuhan Kunci

### A. Harga Jual Fleksibel (Solusi Praktis)
Di bisnis furniture, harga sering disesuaikan saat transaksi (nego pelanggan, diskon set, atau perubahan harga modal). Pola yang dipakai:
- **Master Barang** menyimpan **Harga Modal** dan **Harga Jual Acuan** *(opsional, sebagai patokan kasir)*.
- Saat membuat **Nota Penjualan**, harga jual otomatis terisi dari Harga Jual Acuan, tetapi **bisa langsung diubah bebas** per baris barang.
- Sistem langsung menghitung **Laba Kotor** secara real-time (`(Harga Jual - Harga Modal) × Qty`) dan memberi **peringatan visual** jika harga jual diisi di bawah harga modal.
- **Snapshot Harga Modal**: Saat nota disimpan, harga modal saat itu ikut tersimpan di detail transaksi (`sale_items.cost_price`). Jadi jika bulan depan harga modal dari supplier naik, laporan laba bulan lalu **tidak ikut berubah**.

### B. Pembayaran Campuran (*Split Payment*), DP & Piutang
Satu nota penjualan (`sales`) dapat memiliki **banyak baris pembayaran (`sale_payments`)**:
- **Contoh Lunas Campuran**: Total nota Rp 5.000.000 $\rightarrow$ Kasir input `Cash Rp 2.000.000` + `Transfer Rp 3.000.000` dalam 1 nota $\rightarrow$ Status otomatis **Lunas**.
- **Contoh DP / Kredit (Piutang)**: Total nota Rp 5.000.000 $\rightarrow$ Pembayaran awal `DP (QRIS) Rp 1.500.000` $\rightarrow$ Sisa **Rp 3.500.000** otomatis tercatat sebagai **Piutang Pelanggan** (status: `Belum Lunas` / `Sebagian`).
- **Pelunasan Bertahap**: Kapan pun pelanggan membayar cicilan/pelunasan, cukup buka nota tersebut $\rightarrow$ klik **Tambah Pembayaran (Pelunasan)** dengan metode Cash / Transfer / QRIS.

### C. Akses Mudah dari HP (*Mobile-First*)
- Tampilan dibuat **responsif untuk layar HP** (tombol besar ramah sentuh, form ringkas, navigasi bawah/drawer nyaman di jempol) sekaligus rapi di layar laptop.
- Mendukung **PWA (*Add to Home Screen*)** agar terasa seperti aplikasi HP tanpa perlu install dari Play Store/App Store, serta dapat diakses lewat domain HTTPS dari HP mana saja.

---

## 3. Struktur Fitur & Modul Utama

### 1. Data Barang & Stok (Mendukung Jenis / Varian)
- **Induk Barang (`products`)**:
  - `Nama Barang` (contoh: *Springbed Comforta Super*)
  - `Kategori` (`Springbed`, `Lemari`, `Sofa`, `Meja`, `Kursi`, dll.)
  - `Merek` (contoh: `Comforta`)
  - `Satuan` (`Unit`, `Set`, `Pcs`)
- **Jenis / Varian Barang (`product_variants`)**:
  - `Kode Barang` (unik per jenis, contoh: `SPR-CMF-160`, `SPR-CMF-180`)
  - `Nama Jenis / Varian` (contoh: `160×200`, `180×200`, `3 Pintu`, atau `Standard` jika tidak punya jenis)
  - `Harga Modal`
  - `Harga Jual Acuan` *(fleksibel saat jual)*
  - `Stok Awal`, `Stok Masuk`, `Stok Keluar`, dan `Stok Akhir` *(otomatis)*
- **Stok Masuk (Pembelian / Kulakan)**: Mencatat barang masuk dari supplier per jenis/varian beserta update/catatan harga modal jika ada perubahan.
- **Stok Keluar**: Otomatis berkurang saat ada penjualan, atau dicatat manual untuk retur/rusak/pemakaian internal.

### 2. Pencatatan Penjualan Harian
- **Header Nota**: Tanggal transaksi, Nama pelanggan *(opsional, default "Pelanggan Umum")*, Catatan *(opsional)*.
- **Daftar Barang di Nota** *(bisa lebih dari 1 barang dalam 1 nota)*:
  - Pilih Barang $\rightarrow$ Jumlah (`Qty`) $\rightarrow$ Satuan (`Set/Pcs/Unit`)
  - `Harga Jual / barang` *(dapat diedit bebas)*
  - `Harga Modal / barang` *(otomatis dari master, tersimpan sebagai snapshot)*
  - Subtotal Penjualan, Subtotal Modal, dan Laba Kotor per item.
- **Bagian Pembayaran (Multi-Baris dalam 1 Nota)**:
  - Tambah 1 atau lebih metode pembayaran: `Cash`, `Transfer Bank`, `QRIS`, `DP / Uang Muka`, `Pelunasan`.
  - Jika `Total Bayar < Total Nota`, selisih otomatis tercatat sebagai **Piutang / Kredit**.
- **Cetak / Share Nota**: Siap cetak atau bagikan ringkasan nota via WhatsApp ke pelanggan.

### 3. Piutang & Pelunasan
- Daftar nota yang masih memiliki sisa tagihan (`Piutang`), lengkap dengan nama pelanggan, total nota, sudah dibayar, sisa piutang, dan tombol cepat **Catat Pelunasan** (Cash / Transfer / QRIS).

### 4. Pengeluaran Toko
- Pencatatan biaya operasional harian (contoh: *Ongkir/BBM armada, gaji harian/kuli angkut, listrik, servis/repolish, ATK*) dengan tanggal, kategori pengeluaran, nominal, metode bayar (Cash/Transfer), dan keterangan.

### 5. Laporan Harian (Ringkasan Hari Ini / Pilih Tanggal)
Menampilkan ringkasan angka harian:
- **Total Penjualan Hari Ini** (Omzet)
- **Total Barang Terjual** (Unit/Set)
- **Total Modal Barang Keluar**
- **Total Laba Kotor**
- **Rincian Pembayaran Masuk**: Total `Cash`, Total `Transfer`, Total `QRIS`
- **Total Piutang Baru / Belum Lunas**
- **Total Pengeluaran Toko**

### 6. Laporan Akhir Bulan (Pilih Bulan & Tahun)
Menampilkan rekap bulanan lengkap:
- **Total Omzet Penjualan**
- **Total Modal Barang Terjual**
- **Total Laba Kotor**
- **Rincian Pembayaran**: Total `Cash`, Total `Transfer`, Total `QRIS`
- **Total Piutang**
- **Total Pengeluaran Toko**
- **Laba Bersih Setelah Pengeluaran** (`Laba Kotor - Pengeluaran Toko`)
- **Rekap Penjualan per Kategori** (jumlah unit/set & nominal terjual untuk *Springbed, Lemari, Sofa, Meja, dll.*)

### 7. Ekspor Excel
Tombol **Export Excel (`.xlsx` / `.csv`)** untuk:
- Data Barang & Mutasi Stok
- Laporan Penjualan Harian (termasuk rincian pembayaran & laba)
- Laporan Akhir Bulan & Rekap Kategori

---

## 4. Rancangan Model Data (Database)

| Tabel | Kolom Utama | Fungsi |
| :--- | :--- | :--- |
| **`products`** | `id`, `name`, `category`, `brand`, `unit`, `created_at` | Induk barang (nama model, kategori, merek, satuan) |
| **`product_variants`** | `id`, `product_id`, `code`, `variant_name`, `cost_price`, `default_sell_price`, `initial_stock`, `current_stock`, `created_at` | Jenis/varian barang dengan kode, harga modal, harga jual acuan, dan stok masing-masing |
| **`stock_movements`** | `id`, `variant_id`, `type` (`initial`/`in`/`out`), `qty`, `unit_cost`, `reference`, `notes`, `created_at` | Riwayat stok awal, stok masuk (kulakan), dan stok keluar per jenis |
| **`sales`** | `id`, `invoice_no`, `sale_date`, `customer_name`, `total_amount`, `total_cost`, `gross_profit`, `paid_amount`, `status` (`paid`/`partial`/`credit`), `notes`, `created_at` | Header transaksi penjualan harian |
| **`sale_items`** | `id`, `sale_id`, `variant_id`, `qty`, `unit`, `sell_price`, `cost_price`, `subtotal_sell`, `subtotal_cost`, `gross_profit` | Detail barang/jenis per nota + snapshot harga jual & modal |
| **`sale_payments`** | `id`, `sale_id`, `payment_date`, `method` (`cash`/`transfer`/`qris`), `payment_type` (`full`/`dp`/`installment`), `amount`, `notes` | Rincian pembayaran (mendukung split payment & pelunasan bertahap) |
| **`expenses`** | `id`, `expense_date`, `category`, `description`, `amount`, `payment_method`, `created_at` | Pengeluaran operasional toko |
| **`users`** | `id`, `username`, `display_name`, `role`, `password_hash` | Login pengaman aplikasi |

---

## 5. Rekomendasi Arsitektur Teknis

- **Backend**: **Go (`chi`) + SQLite (`modernc.org/sqlite`, WAL mode)** — ringan, single binary, transaksi atomik untuk stok & pembayaran, dan mudah di-backup (1 file `.db`).
- **Frontend**: **React + TypeScript + Vite + Tailwind CSS** — *mobile-first* agar cepat dan nyaman dipakai langsung dari **HP** maupun **laptop**, dilengkapi fitur **Export Excel** (`.xlsx` via `exceljs`/`xlsx` atau `.csv`).
- **Keamanan**: Login akun staf/owner + HTTPS (`furnistock.yosua.web.id`).

---

## 6. Rencana Pengerjaan Bertahap

- **Tahap 1 — Fondasi & Data Barang**: Setup database, login, CRUD Data Barang (kode, kategori, merek, satuan, modal, harga jual acuan, stok awal), serta form Stok Masuk / Stok Keluar.
- **Tahap 2 — Penjualan Harian & Split Payment**: Form transaksi penjualan dengan harga jual fleksibel, multi-item dalam 1 nota, multi-pembayaran (Cash + Transfer + QRIS + DP + Piutang), dan pelunasan piutang.
- **Tahap 3 — Pengeluaran, Laporan & Ekspor Excel**: Input Pengeluaran Toko, Dashboard Laporan Harian & Laporan Akhir Bulan (termasuk Laba Bersih & Rekap Kategori), serta Ekspor Excel.
