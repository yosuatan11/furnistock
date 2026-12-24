package store

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"
)

func (s *SQLiteStore) ListCategories(ctx context.Context) ([]Category, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT c.id, c.name,
		       COALESCE((SELECT COUNT(*) FROM products p WHERE p.category = c.name), 0) AS product_count,
		       c.created_at
		FROM categories c
		ORDER BY c.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var list []Category
	for rows.Next() {
		var c Category
		if err := rows.Scan(&c.ID, &c.Name, &c.ProductCount, &c.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func (s *SQLiteStore) CreateCategory(ctx context.Context, name string) (Category, error) {
	clean := strings.TrimSpace(name)
	if clean == "" {
		return Category{}, ErrInvalidInput
	}
	nowStr := time.Now().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx, `INSERT INTO categories (name, created_at) VALUES (?, ?)`, clean, nowStr)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE constraint failed") {
			return Category{}, ErrDuplicateCode
		}
		return Category{}, err
	}
	id, _ := res.LastInsertId()
	return Category{ID: id, Name: clean, CreatedAt: nowStr}, nil
}

func (s *SQLiteStore) DeleteCategory(ctx context.Context, id int64) error {
	var name string
	err := s.db.QueryRowContext(ctx, `SELECT name FROM categories WHERE id = ?`, id).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM products WHERE category = ?`, name).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return ErrCategoryInUse
	}

	_, err = s.db.ExecContext(ctx, `DELETE FROM categories WHERE id = ?`, id)
	return err
}

func (s *SQLiteStore) UpdateCategory(ctx context.Context, id int64, name string) (Category, error) {
	clean := strings.TrimSpace(name)
	if id <= 0 || clean == "" {
		return Category{}, ErrInvalidInput
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Category{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var oldName, createdAt string
	err = tx.QueryRowContext(ctx, `SELECT name, created_at FROM categories WHERE id = ?`, id).Scan(&oldName, &createdAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Category{}, ErrNotFound
	}
	if err != nil {
		return Category{}, err
	}

	if _, err := tx.ExecContext(ctx, `UPDATE categories SET name = ? WHERE id = ?`, clean, id); err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return Category{}, ErrDuplicateCode
		}
		return Category{}, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE products SET category = ? WHERE category = ?`, clean, oldName); err != nil {
		return Category{}, err
	}
	if err := tx.Commit(); err != nil {
		return Category{}, err
	}
	return Category{ID: id, Name: clean, CreatedAt: createdAt}, nil
}

func (s *SQLiteStore) DeleteVariant(ctx context.Context, variantID int64) error {
	if variantID <= 0 {
		return ErrInvalidInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var productID int64
	var curStock int
	err = tx.QueryRowContext(ctx, `SELECT product_id, current_stock FROM product_variants WHERE id = ? AND deleted_at IS NULL`, variantID).Scan(&productID, &curStock)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	var saleCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM sale_items WHERE variant_id = ?`, variantID).Scan(&saleCount); err != nil {
		return err
	}

	// If variant has sales history or remaining stock, soft-delete (archive) so audit & invoices stay intact.
	if saleCount > 0 || curStock > 0 {
		nowStr := time.Now().Format(time.RFC3339)
		if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET deleted_at = ? WHERE id = ?`, nowStr, variantID); err != nil {
			return err
		}
		return tx.Commit()
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM stock_movements WHERE variant_id = ?`, variantID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM product_variants WHERE id = ?`, variantID); err != nil {
		return err
	}

	var rem int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM product_variants WHERE product_id = ?`, productID).Scan(&rem); err != nil {
		return err
	}
	if rem == 0 {
		if _, err := tx.ExecContext(ctx, `DELETE FROM products WHERE id = ?`, productID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *SQLiteStore) ListArchivedVariants(ctx context.Context) ([]ProductVariant, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT v.id, v.product_id, p.name, p.category, p.brand, p.unit,
		       v.code, v.variant_name, v.cost_price, v.default_sell_price,
		       v.initial_stock,
		       COALESCE((SELECT SUM(qty) FROM stock_movements m WHERE m.variant_id = v.id AND m.type = 'in'), 0),
		       COALESCE((SELECT SUM(CASE WHEN m.type = 'out' THEN m.qty WHEN m.type = 'return' THEN -m.qty ELSE 0 END) FROM stock_movements m WHERE m.variant_id = v.id), 0),
		       v.current_stock, v.created_at
		FROM product_variants v
		JOIN products p ON p.id = v.product_id
		WHERE v.deleted_at IS NOT NULL
		ORDER BY v.deleted_at DESC, v.id DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []ProductVariant
	for rows.Next() {
		var v ProductVariant
		if err := rows.Scan(
			&v.ID, &v.ProductID, &v.ProductName, &v.Category, &v.Brand, &v.Unit,
			&v.Code, &v.VariantName, &v.CostPrice, &v.DefaultSellPrice,
			&v.InitialStock, &v.StockIn, &v.StockOut, &v.CurrentStock, &v.CreatedAt,
		); err != nil {
			return nil, err
		}
		list = append(list, v)
	}
	return list, rows.Err()
}

func (s *SQLiteStore) RestoreVariant(ctx context.Context, variantID int64) (ProductVariant, error) {
	if variantID <= 0 {
		return ProductVariant{}, ErrInvalidInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return ProductVariant{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var productID int64
	var rawVals string
	err = tx.QueryRowContext(ctx, `SELECT product_id, option_values FROM product_variants WHERE id = ? AND deleted_at IS NOT NULL`, variantID).Scan(&productID, &rawVals)
	if errors.Is(err, sql.ErrNoRows) {
		return ProductVariant{}, ErrNotFound
	}
	if err != nil {
		return ProductVariant{}, err
	}

	opts, err := loadProductOptions(ctx, tx, productID)
	if err != nil {
		return ProductVariant{}, err
	}
	if len(opts) > 0 {
		if vals := decodeValues(rawVals); len(vals) > 0 {
			cleaned, err := cleanValues(opts, vals)
			if err != nil {
				return ProductVariant{}, err
			}
			combos, err := activeCombos(ctx, tx, productID)
			if err != nil {
				return ProductVariant{}, err
			}
			if _, dup := combos[comboKey(cleaned)]; dup {
				return ProductVariant{}, invalidf("varian %s sudah ada yang aktif", composeVariantName(cleaned))
			}
		}
	}

	res, err := tx.ExecContext(ctx, `UPDATE product_variants SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL`, variantID)
	if err != nil {
		return ProductVariant{}, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ProductVariant{}, ErrNotFound
	}
	if err := tx.Commit(); err != nil {
		return ProductVariant{}, err
	}

	var out ProductVariant
	var rawOutVals string
	err = s.db.QueryRowContext(ctx, `
		SELECT v.id, v.product_id, p.name, p.category, p.brand, p.unit,
		       v.code, v.variant_name, v.cost_price, v.default_sell_price,
		       v.initial_stock,
		       COALESCE((SELECT SUM(qty) FROM stock_movements m WHERE m.variant_id = v.id AND m.type = 'in'), 0),
		       COALESCE((SELECT SUM(CASE WHEN m.type = 'out' THEN m.qty WHEN m.type = 'return' THEN -m.qty ELSE 0 END) FROM stock_movements m WHERE m.variant_id = v.id), 0),
		       v.current_stock, v.created_at, v.option_values
		FROM product_variants v
		JOIN products p ON p.id = v.product_id
		WHERE v.id = ?`, variantID,
	).Scan(
		&out.ID, &out.ProductID, &out.ProductName, &out.Category, &out.Brand, &out.Unit,
		&out.Code, &out.VariantName, &out.CostPrice, &out.DefaultSellPrice,
		&out.InitialStock, &out.StockIn, &out.StockOut, &out.CurrentStock, &out.CreatedAt, &rawOutVals,
	)
	if err != nil {
		return ProductVariant{}, err
	}
	out.OptionValues = decodeValues(rawOutVals)
	return out, nil
}

func (s *SQLiteStore) ListProducts(ctx context.Context) ([]Product, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, name, category, brand, unit, created_at, options
		FROM products
		ORDER BY id DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var products []Product
	prodIdx := make(map[int64]int)
	for rows.Next() {
		var p Product
		var rawOpts string
		if err := rows.Scan(&p.ID, &p.Name, &p.Category, &p.Brand, &p.Unit, &p.CreatedAt, &rawOpts); err != nil {
			return nil, err
		}
		p.Options = decodeOptions(rawOpts)
		p.Variants = []ProductVariant{}
		prodIdx[p.ID] = len(products)
		products = append(products, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	vRows, err := s.db.QueryContext(ctx, `
		SELECT v.id, v.product_id, p.name, p.category, p.brand, p.unit,
		       v.code, v.variant_name, v.cost_price, v.default_sell_price,
		       v.initial_stock,
		       COALESCE((SELECT SUM(qty) FROM stock_movements m WHERE m.variant_id = v.id AND m.type = 'in'), 0) AS stock_in,
		       COALESCE((SELECT SUM(CASE WHEN m.type = 'out' THEN m.qty WHEN m.type = 'return' THEN -m.qty ELSE 0 END) FROM stock_movements m WHERE m.variant_id = v.id), 0) AS stock_out,
		       v.current_stock, v.created_at, v.option_values
		FROM product_variants v
		JOIN products p ON p.id = v.product_id
		WHERE v.deleted_at IS NULL
		ORDER BY v.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer vRows.Close()

	for vRows.Next() {
		var v ProductVariant
		var rawVals string
		if err := vRows.Scan(
			&v.ID, &v.ProductID, &v.ProductName, &v.Category, &v.Brand, &v.Unit,
			&v.Code, &v.VariantName, &v.CostPrice, &v.DefaultSellPrice,
			&v.InitialStock, &v.StockIn, &v.StockOut, &v.CurrentStock, &v.CreatedAt, &rawVals,
		); err != nil {
			return nil, err
		}
		v.OptionValues = decodeValues(rawVals)
		if idx, ok := prodIdx[v.ProductID]; ok {
			products[idx].Variants = append(products[idx].Variants, v)
		}
	}
	if err := vRows.Err(); err != nil {
		return nil, err
	}

	active := make([]Product, 0, len(products))
	for _, p := range products {
		if len(p.Variants) > 0 {
			active = append(active, p)
		}
	}
	return active, nil
}

func (s *SQLiteStore) CreateProduct(ctx context.Context, in CreateProductInput) (Product, error) {
	name := strings.TrimSpace(in.Name)
	cat := strings.TrimSpace(in.Category)
	brand := strings.TrimSpace(in.Brand)
	unit := strings.TrimSpace(in.Unit)
	if name == "" || cat == "" {
		return Product{}, ErrInvalidInput
	}
	if unit == "" {
		unit = "Unit"
	}
	opts, err := normalizeOptions(in.Options)
	if err != nil {
		return Product{}, err
	}
	list := in.Variants
	if len(list) == 0 {
		// Single-variant form: the variant fields sit on the product input itself.
		vname := strings.TrimSpace(in.VariantName)
		if vname == "" {
			vname = "Standard"
		}
		list = []CreateVariantInput{{Code: in.Code, VariantName: vname, CostPrice: in.CostPrice, DefaultSellPrice: in.DefaultSellPrice, InitialStock: in.InitialStock}}
	}
	if len(opts) > 0 && len(in.Variants) == 0 {
		return Product{}, invalidf("pilih minimal satu kombinasi varian")
	}
	if len(list) > 200 {
		return Product{}, invalidf("maksimal 200 varian sekaligus")
	}

	nowStr := time.Now().Format(time.RFC3339)
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Product{}, err
	}
	defer func() { _ = tx.Rollback() }()

	pr, err := tx.ExecContext(ctx,
		`INSERT INTO products (name, category, brand, unit, created_at, options) VALUES (?, ?, ?, ?, ?, ?)`,
		name, cat, brand, unit, nowStr, encodeJSON(opts),
	)
	if err != nil {
		return Product{}, err
	}
	pid, _ := pr.LastInsertId()

	combos := map[string]int64{}
	variants := make([]ProductVariant, 0, len(list))
	for _, vin := range list {
		v, err := insertVariantTx(ctx, tx, pid, opts, combos, vin, nowStr)
		if err != nil {
			return Product{}, err
		}
		v.ProductName, v.Category, v.Brand, v.Unit = name, cat, brand, unit
		variants = append(variants, v)
	}
	if err := tx.Commit(); err != nil {
		return Product{}, err
	}
	return Product{ID: pid, Name: name, Category: cat, Brand: brand, Unit: unit, CreatedAt: nowStr, Options: opts, Variants: variants}, nil
}

func (s *SQLiteStore) CreateVariant(ctx context.Context, in CreateVariantInput) (ProductVariant, error) {
	list, err := s.CreateVariants(ctx, in.ProductID, []CreateVariantInput{in})
	if err != nil {
		return ProductVariant{}, err
	}
	return list[0], nil
}

func (s *SQLiteStore) UpdateVariant(ctx context.Context, variantID int64, in UpdateVariantInput) (ProductVariant, error) {
	if variantID <= 0 || in.CostPrice < 0 || in.DefaultSellPrice < 0 {
		return ProductVariant{}, ErrInvalidInput
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return ProductVariant{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var productID int64
	err = tx.QueryRowContext(ctx, `SELECT product_id FROM product_variants WHERE id = ?`, variantID).Scan(&productID)
	if errors.Is(err, sql.ErrNoRows) {
		return ProductVariant{}, ErrNotFound
	}
	if err != nil {
		return ProductVariant{}, err
	}

	if strings.TrimSpace(in.ProductName) != "" && strings.TrimSpace(in.Category) != "" {
		unit := strings.TrimSpace(in.Unit)
		if unit == "" {
			unit = "Unit"
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE products SET name = ?, category = ?, brand = ?, unit = ? WHERE id = ?`,
			strings.TrimSpace(in.ProductName), strings.TrimSpace(in.Category), strings.TrimSpace(in.Brand), unit, productID,
		); err != nil {
			return ProductVariant{}, err
		}
	}

	vname := strings.TrimSpace(in.VariantName)
	if vname == "" {
		vname = "Standard"
	}
	// On a product with options the name always follows the option values.
	opts, err := loadProductOptions(ctx, tx, productID)
	if err != nil {
		return ProductVariant{}, err
	}
	if len(opts) > 0 {
		var rawVals string
		if err := tx.QueryRowContext(ctx, `SELECT option_values FROM product_variants WHERE id = ?`, variantID).Scan(&rawVals); err != nil {
			return ProductVariant{}, err
		}
		vals := decodeValues(rawVals)
		if in.OptionValues != nil {
			cleaned, err := cleanValues(opts, in.OptionValues)
			if err != nil {
				return ProductVariant{}, err
			}
			combos, err := activeCombos(ctx, tx, productID)
			if err != nil {
				return ProductVariant{}, err
			}
			if other, dup := combos[comboKey(cleaned)]; dup && other != variantID {
				return ProductVariant{}, invalidf("varian %s sudah ada", composeVariantName(cleaned))
			}
			vals = cleaned
			if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET option_values = ? WHERE id = ?`, encodeJSON(vals), variantID); err != nil {
				return ProductVariant{}, err
			}
		}
		if len(vals) > 0 {
			vname = composeVariantName(vals)
		}
	}
	if in.KeepCostPrice {
		if _, err := tx.ExecContext(ctx,
			`UPDATE product_variants SET variant_name = ?, default_sell_price = ? WHERE id = ?`,
			vname, in.DefaultSellPrice, variantID,
		); err != nil {
			return ProductVariant{}, err
		}
	} else if _, err := tx.ExecContext(ctx,
		`UPDATE product_variants SET variant_name = ?, cost_price = ?, default_sell_price = ? WHERE id = ?`,
		vname, in.CostPrice, in.DefaultSellPrice, variantID,
	); err != nil {
		return ProductVariant{}, err
	}

	if err := tx.Commit(); err != nil {
		return ProductVariant{}, err
	}

	var out ProductVariant
	err = s.db.QueryRowContext(ctx, `
		SELECT v.id, v.product_id, p.name, p.category, p.brand, p.unit,
		       v.code, v.variant_name, v.cost_price, v.default_sell_price,
		       v.initial_stock,
		       COALESCE((SELECT SUM(qty) FROM stock_movements m WHERE m.variant_id = v.id AND m.type = 'in'), 0),
		       COALESCE((SELECT SUM(CASE WHEN m.type = 'out' THEN m.qty WHEN m.type = 'return' THEN -m.qty ELSE 0 END) FROM stock_movements m WHERE m.variant_id = v.id), 0),
		       v.current_stock, v.created_at
		FROM product_variants v
		JOIN products p ON p.id = v.product_id
		WHERE v.id = ?`, variantID,
	).Scan(
		&out.ID, &out.ProductID, &out.ProductName, &out.Category, &out.Brand, &out.Unit,
		&out.Code, &out.VariantName, &out.CostPrice, &out.DefaultSellPrice,
		&out.InitialStock, &out.StockIn, &out.StockOut, &out.CurrentStock, &out.CreatedAt,
	)
	if err == nil {
		var rawVals string
		if err = s.db.QueryRowContext(ctx, `SELECT option_values FROM product_variants WHERE id = ?`, variantID).Scan(&rawVals); err == nil {
			out.OptionValues = decodeValues(rawVals)
		}
	}
	return out, err
}

func (s *SQLiteStore) RecordStockMovement(ctx context.Context, in RecordStockInput) (StockMovement, ProductVariant, error) {
	if in.VariantID <= 0 || in.Qty <= 0 || (in.Type != "in" && in.Type != "out") {
		return StockMovement{}, ProductVariant{}, ErrInvalidInput
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return StockMovement{}, ProductVariant{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var curStock int
	var curCost int64
	var code, pname, vname string
	err = tx.QueryRowContext(ctx, `
		SELECT v.current_stock, v.cost_price, v.code, p.name, v.variant_name
		FROM product_variants v
		JOIN products p ON p.id = v.product_id
		WHERE v.id = ?`, in.VariantID,
	).Scan(&curStock, &curCost, &code, &pname, &vname)
	if errors.Is(err, sql.ErrNoRows) {
		return StockMovement{}, ProductVariant{}, ErrNotFound
	}
	if err != nil {
		return StockMovement{}, ProductVariant{}, err
	}

	if in.Type == "out" && curStock < in.Qty {
		return StockMovement{}, ProductVariant{}, ErrInsufficientStock
	}
	nextStock := curStock + in.Qty
	if in.Type == "out" {
		nextStock = curStock - in.Qty
	}

	nextCost := curCost
	// A zero unit cost means "unknown", never "free": it must not drag the average down.
	if in.Type == "in" && in.UpdateCostPrice && in.UnitCost > 0 {
		totalQty := curStock + in.Qty
		if totalQty > 0 {
			nextCost = (int64(curStock)*curCost + int64(in.Qty)*in.UnitCost) / int64(totalQty)
		} else {
			nextCost = in.UnitCost
		}
	}
	unitCost := in.UnitCost
	if unitCost <= 0 {
		unitCost = curCost
	}

	if _, err := tx.ExecContext(ctx,
		`UPDATE product_variants SET current_stock = ?, cost_price = ? WHERE id = ?`,
		nextStock, nextCost, in.VariantID,
	); err != nil {
		return StockMovement{}, ProductVariant{}, err
	}

	nowStr := time.Now().Format(time.RFC3339)
	res, err := tx.ExecContext(ctx, `
		INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		in.VariantID, in.Type, in.Qty, unitCost,
		strings.TrimSpace(in.Reference), strings.TrimSpace(in.Notes), strings.TrimSpace(in.CreatedBy), nowStr,
	)
	if err != nil {
		return StockMovement{}, ProductVariant{}, err
	}
	movID, _ := res.LastInsertId()

	if err := tx.Commit(); err != nil {
		return StockMovement{}, ProductVariant{}, err
	}

	var updated ProductVariant
	_ = s.db.QueryRowContext(ctx, `
		SELECT v.id, v.product_id, p.name, p.category, p.brand, p.unit,
		       v.code, v.variant_name, v.cost_price, v.default_sell_price,
		       v.initial_stock,
		       COALESCE((SELECT SUM(qty) FROM stock_movements m WHERE m.variant_id = v.id AND m.type = 'in'), 0),
		       COALESCE((SELECT SUM(CASE WHEN m.type = 'out' THEN m.qty WHEN m.type = 'return' THEN -m.qty ELSE 0 END) FROM stock_movements m WHERE m.variant_id = v.id), 0),
		       v.current_stock, v.created_at
		FROM product_variants v
		JOIN products p ON p.id = v.product_id
		WHERE v.id = ?`, in.VariantID,
	).Scan(
		&updated.ID, &updated.ProductID, &updated.ProductName, &updated.Category, &updated.Brand, &updated.Unit,
		&updated.Code, &updated.VariantName, &updated.CostPrice, &updated.DefaultSellPrice,
		&updated.InitialStock, &updated.StockIn, &updated.StockOut, &updated.CurrentStock, &updated.CreatedAt,
	)

	mov := StockMovement{
		ID:          movID,
		VariantID:   in.VariantID,
		VariantCode: code,
		ItemName:    pname + " — " + vname,
		Type:        in.Type,
		Qty:         in.Qty,
		UnitCost:    unitCost,
		Reference:   strings.TrimSpace(in.Reference),
		Notes:       strings.TrimSpace(in.Notes),
		CreatedBy:   strings.TrimSpace(in.CreatedBy),
		CreatedAt:   nowStr,
	}
	return mov, updated, nil
}

func (s *SQLiteStore) ListStockMovements(ctx context.Context, variantID int64) ([]StockMovement, error) {
	if variantID <= 0 {
		return nil, ErrInvalidInput
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT m.id, m.variant_id, v.code, p.name || ' — ' || v.variant_name,
		       m.type, m.qty, m.unit_cost, m.reference, m.notes, m.created_by, m.created_at
		FROM stock_movements m
		JOIN product_variants v ON v.id = m.variant_id
		JOIN products p ON p.id = v.product_id
		WHERE m.variant_id = ?
		ORDER BY m.id DESC
		LIMIT 100`, variantID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []StockMovement
	for rows.Next() {
		var m StockMovement
		if err := rows.Scan(
			&m.ID, &m.VariantID, &m.VariantCode, &m.ItemName,
			&m.Type, &m.Qty, &m.UnitCost, &m.Reference, &m.Notes, &m.CreatedBy, &m.CreatedAt,
		); err != nil {
			return nil, err
		}
		list = append(list, m)
	}
	return list, rows.Err()
}
