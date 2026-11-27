# Rancangan Aplikasi FurniStock

> Sistem pencatatan inventori dan mutasi stok khusus furniture (kursi, bangku, lemari, kasur, meja, dan perlengkapan interior lainnya).

---

## 1. Tujuan & Ruang Lingkup

FurniStock dirancang untuk menggantikan pencatatan manual (buku tulis / spreadsheet terpisah) agar tim gudang dan toko dapat:
1. **Mendaftarkan Master Barang** beserta spesifikasi khas furniture (kategori, material, finishing, dimensi, dan lokasi rak/zona gudang).
2. **Mencatat Barang Masuk** dari supplier/pengrajin dengan referensi surat jalan.
3. **Mencatat Barang Keluar** untuk pengiriman pelanggan, display showroom, atau retur.
4. **Memantau Stok Kritis** secara cepat sebelum item populer habis.

---

## 2. Arsitektur Informasi & Alur Pengguna (User Flow)

```text
[Master Data: Input Barang]
        │
        ├──► SKU terdaftar dengan stok awal & batas minimum
        │
        ▼
[Transaksi Harian]
  ├──► Barang Masuk  (+Qty) ──► Sumber: Supplier / Pengrajin + No. Surat Jalan
  └──► Barang Keluar (-Qty) ──► Tujuan: Pelanggan / Showroom + No. DO / Nota
        │
        ▼
[Ringkasan Gudang]
  ├──► Total SKU & Unit Fisik
  ├──► Peringatan Stok Menipis (Stok <= Minimum)
  └──► Log Mutasi Masuk & Keluar Terbaru
```

### Struktur Navigasi (4 Layar Utama)
1. **Ringkasan Gudang** — Gambaran cepat kondisi stok hari ini, daftar barang yang perlu restock, dan log mutasi terbaru.
2. **Katalog & Input Barang** — Daftar master furniture dengan filter kategori (`Kursi`, `Bangku`, `Lemari`, `Kasur`, `Meja`), pencarian SKU/nama, serta form/drawer **Input Barang Baru**.
3. **Barang Masuk** — Form pencatatan penerimaan barang dari supplier/workshop dan riwayat barang masuk.
4. **Barang Keluar** — Form pencatatan pengeluaran barang ke pelanggan/showroom dan riwayat barang keluar.

---

## 3. Rancangan Model Data (Konseptual)

| Entitas | Field Utama | Keterangan |
| :--- | :--- | :--- |
| **FurnitureItem** | `id`, `sku`, `nama`, `kategori`, `material`, `finishing`, `dimensi`, `lokasi_gudang`, `stok_saat_ini`, `stok_minimum`, `satuan` | Master data barang (contoh SKU: `KRS-JTI-014`) |
| **StockIn** | `id`, `kode_transaksi`, `item_id`, `jumlah`, `supplier`, `no_surat_jalan`, `tanggal`, `catatan` | Menambah `stok_saat_ini` |
| **StockOut** | `id`, `kode_transaksi`, `item_id`, `jumlah`, `tujuan`, `no_referensi`, `tanggal`, `catatan` | Mengurangi `stok_saat_ini` |

---

## 4. Sistem Desain UI/UX (Anti-AI-Slop)

Pendekatan visual: **Nordic Workshop / Architectural Ledger** — bersih, terstruktur, terasa seperti perangkat operasional gudang furniture modern, tanpa gradien mencolok atau dekorasi berlebihan.

- **Palet Warna**:
  - Canvas Utama: `#F7F5F0` (Warm Alabaster)
  - Permukaan Kartu / Tabel: `#FFFFFF` (Crisp Paper) dengan border `1px solid #E5E0D8`
  - Teks Utama: `#1C1917` (Deep Walnut)
  - Teks Sekunder: `#78716C` (Muted Stone)
  - Aksen Utama (CTA): `#9A3412` (Terracotta / Teak)
  - Semantik Masuk: `#15803D` (Forest Sage) dengan tint `#DCFCE7`
  - Semantik Keluar / Kritis: `#B91C1C` (Rust Red) dengan tint `#FEE2E2`
  - Semantik Peringatan Menipis: `#B45309` (Warm Amber) dengan tint `#FEF3C7`
- **Tipografi**:
  - UI & Heading: `Plus Jakarta Sans`
  - Kode SKU, Angka Stok, Tanggal: `JetBrains Mono` dengan `font-variant-numeric: tabular-nums` agar kolom angka sejajar rapi.
- **Prinsip UX**:
  - Setiap input form memiliki `<label>` eksplisit (bukan placeholder-only).
  - Ikon menggunakan SVG presisi (tanpa emoji).
  - Tabel responsif dengan wrapper `overflow-x-auto` dan highlight baris saat hover.
  - Kontras teks memenuhi WCAG AA.
