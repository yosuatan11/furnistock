import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, username: string, password: string) {
  await page.goto('/')
  await page.locator('#login-u').fill(username)
  await page.locator('#login-p').fill(password)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await expect(page.locator('header')).toContainText('Ringkasan Toko')
}

test.describe('FurniStock E2E (Headless Chromium)', () => {
  test('TC-01: Login Owner & Dashboard Ringkasan Bento', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await expect(page.getByText('Penjualan Hari Ini', { exact: true })).toBeVisible()
    await expect(page.getByText('Total Nilai Stok', { exact: true })).toBeVisible()
    await expect(page.getByText('Piutang & Stok Menipis', { exact: true })).toBeVisible()
    await expect(page.getByText('Statistik Penjualan & Stok', { exact: true })).toBeVisible()
    await expect(page.getByText('Target Penjualan Bulan Ini', { exact: true })).toBeVisible()
    await expect(page.getByText('Aktivitas Terbaru', { exact: true })).toBeVisible()
    await expect(page.getByText('Barang Terlaris', { exact: true })).toBeVisible()
    await expect(page.getByText('Peringatan & Piutang', { exact: true })).toBeVisible()
  })

  test('TC-02: Kelola Kategori & Proteksi Hapus Kategori Terpakai', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Data Barang & Stok').click()
    await expect(page.getByRole('heading', { name: 'Data Barang & Stok' })).toBeVisible()

    // Refresh halaman harus tetap di Data Barang & Stok (/items tanpa #)
    expect(page.url()).toContain('/items')
    expect(page.url()).not.toContain('#')
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Data Barang & Stok' })).toBeVisible()

    // Uji Reset List mengosongkan pencarian & filter
    const searchInput = page.getByPlaceholder('Cari kode, nama, merek...')
    await searchInput.fill('tidak-ada-xyz')
    await page.getByRole('button', { name: 'Reset List' }).click()
    await expect(searchInput).toHaveValue('')

    await page.getByRole('button', { name: 'Kelola Kategori' }).click()
    await page.getByPlaceholder('Nama kategori baru...').fill('Meja Kerja E2E')
    await page.getByRole('button', { name: 'Tambah', exact: true }).click()
    await expect(page.getByText('Meja Kerja E2E (0 barang)')).toBeVisible()

    // Kategori yang masih dipakai barang harus tombol hapusnya disabled
    const springbedRow = page.locator('div', { hasText: /^Springbed \(\d+ barang\)$/ }).first()
    await expect(springbedRow.getByRole('button').last()).toBeDisabled()

    // Kategori baru (0 barang) bisa dihapus lewat ConfirmModal
    const newCatRow = page.locator('div', { hasText: /^Meja Kerja E2E \(0 barang\)$/ }).first()
    await newCatRow.getByRole('button', { name: '' }).last().click()
    await page.getByRole('button', { name: 'Ya, Hapus' }).click()
    await expect(page.getByText('Meja Kerja E2E (0 barang)')).toHaveCount(0)

    await page.getByRole('button', { name: 'Tutup' }).click()
  })

  test('TC-03: Tambah Barang, Stok Masuk Moving Average & Kartu Stok', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Data Barang & Stok').click()

    await page.getByRole('button', { name: 'Tambah Barang' }).click()
    const modal = page.locator('div.fixed', { hasText: 'Tambah Barang Baru' })
    await modal.getByPlaceholder('Contoh: Kursi Kayu Jati').fill('Meja Rias E2E')
    await modal.getByPlaceholder('Contoh: KRS-JAT-01').fill('MJR-E2E-01')
    const numInputs = modal.locator('input[type="number"]')
    await numInputs.nth(0).fill('1000000') // Harga Modal
    await numInputs.nth(1).fill('1500000') // Harga Jual
    await numInputs.nth(2).fill('2') // Stok Awal
    await modal.getByRole('button', { name: 'Simpan' }).click()

    const row = page.locator('tr', { hasText: 'MJR-E2E-01' })
    await expect(row).toBeVisible()

    // Stok masuk 2 unit @ 2.000.000 -> Moving Average = (2*1jt + 2*2jt)/4 = 1.500.000
    await row.getByRole('button', { name: '+ Masuk' }).click()
    const stockModal = page.locator('div.fixed', { hasText: 'Stok Masuk' })
    await stockModal.locator('input[type="number"]').nth(0).fill('2')
    await stockModal.locator('input[type="number"]').nth(1).fill('2000000')
    await expect(stockModal.getByText('Rp1.500.000')).toBeVisible()
    await stockModal.getByPlaceholder('SJ-001').fill('SJ-E2E-01')
    await stockModal.getByRole('button', { name: 'Simpan' }).click()

    await expect(row).toContainText('Rp1.500.000')

    // Cek Kartu Stok (Riwayat)
    await row.getByRole('button', { name: 'Riwayat' }).click()
    const histModal = page.locator('div.fixed', { hasText: 'Kartu Stok — MJR-E2E-01' })
    await expect(histModal).toBeVisible()
    await expect(histModal.getByRole('cell', { name: 'SJ-E2E-01' })).toBeVisible()
    await histModal.getByRole('button', { name: 'Tutup' }).click()
  })

  test('TC-04: Penjualan POS, Preset Pembayaran, Nota WA & Retur', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Penjualan Harian').click()

    await page.getByPlaceholder('Pelanggan Umum / Ibu Rina').fill('Pelanggan E2E')
    await page.getByPlaceholder('Ketik nama, jenis, atau kode barang untuk tambah...').fill('MJR-E2E-01')
    await page.locator('button', { hasText: 'MJR-E2E-01' }).first().click()

    await page.getByRole('button', { name: 'Lunas Cash' }).click()
    await page.getByRole('button', { name: 'Simpan Nota Penjualan' }).click()

    await expect(page.getByText('Nota Siap Kirim')).toBeVisible()
    await page.getByRole('button', { name: 'Tutup' }).click()

    const saleRow = page.locator('tr', { hasText: 'Pelanggan E2E' }).first()
    await expect(saleRow).toBeVisible()

    // Uji Retur lewat ConfirmModal
    await saleRow.getByRole('button', { name: 'Retur' }).click()
    await page.getByRole('button', { name: 'Ya, Retur Nota' }).click()
    await expect(saleRow).toContainText('Retur / Batal')
  })

  test('TC-05: Piutang DP, Pelunasan & Pengeluaran (Tambah + Hapus)', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Penjualan Harian').click()

    await page.getByPlaceholder('Pelanggan Umum / Ibu Rina').fill('Debitur E2E')
    await page.getByPlaceholder('Ketik nama, jenis, atau kode barang untuk tambah...').fill('MJR-E2E-01')
    await page.locator('button', { hasText: 'MJR-E2E-01' }).first().click()
    await page.getByRole('button', { name: 'DP / Sebagian' }).click()
    await page.getByRole('button', { name: 'Simpan Nota Penjualan' }).click()
    await expect(page.getByText('Nota Siap Kirim')).toBeVisible()
    await page.getByRole('button', { name: 'Tutup' }).click()

    // Masuk ke Piutang & Pengeluaran
    await page.getByTitle('Piutang & Pengeluaran').click()
    const piutangRow = page.locator('tr', { hasText: 'Debitur E2E' }).first()
    await expect(piutangRow).toBeVisible()

    await piutangRow.getByRole('button', { name: 'Pelunasan' }).click()
    await page.getByRole('button', { name: 'Simpan Pelunasan' }).click()
    await expect(page.locator('tr', { hasText: 'Debitur E2E' })).toHaveCount(0)

    // Catat Pengeluaran lalu Hapus lewat ConfirmModal
    await page.getByPlaceholder('Bensin armada kirim + uang kuli').fill('BBM E2E Test')
    await page.locator('input[type="number"]').last().fill('125000')
    await page.getByRole('button', { name: 'Simpan Pengeluaran' }).click()

    const expRow = page.locator('div', { hasText: 'BBM E2E Test' }).filter({ hasText: 'Hapus' }).first()
    await expect(expRow).toBeVisible()
    await expRow.getByRole('button', { name: 'Hapus' }).click()
    await page.getByRole('button', { name: 'Ya, Hapus' }).click()
    await expect(page.getByText('BBM E2E Test')).toHaveCount(0)
  })

  test('TC-06: Laporan Harian, Bulanan & Ekspor Excel (.xlsx)', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Laporan & Excel').click()

    await expect(page.getByText('Laporan Harian (')).toBeVisible()
    await expect(page.getByText('Laporan Akhir Bulan (')).toBeVisible()
    await expect(page.getByText('Laba Bersih Bulanan', { exact: true })).toBeVisible()

    // Verifikasi download endpoint .xlsx langsung via session browser
    const itemsRes = await page.request.get('/api/export/items.xlsx')
    expect(itemsRes.status()).toBe(200)
    expect(itemsRes.headers()['content-type']).toContain('spreadsheetml.sheet')

    const repRes = await page.request.get('/api/export/report.xlsx')
    expect(repRes.status()).toBe(200)
    expect(repRes.headers()['content-type']).toContain('spreadsheetml.sheet')
  })

  test('TC-07: Manajemen Staf & Modal Ganti Password', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Manajemen Staf').click()

    await page.getByPlaceholder('Nama Lengkap').fill('Staf E2E')
    await page.getByPlaceholder('Username').fill('staf_e2e')
    await page.getByPlaceholder('Password').fill('rahasia123')
    await page.getByRole('button', { name: '+ Tambah Staf' }).click()

    const stafRow = page.locator('tr', { hasText: 'staf_e2e' })
    await expect(stafRow).toBeVisible()
    await stafRow.getByRole('button', { name: 'Hapus' }).click()
    await page.getByRole('button', { name: 'Ya, Hapus' }).click()
    await expect(page.locator('tr', { hasText: 'staf_e2e' })).toHaveCount(0)

    // Uji modal Ganti Password (password lama salah -> pesan error)
    await page.getByTitle('Ganti Password').click()
    const pwModal = page.locator('form', { hasText: 'Ganti Password' })
    await pwModal.locator('input[type="password"]').nth(0).fill('salah123')
    await pwModal.locator('input[type="password"]').nth(1).fill('baru1234')
    const pwResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/auth/password') && res.request().method() === 'PUT'
    )
    await pwModal.getByRole('button', { name: 'Simpan' }).click()
    const pwRes = await pwResPromise
    expect(pwRes.status()).toBe(400)
    await pwModal.getByRole('button', { name: 'Batal' }).click()
  })

  test('TC-08: Role Staff (kasir) Menyembunyikan Harga Modal & Laporan Owner', async ({ page }) => {
    await login(page, 'kasir', 'kasir123')

    await page.getByTitle('Data Barang & Stok').click()
    await expect(page.locator('th', { hasText: 'Modal' })).toHaveCount(0)

    await page.getByTitle('Laporan & Excel').click()
    await expect(page.getByText('Akses Terbatas')).toBeVisible()

    // Staff tidak bisa lihat Kelola Kategori di Piutang & Pengeluaran
    await page.getByTitle('Piutang & Pengeluaran').click()
    await expect(page.getByRole('button', { name: 'Kelola Kategori' })).toHaveCount(0)
  })

  test('TC-09: CRUD Kategori Pengeluaran (Soft Delete + Restore + Histori Aman)', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Piutang & Pengeluaran').click()

    await page.getByRole('button', { name: 'Kelola Kategori' }).click()
    const modal = page.locator('div.fixed', { hasText: 'Kategori Pengeluaran' })
    await expect(modal).toBeVisible()

    // Tambah kategori baru
    await modal.getByPlaceholder('Nama kategori pengeluaran...').fill('Pemasaran E2E')
    await modal.getByRole('button', { name: 'Tambah' }).click()
    await expect(modal.getByText('Pemasaran E2E')).toBeVisible()

    // Rename kategori (Opsi A)
    const row = modal.locator('div', { hasText: /^Pemasaran E2E$/ }).first()
    await row.getByTitle('Ubah nama kategori').click()
    await modal.locator('input[type="text"]').nth(1).fill('Iklan E2E')
    await modal.getByTitle('Simpan').click()
    await expect(modal.getByText('Iklan E2E')).toBeVisible()
    await modal.getByRole('button', { name: 'Tutup' }).click()

    // Catat pengeluaran dengan kategori baru
    await page.locator('select').first().selectOption('Iklan E2E')
    await page.getByPlaceholder('Bensin armada kirim + uang kuli').fill('Pasang Spanduk E2E')
    await page.locator('input[type="number"]').last().fill('50000')
    await page.getByRole('button', { name: 'Simpan Pengeluaran' }).click()
    await expect(page.getByText('Pasang Spanduk E2E')).toBeVisible()

    // Soft delete "Iklan E2E" -> hilang dari dropdown, histori tetap ada
    await page.getByRole('button', { name: 'Kelola Kategori' }).click()
    const row2 = modal.locator('div', { hasText: /^Iklan E2E$/ }).first()
    await row2.getByTitle('Soft delete kategori').click()
    await page.getByRole('button', { name: 'Ya, Nonaktifkan' }).click()
    await expect(modal.getByText('Iklan E2E')).toHaveCount(0)
    await modal.getByRole('button', { name: 'Tutup' }).click()
    await expect(page.getByText('Pasang Spanduk E2E')).toBeVisible()

    // Tambah lagi nama sama -> otomatis restore
    await page.getByRole('button', { name: 'Kelola Kategori' }).click()
    await modal.getByPlaceholder('Nama kategori pengeluaran...').fill('Iklan E2E')
    await modal.getByRole('button', { name: 'Tambah' }).click()
    await expect(modal.getByText('Iklan E2E')).toBeVisible()
    await modal.getByRole('button', { name: 'Tutup' }).click()
  })

  test('TC-10: Sticky Page Title, Mobile Bottom Nav Icons & Multibahasa (ID/EN)', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')

    // Sticky page title di header
    await expect(page.locator('header')).toContainText('Ringkasan Toko')
    await page.getByTitle('Data Barang & Stok').click()
    await expect(page.locator('header')).toContainText('Data Barang & Stok')

    // Switch bahasa ID -> EN & cek persistensi setelah reload
    await page.getByRole('button', { name: 'Switch to English' }).click()
    await expect(page.locator('header')).toContainText('Items & Inventory')
    await page.reload()
    await expect(page.locator('header')).toContainText('Items & Inventory')

    // Mobile viewport: bottom nav punya ikon SVG & tabel barang berganti jadi list card
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator('nav svg')).toHaveCount(6)
    await expect(page.locator('table')).toBeHidden()
    await expect(page.locator('.md\\:hidden').getByRole('button', { name: '+ Masuk' }).first()).toBeVisible()

    // Kembalikan ke ID
    await page.getByRole('button', { name: 'Ganti ke Bahasa Indonesia' }).click()
    await expect(page.locator('header')).toContainText('Data Barang & Stok')
  })

  test('TC-11: Penjualan Kredit (No Blank Crash) & Mobile Overflow Audit', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Penjualan Harian').click()

    await page.getByPlaceholder('Pelanggan Umum / Ibu Rina').fill('Pelanggan Kredit E2E')
    await page.getByPlaceholder('Ketik nama, jenis, atau kode barang untuk tambah...').fill('MJR-E2E-01')
    await page.locator('button', { hasText: 'MJR-E2E-01' }).first().click()
    await page.getByRole('button', { name: 'Kredit / Piutang' }).click()
    await page.getByRole('button', { name: 'Simpan Nota Penjualan' }).click()

    // Harus muncul Nota Siap Kirim (bukan blank screen!)
    await expect(page.getByText('Nota Siap Kirim')).toBeVisible()
    await page.getByRole('button', { name: 'Tutup' }).click()
    await expect(page.locator('tr', { hasText: 'Pelanggan Kredit E2E' }).first()).toBeVisible()

    // Audit mobile overflow di semua menu pada viewport 390x844 + cek form Tambah Barang 1 kolom
    await page.setViewportSize({ width: 390, height: 844 })
    for (const navLabel of ['Ringkas', 'Barang', 'Jual', 'Piutang', 'Laporan', 'Staf']) {
      await page.locator('nav').getByRole('button', { name: navLabel }).click()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(overflow, `Mobile horizontal overflow detected on tab ${navLabel}`).toBe(false)
    }

    // Verifikasi form Tambah Barang 1 kolom di HP (390x844)
    await page.locator('nav').getByRole('button', { name: 'Barang' }).click()
    await page.getByRole('button', { name: 'Tambah Barang' }).click()
    const addModal = page.locator('div.fixed', { hasText: 'Tambah Barang Baru' })
    const numBoxes = await addModal.locator('input[type="number"]').evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().y)
    )
    expect(numBoxes[1]).toBeGreaterThan(numBoxes[0])
    expect(numBoxes[2]).toBeGreaterThan(numBoxes[1])
    await addModal.getByRole('button', { name: 'Batal' }).click()
  })

  test('TC-12: Arsip Barang & Pulihkan dari Tab Arsip', async ({ page }) => {
    await login(page, 'admin', 'furnistock123')
    await page.getByTitle('Data Barang & Stok').click()

    // Edit MJR-E2E-01 (pernah terjual) -> Hapus/Arsipkan
    const row = page.locator('tr', { hasText: 'MJR-E2E-01' })
    await expect(row).toBeVisible()
    await row.getByRole('button', { name: 'Edit' }).click()
    await page.getByRole('button', { name: 'Hapus Barang' }).click()
    await page.getByRole('button', { name: 'Ya, Hapus' }).click()
    await expect(page.locator('tr', { hasText: 'MJR-E2E-01' })).toHaveCount(0)

    // Buka tab Arsip -> Pulihkan MJR-E2E-01
    await page.getByRole('button', { name: 'Arsip', exact: true }).click()
    const archRow = page.locator('tr', { hasText: 'MJR-E2E-01' })
    await expect(archRow).toBeVisible()
    await archRow.getByRole('button', { name: 'Pulihkan' }).click()
    await expect(page.locator('tr', { hasText: 'MJR-E2E-01' })).toHaveCount(0)

    // Kembali ke tab Aktif -> MJR-E2E-01 ada lagi
    await page.getByRole('button', { name: 'Aktif', exact: true }).click()
    await expect(page.locator('tr', { hasText: 'MJR-E2E-01' })).toBeVisible()
  })
})
