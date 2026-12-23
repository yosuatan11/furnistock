package store

import (
	"context"
	"path/filepath"
	"testing"
)

func TestPurchaseAndOpname(t *testing.T) {
	st, err := NewSQLiteStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = st.Close() }()
	ctx := context.Background()

	products, _ := st.ListProducts(ctx)
	v := products[0].Variants[0]

	var in CreatePurchaseInput
	in.PurchaseDate = "2026-12-20"
	in.Supplier = "PT Kasur Jaya"
	in.Items = append(in.Items, struct {
		VariantID int64 `json:"variant_id"`
		Qty       int   `json:"qty"`
		UnitCost  int64 `json:"unit_cost"`
	}{v.ID, 2, v.CostPrice + 300_000})
	p, err := st.CreatePurchase(ctx, in)
	if err != nil {
		t.Fatalf("CreatePurchase: %v", err)
	}
	if p.PurchaseNo != "PB-20261220-001" || len(p.Items) != 1 || p.TotalAmount != 2*(v.CostPrice+300_000) {
		t.Fatalf("unexpected purchase: %+v", p)
	}
	after := findVariant(t, st, v.ID)
	if after.CurrentStock != v.CurrentStock+2 {
		t.Fatalf("stock %d, want %d", after.CurrentStock, v.CurrentStock+2)
	}
	wantCost := (int64(v.CurrentStock)*v.CostPrice + 2*(v.CostPrice+300_000)) / int64(v.CurrentStock+2)
	if after.CostPrice != wantCost {
		t.Fatalf("cost %d, want %d", after.CostPrice, wantCost)
	}
	if list, _ := st.ListPurchases(ctx, "2026-12"); len(list) != 1 {
		t.Fatalf("ListPurchases: %d", len(list))
	}

	// Cancelling puts stock and cost back; a second cancel is refused.
	voided, err := st.VoidPurchase(ctx, p.ID, "salah input", "Owner")
	if err != nil || voided.VoidedAt == "" {
		t.Fatalf("VoidPurchase: %v %+v", err, voided)
	}
	back := findVariant(t, st, v.ID)
	if back.CurrentStock != v.CurrentStock || back.CostPrice != v.CostPrice {
		t.Fatalf("after void stock %d cost %d, want %d %d", back.CurrentStock, back.CostPrice, v.CurrentStock, v.CostPrice)
	}
	if _, err := st.VoidPurchase(ctx, p.ID, "lagi", "Owner"); err == nil {
		t.Fatal("second void should fail")
	}
	after = back

	var op CreateOpnameInput
	op.Items = append(op.Items, struct {
		VariantID  int64 `json:"variant_id"`
		CountedQty int   `json:"counted_qty"`
	}{v.ID, after.CurrentStock - 1})
	o, err := st.CreateStockOpname(ctx, op)
	if err != nil {
		t.Fatalf("CreateStockOpname: %v", err)
	}
	if o.Items[0].SystemQty != after.CurrentStock || o.Items[0].CountedQty != after.CurrentStock-1 {
		t.Fatalf("unexpected opname: %+v", o.Items[0])
	}
	if got := findVariant(t, st, v.ID).CurrentStock; got != after.CurrentStock-1 {
		t.Fatalf("stock after opname %d", got)
	}
}

func findVariant(t *testing.T, st *SQLiteStore, id int64) ProductVariant {
	t.Helper()
	products, _ := st.ListProducts(context.Background())
	for _, p := range products {
		for _, v := range p.Variants {
			if v.ID == id {
				return v
			}
		}
	}
	t.Fatalf("variant %d not found", id)
	return ProductVariant{}
}

func TestOpnameDraft(t *testing.T) {
	st, err := NewSQLiteStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = st.Close() }()
	ctx := context.Background()
	products, _ := st.ListProducts(ctx)
	v := products[0].Variants[0]

	d, err := st.CreateOpnameDraft(ctx, "2026-12-24", "Owner")
	if err != nil {
		t.Fatalf("CreateOpnameDraft: %v", err)
	}
	d, err = st.UpdateOpnameDraft(ctx, d.ID, UpdateOpnameDraftInput{OpnameDate: "2026-12-24", Notes: "Gudang", Counts: map[int64]int{v.ID: v.CurrentStock + 2}, By: "Staf"})
	if err != nil || d.Counts[v.ID] != v.CurrentStock+2 || d.UpdatedBy != "Staf" {
		t.Fatalf("UpdateOpnameDraft: %v %+v", err, d)
	}
	if list, _ := st.ListOpnameDrafts(ctx); len(list) != 1 {
		t.Fatalf("ListOpnameDrafts: %d", len(list))
	}
	if _, err := st.UpdateOpnameDraft(ctx, d.ID, UpdateOpnameDraftInput{OpnameDate: "2026-12-24", Counts: map[int64]int{v.ID: -1}}); err == nil {
		t.Fatal("negative count should fail")
	}
	o, err := st.ApplyOpnameDraft(ctx, d.ID, "Owner")
	if err != nil || o.Notes != "Gudang" || len(o.Items) != 1 {
		t.Fatalf("ApplyOpnameDraft: %v %+v", err, o)
	}
	if got := findVariant(t, st, v.ID).CurrentStock; got != v.CurrentStock+2 {
		t.Fatalf("stock after apply %d", got)
	}
	if list, _ := st.ListOpnameDrafts(ctx); len(list) != 0 {
		t.Fatal("draft should be gone after apply")
	}
	if _, err := st.ApplyOpnameDraft(ctx, d.ID, "Owner"); err == nil {
		t.Fatal("second apply should fail")
	}

	// An empty draft cannot be applied, and stays.
	e, _ := st.CreateOpnameDraft(ctx, "2026-12-24", "Owner")
	if _, err := st.ApplyOpnameDraft(ctx, e.ID, "Owner"); err == nil {
		t.Fatal("empty draft should fail")
	}
	if list, _ := st.ListOpnameDrafts(ctx); len(list) != 1 {
		t.Fatal("failed apply should keep the draft")
	}
}
