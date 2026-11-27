package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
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
	// SQLite handles concurrent reads well in WAL mode; keep single writer connection to avoid SQLITE_BUSY.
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
CREATE TABLE IF NOT EXISTS items (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	parent_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
	sku TEXT NOT NULL UNIQUE,
	name TEXT NOT NULL,
	category TEXT NOT NULL,
	material TEXT NOT NULL DEFAULT '',
	finishing TEXT NOT NULL DEFAULT '',
	dimensions TEXT NOT NULL DEFAULT '',
	location_zone TEXT NOT NULL DEFAULT 'Gudang Utama',
	rack_code TEXT NOT NULL DEFAULT '',
	colli_count INTEGER NOT NULL DEFAULT 1 CHECK (colli_count >= 1),
	lead_time_days INTEGER NOT NULL DEFAULT 7 CHECK (lead_time_days >= 0),
	qty_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
	qty_allocated INTEGER NOT NULL DEFAULT 0 CHECK (qty_allocated >= 0),
	qty_showroom INTEGER NOT NULL DEFAULT 0 CHECK (qty_showroom >= 0),
	qty_repair INTEGER NOT NULL DEFAULT 0 CHECK (qty_repair >= 0),
	qty_damaged INTEGER NOT NULL DEFAULT 0 CHECK (qty_damaged >= 0),
	qty_min INTEGER NOT NULL DEFAULT 5 CHECK (qty_min >= 0),
	last_outbound_at TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS movements (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	code TEXT NOT NULL UNIQUE,
	item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
	type TEXT NOT NULL,
	qty INTEGER NOT NULL,
	party TEXT NOT NULL DEFAULT '',
	reference_no TEXT NOT NULL DEFAULT '',
	reason TEXT NOT NULL DEFAULT '',
	notes TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL
);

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

CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_movements_item_id ON movements(item_id);
CREATE INDEX IF NOT EXISTS idx_movements_created_at ON movements(created_at DESC);
`
	if _, err := s.db.Exec(schema); err != nil {
		return err
	}

	// Safely add created_by column to movements for existing databases.
	var hasCreatedBy bool
	rows, err := s.db.Query("PRAGMA table_info(movements)")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err == nil && name == "created_by" {
			hasCreatedBy = true
		}
	}
	if !hasCreatedBy {
		if _, err := s.db.Exec("ALTER TABLE movements ADD COLUMN created_by TEXT NOT NULL DEFAULT ''"); err != nil {
			return err
		}
	}
	return nil
}

func (s *SQLiteStore) seedIfEmpty() error {
	if err := s.seedUsersIfEmpty(); err != nil {
		return err
	}

	var count int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM items").Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	now := time.Now()
	nowStr := now.Format(time.RFC3339)
	recentOut := now.AddDate(0, 0, -2).Format(time.RFC3339)
	slowOut := now.AddDate(0, 0, -78).Format(time.RFC3339)

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	// Parent item 1: Kursi Makan Jati Minimalis
	res, err := tx.Exec(`
		INSERT INTO items (parent_id, sku, name, category, material, finishing, dimensions, location_zone, rack_code, colli_count, lead_time_days, qty_on_hand, qty_allocated, qty_showroom, qty_repair, qty_damaged, qty_min, last_outbound_at, created_at, updated_at)
		VALUES (NULL, 'KRS-JTI-014', 'Kursi Makan Jati Minimalis', 'Kursi', 'Kayu Jati Solid', 'Natural / Walnut', '48×52×82 cm', 'Gudang Utama', 'A-02-01', 1, 14, 28, 4, 2, 1, 0, 10, ?, ?, ?)`,
		recentOut, nowStr, nowStr,
	)
	if err != nil {
		return err
	}
	chairParentID, _ := res.LastInsertId()

	// Child variants for Kursi Makan Jati
	_, err = tx.Exec(`
		INSERT INTO items (parent_id, sku, name, category, material, finishing, dimensions, location_zone, rack_code, colli_count, lead_time_days, qty_on_hand, qty_allocated, qty_showroom, qty_repair, qty_damaged, qty_min, last_outbound_at, created_at, updated_at)
		VALUES
		(?, 'KRS-JTI-014-N', 'Finishing Natural Matte', 'Kursi', 'Kayu Jati Solid', 'Natural Matte', '48×52×82 cm', 'Gudang Utama', 'A-02-01A', 1, 14, 18, 2, 1, 0, 0, 6, ?, ?, ?),
		(?, 'KRS-JTI-014-W', 'Finishing Dark Walnut', 'Kursi', 'Kayu Jati Solid', 'Dark Walnut', '48×52×82 cm', 'Gudang Utama', 'A-02-01B', 1, 14, 10, 2, 1, 1, 0, 4, ?, ?, ?)`,
		chairParentID, recentOut, nowStr, nowStr,
		chairParentID, recentOut, nowStr, nowStr,
	)
	if err != nil {
		return err
	}

	// Remaining catalog items
	_, err = tx.Exec(`
		INSERT INTO items (parent_id, sku, name, category, material, finishing, dimensions, location_zone, rack_code, colli_count, lead_time_days, qty_on_hand, qty_allocated, qty_showroom, qty_repair, qty_damaged, qty_min, last_outbound_at, created_at, updated_at)
		VALUES
		(NULL, 'KSR-ORT-003', 'Kasur Orthopedic Pocket 160x200', 'Kasur', 'Pocket Spring + Latex', 'Knit White', '160×200×28 cm', 'Gudang Utama', 'C-02-01', 1, 10, 2, 0, 1, 0, 0, 6, ?, ?, ?),
		(NULL, 'LMR-HPL-008', 'Lemari Pakaian 3 Pintu Sliding', 'Lemari', 'Multiplek HPL', 'Walnut Texture', '150×60×210 cm', 'Gudang Utama', 'B-04-01', 3, 21, 3, 1, 1, 0, 0, 4, ?, ?, ?),
		(NULL, 'BGK-BRS-009', 'Bangku Bar Besi & Kayu', 'Bangku', 'Besi Hollow + Sungkai', 'Doff Black', '38×38×75 cm', 'Gudang Utama', 'A-09-02', 1, 7, 5, 0, 2, 1, 0, 8, ?, ?, ?),
		(NULL, 'MJA-SGK-011', 'Meja Kerja Kayu Sungkai 140cm', 'Meja', 'Kayu Sungkai', 'Clear Lacquer', '140×70×75 cm', 'Gudang Utama', 'B-01-03', 2, 14, 16, 3, 2, 0, 0, 5, ?, ?, ?),
		(NULL, 'BGK-RTN-021', 'Bangku Teras Rotan Sintetis', 'Bangku', 'Aluminium + Rotan PE', 'Natural Weave', '110×42×45 cm', 'Gudang Utama', 'A-05-03', 1, 10, 19, 2, 2, 0, 1, 6, ?, ?, ?),
		(NULL, 'LMR-JTI-002', 'Bufet Credenza Jati Klasik 180cm', 'Lemari', 'Kayu Jati Solid', 'Semi Gloss', '180×45×80 cm', 'Gudang Utama', 'B-06-02', 2, 21, 7, 0, 1, 0, 0, 2, ?, ?, ?)`,
		recentOut, nowStr, nowStr,
		recentOut, nowStr, nowStr,
		recentOut, nowStr, nowStr,
		recentOut, nowStr, nowStr,
		recentOut, nowStr, nowStr,
		slowOut, nowStr, nowStr,
	)
	if err != nil {
		return err
	}

	// Seed initial movement logs
	_, err = tx.Exec(`
		INSERT INTO movements (code, item_id, type, qty, party, reference_no, reason, notes, created_at)
		VALUES
		('IN-0241', 1, 'in', 12, 'Workshop Kayu Jepara', 'SJ-089', 'Penerimaan Supplier', 'QC lulus, finishing rapi', ?),
		('IN-0240', 8, 'in', 8, 'CV Anyam Nusantara', 'SJ-088', 'Penerimaan Supplier', 'Packing aman', ?),
		('OUT-0519', 5, 'out', 2, 'Pelanggan — Kemang', 'DO-312', 'Pengiriman Pelanggan', '3 koli lengkap per unit', ?),
		('OUT-0518', 4, 'out', 4, 'Showroom Lt. 2', 'DO-311', 'Display Showroom', 'Unit display baru', ?)`,
		now.Add(-2*time.Hour).Format(time.RFC3339),
		now.Add(-5*time.Hour).Format(time.RFC3339),
		now.Add(-3*time.Hour).Format(time.RFC3339),
		now.Add(-24*time.Hour).Format(time.RFC3339),
	)
	if err != nil {
		return err
	}

	return tx.Commit()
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
		{"admin", "Owner Gudang", "owner", "furnistock123"},
		{"gudang", "Staf Gudang A", "staff", "gudang123"},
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

func (s *SQLiteStore) Authenticate(ctx context.Context, username, password string) (User, string, error) {
	uname := strings.TrimSpace(strings.ToLower(username))
	if uname == "" || password == "" {
		return User{}, "", ErrUnauthorized
	}

	var u User
	var hash string
	err := s.db.QueryRowContext(ctx,
		`SELECT id, username, display_name, role, password_hash, created_at FROM users WHERE username = ?`,
		uname,
	).Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &hash, &u.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, "", ErrUnauthorized
	}
	if err != nil {
		return User{}, "", err
	}

	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)); err != nil {
		return User{}, "", ErrUnauthorized
	}

	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return User{}, "", err
	}
	token := hex.EncodeToString(buf)
	now := time.Now()
	expires := now.Add(7 * 24 * time.Hour)

	_, err = s.db.ExecContext(ctx,
		`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
		token, u.ID, expires.Format(time.RFC3339), now.Format(time.RFC3339),
	)
	if err != nil {
		return User{}, "", err
	}
	return u, token, nil
}

func (s *SQLiteStore) GetSessionUser(ctx context.Context, token string) (User, error) {
	if token == "" {
		return User{}, ErrUnauthorized
	}
	var u User
	var expiresAt string
	err := s.db.QueryRowContext(ctx, `
		SELECT u.id, u.username, u.display_name, u.role, u.created_at, s.expires_at
		FROM sessions s
		JOIN users u ON u.id = s.user_id
		WHERE s.token = ?`, token,
	).Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.CreatedAt, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrUnauthorized
	}
	if err != nil {
		return User{}, err
	}
	exp, err := time.Parse(time.RFC3339, expiresAt)
	if err != nil || time.Now().After(exp) {
		_, _ = s.db.ExecContext(ctx, `DELETE FROM sessions WHERE token = ?`, token)
		return User{}, ErrUnauthorized
	}
	return u, nil
}

func (s *SQLiteStore) DeleteSession(ctx context.Context, token string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE token = ?`, token)
	return err
}

func (s *SQLiteStore) ChangePassword(ctx context.Context, userID int64, oldPassword, newPassword string) error {
	if len(newPassword) < 6 {
		return ErrInvalidInput
	}
	var hash string
	err := s.db.QueryRowContext(ctx, `SELECT password_hash FROM users WHERE id = ?`, userID).Scan(&hash)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(oldPassword)); err != nil {
		return ErrUnauthorized
	}
	newHash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `UPDATE users SET password_hash = ? WHERE id = ?`, string(newHash), userID)
	return err
}

func (s *SQLiteStore) ListUsers(ctx context.Context) ([]User, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, username, display_name, role, created_at FROM users ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var list []User
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.CreatedAt); err != nil {
			return nil, err
		}
		list = append(list, u)
	}
	return list, rows.Err()
}

func (s *SQLiteStore) CreateUser(ctx context.Context, in CreateUserInput) (User, error) {
	uname := strings.TrimSpace(strings.ToLower(in.Username))
	dname := strings.TrimSpace(in.DisplayName)
	role := strings.TrimSpace(in.Role)
	if role != "owner" {
		role = "staff"
	}
	if uname == "" || dname == "" || len(in.Password) < 6 {
		return User{}, ErrInvalidInput
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		return User{}, err
	}
	nowStr := time.Now().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx,
		`INSERT INTO users (username, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
		uname, dname, role, string(hash), nowStr,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE constraint failed") {
			return User{}, ErrDuplicateUser
		}
		return User{}, err
	}
	id, _ := res.LastInsertId()
	return User{
		ID:          id,
		Username:    uname,
		DisplayName: dname,
		Role:        role,
		CreatedAt:   nowStr,
	}, nil
}

func (s *SQLiteStore) DeleteUser(ctx context.Context, userID int64) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM users WHERE id = ?`, userID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *SQLiteStore) ListItems(ctx context.Context) ([]Item, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, parent_id, sku, name, category, material, finishing, dimensions,
		       location_zone, rack_code, colli_count, lead_time_days,
		       qty_on_hand, qty_allocated, qty_showroom, qty_repair, qty_damaged, qty_min,
		       last_outbound_at, created_at, updated_at
		FROM items
		ORDER BY COALESCE(parent_id, id), parent_id IS NOT NULL, id
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var items []Item
	for rows.Next() {
		var it Item
		var parentID sql.NullInt64
		if err := rows.Scan(
			&it.ID, &parentID, &it.SKU, &it.Name, &it.Category, &it.Material, &it.Finishing, &it.Dimensions,
			&it.LocationZone, &it.RackCode, &it.ColliCount, &it.LeadTimeDays,
			&it.QtyOnHand, &it.QtyAllocated, &it.QtyShowroom, &it.QtyRepair, &it.QtyDamaged, &it.QtyMin,
			&it.LastOutboundAt, &it.CreatedAt, &it.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if parentID.Valid {
			val := parentID.Int64
			it.ParentID = &val
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

func (s *SQLiteStore) CreateItem(ctx context.Context, in CreateItemInput) (Item, error) {
	sku := strings.TrimSpace(strings.ToUpper(in.SKU))
	name := strings.TrimSpace(in.Name)
	category := strings.TrimSpace(in.Category)
	if sku == "" || name == "" || category == "" {
		return Item{}, ErrInvalidInput
	}
	if in.ColliCount < 1 {
		in.ColliCount = 1
	}
	if in.LeadTimeDays < 0 {
		in.LeadTimeDays = 7
	}
	if strings.TrimSpace(in.LocationZone) == "" {
		in.LocationZone = "Gudang Utama"
	}

	nowStr := time.Now().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx, `
		INSERT INTO items (parent_id, sku, name, category, material, finishing, dimensions,
			location_zone, rack_code, colli_count, lead_time_days,
			qty_on_hand, qty_allocated, qty_showroom, qty_repair, qty_damaged, qty_min,
			last_outbound_at, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, '', ?, ?)`,
		in.ParentID, sku, name, category,
		strings.TrimSpace(in.Material), strings.TrimSpace(in.Finishing), strings.TrimSpace(in.Dimensions),
		strings.TrimSpace(in.LocationZone), strings.TrimSpace(in.RackCode),
		in.ColliCount, in.LeadTimeDays, in.QtyOnHand, in.QtyMin, nowStr, nowStr,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE constraint failed") {
			return Item{}, ErrDuplicateSKU
		}
		return Item{}, err
	}
	id, _ := res.LastInsertId()
	return s.getItemByID(ctx, s.db, id)
}

func (s *SQLiteStore) UpdateItem(ctx context.Context, id int64, in UpdateItemInput) (Item, error) {
	name := strings.TrimSpace(in.Name)
	category := strings.TrimSpace(in.Category)
	if id <= 0 || name == "" || category == "" {
		return Item{}, ErrInvalidInput
	}
	if in.ColliCount < 1 {
		in.ColliCount = 1
	}
	if in.LeadTimeDays < 0 {
		in.LeadTimeDays = 7
	}
	if strings.TrimSpace(in.LocationZone) == "" {
		in.LocationZone = "Gudang Utama"
	}

	nowStr := time.Now().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx, `
		UPDATE items
		SET name = ?, category = ?, material = ?, finishing = ?, dimensions = ?,
		    location_zone = ?, rack_code = ?, colli_count = ?, lead_time_days = ?,
		    qty_min = ?, updated_at = ?
		WHERE id = ?`,
		name, category, strings.TrimSpace(in.Material), strings.TrimSpace(in.Finishing),
		strings.TrimSpace(in.Dimensions), strings.TrimSpace(in.LocationZone), strings.TrimSpace(in.RackCode),
		in.ColliCount, in.LeadTimeDays, in.QtyMin, nowStr, id,
	)
	if err != nil {
		return Item{}, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return Item{}, ErrNotFound
	}
	return s.getItemByID(ctx, s.db, id)
}

func (s *SQLiteStore) ListMovements(ctx context.Context, movType string, limit int) ([]Movement, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	query := `
		SELECT m.id, m.code, m.item_id, i.sku, i.name, m.type, m.qty, m.party, m.reference_no, m.reason, m.notes, m.created_by, m.created_at
		FROM movements m
		JOIN items i ON i.id = m.item_id
	`
	var args []any
	if movType != "" && movType != "all" {
		query += " WHERE m.type = ?"
		args = append(args, movType)
	}
	query += " ORDER BY m.id DESC LIMIT ?"
	args = append(args, limit)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []Movement
	for rows.Next() {
		var m Movement
		if err := rows.Scan(
			&m.ID, &m.Code, &m.ItemID, &m.ItemSKU, &m.ItemName, &m.Type, &m.Qty,
			&m.Party, &m.ReferenceNo, &m.Reason, &m.Notes, &m.CreatedBy, &m.CreatedAt,
		); err != nil {
			return nil, err
		}
		list = append(list, m)
	}
	return list, rows.Err()
}

func (s *SQLiteStore) RecordMovement(ctx context.Context, in RecordMovementInput) (Movement, Item, error) {
	if in.ItemID <= 0 || in.Qty <= 0 {
		return Movement{}, Item{}, ErrInvalidInput
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Movement{}, Item{}, err
	}
	defer func() { _ = tx.Rollback() }()

	item, err := s.getItemByID(ctx, tx, in.ItemID)
	if err != nil {
		return Movement{}, Item{}, err
	}

	nowStr := time.Now().Format(time.RFC3339)
	lastOut := item.LastOutboundAt

	switch in.Type {
	case "in":
		item.QtyOnHand += in.Qty
	case "out":
		if item.QtyOnHand < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyOnHand -= in.Qty
		if item.QtyAllocated > item.QtyOnHand {
			item.QtyAllocated = item.QtyOnHand
		}
		lastOut = nowStr
	case "reserve":
		if item.Available() < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyAllocated += in.Qty
	case "release":
		if item.QtyAllocated < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyAllocated -= in.Qty
	case "transfer_showroom":
		if item.Available() < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyOnHand -= in.Qty
		item.QtyShowroom += in.Qty
	case "transfer_warehouse":
		if item.QtyShowroom < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyShowroom -= in.Qty
		item.QtyOnHand += in.Qty
	case "repair_in":
		if item.Available() < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyOnHand -= in.Qty
		item.QtyRepair += in.Qty
	case "repair_done":
		if item.QtyRepair < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyRepair -= in.Qty
		item.QtyOnHand += in.Qty
	case "damaged":
		if item.Available() < in.Qty {
			return Movement{}, Item{}, ErrInsufficientStock
		}
		item.QtyOnHand -= in.Qty
		item.QtyDamaged += in.Qty
	default:
		return Movement{}, Item{}, ErrInvalidInput
	}

	_, err = tx.ExecContext(ctx, `
		UPDATE items
		SET qty_on_hand = ?, qty_allocated = ?, qty_showroom = ?, qty_repair = ?, qty_damaged = ?,
		    last_outbound_at = ?, updated_at = ?
		WHERE id = ?`,
		item.QtyOnHand, item.QtyAllocated, item.QtyShowroom, item.QtyRepair, item.QtyDamaged,
		lastOut, nowStr, item.ID,
	)
	if err != nil {
		return Movement{}, Item{}, err
	}

	code := fmt.Sprintf("%s-%d", strings.ToUpper(prefixForType(in.Type)), time.Now().UnixMilli()%1000000)
	res, err := tx.ExecContext(ctx, `
		INSERT INTO movements (code, item_id, type, qty, party, reference_no, reason, notes, created_by, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		code, item.ID, in.Type, in.Qty,
		strings.TrimSpace(in.Party), strings.TrimSpace(in.ReferenceNo),
		strings.TrimSpace(in.Reason), strings.TrimSpace(in.Notes), strings.TrimSpace(in.CreatedBy), nowStr,
	)
	if err != nil {
		return Movement{}, Item{}, err
	}
	movID, _ := res.LastInsertId()

	if err := tx.Commit(); err != nil {
		return Movement{}, Item{}, err
	}

	item.LastOutboundAt = lastOut
	item.UpdatedAt = nowStr
	mov := Movement{
		ID:          movID,
		Code:        code,
		ItemID:      item.ID,
		ItemSKU:     item.SKU,
		ItemName:    item.Name,
		Type:        in.Type,
		Qty:         in.Qty,
		Party:       strings.TrimSpace(in.Party),
		ReferenceNo: strings.TrimSpace(in.ReferenceNo),
		Reason:      strings.TrimSpace(in.Reason),
		Notes:       strings.TrimSpace(in.Notes),
		CreatedBy:   strings.TrimSpace(in.CreatedBy),
		CreatedAt:   nowStr,
	}
	return mov, item, nil
}

func (s *SQLiteStore) RecordOpname(ctx context.Context, in OpnameInput) (Movement, Item, error) {
	if in.ItemID <= 0 || in.ActualQty < 0 {
		return Movement{}, Item{}, ErrInvalidInput
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Movement{}, Item{}, err
	}
	defer func() { _ = tx.Rollback() }()

	item, err := s.getItemByID(ctx, tx, in.ItemID)
	if err != nil {
		return Movement{}, Item{}, err
	}

	diff := in.ActualQty - item.QtyOnHand
	nowStr := time.Now().Format(time.RFC3339)

	item.QtyOnHand = in.ActualQty
	if item.QtyAllocated > item.QtyOnHand {
		item.QtyAllocated = item.QtyOnHand
	}

	_, err = tx.ExecContext(ctx, `
		UPDATE items SET qty_on_hand = ?, qty_allocated = ?, updated_at = ? WHERE id = ?`,
		item.QtyOnHand, item.QtyAllocated, nowStr, item.ID,
	)
	if err != nil {
		return Movement{}, Item{}, err
	}

	code := fmt.Sprintf("OPN-%d", time.Now().UnixMilli()%1000000)
	reason := fmt.Sprintf("Selisih %+d unit", diff)
	res, err := tx.ExecContext(ctx, `
		INSERT INTO movements (code, item_id, type, qty, party, reference_no, reason, notes, created_by, created_at)
		VALUES (?, ?, 'opname', ?, 'Stock Opname', '', ?, ?, ?, ?)`,
		code, item.ID, diff, reason, strings.TrimSpace(in.Notes), strings.TrimSpace(in.CreatedBy), nowStr,
	)
	if err != nil {
		return Movement{}, Item{}, err
	}
	movID, _ := res.LastInsertId()

	if err := tx.Commit(); err != nil {
		return Movement{}, Item{}, err
	}

	item.UpdatedAt = nowStr
	mov := Movement{
		ID:        movID,
		Code:      code,
		ItemID:    item.ID,
		ItemSKU:   item.SKU,
		ItemName:  item.Name,
		Type:      "opname",
		Qty:       diff,
		Party:     "Stock Opname",
		Reason:    reason,
		Notes:     strings.TrimSpace(in.Notes),
		CreatedBy: strings.TrimSpace(in.CreatedBy),
		CreatedAt: nowStr,
	}
	return mov, item, nil
}

type queryRower interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func (s *SQLiteStore) getItemByID(ctx context.Context, q queryRower, id int64) (Item, error) {
	var it Item
	var parentID sql.NullInt64
	err := q.QueryRowContext(ctx, `
		SELECT id, parent_id, sku, name, category, material, finishing, dimensions,
		       location_zone, rack_code, colli_count, lead_time_days,
		       qty_on_hand, qty_allocated, qty_showroom, qty_repair, qty_damaged, qty_min,
		       last_outbound_at, created_at, updated_at
		FROM items WHERE id = ?`, id,
	).Scan(
		&it.ID, &parentID, &it.SKU, &it.Name, &it.Category, &it.Material, &it.Finishing, &it.Dimensions,
		&it.LocationZone, &it.RackCode, &it.ColliCount, &it.LeadTimeDays,
		&it.QtyOnHand, &it.QtyAllocated, &it.QtyShowroom, &it.QtyRepair, &it.QtyDamaged, &it.QtyMin,
		&it.LastOutboundAt, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return Item{}, ErrNotFound
	}
	if err != nil {
		return Item{}, err
	}
	if parentID.Valid {
		val := parentID.Int64
		it.ParentID = &val
	}
	return it, nil
}

func prefixForType(t string) string {
	switch t {
	case "in":
		return "IN"
	case "out":
		return "OUT"
	case "reserve", "release":
		return "RSV"
	case "transfer_showroom", "transfer_warehouse":
		return "TRF"
	case "repair_in", "repair_done", "damaged":
		return "QC"
	default:
		return "MOV"
	}
}
