package store

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	_ "modernc.org/sqlite"
)

type SQLiteStore struct {
	db     *sql.DB
	dbPath string
}

func NewSQLiteStore(dbPath string) (*SQLiteStore, error) {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	db.SetMaxOpenConns(1)

	pragmas := []string{
		"PRAGMA journal_mode=WAL;",
		"PRAGMA synchronous=NORMAL;",
		"PRAGMA foreign_keys=ON;",
		"PRAGMA busy_timeout=5000;",
	}
	for _, p := range pragmas {
		if _, err := db.Exec(p); err != nil {
			_ = db.Close()
			return nil, fmt.Errorf("exec pragma %q: %w", p, err)
		}
	}

	s := &SQLiteStore{db: db, dbPath: dbPath}
	if err := s.migrate(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("migrate: %w", err)
	}
	if err := s.seedIfEmpty(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("seed: %w", err)
	}
	return s, nil
}

func (s *SQLiteStore) BackupPath() string {
	return s.dbPath
}

func (s *SQLiteStore) Close() error {
	return s.db.Close()
}

func (s *SQLiteStore) migrate() error {
	const schema = `
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	username TEXT NOT NULL UNIQUE,
	display_name TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT 'staff',
	password_hash TEXT NOT NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
	token TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	category TEXT NOT NULL,
	brand TEXT NOT NULL DEFAULT '',
	unit TEXT NOT NULL DEFAULT 'Unit',
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_variants (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
	code TEXT NOT NULL UNIQUE,
	variant_name TEXT NOT NULL DEFAULT 'Standard',
	cost_price INTEGER NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
	default_sell_price INTEGER NOT NULL DEFAULT 0 CHECK (default_sell_price >= 0),
	initial_stock INTEGER NOT NULL DEFAULT 0 CHECK (initial_stock >= 0),
	current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
	type TEXT NOT NULL,
	qty INTEGER NOT NULL,
	unit_cost INTEGER NOT NULL DEFAULT 0,
	reference TEXT NOT NULL DEFAULT '',
	notes TEXT NOT NULL DEFAULT '',
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	invoice_no TEXT NOT NULL UNIQUE,
	sale_date TEXT NOT NULL,
	customer_name TEXT NOT NULL DEFAULT 'Pelanggan Umum',
	customer_phone TEXT NOT NULL DEFAULT '',
	due_date TEXT NOT NULL DEFAULT '',
	total_amount INTEGER NOT NULL DEFAULT 0,
	total_cost INTEGER NOT NULL DEFAULT 0,
	gross_profit INTEGER NOT NULL DEFAULT 0,
	paid_amount INTEGER NOT NULL DEFAULT 0,
	status TEXT NOT NULL DEFAULT 'paid',
	notes TEXT NOT NULL DEFAULT '',
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_items (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
	variant_id INTEGER NOT NULL REFERENCES product_variants(id),
	qty INTEGER NOT NULL CHECK (qty > 0),
	unit TEXT NOT NULL,
	sell_price INTEGER NOT NULL,
	cost_price INTEGER NOT NULL,
	subtotal_sell INTEGER NOT NULL,
	subtotal_cost INTEGER NOT NULL,
	gross_profit INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_payments (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
	payment_date TEXT NOT NULL,
	method TEXT NOT NULL,
	payment_type TEXT NOT NULL,
	amount INTEGER NOT NULL CHECK (amount >= 0),
	notes TEXT NOT NULL DEFAULT '',
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	expense_date TEXT NOT NULL,
	category TEXT NOT NULL DEFAULT 'Operasional',
	description TEXT NOT NULL,
	amount INTEGER NOT NULL CHECK (amount > 0),
	payment_method TEXT NOT NULL DEFAULT 'cash',
	created_by TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_movements_variant ON stock_movements(variant_id);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
CREATE INDEX IF NOT EXISTS idx_payments_date ON sale_payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);

CREATE TABLE IF NOT EXISTS expense_categories (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL UNIQUE COLLATE NOCASE,
	deleted_at TEXT,
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);
`
	_, err := s.db.Exec(schema)
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(purchaseSchema); err != nil {
		return err
	}
	if _, err := s.db.Exec(opnameDraftSchema); err != nil {
		return err
	}
	for _, stmt := range purchaseVoidColumns {
		if _, err := s.db.Exec(stmt); err != nil && !strings.Contains(err.Error(), "duplicate column") {
			return err
		}
	}
	// Safe additive migrations: archiving, then variation options (JSON).
	for _, stmt := range []string{
		`ALTER TABLE product_variants ADD COLUMN deleted_at TEXT`,
		`ALTER TABLE products ADD COLUMN options TEXT NOT NULL DEFAULT '[]'`,
		`ALTER TABLE product_variants ADD COLUMN option_values TEXT NOT NULL DEFAULT '[]'`,
	} {
		if _, err := s.db.Exec(stmt); err != nil && !strings.Contains(err.Error(), "duplicate column") {
			return err
		}
	}
	// Nomor HP pembeli + jatuh tempo piutang (untuk pengingat WA)
	for _, col := range []string{"customer_phone", "due_date"} {
		if _, err := s.db.Exec(`ALTER TABLE sales ADD COLUMN ` + col + ` TEXT NOT NULL DEFAULT ''`); err != nil {
			if !strings.Contains(err.Error(), "duplicate column") {
				return err
			}
		}
	}
	return nil
}

func (s *SQLiteStore) seedIfEmpty() error {
	if err := s.seedUsersIfEmpty(); err != nil {
		return err
	}
	if err := s.seedCategoriesIfEmpty(); err != nil {
		return err
	}
	if err := s.seedExpenseCategoriesIfEmpty(); err != nil {
		return err
	}
	var seeded string
	if err := s.db.QueryRow("SELECT value FROM settings WHERE key = 'seeded'").Scan(&seeded); err == nil && seeded == "1" {
		return nil
	}
	if err := s.seedProductsIfEmpty(); err != nil {
		return err
	}
	_, err := s.db.Exec(`INSERT OR IGNORE INTO settings (key, value) VALUES ('seeded', '1')`)
	return err
}

func (s *SQLiteStore) seedExpenseCategoriesIfEmpty() error {
	var count int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM expense_categories").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	nowStr := time.Now().Format(time.RFC3339)
	defaults := []string{"Operasional", "Ongkir / BBM", "Kuli / Rakit", "Servis / Repolish", "Listrik / Sewa"}
	for _, c := range defaults {
		if _, err := s.db.Exec(`INSERT INTO expense_categories (name, created_at) VALUES (?, ?)`, c, nowStr); err != nil {
			return err
		}
	}
	return nil
}

func (s *SQLiteStore) seedCategoriesIfEmpty() error {
	var count int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM categories").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	nowStr := time.Now().Format(time.RFC3339)
	defaults := []string{"Springbed", "Lemari", "Sofa", "Meja", "Kursi", "Rak & Lainnya"}
	for _, c := range defaults {
		if _, err := s.db.Exec(`INSERT INTO categories (name, created_at) VALUES (?, ?)`, c, nowStr); err != nil {
			return err
		}
	}
	return nil
}

func (s *SQLiteStore) seedUsersIfEmpty() error {
	var count int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM users").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	nowStr := time.Now().Format(time.RFC3339)
	seeds := []struct {
		username    string
		displayName string
		role        string
		password    string
	}{
		{"admin", "Owner Toko", "owner", "furnistock123"},
		{"kasir", "Kasir Toko", "staff", "kasir123"},
	}
	for _, u := range seeds {
		hash, err := bcrypt.GenerateFromPassword([]byte(u.password), bcrypt.DefaultCost)
		if err != nil {
			return err
		}
		if _, err := s.db.Exec(
			`INSERT INTO users (username, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
			u.username, u.displayName, u.role, string(hash), nowStr,
		); err != nil {
			return err
		}
	}
	return nil
}

func (s *SQLiteStore) seedProductsIfEmpty() error {
	var count int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM products").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	nowStr := time.Now().Format(time.RFC3339)
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	// 1. Springbed Comforta Super (multi-variant)
	res, err := tx.Exec(
		`INSERT INTO products (name, category, brand, unit, created_at) VALUES ('Springbed Comforta Super', 'Springbed', 'Comforta', 'Unit', ?)`,
		nowStr,
	)
	if err != nil {
		return err
	}
	p1, _ := res.LastInsertId()

	variantsP1 := []struct {
		code, name string
		cost, sell int64
		stock      int
	}{
		{"SPR-CMF-160", "160×200 (Queen)", 3100000, 4200000, 4},
		{"SPR-CMF-180", "180×200 (King)", 3600000, 4900000, 3},
	}
	for _, v := range variantsP1 {
		vr, err := tx.Exec(
			`INSERT INTO product_variants (product_id, code, variant_name, cost_price, default_sell_price, initial_stock, current_stock, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			p1, v.code, v.name, v.cost, v.sell, v.stock, v.stock, nowStr,
		)
		if err != nil {
			return err
		}
		vid, _ := vr.LastInsertId()
		if _, err := tx.Exec(
			`INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at) VALUES (?, 'initial', ?, ?, 'STOK-AWAL', 'Stok awal', 'Owner Toko', ?)`,
			vid, v.stock, v.cost, nowStr,
		); err != nil {
			return err
		}
	}

	// 2. Single-variant items
	singles := []struct {
		name, cat, brand, unit, code, vname string
		cost, sell                          int64
		stock                               int
	}{
		{"Lemari Pakaian 3 Pintu Sliding", "Lemari", "Olympic", "Unit", "LMR-OLY-3P", "Standard", 1850000, 2600000, 4},
		{"Sofa L Minimalis", "Sofa", "Inoac", "Set", "SFA-MNL-ABU", "Abu-abu", 3900000, 5500000, 3},
		{"Meja Makan Jati + 4 Kursi", "Meja", "Jepara", "Set", "MJA-JTI-4K", "Standard", 2400000, 3300000, 4},
	}
	for _, it := range singles {
		pr, err := tx.Exec(
			`INSERT INTO products (name, category, brand, unit, created_at) VALUES (?, ?, ?, ?, ?)`,
			it.name, it.cat, it.brand, it.unit, nowStr,
		)
		if err != nil {
			return err
		}
		pid, _ := pr.LastInsertId()
		vr, err := tx.Exec(
			`INSERT INTO product_variants (product_id, code, variant_name, cost_price, default_sell_price, initial_stock, current_stock, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			pid, it.code, it.vname, it.cost, it.sell, it.stock, it.stock, nowStr,
		)
		if err != nil {
			return err
		}
		vid, _ := vr.LastInsertId()
		if _, err := tx.Exec(
			`INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at) VALUES (?, 'initial', ?, ?, 'STOK-AWAL', 'Stok awal', 'Owner Toko', ?)`,
			vid, it.stock, it.cost, nowStr,
		); err != nil {
			return err
		}
	}

	return tx.Commit()
}

// All Store methods are implemented in auth_store.go, product_store.go, sales_store.go, and report_store.go.
