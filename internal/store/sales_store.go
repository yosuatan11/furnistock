package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
)

func (s *SQLiteStore) ListSales(ctx context.Context, dateFilter string, onlyReceivable bool) ([]Sale, error) {
	query := `
		SELECT id, invoice_no, sale_date, customer_name, customer_phone, due_date, total_amount, total_cost,
		       gross_profit, paid_amount, status, notes, created_by, created_at
		FROM sales
		WHERE 1=1
	`
	var args []any
	limit := " LIMIT 100"
	switch d := strings.TrimSpace(dateFilter); len(d) {
	case 0:
	case 7: // a whole month, "2026-12": every note in it
		query += " AND substr(sale_date, 1, 7) = ?"
		args = append(args, d)
		limit = ""
	default:
		query += " AND sale_date = ?"
		args = append(args, d)
	}
	if onlyReceivable {
		query += " AND status IN ('partial', 'credit') AND paid_amount < total_amount"
	}
	query += " ORDER BY id DESC" + limit

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var sales []Sale
	saleIdx := make(map[int64]int)
	for rows.Next() {
		var sa Sale
		if err := rows.Scan(
			&sa.ID, &sa.InvoiceNo, &sa.SaleDate, &sa.CustomerName, &sa.CustomerPhone, &sa.DueDate,
			&sa.TotalAmount, &sa.TotalCost, &sa.GrossProfit, &sa.PaidAmount,
			&sa.Status, &sa.Notes, &sa.CreatedBy, &sa.CreatedAt,
		); err != nil {
			return nil, err
		}
		sa.Remaining = sa.TotalAmount - sa.PaidAmount
		if sa.Remaining < 0 {
			sa.Remaining = 0
		}
		sa.Items = []SaleItem{}
		sa.Payments = []SalePayment{}
		saleIdx[sa.ID] = len(sales)
		sales = append(sales, sa)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(sales) == 0 {
		return []Sale{}, nil
	}

	// Load items for listed sales
	itemRows, err := s.db.QueryContext(ctx, `
		SELECT si.id, si.sale_id, si.variant_id, v.code, p.name, v.variant_name,
		       si.unit, si.qty, si.sell_price, si.cost_price, si.subtotal_sell, si.subtotal_cost, si.gross_profit
		FROM sale_items si
		JOIN product_variants v ON v.id = si.variant_id
		JOIN products p ON p.id = v.product_id
		ORDER BY si.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer itemRows.Close()
	for itemRows.Next() {
		var it SaleItem
		if err := itemRows.Scan(
			&it.ID, &it.SaleID, &it.VariantID, &it.VariantCode, &it.ProductName, &it.VariantName,
			&it.Unit, &it.Qty, &it.SellPrice, &it.CostPrice, &it.SubtotalSell, &it.SubtotalCost, &it.GrossProfit,
		); err != nil {
			return nil, err
		}
		if idx, ok := saleIdx[it.SaleID]; ok {
			sales[idx].Items = append(sales[idx].Items, it)
		}
	}
	if err := itemRows.Err(); err != nil {
		return nil, err
	}

	// Load payments for listed sales
	payRows, err := s.db.QueryContext(ctx, `
		SELECT id, sale_id, payment_date, method, payment_type, amount, notes, created_by, created_at
		FROM sale_payments
		ORDER BY id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer payRows.Close()
	for payRows.Next() {
		var pm SalePayment
		if err := payRows.Scan(
			&pm.ID, &pm.SaleID, &pm.PaymentDate, &pm.Method, &pm.PaymentType,
			&pm.Amount, &pm.Notes, &pm.CreatedBy, &pm.CreatedAt,
		); err != nil {
			return nil, err
		}
		if idx, ok := saleIdx[pm.SaleID]; ok {
			sales[idx].Payments = append(sales[idx].Payments, pm)
		}
	}
	return sales, payRows.Err()
}

func (s *SQLiteStore) CreateSale(ctx context.Context, in CreateSaleInput) (Sale, error) {
	if len(in.Items) == 0 {
		return Sale{}, ErrInvalidInput
	}
	saleDate := strings.TrimSpace(in.SaleDate)
	if saleDate == "" {
		saleDate = todayWIB()
	}
	customer := strings.TrimSpace(in.CustomerName)
	if customer == "" {
		customer = "Pelanggan Umum"
	}

	nowStr := time.Now().Format(time.RFC3339)
	invoiceNo := fmt.Sprintf("INV-%s-%d", invoiceDatePart(saleDate), time.Now().UnixMilli()%10000)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Sale{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var totalSell, totalCost int64
	var resolvedItems []SaleItem

	for _, reqItem := range in.Items {
		if reqItem.VariantID <= 0 || reqItem.Qty <= 0 || reqItem.SellPrice < 0 {
			return Sale{}, ErrInvalidInput
		}
		var code, pname, vname, unit string
		var costPrice int64
		var curStock int
		err := tx.QueryRowContext(ctx, `
			SELECT v.code, p.name, v.variant_name, p.unit, v.cost_price, v.current_stock
			FROM product_variants v
			JOIN products p ON p.id = v.product_id
			WHERE v.id = ?`, reqItem.VariantID,
		).Scan(&code, &pname, &vname, &unit, &costPrice, &curStock)
		if errors.Is(err, sql.ErrNoRows) {
			return Sale{}, ErrNotFound
		}
		if err != nil {
			return Sale{}, err
		}
		if curStock < reqItem.Qty {
			return Sale{}, ErrInsufficientStock
		}

		subSell := reqItem.SellPrice * int64(reqItem.Qty)
		subCost := costPrice * int64(reqItem.Qty)
		profit := subSell - subCost
		totalSell += subSell
		totalCost += subCost

		if _, err := tx.ExecContext(ctx,
			`UPDATE product_variants SET current_stock = current_stock - ? WHERE id = ?`,
			reqItem.Qty, reqItem.VariantID,
		); err != nil {
			return Sale{}, err
		}

		if _, err := tx.ExecContext(ctx, `
			INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at)
			VALUES (?, 'out', ?, ?, ?, ?, ?, ?)`,
			reqItem.VariantID, reqItem.Qty, costPrice, invoiceNo,
			"Penjualan ke "+customer, strings.TrimSpace(in.CreatedBy), nowStr,
		); err != nil {
			return Sale{}, err
		}

		resolvedItems = append(resolvedItems, SaleItem{
			VariantID:    reqItem.VariantID,
			VariantCode:  code,
			ProductName:  pname,
			VariantName:  vname,
			Unit:         unit,
			Qty:          reqItem.Qty,
			SellPrice:    reqItem.SellPrice,
			CostPrice:    costPrice,
			SubtotalSell: subSell,
			SubtotalCost: subCost,
			GrossProfit:  profit,
		})
	}

	var paidAmount int64
	for _, pm := range in.Payments {
		if pm.Amount > 0 {
			paidAmount += pm.Amount
		}
	}
	status := "credit"
	if paidAmount >= totalSell && totalSell > 0 {
		status = "paid"
	} else if paidAmount > 0 {
		status = "partial"
	}
	grossProfit := totalSell - totalCost

	res, err := tx.ExecContext(ctx, `
		INSERT INTO sales (invoice_no, sale_date, customer_name, customer_phone, due_date, total_amount, total_cost, gross_profit, paid_amount, status, notes, created_by, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		invoiceNo, saleDate, customer, strings.TrimSpace(in.CustomerPhone), strings.TrimSpace(in.DueDate), totalSell, totalCost, grossProfit, paidAmount, status,
		strings.TrimSpace(in.Notes), strings.TrimSpace(in.CreatedBy), nowStr,
	)
	if err != nil {
		return Sale{}, err
	}
	saleID, _ := res.LastInsertId()

	for i := range resolvedItems {
		it := &resolvedItems[i]
		it.SaleID = saleID
		ir, err := tx.ExecContext(ctx, `
			INSERT INTO sale_items (sale_id, variant_id, qty, unit, sell_price, cost_price, subtotal_sell, subtotal_cost, gross_profit)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			saleID, it.VariantID, it.Qty, it.Unit, it.SellPrice, it.CostPrice,
			it.SubtotalSell, it.SubtotalCost, it.GrossProfit,
		)
		if err != nil {
			return Sale{}, err
		}
		it.ID, _ = ir.LastInsertId()
	}

	savedPayments := []SalePayment{}
	for _, pm := range in.Payments {
		if pm.Amount <= 0 {
			continue
		}
		method := normalizeMethod(pm.Method)
		ptype := strings.TrimSpace(pm.PaymentType)
		if ptype == "" {
			if paidAmount >= totalSell {
				ptype = "full"
			} else {
				ptype = "dp"
			}
		}
		pr, err := tx.ExecContext(ctx, `
			INSERT INTO sale_payments (sale_id, payment_date, method, payment_type, amount, notes, created_by, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			saleID, saleDate, method, ptype, pm.Amount, strings.TrimSpace(pm.Notes),
			strings.TrimSpace(in.CreatedBy), nowStr,
		)
		if err != nil {
			return Sale{}, err
		}
		pid, _ := pr.LastInsertId()
		savedPayments = append(savedPayments, SalePayment{
			ID:          pid,
			SaleID:      saleID,
			PaymentDate: saleDate,
			Method:      method,
			PaymentType: ptype,
			Amount:      pm.Amount,
			Notes:       strings.TrimSpace(pm.Notes),
			CreatedBy:   strings.TrimSpace(in.CreatedBy),
			CreatedAt:   nowStr,
		})
	}

	if err := tx.Commit(); err != nil {
		return Sale{}, err
	}

	rem := totalSell - paidAmount
	if rem < 0 {
		rem = 0
	}
	return Sale{
		ID:            saleID,
		InvoiceNo:     invoiceNo,
		SaleDate:      saleDate,
		CustomerName:  customer,
		CustomerPhone: strings.TrimSpace(in.CustomerPhone),
		DueDate:       strings.TrimSpace(in.DueDate),
		TotalAmount:   totalSell,
		TotalCost:     totalCost,
		GrossProfit:   grossProfit,
		PaidAmount:    paidAmount,
		Remaining:     rem,
		Status:        status,
		Notes:         strings.TrimSpace(in.Notes),
		CreatedBy:     strings.TrimSpace(in.CreatedBy),
		CreatedAt:     nowStr,
		Items:         resolvedItems,
		Payments:      savedPayments,
	}, nil
}

func (s *SQLiteStore) AddSalePayment(ctx context.Context, in AddPaymentInput) (Sale, error) {
	if in.SaleID <= 0 || in.Amount <= 0 {
		return Sale{}, ErrInvalidInput
	}
	payDate := strings.TrimSpace(in.PaymentDate)
	if payDate == "" {
		payDate = todayWIB()
	}
	method := normalizeMethod(in.Method)
	nowStr := time.Now().Format(time.RFC3339)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Sale{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var totalAmount, paidAmount int64
	var status string
	err = tx.QueryRowContext(ctx, `SELECT total_amount, paid_amount, status FROM sales WHERE id = ?`, in.SaleID).
		Scan(&totalAmount, &paidAmount, &status)
	if errors.Is(err, sql.ErrNoRows) {
		return Sale{}, ErrNotFound
	}
	if err != nil {
		return Sale{}, err
	}
	if status == "void" {
		return Sale{}, ErrInvalidInput
	}

	newPaid := paidAmount + in.Amount
	nextStatus := "partial"
	if newPaid >= totalAmount {
		nextStatus = "paid"
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO sale_payments (sale_id, payment_date, method, payment_type, amount, notes, created_by, created_at)
		VALUES (?, ?, ?, 'installment', ?, ?, ?, ?)`,
		in.SaleID, payDate, method, in.Amount, strings.TrimSpace(in.Notes), strings.TrimSpace(in.CreatedBy), nowStr,
	); err != nil {
		return Sale{}, err
	}

	if _, err := tx.ExecContext(ctx,
		`UPDATE sales SET paid_amount = ?, status = ? WHERE id = ?`,
		newPaid, nextStatus, in.SaleID,
	); err != nil {
		return Sale{}, err
	}

	if err := tx.Commit(); err != nil {
		return Sale{}, err
	}

	sales, err := s.ListSales(ctx, "", false)
	if err != nil {
		return Sale{}, err
	}
	for _, sa := range sales {
		if sa.ID == in.SaleID {
			return sa, nil
		}
	}
	return Sale{}, ErrNotFound
}

func (s *SQLiteStore) VoidSale(ctx context.Context, saleID int64, reason string) (Sale, error) {
	if saleID <= 0 {
		return Sale{}, ErrInvalidInput
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Sale{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var invoiceNo, status string
	err = tx.QueryRowContext(ctx, `SELECT invoice_no, status FROM sales WHERE id = ?`, saleID).
		Scan(&invoiceNo, &status)
	if errors.Is(err, sql.ErrNoRows) {
		return Sale{}, ErrNotFound
	}
	if err != nil {
		return Sale{}, err
	}
	if status == "void" {
		return Sale{}, ErrInvalidInput
	}

	rows, err := tx.QueryContext(ctx, `SELECT variant_id, qty, cost_price FROM sale_items WHERE sale_id = ?`, saleID)
	if err != nil {
		return Sale{}, err
	}
	type voidItem struct {
		vid  int64
		qty  int
		cost int64
	}
	var toRestore []voidItem
	for rows.Next() {
		var vi voidItem
		if err := rows.Scan(&vi.vid, &vi.qty, &vi.cost); err != nil {
			_ = rows.Close()
			return Sale{}, err
		}
		toRestore = append(toRestore, vi)
	}
	_ = rows.Close()

	nowStr := time.Now().Format(time.RFC3339)
	for _, vi := range toRestore {
		if _, err := tx.ExecContext(ctx,
			`UPDATE product_variants SET current_stock = current_stock + ? WHERE id = ?`,
			vi.qty, vi.vid,
		); err != nil {
			return Sale{}, err
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at)
			VALUES (?, 'return', ?, ?, ?, ?, '', ?)`,
			vi.vid, vi.qty, vi.cost, "RETUR-"+invoiceNo, strings.TrimSpace(reason), nowStr,
		); err != nil {
			return Sale{}, err
		}
	}

	if _, err := tx.ExecContext(ctx, `UPDATE sales SET status = 'void' WHERE id = ?`, saleID); err != nil {
		return Sale{}, err
	}

	if err := tx.Commit(); err != nil {
		return Sale{}, err
	}

	sales, err := s.ListSales(ctx, "", false)
	if err != nil {
		return Sale{}, err
	}
	for _, sa := range sales {
		if sa.ID == saleID {
			return sa, nil
		}
	}
	return Sale{}, ErrNotFound
}

func (s *SQLiteStore) ListExpenses(ctx context.Context, monthFilter string) ([]Expense, error) {
	query := `
		SELECT id, expense_date, category, description, amount, payment_method, created_by, created_at
		FROM expenses
		WHERE 1=1
	`
	var args []any
	if strings.TrimSpace(monthFilter) != "" {
		query += " AND expense_date LIKE ?"
		args = append(args, strings.TrimSpace(monthFilter)+"%")
	}
	query += " ORDER BY expense_date DESC, id DESC LIMIT 100"

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []Expense
	for rows.Next() {
		var ex Expense
		if err := rows.Scan(
			&ex.ID, &ex.ExpenseDate, &ex.Category, &ex.Description,
			&ex.Amount, &ex.PaymentMethod, &ex.CreatedBy, &ex.CreatedAt,
		); err != nil {
			return nil, err
		}
		list = append(list, ex)
	}
	return list, rows.Err()
}

func (s *SQLiteStore) CreateExpense(ctx context.Context, in CreateExpenseInput) (Expense, error) {
	desc := strings.TrimSpace(in.Description)
	if desc == "" || in.Amount <= 0 {
		return Expense{}, ErrInvalidInput
	}
	expDate := strings.TrimSpace(in.ExpenseDate)
	if expDate == "" {
		expDate = todayWIB()
	}
	cat := strings.TrimSpace(in.Category)
	if cat == "" {
		cat = "Operasional"
	}
	method := normalizeMethod(in.PaymentMethod)
	nowStr := time.Now().Format(time.RFC3339)

	res, err := s.db.ExecContext(ctx, `
		INSERT INTO expenses (expense_date, category, description, amount, payment_method, created_by, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`,
		expDate, cat, desc, in.Amount, method, strings.TrimSpace(in.CreatedBy), nowStr,
	)
	if err != nil {
		return Expense{}, err
	}
	id, _ := res.LastInsertId()
	return Expense{
		ID:            id,
		ExpenseDate:   expDate,
		Category:      cat,
		Description:   desc,
		Amount:        in.Amount,
		PaymentMethod: method,
		CreatedBy:     strings.TrimSpace(in.CreatedBy),
		CreatedAt:     nowStr,
	}, nil
}

func (s *SQLiteStore) DeleteExpense(ctx context.Context, expenseID int64) error {
	if expenseID <= 0 {
		return ErrInvalidInput
	}
	res, err := s.db.ExecContext(ctx, `DELETE FROM expenses WHERE id = ?`, expenseID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *SQLiteStore) ListExpenseCategories(ctx context.Context) ([]ExpenseCategory, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, name, created_at
		FROM expense_categories
		WHERE deleted_at IS NULL
		ORDER BY id ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []ExpenseCategory
	for rows.Next() {
		var c ExpenseCategory
		if err := rows.Scan(&c.ID, &c.Name, &c.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func (s *SQLiteStore) CreateExpenseCategory(ctx context.Context, name string) (ExpenseCategory, error) {
	clean := strings.TrimSpace(name)
	if clean == "" {
		return ExpenseCategory{}, ErrInvalidInput
	}

	var existingID int64
	var deletedAt sql.NullString
	var createdAt string
	err := s.db.QueryRowContext(ctx,
		`SELECT id, deleted_at, created_at FROM expense_categories WHERE name = ? COLLATE NOCASE`, clean,
	).Scan(&existingID, &deletedAt, &createdAt)
	if err == nil {
		if !deletedAt.Valid {
			return ExpenseCategory{}, ErrDuplicateCode
		}
		// Restore soft-deleted category and normalize display casing
		if _, err := s.db.ExecContext(ctx,
			`UPDATE expense_categories SET deleted_at = NULL, name = ? WHERE id = ?`, clean, existingID,
		); err != nil {
			return ExpenseCategory{}, err
		}
		return ExpenseCategory{ID: existingID, Name: clean, CreatedAt: createdAt}, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return ExpenseCategory{}, err
	}

	nowStr := time.Now().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx,
		`INSERT INTO expense_categories (name, created_at) VALUES (?, ?)`, clean, nowStr,
	)
	if err != nil {
		return ExpenseCategory{}, err
	}
	id, _ := res.LastInsertId()
	return ExpenseCategory{ID: id, Name: clean, CreatedAt: nowStr}, nil
}

func (s *SQLiteStore) UpdateExpenseCategory(ctx context.Context, id int64, name string) (ExpenseCategory, error) {
	clean := strings.TrimSpace(name)
	if id <= 0 || clean == "" {
		return ExpenseCategory{}, ErrInvalidInput
	}
	res, err := s.db.ExecContext(ctx,
		`UPDATE expense_categories SET name = ? WHERE id = ? AND deleted_at IS NULL`, clean, id,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return ExpenseCategory{}, ErrDuplicateCode
		}
		return ExpenseCategory{}, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ExpenseCategory{}, ErrNotFound
	}
	var out ExpenseCategory
	err = s.db.QueryRowContext(ctx, `SELECT id, name, created_at FROM expense_categories WHERE id = ?`, id).
		Scan(&out.ID, &out.Name, &out.CreatedAt)
	return out, err
}

func (s *SQLiteStore) DeleteExpenseCategory(ctx context.Context, id int64) error {
	if id <= 0 {
		return ErrInvalidInput
	}
	nowStr := time.Now().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx,
		`UPDATE expense_categories SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL`, nowStr, id,
	)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func normalizeMethod(m string) string {
	switch strings.ToLower(strings.TrimSpace(m)) {
	case "transfer", "transfer bank":
		return "transfer"
	case "qris":
		return "qris"
	default:
		return "cash"
	}
}
