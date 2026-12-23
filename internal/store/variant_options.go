package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

// MaxProductOptions caps how many option dimensions (e.g. Ukuran, Tipe, Warna) a product may have.
const MaxProductOptions = 3

// inputError is an ErrInvalidInput with a message the user can act on.
type inputError struct{ msg string }

func (e inputError) Error() string        { return e.msg }
func (e inputError) Is(target error) bool { return target == ErrInvalidInput }

func invalidf(format string, args ...any) error { return inputError{msg: fmt.Sprintf(format, args...)} }

type queryRower interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func encodeJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func decodeOptions(raw string) []ProductOption {
	var out []ProductOption
	if raw != "" {
		_ = json.Unmarshal([]byte(raw), &out)
	}
	if out == nil {
		out = []ProductOption{}
	}
	return out
}

func decodeValues(raw string) []string {
	var out []string
	if raw != "" {
		_ = json.Unmarshal([]byte(raw), &out)
	}
	if out == nil {
		out = []string{}
	}
	return out
}

// normalizeOptions trims names and values and rejects blanks and duplicates.
func normalizeOptions(in []ProductOption) ([]ProductOption, error) {
	if len(in) > MaxProductOptions {
		return nil, invalidf("maksimal %d opsi variasi per barang", MaxProductOptions)
	}
	out := make([]ProductOption, 0, len(in))
	seenName := map[string]bool{}
	for _, o := range in {
		name := strings.TrimSpace(o.Name)
		if name == "" {
			return nil, invalidf("nama opsi wajib diisi")
		}
		if seenName[strings.ToLower(name)] {
			return nil, invalidf("opsi %q dobel", name)
		}
		seenName[strings.ToLower(name)] = true
		vals := make([]string, 0, len(o.Values))
		seenVal := map[string]bool{}
		for _, v := range o.Values {
			v = strings.TrimSpace(v)
			if v == "" {
				continue
			}
			if seenVal[strings.ToLower(v)] {
				return nil, invalidf("nilai %q dobel di opsi %s", v, name)
			}
			seenVal[strings.ToLower(v)] = true
			vals = append(vals, v)
		}
		if len(vals) == 0 {
			return nil, invalidf("opsi %s belum punya nilai", name)
		}
		out = append(out, ProductOption{Name: name, Values: vals})
	}
	return out, nil
}

// cleanValues checks a variant's values against the product's options and
// returns them in canonical spelling.
func cleanValues(opts []ProductOption, vals []string) ([]string, error) {
	if len(vals) != len(opts) {
		return nil, invalidf("pilih nilai untuk semua opsi (%d)", len(opts))
	}
	out := make([]string, len(vals))
	for i, o := range opts {
		v := strings.TrimSpace(vals[i])
		found := ""
		for _, ov := range o.Values {
			if strings.EqualFold(ov, v) {
				found = ov
				break
			}
		}
		if found == "" {
			return nil, invalidf("nilai %q tidak ada di opsi %s", v, o.Name)
		}
		out[i] = found
	}
	return out, nil
}

func composeVariantName(vals []string) string {
	if len(vals) == 0 {
		return "Standard"
	}
	return strings.Join(vals, " · ")
}

func comboKey(vals []string) string { return strings.ToLower(strings.Join(vals, "\x1f")) }

func loadProductOptions(ctx context.Context, q queryRower, productID int64) ([]ProductOption, error) {
	var raw string
	err := q.QueryRowContext(ctx, `SELECT options FROM products WHERE id = ?`, productID).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return decodeOptions(raw), nil
}

// activeCombos maps combo key → variant id for a product's non-archived variants.
func activeCombos(ctx context.Context, tx *sql.Tx, productID int64) (map[string]int64, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id, option_values FROM product_variants WHERE product_id = ? AND deleted_at IS NULL`, productID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int64{}
	for rows.Next() {
		var id int64
		var raw string
		if err := rows.Scan(&id, &raw); err != nil {
			return nil, err
		}
		if vals := decodeValues(raw); len(vals) > 0 {
			out[comboKey(vals)] = id
		}
	}
	return out, rows.Err()
}

// insertVariantTx inserts one variant (and its opening stock movement) inside tx.
// opts are the product's options; when non-empty, OptionValues decide the name.
func insertVariantTx(ctx context.Context, tx *sql.Tx, productID int64, opts []ProductOption, combos map[string]int64, in CreateVariantInput, nowStr string) (ProductVariant, error) {
	code := strings.TrimSpace(strings.ToUpper(in.Code))
	vname := strings.TrimSpace(in.VariantName)
	if code == "" || in.CostPrice < 0 || in.DefaultSellPrice < 0 || in.InitialStock < 0 {
		return ProductVariant{}, ErrInvalidInput
	}
	vals := []string{}
	if len(opts) > 0 {
		cleaned, err := cleanValues(opts, in.OptionValues)
		if err != nil {
			return ProductVariant{}, err
		}
		if _, dup := combos[comboKey(cleaned)]; dup {
			return ProductVariant{}, invalidf("varian %s sudah ada", composeVariantName(cleaned))
		}
		vals = cleaned
		vname = composeVariantName(vals)
	} else if vname == "" {
		return ProductVariant{}, ErrInvalidInput
	}

	vr, err := tx.ExecContext(ctx,
		`INSERT INTO product_variants (product_id, code, variant_name, option_values, cost_price, default_sell_price, initial_stock, current_stock, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		productID, code, vname, encodeJSON(vals), in.CostPrice, in.DefaultSellPrice, in.InitialStock, in.InitialStock, nowStr,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE constraint failed") {
			return ProductVariant{}, invalidf("kode %s sudah terdaftar", code)
		}
		return ProductVariant{}, err
	}
	vid, _ := vr.LastInsertId()
	if len(vals) > 0 {
		combos[comboKey(vals)] = vid
	}

	if in.InitialStock > 0 {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO stock_movements (variant_id, type, qty, unit_cost, reference, notes, created_by, created_at)
			 VALUES (?, 'initial', ?, ?, 'STOK-AWAL', 'Stok awal varian baru', '', ?)`,
			vid, in.InitialStock, in.CostPrice, nowStr,
		); err != nil {
			return ProductVariant{}, err
		}
	}
	return ProductVariant{
		ID:               vid,
		ProductID:        productID,
		Code:             code,
		VariantName:      vname,
		OptionValues:     vals,
		CostPrice:        in.CostPrice,
		DefaultSellPrice: in.DefaultSellPrice,
		InitialStock:     in.InitialStock,
		CurrentStock:     in.InitialStock,
		CreatedAt:        nowStr,
	}, nil
}

// CreateVariants adds several variants to one product in a single transaction:
// either all are created or none.
func (s *SQLiteStore) CreateVariants(ctx context.Context, productID int64, list []CreateVariantInput) ([]ProductVariant, error) {
	if productID <= 0 || len(list) == 0 {
		return nil, ErrInvalidInput
	}
	if len(list) > 200 {
		return nil, invalidf("maksimal 200 varian sekaligus")
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var p Product
	var rawOpts string
	err = tx.QueryRowContext(ctx, `SELECT id, name, category, brand, unit, options FROM products WHERE id = ?`, productID).
		Scan(&p.ID, &p.Name, &p.Category, &p.Brand, &p.Unit, &rawOpts)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	opts := decodeOptions(rawOpts)
	combos, err := activeCombos(ctx, tx, productID)
	if err != nil {
		return nil, err
	}
	nowStr := time.Now().Format(time.RFC3339)
	out := make([]ProductVariant, 0, len(list))
	for _, in := range list {
		v, err := insertVariantTx(ctx, tx, productID, opts, combos, in, nowStr)
		if err != nil {
			return nil, err
		}
		v.ProductName, v.Category, v.Brand, v.Unit = p.Name, p.Category, p.Brand, p.Unit
		out = append(out, v)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return out, nil
}

// SetProductOptions replaces a product's option definitions and rewrites every
// active variant's values and name to match.
//
// For each new option, From names the old option index it continues (nil = new
// option) and Renames maps old value → new value within it. Variants then take:
// Assign[variantID] if given, else their old value (renamed), else the new
// option's first value. The result must leave every active variant with a
// distinct combination.
func (s *SQLiteStore) SetProductOptions(ctx context.Context, productID int64, in SetProductOptionsInput) error {
	if productID <= 0 {
		return ErrInvalidInput
	}
	defs := make([]ProductOption, len(in.Options))
	for i, o := range in.Options {
		defs[i] = ProductOption{Name: o.Name, Values: o.Values}
	}
	opts, err := normalizeOptions(defs)
	if err != nil {
		return err
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	oldOpts, err := loadProductOptions(ctx, tx, productID)
	if err != nil {
		return err
	}
	for _, o := range in.Options {
		if o.From != nil && (*o.From < 0 || *o.From >= len(oldOpts)) {
			return invalidf("opsi asal tidak valid")
		}
	}

	type row struct {
		id   int64
		vals []string
	}
	rows, err := tx.QueryContext(ctx, `SELECT id, option_values FROM product_variants WHERE product_id = ? AND deleted_at IS NULL ORDER BY id`, productID)
	if err != nil {
		return err
	}
	var variants []row
	for rows.Next() {
		var r row
		var raw string
		if err := rows.Scan(&r.id, &raw); err != nil {
			rows.Close()
			return err
		}
		r.vals = decodeValues(raw)
		variants = append(variants, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	seen := map[string]int64{}
	for _, v := range variants {
		var next []string
		if assigned, ok := in.Assign[v.id]; ok {
			next = assigned
		} else {
			next = make([]string, len(opts))
			for j, o := range in.Options {
				val := ""
				if o.From != nil && *o.From < len(v.vals) {
					val = v.vals[*o.From]
					if renamed, ok := o.Renames[val]; ok {
						val = renamed
					}
				}
				if val == "" {
					val = opts[j].Values[0]
				}
				next[j] = val
			}
		}
		cleaned, err := cleanValues(opts, next)
		if err != nil {
			return err
		}
		if len(cleaned) > 0 {
			key := comboKey(cleaned)
			if _, dup := seen[key]; dup {
				return invalidf("dua varian akan sama-sama menjadi %s. Bedakan nilainya dulu", composeVariantName(cleaned))
			}
			seen[key] = v.id
		}
		// Without options, keep the name the variant already has.
		if len(opts) == 0 {
			if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET option_values = '[]' WHERE id = ?`, v.id); err != nil {
				return err
			}
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET option_values = ?, variant_name = ? WHERE id = ?`,
			encodeJSON(cleaned), composeVariantName(cleaned), v.id); err != nil {
			return err
		}
	}
	// Archived variants keep their old values; they no longer match, so clear them to avoid false duplicates on restore.
	if _, err := tx.ExecContext(ctx, `UPDATE product_variants SET option_values = '[]' WHERE product_id = ? AND deleted_at IS NOT NULL`, productID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE products SET options = ? WHERE id = ?`, encodeJSON(opts), productID); err != nil {
		return err
	}
	return tx.Commit()
}
