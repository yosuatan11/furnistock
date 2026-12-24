package store

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
)

func (s *SQLiteStore) GetDailyReport(ctx context.Context, date string) (DailyReport, error) {
	d := strings.TrimSpace(date)
	if d == "" {
		d = todayWIB()
	}

	rep := DailyReport{Date: d}

	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(total_amount), 0),
		       COALESCE(SUM(total_cost), 0),
		       COALESCE(SUM(gross_profit), 0),
		       COALESCE(SUM(CASE WHEN status IN ('partial', 'credit') AND total_amount > paid_amount THEN total_amount - paid_amount ELSE 0 END), 0)
		FROM sales
		WHERE sale_date = ? AND status != 'void'`, d,
	).Scan(&rep.TotalSales, &rep.TotalCost, &rep.GrossProfit, &rep.NewReceivable); err != nil {
		return DailyReport{}, err
	}

	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(si.qty), 0)
		FROM sale_items si
		JOIN sales s ON s.id = si.sale_id
		WHERE s.sale_date = ? AND s.status != 'void'`, d,
	).Scan(&rep.TotalUnitsSold); err != nil {
		return DailyReport{}, err
	}

	// Cash / Transfer / QRIS split between new sales today vs settlement of older receivables
	rows, err := s.db.QueryContext(ctx, `
		SELECT p.method,
		       CASE WHEN s.sale_date = ? THEN 1 ELSE 0 END AS is_new_sale,
		       COALESCE(SUM(p.amount), 0)
		FROM sale_payments p
		JOIN sales s ON s.id = p.sale_id
		WHERE p.payment_date = ? AND s.status != 'void'
		GROUP BY p.method, is_new_sale`, d, d,
	)
	if err != nil {
		return DailyReport{}, err
	}
	defer rows.Close()

	for rows.Next() {
		var method string
		var isNew int
		var amt int64
		if err := rows.Scan(&method, &isNew, &amt); err != nil {
			return DailyReport{}, err
		}
		switch method {
		case "cash":
			if isNew == 1 {
				rep.NewSaleCash += amt
			} else {
				rep.SettlementCash += amt
			}
		case "transfer":
			if isNew == 1 {
				rep.NewSaleTransfer += amt
			} else {
				rep.SettlementTransfer += amt
			}
		case "qris":
			if isNew == 1 {
				rep.NewSaleQRIS += amt
			} else {
				rep.SettlementQRIS += amt
			}
		}
	}
	if err := rows.Err(); err != nil {
		return DailyReport{}, err
	}

	rep.TotalCash = rep.NewSaleCash + rep.SettlementCash
	rep.TotalTransfer = rep.NewSaleTransfer + rep.SettlementTransfer
	rep.TotalQRIS = rep.NewSaleQRIS + rep.SettlementQRIS

	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(amount), 0)
		FROM expenses
		WHERE expense_date = ?`, d,
	).Scan(&rep.TotalExpenses); err != nil {
		return DailyReport{}, err
	}

	return rep, nil
}

func (s *SQLiteStore) GetMonthlyReport(ctx context.Context, month string) (MonthlyReport, error) {
	m := strings.TrimSpace(month)
	if m == "" {
		m = monthWIB()
	}
	like := m + "%"

	rep := MonthlyReport{Month: m, ByCategory: []CategorySales{}}

	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(total_amount), 0),
		       COALESCE(SUM(total_cost), 0),
		       COALESCE(SUM(gross_profit), 0),
		       COALESCE(SUM(CASE WHEN status IN ('partial', 'credit') AND total_amount > paid_amount THEN total_amount - paid_amount ELSE 0 END), 0)
		FROM sales
		WHERE sale_date LIKE ? AND status != 'void'`, like,
	).Scan(&rep.TotalSales, &rep.TotalCost, &rep.GrossProfit, &rep.TotalPiutang); err != nil {
		return MonthlyReport{}, err
	}

	payRows, err := s.db.QueryContext(ctx, `
		SELECT p.method, COALESCE(SUM(p.amount), 0)
		FROM sale_payments p
		JOIN sales s ON s.id = p.sale_id
		WHERE p.payment_date LIKE ? AND s.status != 'void'
		GROUP BY p.method`, like,
	)
	if err != nil {
		return MonthlyReport{}, err
	}
	defer payRows.Close()
	for payRows.Next() {
		var method string
		var amt int64
		if err := payRows.Scan(&method, &amt); err != nil {
			return MonthlyReport{}, err
		}
		switch method {
		case "cash":
			rep.TotalCash = amt
		case "transfer":
			rep.TotalTransfer = amt
		case "qris":
			rep.TotalQRIS = amt
		}
	}
	if err := payRows.Err(); err != nil {
		return MonthlyReport{}, err
	}

	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(amount), 0)
		FROM expenses
		WHERE expense_date LIKE ?`, like,
	).Scan(&rep.TotalExpenses); err != nil {
		return MonthlyReport{}, err
	}

	rep.NetProfit = rep.GrossProfit - rep.TotalExpenses

	catRows, err := s.db.QueryContext(ctx, `
		SELECT pr.category,
		       COALESCE(SUM(si.qty), 0) AS qty_sold,
		       COALESCE(SUM(si.subtotal_sell), 0) AS total_sales,
		       COALESCE(SUM(si.gross_profit), 0) AS gross_profit
		FROM sale_items si
		JOIN sales s ON s.id = si.sale_id
		JOIN product_variants v ON v.id = si.variant_id
		JOIN products pr ON pr.id = v.product_id
		WHERE s.sale_date LIKE ? AND s.status != 'void'
		GROUP BY pr.category
		ORDER BY total_sales DESC`, like,
	)
	if err != nil {
		return MonthlyReport{}, err
	}
	defer catRows.Close()
	for catRows.Next() {
		var cs CategorySales
		if err := catRows.Scan(&cs.Category, &cs.QtySold, &cs.TotalSales, &cs.GrossProfit); err != nil {
			return MonthlyReport{}, err
		}
		rep.ByCategory = append(rep.ByCategory, cs)
	}
	return rep, catRows.Err()
}

var idShortMonths = []string{"", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"}

// dateWIB mengembalikan tanggal kalender Asia/Jakarta untuk waktu t,
// apa pun zona waktu server. Nota dini hari WIB tidak boleh mundur
// ke tanggal UTC hari sebelumnya.
func dateWIB(t time.Time) string { return t.In(wibLocation()).Format("2006-01-02") }

func todayWIB() string { return dateWIB(time.Now()) }

func monthWIB() string { return time.Now().In(wibLocation()).Format("2006-01") }

// invoiceDatePart adalah potongan MMDD nomor nota dari tanggal WIB.
func invoiceDatePart(saleDate string) string {
	if len(saleDate) >= 10 {
		return saleDate[5:7] + saleDate[8:10]
	}
	return strings.ReplaceAll(saleDate, "-", "")
}

func wibLocation() *time.Location {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		return time.FixedZone("WIB", 7*3600)
	}
	return loc
}

func formatActivityTime(raw string, today string, loc *time.Location) (string, string) {
	if raw == "" {
		return "", ""
	}
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02 15:04:05", "2006-01-02"} {
		if t, err := time.Parse(layout, raw); err == nil {
			wt := t.In(loc)
			if wt.Format("2006-01-02") == today {
				return wt.Format("15:04"), wt.Format(time.RFC3339)
			}
			return wt.Format("02/01 15:04"), wt.Format(time.RFC3339)
		}
	}
	return raw, raw
}

func (s *SQLiteStore) SetMonthlyTarget(ctx context.Context, target int64) (int64, error) {
	if target <= 0 {
		return 0, ErrInvalidInput
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO settings (key, value) VALUES ('monthly_sales_target', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
		strconv.FormatInt(target, 10),
	)
	if err != nil {
		return 0, err
	}
	return target, nil
}

func (s *SQLiteStore) GetDashboardData(ctx context.Context, date, month string, isOwner bool) (DashboardData, error) {
	loc := wibLocation()
	nowWIB := time.Now().In(loc)

	d := strings.TrimSpace(date)
	if d == "" {
		d = nowWIB.Format("2006-01-02")
	}
	m := strings.TrimSpace(month)
	if m == "" && len(d) >= 7 {
		m = d[:7]
	}

	yesterday := ""
	if parsed, err := time.Parse("2006-01-02", d); err == nil {
		yesterday = parsed.AddDate(0, 0, -1).Format("2006-01-02")
	}

	out := DashboardData{
		Date:             d,
		Month:            m,
		MonthlyTarget:    50000000,
		MonthlyTrend:     []MonthlyTrendPoint{},
		TopProducts:      []TopProductItem{},
		RecentActivities: []RecentActivityItem{},
	}

	// Target from settings
	var targetStr string
	if err := s.db.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = 'monthly_sales_target'`).Scan(&targetStr); err == nil {
		if v, err := strconv.ParseInt(targetStr, 10, 64); err == nil && v > 0 {
			out.MonthlyTarget = v
			out.MonthlyTargetSet = true
		}
	} else if err != sql.ErrNoRows {
		return DashboardData{}, err
	}

	// Today's sales & yesterday's sales
	var todayGP int64
	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(total_amount), 0),
		       COUNT(*),
		       COALESCE(SUM(gross_profit), 0)
		FROM sales
		WHERE sale_date = ? AND status != 'void'`, d,
	).Scan(&out.TodaySales, &out.TodayInvoiceCount, &todayGP); err != nil {
		return DashboardData{}, err
	}
	if isOwner {
		out.TodayGrossProfit = todayGP
	}

	if yesterday != "" {
		_ = s.db.QueryRowContext(ctx, `
			SELECT COALESCE(SUM(total_amount), 0)
			FROM sales
			WHERE sale_date = ? AND status != 'void'`, yesterday,
		).Scan(&out.YesterdaySales)
	}

	// Month sales
	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(total_amount), 0), COUNT(*)
		FROM sales
		WHERE sale_date LIKE ? AND status != 'void'`, m+"%",
	).Scan(&out.MonthSales, &out.MonthInvoiceCount); err != nil {
		return DashboardData{}, err
	}

	// Stock summary
	var stockCostVal int64
	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(current_stock * cost_price), 0),
		       COALESCE(SUM(current_stock), 0),
		       COUNT(*),
		       COALESCE(SUM(CASE WHEN current_stock <= 2 THEN 1 ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN current_stock <= 0 THEN 1 ELSE 0 END), 0)
		FROM product_variants
		WHERE deleted_at IS NULL`,
	).Scan(&stockCostVal, &out.TotalStockUnits, &out.TotalProductCount, &out.LowStockCount, &out.OutOfStockCount); err != nil {
		return DashboardData{}, err
	}
	if isOwner {
		out.TotalStockValue = stockCostVal
	}

	// Active receivables
	if err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(total_amount - paid_amount), 0), COUNT(*)
		FROM sales
		WHERE status IN ('partial', 'credit') AND total_amount > paid_amount`,
	).Scan(&out.TotalReceivable, &out.ReceivableCount); err != nil {
		return DashboardData{}, err
	}

	// Today's cash / transfer / QRIS
	payRows, err := s.db.QueryContext(ctx, `
		SELECT p.method, COALESCE(SUM(p.amount), 0)
		FROM sale_payments p
		JOIN sales s ON s.id = p.sale_id
		WHERE p.payment_date = ? AND s.status != 'void'
		GROUP BY p.method`, d,
	)
	if err != nil {
		return DashboardData{}, err
	}
	for payRows.Next() {
		var method string
		var amt int64
		if err := payRows.Scan(&method, &amt); err != nil {
			payRows.Close()
			return DashboardData{}, err
		}
		switch method {
		case "cash":
			out.TodayCash = amt
		case "transfer":
			out.TodayTransfer = amt
		case "qris":
			out.TodayQRIS = amt
		}
	}
	payRows.Close()

	if isOwner {
		if err := s.db.QueryRowContext(ctx, `
			SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE expense_date = ?`, d,
		).Scan(&out.TodayExpenses); err != nil {
			return DashboardData{}, err
		}
	}

	// 8-month trend ending at m
	baseMonth, err := time.Parse("2006-01", m)
	if err != nil {
		baseMonth = nowWIB
	}
	trendMap := make(map[string]*MonthlyTrendPoint, 8)
	monthOrder := make([]string, 0, 8)
	for i := 7; i >= 0; i-- {
		mt := baseMonth.AddDate(0, -i, 0)
		key := mt.Format("2006-01")
		lbl := idShortMonths[int(mt.Month())]
		pt := &MonthlyTrendPoint{Month: key, Label: lbl}
		trendMap[key] = pt
		monthOrder = append(monthOrder, key)
	}
	minMonth := monthOrder[0] + "-01"

	salesTrendRows, err := s.db.QueryContext(ctx, `
		SELECT substr(sale_date, 1, 7) AS ym, COALESCE(SUM(total_amount), 0)
		FROM sales
		WHERE sale_date >= ? AND status != 'void'
		GROUP BY ym`, minMonth,
	)
	if err != nil {
		return DashboardData{}, err
	}
	for salesTrendRows.Next() {
		var ym string
		var amt int64
		if err := salesTrendRows.Scan(&ym, &amt); err == nil {
			if pt, ok := trendMap[ym]; ok {
				pt.SalesAmount = amt
			}
		}
	}
	salesTrendRows.Close()

	// Units sold are counted by invoice date from non-void sales, so backdated
	// invoices land in the right month and voided ones are excluded.
	soldRows, err := s.db.QueryContext(ctx, `
		SELECT substr(s.sale_date, 1, 7) AS ym, COALESCE(SUM(si.qty), 0)
		FROM sale_items si
		JOIN sales s ON s.id = si.sale_id
		WHERE s.sale_date >= ? AND s.status != 'void'
		GROUP BY ym`, minMonth,
	)
	if err != nil {
		return DashboardData{}, err
	}
	for soldRows.Next() {
		var ym string
		var qty int
		if err := soldRows.Scan(&ym, &qty); err == nil {
			if pt, ok := trendMap[ym]; ok {
				pt.StockOutQty = qty
			}
		}
	}
	soldRows.Close()

	// Stock received: non-void purchases counted by purchase date, so voided
	// purchases, opname adjustments, and backdated dates are accurate.
	stockTrendRows, err := s.db.QueryContext(ctx, `
		SELECT substr(p.purchase_date, 1, 7) AS ym, COALESCE(SUM(pi.qty), 0)
		FROM purchase_items pi
		JOIN purchases p ON p.id = pi.purchase_id
		WHERE p.purchase_date >= ? AND (p.voided_at IS NULL OR p.voided_at = '')
		GROUP BY ym`, minMonth,
	)
	if err != nil {
		return DashboardData{}, err
	}
	for stockTrendRows.Next() {
		var ym string
		var qty int
		if err := stockTrendRows.Scan(&ym, &qty); err == nil {
			if pt, ok := trendMap[ym]; ok {
				pt.StockInQty = qty
			}
		}
	}
	stockTrendRows.Close()

	for _, ym := range monthOrder {
		out.MonthlyTrend = append(out.MonthlyTrend, *trendMap[ym])
	}

	// Top products (current month first, fallback all-time if empty)
	loadTop := func(monthFilter string) ([]TopProductItem, error) {
		query := `
			SELECT si.variant_id, pr.name, v.variant_name, v.code,
			       COALESCE(SUM(si.qty), 0) AS qty_sold,
			       COALESCE(SUM(si.subtotal_sell), 0) AS total_sales
			FROM sale_items si
			JOIN sales s ON s.id = si.sale_id
			JOIN product_variants v ON v.id = si.variant_id
			JOIN products pr ON pr.id = v.product_id
			WHERE s.status != 'void'`
		var args []any
		if monthFilter != "" {
			query += ` AND s.sale_date LIKE ?`
			args = append(args, monthFilter+"%")
		}
		query += ` GROUP BY si.variant_id ORDER BY qty_sold DESC, total_sales DESC LIMIT 5`
		rows, err := s.db.QueryContext(ctx, query, args...)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		list := []TopProductItem{}
		for rows.Next() {
			var it TopProductItem
			if err := rows.Scan(&it.VariantID, &it.ProductName, &it.VariantName, &it.Code, &it.QtySold, &it.TotalSales); err != nil {
				return nil, err
			}
			list = append(list, it)
		}
		return list, rows.Err()
	}
	if top, err := loadTop(m); err == nil {
		out.TopProductsScope = "month"
		if len(top) > 0 {
			out.TopProducts = top
		} else if fallback, err := loadTop(""); err == nil {
			out.TopProducts = fallback
			if len(fallback) > 0 {
				out.TopProductsScope = "all"
			}
		}
	}

	// Recent activities (stock movements + sale payments)
	acts := []RecentActivityItem{}
	smRows, err := s.db.QueryContext(ctx, `
		SELECT sm.id, sm.type, sm.qty, pr.name, v.variant_name, sm.notes, sm.created_at
		FROM stock_movements sm
		JOIN product_variants v ON v.id = sm.variant_id
		JOIN products pr ON pr.id = v.product_id
		WHERE sm.type IN ('in', 'out', 'return')
		ORDER BY sm.id DESC
		LIMIT 6`,
	)
	if err == nil {
		for smRows.Next() {
			var id int64
			var mType, prodName, varName, notes, createdAt string
			var qty int
			if err := smRows.Scan(&id, &mType, &qty, &prodName, &varName, &notes, &createdAt); err == nil {
				tl, sortAt := formatActivityTime(createdAt, d, loc)
				kind := "stock_in"
				prefix := "Stok Masuk"
				if mType == "out" {
					kind = "stock_out"
					prefix = "Stok Keluar"
				} else if mType == "return" {
					kind = "stock_in"
					prefix = "Retur Barang"
				}
				sub := fmt.Sprintf("%d unit", qty)
				if notes != "" {
					sub += " · " + notes
				}
				acts = append(acts, RecentActivityItem{
					ID:        fmt.Sprintf("sm-%d", id),
					Kind:      kind,
					Title:     fmt.Sprintf("%s · %s (%s)", prefix, prodName, varName),
					Subtitle:  sub,
					TimeLabel: tl,
					SortAt:    sortAt,
				})
			}
		}
		smRows.Close()
	}

	spRows, err := s.db.QueryContext(ctx, `
		SELECT p.id, p.method, p.amount, p.payment_date, p.created_at,
		       s.customer_name, s.invoice_no, s.sale_date, s.status
		FROM sale_payments p
		JOIN sales s ON s.id = p.sale_id
		WHERE s.status != 'void'
		ORDER BY p.id DESC
		LIMIT 6`,
	)
	if err == nil {
		for spRows.Next() {
			var id, amt int64
			var method, payDate, createdAt, cust, inv, saleDate, status string
			if err := spRows.Scan(&id, &method, &amt, &payDate, &createdAt, &cust, &inv, &saleDate, &status); err == nil {
				tl, sortAt := formatActivityTime(createdAt, d, loc)
				kind := "sale"
				prefix := "Penjualan"
				if payDate != saleDate && status == "paid" {
					kind = "settlement"
					prefix = "Pelunasan"
				} else if status == "partial" || status == "credit" {
					kind = "dp"
					prefix = "DP / Cicilan"
				}
				if cust == "" {
					cust = "Pelanggan"
				}
				acts = append(acts, RecentActivityItem{
					ID:        fmt.Sprintf("sp-%d", id),
					Kind:      kind,
					Title:     fmt.Sprintf("%s · %s", prefix, cust),
					Subtitle:  fmt.Sprintf("%s · Rp %s (%s)", strings.ToUpper(method), formatIDRInt(amt), inv),
					TimeLabel: tl,
					SortAt:    sortAt,
				})
			}
		}
		spRows.Close()
	}

	sort.Slice(acts, func(i, j int) bool {
		return acts[i].SortAt > acts[j].SortAt
	})
	if len(acts) > 6 {
		acts = acts[:6]
	}
	out.RecentActivities = acts

	return out, nil
}

func formatIDRInt(n int64) string {
	s := strconv.FormatInt(n, 10)
	if len(s) <= 3 {
		return s
	}
	var b strings.Builder
	rem := len(s) % 3
	if rem > 0 {
		b.WriteString(s[:rem])
		if len(s) > rem {
			b.WriteByte('.')
		}
	}
	for i := rem; i < len(s); i += 3 {
		if i > rem {
			b.WriteByte('.')
		}
		b.WriteString(s[i : i+3])
	}
	return b.String()
}
