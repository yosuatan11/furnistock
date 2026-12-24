package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
)

// Purchases record goods arriving from a supplier: one note, many lines.
// Each line adds stock and moves the variant's cost to the weighted average.
//
// Stock opname records a physical count. Every counted line is kept; a line
// whose count differs from the system becomes an "in" or "out" movement.

const purchaseSchema = `
CREATE TABLE IF NOT EXISTS purchases (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	purchase_no TEXT NOT NULL UNIQUE,
	purchase_date TEXT NOT NULL,
	supplier TEXT NOT NULL DEFAULT '',
	supplier_ref TEXT NOT NULL DEFAULT '',
	total_amount INTEGER NOT NULL DEFAULT 0,
	notes TEXT NOT NULL DEFAULT '',
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS purchase_items (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
	variant_id INTEGER NOT NULL REFERENCES product_variants(id),
	qty INTEGER NOT NULL,
	unit_cost INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_purchases_date ON purchases(purchase_date);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON purchase_items(purchase_id);

CREATE TABLE IF NOT EXISTS stock_opnames (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	opname_no TEXT NOT NULL UNIQUE,
	opname_date TEXT NOT NULL,
	notes TEXT NOT NULL DEFAULT '',
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_opname_items (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	opname_id INTEGER NOT NULL REFERENCES stock_opnames(id) ON DELETE CASCADE,
	variant_id INTEGER NOT NULL REFERENCES product_variants(id),
	system_qty INTEGER NOT NULL,
	counted_qty INTEGER NOT NULL,
	unit_cost INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_opname_items_opname ON stock_opname_items(opname_id);
`

type Purchase struct {
	ID           int64          `json:"id"`
	PurchaseNo   string         `json:"purchase_no"`
	PurchaseDate string         `json:"purchase_date"`
	Supplier     string         `json:"supplier"`
	SupplierRef  string         `json:"supplier_ref"`
	TotalAmount  int64          `json:"total_amount"`
	Notes        string         `json:"notes"`
	CreatedBy    string         `json:"created_by"`
	CreatedAt    string         `json:"created_at"`
	VoidedAt     string         `json:"voided_at"`
	VoidReason   string         `json:"void_reason"`
	VoidedBy     string         `json:"voided_by"`
	Items        []PurchaseItem `json:"items"`
}

type PurchaseItem struct {
	ID          int64  `json:"id"`
	VariantID   int64  `json:"variant_id"`
	VariantCode string `json:"variant_code"`
	ItemName    string `json:"item_name"`
	Qty         int    `json:"qty"`
	UnitCost    int64  `json:"unit_cost"`
}

type CreatePurchaseInput struct {
	PurchaseDate string `json:"purchase_date"`
	Supplier     string `json:"supplier"`
	SupplierRef  string `json:"supplier_ref"`
	Notes        string `json:"notes"`
	Items        []struct {
		VariantID int64 `json:"variant_id"`
		Qty       int   `json:"qty"`
		UnitCost  int64 `json:"unit_cost"`
	} `json:"items"`
	CreatedBy string `json:"-"`
	// HideCost: the caller may not set costs (staff); lines use the current cost.
	HideCost bool `json:"-"`
}

type StockOpname struct {
	ID         int64             `json:"id"`
	OpnameNo   string            `json:"opname_no"`
	OpnameDate string            `json:"opname_date"`
	Notes      string            `json:"notes"`
	CreatedBy  string            `json:"created_by"`
	CreatedAt  string            `json:"created_at"`
	Items      []StockOpnameItem `json:"items"`
}

type StockOpnameItem struct {
	VariantID   int64  `json:"variant_id"`
	VariantCode string `json:"variant_code"`
	ItemName    string `json:"item_name"`
	SystemQty   int    `json:"system_qty"`
	CountedQty  int    `json:"counted_qty"`
	UnitCost    int64  `json:"unit_cost"`
}

type CreateOpnameInput struct {
	OpnameDate string `json:"opname_date"`
	Notes      string `json:"notes"`
	Items      []struct {
		VariantID  int64 `json:"variant_id"`
		CountedQty int   `json:"counted_qty"`
	} `json:"items"`
	CreatedBy string `json:"-"`
}

func validDate(d string) (string, error) {
	d = strings.TrimSpace(d)
	if d == "" {
		return todayWIB(), nil
	}
	if _, err := time.Parse("2006-01-02", d); err != nil {
		return "", fmt.Errorf("%w: tanggal tidak valid", ErrInvalidInput)
	}
	return d, nil
}

// nextNumber gives PB-20261223-001 style numbers, counted per day.
func nextNumber(ctx context.Context, tx *sql.Tx, table, col, prefix, date string) (string, error) {
	stem := fmt.Sprintf("%s-%s-", prefix, strings.ReplaceAll(date, "-", ""))
	var n int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM `+table+` WHERE `+col+` LIKE ?`, stem+"%").Scan(&n); err != nil {
		return "", err
	}
	return fmt.Sprintf("%s%03d", stem, n+1), nil
}

func (s *SQLiteStore) CreatePurchase(ctx context.Context, in CreatePurchaseInput) (Purchase, error) {
	date, err := validDate(in.PurchaseDate)
	if err != nil {
		return Purchase{}, err
	}
	if len(in.Items) == 0 {
		return Purchase{}, fmt.Errorf("%w: tambahkan minimal satu barang", ErrInvalidInput)
	}
	seen := map[int64]bool{}
	for _, it := range in.Items {
		if it.VariantID <= 0 || it.Qty <= 0 || it.UnitCost < 0 {
			return Purchase{}, fmt.Errorf("%w: jumlah barang harus lebih dari 0", ErrInvalidInput)
		}
		if seen[it.VariantID] {
			return Purchase{}, fmt.Errorf("%w: barang yang sama tercatat dua kali", ErrInvalidInput)
		}
		seen[it.VariantID] = true
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Purchase{}, err
	}
	defer func() { _ = tx.Rollback() }()

	no, err := nextNumber(ctx, tx, "purchases", "purchase_no", "PB", date)
	if err != nil {
		return Purchase{}, err
	}
	now := time.Now().Format(time.RFC3339)
	supplier := strings.TrimSpace(in.Supplier)
	res, err := tx.ExecContext(ctx, `INSERT INTO purchases (purchase_no, purchase_date, supplier, supplier_ref, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		no, date, supplier, strings.TrimSpace(in.SupplierRef), strings.TrimSpace(in.Notes), strings.TrimSpace(in.CreatedBy), now)
	if err != nil {
		return Purchase{}, err
	}
	pid, _ := res.LastInsertId()

	note := "Pembelian"
	if supplier != "" {
		note = "Pembelian dari " + supplier
	}
	var total int64
	for _, it := range in.Items {
		var stock int
		var cost int64
		err := tx.QueryRowContext(ctx, `SELECT current_stock, cost_price FROM product_variants WHERE id = ? AND deleted_at IS NULL`, it.VariantID).Scan(&stock, &cost)
		if errors.Is(err, sql.ErrNoRows) {
			return Purchase{}, ErrNotFound
		}
		if err != nil {
			return Purchase{}, err
		}
		unit := it.UnitCost
		if in.HideCost || unit <= 0 {
			unit = cost
		}
		nextCost := cost
		if !in.HideCost && it.UnitCost > 0 {
			if stock > 0 && cost > 0 {
				nextCost = (int64(stock)*cost + int64(it.Qty)*it.UnitCost) / int64(stock+it.Qty)
			} else {
				nextCost = it.UnitCost
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET current_stock = current_stock + ?, cost_price = ? WHERE id = ?`, it.Qty, nextCost, it.VariantID); err != nil {
			return Purchase{}, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_cost) VALUES (?, ?, ?, ?)`, pid, it.VariantID, it.Qty, unit); err != nil {
			return Purchase{}, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at) VALUES (?, 'in', ?, ?, ?, ?, ?, ?)`,
			it.VariantID, it.Qty, unit, no, note, strings.TrimSpace(in.CreatedBy), now); err != nil {
			return Purchase{}, err
		}
		total += int64(it.Qty) * unit
	}
	if _, err := tx.ExecContext(ctx, `UPDATE purchases SET total_amount = ? WHERE id = ?`, total, pid); err != nil {
		return Purchase{}, err
	}
	if err := tx.Commit(); err != nil {
		return Purchase{}, err
	}
	list, err := s.listPurchases(ctx, "p.id = ?", pid)
	if err != nil || len(list) == 0 {
		return Purchase{}, err
	}
	return list[0], nil
}

// ListPurchases returns purchases in a month ("2026-12"), newest first; all when month is empty.
func (s *SQLiteStore) ListPurchases(ctx context.Context, month string) ([]Purchase, error) {
	if month == "" {
		return s.listPurchases(ctx, "1 = 1")
	}
	return s.listPurchases(ctx, "substr(p.purchase_date, 1, 7) = ?", month)
}

func (s *SQLiteStore) listPurchases(ctx context.Context, where string, args ...any) ([]Purchase, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT p.id, p.purchase_no, p.purchase_date, p.supplier, p.supplier_ref, p.total_amount, p.notes, p.created_by, p.created_at,
		       COALESCE(p.voided_at, ''), p.void_reason, p.voided_by
		FROM purchases p WHERE `+where+` ORDER BY p.purchase_date DESC, p.id DESC`, args...)
	if err != nil {
		return nil, err
	}
	var list []Purchase
	idx := map[int64]int{}
	idArgs := make([]any, 0)
	for rows.Next() {
		var p Purchase
		if err := rows.Scan(&p.ID, &p.PurchaseNo, &p.PurchaseDate, &p.Supplier, &p.SupplierRef, &p.TotalAmount, &p.Notes, &p.CreatedBy, &p.CreatedAt, &p.VoidedAt, &p.VoidReason, &p.VoidedBy); err != nil {
			rows.Close()
			return nil, err
		}
		p.Items = []PurchaseItem{}
		idx[p.ID] = len(list)
		idArgs = append(idArgs, p.ID)
		list = append(list, p)
	}
	rows.Close()
	if len(list) == 0 {
		return []Purchase{}, rows.Err()
	}
	ph := strings.TrimSuffix(strings.Repeat("?,", len(idArgs)), ",")
	items, err := s.db.QueryContext(ctx, `SELECT i.id, i.purchase_id, i.variant_id, v.code, p.name || CASE WHEN v.variant_name = '' OR lower(v.variant_name) = 'standard' THEN '' ELSE ' — ' || v.variant_name END, i.qty, i.unit_cost
		FROM purchase_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
		WHERE i.purchase_id IN (`+ph+`) ORDER BY i.id`, idArgs...)
	if err != nil {
		return nil, err
	}
	defer items.Close()
	for items.Next() {
		var it PurchaseItem
		var pid int64
		if err := items.Scan(&it.ID, &pid, &it.VariantID, &it.VariantCode, &it.ItemName, &it.Qty, &it.UnitCost); err != nil {
			return nil, err
		}
		if i, ok := idx[pid]; ok {
			list[i].Items = append(list[i].Items, it)
		}
	}
	return list, items.Err()
}

func createStockOpnameTx(ctx context.Context, tx *sql.Tx, in CreateOpnameInput) (int64, error) {
	date, err := validDate(in.OpnameDate)
	if err != nil {
		return 0, err
	}
	if len(in.Items) == 0 {
		return 0, fmt.Errorf("%w: belum ada barang yang dihitung", ErrInvalidInput)
	}
	no, err := nextNumber(ctx, tx, "stock_opnames", "opname_no", "SO", date)
	if err != nil {
		return 0, err
	}
	now := time.Now().Format(time.RFC3339)
	res, err := tx.ExecContext(ctx, `INSERT INTO stock_opnames (opname_no, opname_date, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?)`,
		no, date, strings.TrimSpace(in.Notes), strings.TrimSpace(in.CreatedBy), now)
	if err != nil {
		return 0, err
	}
	oid, _ := res.LastInsertId()

	seen := map[int64]bool{}
	for _, it := range in.Items {
		if it.VariantID <= 0 || it.CountedQty < 0 || seen[it.VariantID] {
			return 0, fmt.Errorf("%w: jumlah fisik tidak valid", ErrInvalidInput)
		}
		seen[it.VariantID] = true
		var stock int
		var cost int64
		err := tx.QueryRowContext(ctx, `SELECT current_stock, cost_price FROM product_variants WHERE id = ? AND deleted_at IS NULL`, it.VariantID).Scan(&stock, &cost)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, ErrNotFound
		}
		if err != nil {
			return 0, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO stock_opname_items (opname_id, variant_id, system_qty, counted_qty, unit_cost) VALUES (?, ?, ?, ?, ?)`,
			oid, it.VariantID, stock, it.CountedQty, cost); err != nil {
			return 0, err
		}
		diff := it.CountedQty - stock
		if diff == 0 {
			continue
		}
		typ, qty, note := "in", diff, "Stok opname: fisik lebih banyak"
		if diff < 0 {
			typ, qty, note = "out", -diff, "Stok opname: fisik kurang"
		}
		if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET current_stock = ? WHERE id = ?`, it.CountedQty, it.VariantID); err != nil {
			return 0, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			it.VariantID, typ, qty, cost, no, note, strings.TrimSpace(in.CreatedBy), now); err != nil {
			return 0, err
		}
	}
	return oid, nil
}

func (s *SQLiteStore) CreateStockOpname(ctx context.Context, in CreateOpnameInput) (StockOpname, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return StockOpname{}, err
	}
	defer func() { _ = tx.Rollback() }()

	oid, err := createStockOpnameTx(ctx, tx, in)
	if err != nil {
		return StockOpname{}, err
	}
	if err := tx.Commit(); err != nil {
		return StockOpname{}, err
	}
	list, err := s.listOpnames(ctx, "o.id = ?", oid)
	if err != nil || len(list) == 0 {
		return StockOpname{}, err
	}
	return list[0], nil
}

func (s *SQLiteStore) ListStockOpnames(ctx context.Context) ([]StockOpname, error) {
	return s.listOpnames(ctx, "1 = 1")
}

func (s *SQLiteStore) listOpnames(ctx context.Context, where string, args ...any) ([]StockOpname, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT o.id, o.opname_no, o.opname_date, o.notes, o.created_by, o.created_at FROM stock_opnames o WHERE `+where+` ORDER BY o.opname_date DESC, o.id DESC LIMIT 100`, args...)
	if err != nil {
		return nil, err
	}
	var list []StockOpname
	idx := map[int64]int{}
	idArgs := make([]any, 0)
	for rows.Next() {
		var o StockOpname
		if err := rows.Scan(&o.ID, &o.OpnameNo, &o.OpnameDate, &o.Notes, &o.CreatedBy, &o.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		o.Items = []StockOpnameItem{}
		idx[o.ID] = len(list)
		idArgs = append(idArgs, o.ID)
		list = append(list, o)
	}
	rows.Close()
	if len(list) == 0 {
		return []StockOpname{}, rows.Err()
	}
	ph := strings.TrimSuffix(strings.Repeat("?,", len(idArgs)), ",")
	items, err := s.db.QueryContext(ctx, `SELECT i.opname_id, i.variant_id, v.code, p.name || CASE WHEN v.variant_name = '' OR lower(v.variant_name) = 'standard' THEN '' ELSE ' — ' || v.variant_name END, i.system_qty, i.counted_qty, i.unit_cost
		FROM stock_opname_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
		WHERE i.opname_id IN (`+ph+`) ORDER BY i.id`, idArgs...)
	if err != nil {
		return nil, err
	}
	defer items.Close()
	for items.Next() {
		var it StockOpnameItem
		var oid int64
		if err := items.Scan(&oid, &it.VariantID, &it.VariantCode, &it.ItemName, &it.SystemQty, &it.CountedQty, &it.UnitCost); err != nil {
			return nil, err
		}
		if i, ok := idx[oid]; ok {
			list[i].Items = append(list[i].Items, it)
		}
	}
	return list, items.Err()
}

// purchaseVoidColumns are added to databases created before cancelling existed.
var purchaseVoidColumns = []string{
	`ALTER TABLE purchases ADD COLUMN voided_at TEXT`,
	`ALTER TABLE purchases ADD COLUMN void_reason TEXT NOT NULL DEFAULT ''`,
	`ALTER TABLE purchases ADD COLUMN voided_by TEXT NOT NULL DEFAULT ''`,
}

// VoidPurchase cancels a purchase: its stock goes back out and the cost average
// is unwound. It refuses when part of that stock has already been sold.
func (s *SQLiteStore) VoidPurchase(ctx context.Context, id int64, reason, by string) (Purchase, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return Purchase{}, fmt.Errorf("%w: isi alasan pembatalan", ErrInvalidInput)
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Purchase{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var no string
	var voided sql.NullString
	err = tx.QueryRowContext(ctx, `SELECT purchase_no, voided_at FROM purchases WHERE id = ?`, id).Scan(&no, &voided)
	if errors.Is(err, sql.ErrNoRows) {
		return Purchase{}, ErrNotFound
	}
	if err != nil {
		return Purchase{}, err
	}
	if voided.Valid && voided.String != "" {
		return Purchase{}, fmt.Errorf("%w: pembelian %s sudah dibatalkan", ErrInvalidInput, no)
	}

	rows, err := tx.QueryContext(ctx, `SELECT i.variant_id, i.qty, i.unit_cost, v.current_stock, v.cost_price, v.code
		FROM purchase_items i JOIN product_variants v ON v.id = i.variant_id WHERE i.purchase_id = ?`, id)
	if err != nil {
		return Purchase{}, err
	}
	type line struct {
		vid        int64
		qty, stock int
		unit, cost int64
		code       string
	}
	var lines []line
	for rows.Next() {
		var l line
		if err := rows.Scan(&l.vid, &l.qty, &l.unit, &l.stock, &l.cost, &l.code); err != nil {
			rows.Close()
			return Purchase{}, err
		}
		lines = append(lines, l)
	}
	rows.Close()

	for _, l := range lines {
		if l.stock < l.qty {
			return Purchase{}, fmt.Errorf("%w: stok %s tinggal %d, padahal pembelian ini %d. Sebagian sudah terjual", ErrInsufficientStock, l.code, l.stock, l.qty)
		}
	}
	now := time.Now().Format(time.RFC3339)
	for _, l := range lines {
		left := l.stock - l.qty
		cost := l.cost
		if left > 0 {
			if c := (int64(l.stock)*l.cost - int64(l.qty)*l.unit) / int64(left); c > 0 {
				cost = c
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET current_stock = ?, cost_price = ? WHERE id = ?`, left, cost, l.vid); err != nil {
			return Purchase{}, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at) VALUES (?, 'out', ?, ?, ?, ?, ?, ?)`,
			l.vid, l.qty, l.unit, "BATAL-"+no, "Batal pembelian: "+reason, strings.TrimSpace(by), now); err != nil {
			return Purchase{}, err
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE purchases SET voided_at = ?, void_reason = ?, voided_by = ? WHERE id = ?`, now, reason, strings.TrimSpace(by), id); err != nil {
		return Purchase{}, err
	}
	if err := tx.Commit(); err != nil {
		return Purchase{}, err
	}
	list, err := s.listPurchases(ctx, "p.id = ?", id)
	if err != nil || len(list) == 0 {
		return Purchase{}, err
	}
	return list[0], nil
}

// opnameDraftSchema keeps a count in progress. Counts are stored as JSON
// ({"variant id": qty}); system stock is read only when the draft is applied,
// so sales made while counting are still taken into account.
const opnameDraftSchema = `
CREATE TABLE IF NOT EXISTS stock_opname_drafts (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	opname_date TEXT NOT NULL,
	notes TEXT NOT NULL DEFAULT '',
	counts TEXT NOT NULL DEFAULT '{}',
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_by TEXT NOT NULL DEFAULT '',
	updated_at TEXT NOT NULL
);
`

type OpnameDraft struct {
	ID         int64         `json:"id"`
	OpnameDate string        `json:"opname_date"`
	Notes      string        `json:"notes"`
	Counts     map[int64]int `json:"counts"`
	CreatedBy  string        `json:"created_by"`
	CreatedAt  string        `json:"created_at"`
	UpdatedBy  string        `json:"updated_by"`
	UpdatedAt  string        `json:"updated_at"`
}

type UpdateOpnameDraftInput struct {
	OpnameDate string        `json:"opname_date"`
	Notes      string        `json:"notes"`
	Counts     map[int64]int `json:"counts"`
	By         string        `json:"-"`
}

func (s *SQLiteStore) getOpnameDraft(ctx context.Context, id int64) (OpnameDraft, error) {
	var d OpnameDraft
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT id, opname_date, notes, counts, created_by, created_at, updated_by, updated_at FROM stock_opname_drafts WHERE id = ?`, id).
		Scan(&d.ID, &d.OpnameDate, &d.Notes, &raw, &d.CreatedBy, &d.CreatedAt, &d.UpdatedBy, &d.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return OpnameDraft{}, ErrNotFound
	}
	if err != nil {
		return OpnameDraft{}, err
	}
	d.Counts = map[int64]int{}
	_ = json.Unmarshal([]byte(raw), &d.Counts)
	return d, nil
}

func (s *SQLiteStore) ListOpnameDrafts(ctx context.Context) ([]OpnameDraft, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM stock_opname_drafts ORDER BY updated_at DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	rows.Close()
	list := []OpnameDraft{}
	for _, id := range ids {
		d, err := s.getOpnameDraft(ctx, id)
		if err != nil {
			return nil, err
		}
		list = append(list, d)
	}
	return list, nil
}

func (s *SQLiteStore) CreateOpnameDraft(ctx context.Context, date, by string) (OpnameDraft, error) {
	date, err := validDate(date)
	if err != nil {
		return OpnameDraft{}, err
	}
	now := time.Now().Format(time.RFC3339)
	by = strings.TrimSpace(by)
	res, err := s.db.ExecContext(ctx, `INSERT INTO stock_opname_drafts (opname_date, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)`, date, by, now, by, now)
	if err != nil {
		return OpnameDraft{}, err
	}
	id, _ := res.LastInsertId()
	return s.getOpnameDraft(ctx, id)
}

func (s *SQLiteStore) UpdateOpnameDraft(ctx context.Context, id int64, in UpdateOpnameDraftInput) (OpnameDraft, error) {
	date, err := validDate(in.OpnameDate)
	if err != nil {
		return OpnameDraft{}, err
	}
	counts := map[int64]int{}
	for vid, q := range in.Counts {
		if vid <= 0 || q < 0 {
			return OpnameDraft{}, fmt.Errorf("%w: jumlah fisik tidak valid", ErrInvalidInput)
		}
		counts[vid] = q
	}
	raw, _ := json.Marshal(counts)
	res, err := s.db.ExecContext(ctx, `UPDATE stock_opname_drafts SET opname_date = ?, notes = ?, counts = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
		date, strings.TrimSpace(in.Notes), string(raw), strings.TrimSpace(in.By), time.Now().Format(time.RFC3339), id)
	if err != nil {
		return OpnameDraft{}, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return OpnameDraft{}, ErrNotFound
	}
	return s.getOpnameDraft(ctx, id)
}

func (s *SQLiteStore) DeleteOpnameDraft(ctx context.Context, id int64) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM stock_opname_drafts WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// ApplyOpnameDraft turns a draft into a finished stock opname and removes it atomically.
func (s *SQLiteStore) ApplyOpnameDraft(ctx context.Context, id int64, by string) (StockOpname, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return StockOpname{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var d OpnameDraft
	var raw string
	err = tx.QueryRowContext(ctx, `SELECT id, opname_date, notes, counts, created_by, created_at, updated_by, updated_at FROM stock_opname_drafts WHERE id = ?`, id).
		Scan(&d.ID, &d.OpnameDate, &d.Notes, &raw, &d.CreatedBy, &d.CreatedAt, &d.UpdatedBy, &d.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return StockOpname{}, ErrNotFound
	}
	if err != nil {
		return StockOpname{}, err
	}
	d.Counts = map[int64]int{}
	_ = json.Unmarshal([]byte(raw), &d.Counts)

	rows, err := tx.QueryContext(ctx, `SELECT id FROM product_variants WHERE deleted_at IS NULL`)
	if err != nil {
		return StockOpname{}, err
	}
	active := map[int64]bool{}
	for rows.Next() {
		var vid int64
		if err := rows.Scan(&vid); err != nil {
			rows.Close()
			return StockOpname{}, err
		}
		active[vid] = true
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return StockOpname{}, err
	}

	in := CreateOpnameInput{OpnameDate: d.OpnameDate, Notes: d.Notes, CreatedBy: by}
	for vid, q := range d.Counts {
		if !active[vid] {
			continue
		}
		in.Items = append(in.Items, struct {
			VariantID  int64 `json:"variant_id"`
			CountedQty int   `json:"counted_qty"`
		}{vid, q})
	}
	if len(in.Items) == 0 {
		return StockOpname{}, fmt.Errorf("%w: belum ada barang aktif yang dihitung", ErrInvalidInput)
	}
	sort.Slice(in.Items, func(i, j int) bool { return in.Items[i].VariantID < in.Items[j].VariantID })

	res, err := tx.ExecContext(ctx, `DELETE FROM stock_opname_drafts WHERE id = ?`, id)
	if err != nil {
		return StockOpname{}, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return StockOpname{}, ErrNotFound
	}
	oid, err := createStockOpnameTx(ctx, tx, in)
	if err != nil {
		return StockOpname{}, err
	}
	if err := tx.Commit(); err != nil {
		return StockOpname{}, err
	}
	list, err := s.listOpnames(ctx, "o.id = ?", oid)
	if err != nil || len(list) == 0 {
		return StockOpname{}, err
	}
	return list[0], nil
}
