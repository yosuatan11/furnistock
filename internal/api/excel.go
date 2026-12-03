package api

import (
	"fmt"
	"net/http"
	"time"

	"github.com/xuri/excelize/v2"
)

func (h *Handler) exportItemsXLSX(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	isOwner := u.Role == "owner"

	products, err := h.store.ListProducts(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}

	f := excelize.NewFile()
	defer f.Close()

	sheet := "Stok Barang"
	f.SetSheetName("Sheet1", sheet)

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "#FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#5C4033"}, Pattern: 1},
		Alignment: &excelize.Alignment{Vertical: "center"},
	})
	currencyStyle, _ := f.NewStyle(&excelize.Style{NumFmt: 3})

	headers := []string{"Kode", "Produk", "Varian", "Kategori", "Satuan", "Stok Awal", "Masuk", "Keluar", "Stok Saat Ini", "Harga Jual Default"}
	if isOwner {
		headers = append(headers, "Harga Modal (Avg)", "Nilai Stok Modal")
	}

	for i, title := range headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue(sheet, cell, title)
		f.SetCellStyle(sheet, cell, cell, headerStyle)
	}

	row := 2
	for _, p := range products {
		for _, v := range p.Variants {
			f.SetCellValue(sheet, fmt.Sprintf("A%d", row), v.Code)
			f.SetCellValue(sheet, fmt.Sprintf("B%d", row), p.Name)
			f.SetCellValue(sheet, fmt.Sprintf("C%d", row), v.VariantName)
			f.SetCellValue(sheet, fmt.Sprintf("D%d", row), p.Category)
			f.SetCellValue(sheet, fmt.Sprintf("E%d", row), p.Unit)
			f.SetCellValue(sheet, fmt.Sprintf("F%d", row), v.InitialStock)
			f.SetCellValue(sheet, fmt.Sprintf("G%d", row), v.StockIn)
			f.SetCellValue(sheet, fmt.Sprintf("H%d", row), v.StockOut)
			f.SetCellValue(sheet, fmt.Sprintf("I%d", row), v.CurrentStock)
			f.SetCellValue(sheet, fmt.Sprintf("J%d", row), v.DefaultSellPrice)
			f.SetCellStyle(sheet, fmt.Sprintf("J%d", row), fmt.Sprintf("J%d", row), currencyStyle)

			if isOwner {
				f.SetCellValue(sheet, fmt.Sprintf("K%d", row), v.CostPrice)
				f.SetCellValue(sheet, fmt.Sprintf("L%d", row), int64(v.CurrentStock)*v.CostPrice)
				f.SetCellStyle(sheet, fmt.Sprintf("K%d", row), fmt.Sprintf("L%d", row), currencyStyle)
			}
			row++
		}
	}

	for i := range headers {
		col, _ := excelize.ColumnNumberToName(i + 1)
		f.SetColWidth(sheet, col, col, 16)
	}
	f.SetColWidth(sheet, "B", "B", 26)

	filename := fmt.Sprintf("furnistock-stok-%s.xlsx", time.Now().Format("2006-01-02"))
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	if err := f.Write(w); err != nil {
		writeErr(w, err)
	}
}

func (h *Handler) exportReportXLSX(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u.Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}

	date := r.URL.Query().Get("date")
	if date == "" {
		date = time.Now().Format("2006-01-02")
	}
	month := r.URL.Query().Get("month")
	if month == "" && len(date) >= 7 {
		month = date[:7]
	}

	daily, err := h.store.GetDailyReport(r.Context(), date)
	if err != nil {
		writeErr(w, err)
		return
	}
	monthly, err := h.store.GetMonthlyReport(r.Context(), month)
	if err != nil {
		writeErr(w, err)
		return
	}
	sales, err := h.store.ListSales(r.Context(), date, false)
	if err != nil {
		writeErr(w, err)
		return
	}
	expenses, err := h.store.ListExpenses(r.Context(), month)
	if err != nil {
		writeErr(w, err)
		return
	}

	f := excelize.NewFile()
	defer f.Close()

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Color: "#FFFFFF"},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"#5C4033"}, Pattern: 1},
	})
	currencyStyle, _ := f.NewStyle(&excelize.Style{NumFmt: 3})

	// Sheet 1: Ringkasan
	s1 := "Ringkasan"
	f.SetSheetName("Sheet1", s1)
	summaryRows := [][]any{
		{"Laporan Harian", daily.Date},
		{"Total Penjualan", daily.TotalSales},
		{"Unit Terjual", daily.TotalUnitsSold},
		{"Total Modal (HPP)", daily.TotalCost},
		{"Laba Kotor Harian", daily.GrossProfit},
		{"Kas Masuk Tunai (Penjualan Baru)", daily.NewSaleCash},
		{"Kas Masuk Transfer (Penjualan Baru)", daily.NewSaleTransfer},
		{"Kas Masuk QRIS (Penjualan Baru)", daily.NewSaleQRIS},
		{"Pelunasan Piutang Tunai", daily.SettlementCash},
		{"Pelunasan Piutang Transfer", daily.SettlementTransfer},
		{"Pelunasan Piutang QRIS", daily.SettlementQRIS},
		{"Total Kas Masuk Harian", daily.TotalCash + daily.TotalTransfer + daily.TotalQRIS},
		{"Piutang Baru Harian", daily.NewReceivable},
		{"Pengeluaran Operasional Harian", daily.TotalExpenses},
		{"", ""},
		{"Laporan Bulanan", monthly.Month},
		{"Total Penjualan Bulanan", monthly.TotalSales},
		{"Total Modal Bulanan", monthly.TotalCost},
		{"Laba Kotor Bulanan", monthly.GrossProfit},
		{"Total Pengeluaran Bulanan", monthly.TotalExpenses},
		{"Laba Bersih Bulanan", monthly.NetProfit},
		{"Piutang Belum Lunas (Bulan Ini)", monthly.TotalPiutang},
	}
	for i, rData := range summaryRows {
		row := i + 1
		f.SetCellValue(s1, fmt.Sprintf("A%d", row), rData[0])
		f.SetCellValue(s1, fmt.Sprintf("B%d", row), rData[1])
		if _, ok := rData[1].(int64); ok {
			f.SetCellStyle(s1, fmt.Sprintf("B%d", row), fmt.Sprintf("B%d", row), currencyStyle)
		}
	}
	f.SetColWidth(s1, "A", "A", 36)
	f.SetColWidth(s1, "B", "B", 22)

	// Sheet 2: Penjualan Harian
	s2 := "Penjualan Harian"
	f.NewSheet(s2)
	s2Headers := []string{"No Invoice", "Tanggal", "Pelanggan", "Total", "Modal", "Laba Kotor", "Terbayar", "Sisa Piutang", "Status"}
	for i, title := range s2Headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue(s2, cell, title)
		f.SetCellStyle(s2, cell, cell, headerStyle)
	}
	for i, s := range sales {
		row := i + 2
		f.SetCellValue(s2, fmt.Sprintf("A%d", row), s.InvoiceNo)
		f.SetCellValue(s2, fmt.Sprintf("B%d", row), s.SaleDate)
		f.SetCellValue(s2, fmt.Sprintf("C%d", row), s.CustomerName)
		f.SetCellValue(s2, fmt.Sprintf("D%d", row), s.TotalAmount)
		f.SetCellValue(s2, fmt.Sprintf("E%d", row), s.TotalCost)
		f.SetCellValue(s2, fmt.Sprintf("F%d", row), s.GrossProfit)
		f.SetCellValue(s2, fmt.Sprintf("G%d", row), s.PaidAmount)
		f.SetCellValue(s2, fmt.Sprintf("H%d", row), s.Remaining)
		f.SetCellValue(s2, fmt.Sprintf("I%d", row), s.Status)
		f.SetCellStyle(s2, fmt.Sprintf("D%d", row), fmt.Sprintf("H%d", row), currencyStyle)
	}
	f.SetColWidth(s2, "A", "I", 18)

	// Sheet 3: Per Kategori (Bulanan)
	s3 := "Per Kategori"
	f.NewSheet(s3)
	s3Headers := []string{"Kategori", "Unit Terjual", "Total Penjualan", "Laba Kotor"}
	for i, title := range s3Headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue(s3, cell, title)
		f.SetCellStyle(s3, cell, cell, headerStyle)
	}
	for i, c := range monthly.ByCategory {
		row := i + 2
		f.SetCellValue(s3, fmt.Sprintf("A%d", row), c.Category)
		f.SetCellValue(s3, fmt.Sprintf("B%d", row), c.QtySold)
		f.SetCellValue(s3, fmt.Sprintf("C%d", row), c.TotalSales)
		f.SetCellValue(s3, fmt.Sprintf("D%d", row), c.GrossProfit)
		f.SetCellStyle(s3, fmt.Sprintf("C%d", row), fmt.Sprintf("D%d", row), currencyStyle)
	}
	f.SetColWidth(s3, "A", "D", 22)

	// Sheet 4: Pengeluaran Bulanan
	s4 := "Pengeluaran"
	f.NewSheet(s4)
	s4Headers := []string{"Tanggal", "Kategori", "Keterangan", "Metode", "Nominal"}
	for i, title := range s4Headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue(s4, cell, title)
		f.SetCellStyle(s4, cell, cell, headerStyle)
	}
	for i, e := range expenses {
		row := i + 2
		f.SetCellValue(s4, fmt.Sprintf("A%d", row), e.ExpenseDate)
		f.SetCellValue(s4, fmt.Sprintf("B%d", row), e.Category)
		f.SetCellValue(s4, fmt.Sprintf("C%d", row), e.Description)
		f.SetCellValue(s4, fmt.Sprintf("D%d", row), e.PaymentMethod)
		f.SetCellValue(s4, fmt.Sprintf("E%d", row), e.Amount)
		f.SetCellStyle(s4, fmt.Sprintf("E%d", row), fmt.Sprintf("E%d", row), currencyStyle)
	}
	f.SetColWidth(s4, "A", "E", 20)

	filename := fmt.Sprintf("furnistock-laporan-%s.xlsx", month)
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	if err := f.Write(w); err != nil {
		writeErr(w, err)
	}
}
