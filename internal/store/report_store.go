package store

import (
	"context"
	"strings"
	"time"
)

func (s *SQLiteStore) GetDailyReport(ctx context.Context, date string) (DailyReport, error) {
	d := strings.TrimSpace(date)
	if d == "" {
		d = time.Now().Format("2006-01-02")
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
		m = time.Now().Format("2006-01")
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
