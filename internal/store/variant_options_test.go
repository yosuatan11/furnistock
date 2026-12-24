package store

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
)

func findProduct(t *testing.T, st *SQLiteStore, id int64) Product {
	t.Helper()
	list, err := st.ListProducts(context.Background())
	if err != nil {
		t.Fatalf("ListProducts: %v", err)
	}
	for _, p := range list {
		if p.ID == id {
			return p
		}
	}
	t.Fatalf("product %d not found", id)
	return Product{}
}

func variantNames(p Product) map[string]string {
	out := map[string]string{}
	for _, v := range p.Variants {
		out[v.Code] = v.VariantName
	}
	return out
}

func TestVariantOptions(t *testing.T) {
	st, err := NewSQLiteStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()
	ctx := context.Background()

	// Product created with two options and three combinations at once.
	p, err := st.CreateProduct(ctx, CreateProductInput{
		Name: "Springbed Opsi", Category: "Springbed", Unit: "Unit",
		Options: []ProductOption{{Name: "Ukuran", Values: []string{"160×200", "180×200"}}, {Name: "Tipe", Values: []string{"Kasur saja", "Full set"}}},
		Variants: []CreateVariantInput{
			{Code: "OPS-160K", OptionValues: []string{"160×200", "kasur saja"}, CostPrice: 100, DefaultSellPrice: 200, InitialStock: 2},
			{Code: "OPS-160F", OptionValues: []string{"160×200", "Full set"}, DefaultSellPrice: 300},
			{Code: "OPS-180K", OptionValues: []string{"180×200", "Kasur saja"}, DefaultSellPrice: 250},
		},
	})
	if err != nil {
		t.Fatalf("CreateProduct with options: %v", err)
	}
	if len(p.Variants) != 3 || p.Variants[0].VariantName != "160×200 · Kasur saja" {
		t.Fatalf("unexpected variants: %+v", p.Variants)
	}

	// Same combination again is rejected; an unknown value too.
	if _, err := st.CreateVariant(ctx, CreateVariantInput{ProductID: p.ID, Code: "OPS-DUP", OptionValues: []string{"160×200", "Full set"}}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected duplicate combo rejection, got %v", err)
	}
	if _, err := st.CreateVariant(ctx, CreateVariantInput{ProductID: p.ID, Code: "OPS-BAD", OptionValues: []string{"200×200", "Full set"}}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected unknown value rejection, got %v", err)
	}
	// A failing batch creates nothing.
	if _, err := st.CreateVariants(ctx, p.ID, []CreateVariantInput{
		{Code: "OPS-180F", OptionValues: []string{"180×200", "Full set"}},
		{Code: "OPS-180F2", OptionValues: []string{"180×200", "Full set"}},
	}); err == nil {
		t.Fatal("expected batch with duplicate combos to fail")
	}
	if got := len(findProduct(t, st, p.ID).Variants); got != 3 {
		t.Fatalf("failed batch must not create variants, have %d", got)
	}

	// Rename a value and add a third option: names follow, new option takes its first value.
	zero, one := 0, 1
	err = st.SetProductOptions(ctx, p.ID, SetProductOptionsInput{Options: []OptionEdit{
		{Name: "Ukuran", Values: []string{"160×200", "180×200", "200×200"}, From: &zero},
		{Name: "Tipe", Values: []string{"Matras saja", "Full set"}, From: &one, Renames: map[string]string{"Kasur saja": "Matras saja"}},
		{Name: "Warna", Values: []string{"Putih", "Abu"}},
	}})
	if err != nil {
		t.Fatalf("SetProductOptions: %v", err)
	}
	got := findProduct(t, st, p.ID)
	if len(got.Options) != 3 || variantNames(got)["OPS-160K"] != "160×200 · Matras saja · Putih" {
		t.Fatalf("rename/add not applied: %+v %+v", got.Options, variantNames(got))
	}

	// Edit a variant's values; colliding with another variant is rejected.
	v160k := got.Variants[0]
	if _, err := st.UpdateVariant(ctx, v160k.ID, UpdateVariantInput{OptionValues: []string{"160×200", "Full set", "Putih"}, DefaultSellPrice: 1}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected collision on update, got %v", err)
	}
	upd, err := st.UpdateVariant(ctx, v160k.ID, UpdateVariantInput{OptionValues: []string{"160×200", "Matras saja", "Abu"}, VariantName: "ignored", CostPrice: 100, DefaultSellPrice: 210})
	if err != nil || upd.VariantName != "160×200 · Matras saja · Abu" || len(upd.OptionValues) != 3 {
		t.Fatalf("UpdateVariant with options: %v %+v", err, upd)
	}

	// Dropping an option that would make two variants identical is rejected.
	if err := st.SetProductOptions(ctx, p.ID, SetProductOptionsInput{Options: []OptionEdit{
		{Name: "Ukuran", Values: []string{"160×200", "180×200"}, From: &zero},
	}}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected collision when dropping Tipe, got %v", err)
	}

	// A legacy free-text product gets options by assigning each variant explicitly.
	legacy, err := st.CreateProduct(ctx, CreateProductInput{Name: "Sofa Lama", Category: "Sofa", Code: "SOF-ABU", VariantName: "Abu-abu"})
	if err != nil {
		t.Fatalf("CreateProduct legacy: %v", err)
	}
	if _, err := st.CreateVariant(ctx, CreateVariantInput{ProductID: legacy.ID, Code: "SOF-CKL", VariantName: "Coklat"}); err != nil {
		t.Fatalf("CreateVariant legacy: %v", err)
	}
	lp := findProduct(t, st, legacy.ID)
	assign := map[int64][]string{}
	for _, v := range lp.Variants {
		assign[v.ID] = []string{v.VariantName}
	}
	if err := st.SetProductOptions(ctx, legacy.ID, SetProductOptionsInput{
		Options: []OptionEdit{{Name: "Warna", Values: []string{"Abu-abu", "Coklat"}}},
		Assign:  assign,
	}); err != nil {
		t.Fatalf("SetProductOptions legacy: %v", err)
	}
	if names := variantNames(findProduct(t, st, legacy.ID)); names["SOF-CKL"] != "Coklat" {
		t.Fatalf("legacy names: %+v", names)
	}
	// Without Assign both legacy variants would collapse onto the first value.
	if err := st.SetProductOptions(ctx, legacy.ID, SetProductOptionsInput{
		Options: []OptionEdit{{Name: "Warna", Values: []string{"Abu-abu", "Coklat"}}, {Name: "Bahan", Values: []string{"Kain"}}},
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected collision without From/Assign, got %v", err)
	}
}

func TestRestoreVariantOptionCollision(t *testing.T) {
	st, err := NewSQLiteStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()
	ctx := context.Background()

	p, err := st.CreateProduct(ctx, CreateProductInput{
		Name: "Dipan Opsi", Category: "Dipan", Unit: "Unit",
		Options: []ProductOption{{Name: "Ukuran", Values: []string{"160×200", "180×200"}}},
		Variants: []CreateVariantInput{
			{Code: "DPN-160A", OptionValues: []string{"160×200"}, DefaultSellPrice: 1000000, InitialStock: 1},
		},
	})
	if err != nil {
		t.Fatalf("CreateProduct: %v", err)
	}
	oldID := p.Variants[0].ID

	// Archive 160x200, create replacement 160x200, then restoring old must fail.
	if err := st.DeleteVariant(ctx, oldID); err != nil {
		t.Fatalf("DeleteVariant: %v", err)
	}
	rep, err := st.CreateVariant(ctx, CreateVariantInput{
		ProductID: p.ID, Code: "DPN-160B", OptionValues: []string{"160×200"}, DefaultSellPrice: 1100000, InitialStock: 1,
	})
	if err != nil {
		t.Fatalf("CreateVariant replacement: %v", err)
	}
	if _, err := st.RestoreVariant(ctx, oldID); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("RestoreVariant with active collision = %v, want ErrInvalidInput", err)
	}

	// After archiving the replacement, restoring the original succeeds and preserves option values.
	if err := st.DeleteVariant(ctx, rep.ID); err != nil {
		t.Fatalf("DeleteVariant replacement: %v", err)
	}
	restored, err := st.RestoreVariant(ctx, oldID)
	if err != nil {
		t.Fatalf("RestoreVariant without collision: %v", err)
	}
	if len(restored.OptionValues) != 1 || restored.OptionValues[0] != "160×200" {
		t.Fatalf("restored OptionValues = %+v, want [160×200]", restored.OptionValues)
	}
}
