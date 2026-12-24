package store

import (
	"context"
	"errors"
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

func TestPurchaseZeroCostAndStockTrendAndArchivedOpname(t *testing.T) {
	st, err := NewSQLiteStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = st.Close() }()
	ctx := context.Background()

	// Staff-created product with stock > 0 and cost_price == 0: first owner purchase sets cost directly.
	pZero, err := st.CreateProduct(ctx, CreateProductInput{
		Name: "Lemari Baru", Category: "Lemari", Unit: "Unit", Code: "LMR-ZERO",
		CostPrice: 0, DefaultSellPrice: 1500000, InitialStock: 5,
	})
	if err != nil {
		t.Fatalf("CreateProduct zero cost: %v", err)
	}
	vid := pZero.Variants[0].ID

	var pin CreatePurchaseInput
	pin.PurchaseDate = "2026-10-15"
	pin.Items = append(pin.Items, struct {
		VariantID int64 `json:"variant_id"`
		Qty       int   `json:"qty"`
		UnitCost  int64 `json:"unit_cost"`
	}{vid, 5, 1000000})
	if _, err := st.CreatePurchase(ctx, pin); err != nil {
		t.Fatalf("CreatePurchase backdated: %v", err)
	}
	if got := findVariant(t, st, vid); got.CostPrice != 1000000 || got.CurrentStock != 10 {
		t.Fatalf("zero-cost purchase: cost=%d stock=%d, want 1000000 and 10", got.CostPrice, got.CurrentStock)
	}

	// Voided purchase in 2026-11 must not count in monthly StockInQty trend.
	var pVoidIn CreatePurchaseInput
	pVoidIn.PurchaseDate = "2026-11-10"
	pVoidIn.Items = append(pVoidIn.Items, struct {
		VariantID int64 `json:"variant_id"`
		Qty       int   `json:"qty"`
		UnitCost  int64 `json:"unit_cost"`
	}{vid, 3, 1000000})
	pv, err := st.CreatePurchase(ctx, pVoidIn)
	if err != nil {
		t.Fatalf("CreatePurchase to void: %v", err)
	}
	if _, err := st.VoidPurchase(ctx, pv.ID, "batal", "Owner"); err != nil {
		t.Fatalf("VoidPurchase: %v", err)
	}

	// Opname surplus on active variant in 2026-12 must not count as purchase StockInQty.
	var opSurplus CreateOpnameInput
	opSurplus.OpnameDate = "2026-12-05"
	opSurplus.Items = append(opSurplus.Items, struct {
		VariantID  int64 `json:"variant_id"`
		CountedQty int   `json:"counted_qty"`
	}{vid, 14})
	if _, err := st.CreateStockOpname(ctx, opSurplus); err != nil {
		t.Fatalf("CreateStockOpname surplus: %v", err)
	}

	dash, err := st.GetDashboardData(ctx, "2026-12-24", "2026-12", true)
	if err != nil {
		t.Fatalf("GetDashboardData: %v", err)
	}
	trend := map[string]int{}
	for _, pt := range dash.MonthlyTrend {
		trend[pt.Month] = pt.StockInQty
	}
	if trend["2026-10"] != 5 {
		t.Fatalf("2026-10 StockInQty = %d, want 5", trend["2026-10"])
	}
	if trend["2026-11"] != 0 {
		t.Fatalf("2026-11 StockInQty = %d, want 0 (voided)", trend["2026-11"])
	}
	if trend["2026-12"] != 0 {
		t.Fatalf("2026-12 StockInQty = %d, want 0 (opname surplus excluded)", trend["2026-12"])
	}

	// Archived variant: direct opname returns ErrNotFound; draft skips archived and preserves draft if all archived.
	pArch, err := st.CreateProduct(ctx, CreateProductInput{
		Name: "Kursi Arsip", Category: "Kursi", Unit: "Unit", Code: "KRS-ARCH",
		CostPrice: 100000, DefaultSellPrice: 200000, InitialStock: 2,
	})
	if err != nil {
		t.Fatalf("CreateProduct arch: %v", err)
	}
	archID := pArch.Variants[0].ID

	draftOnly, _ := st.CreateOpnameDraft(ctx, "2026-12-24", "Owner")
	_, err = st.UpdateOpnameDraft(ctx, draftOnly.ID, UpdateOpnameDraftInput{
		OpnameDate: "2026-12-24",
		Counts:     map[int64]int{archID: 9},
	})
	if err != nil {
		t.Fatalf("UpdateOpnameDraft only archived: %v", err)
	}

	draftMixed, _ := st.CreateOpnameDraft(ctx, "2026-12-24", "Owner")
	_, err = st.UpdateOpnameDraft(ctx, draftMixed.ID, UpdateOpnameDraftInput{
		OpnameDate: "2026-12-24",
		Counts:     map[int64]int{archID: 9, vid: 12},
	})
	if err != nil {
		t.Fatalf("UpdateOpnameDraft mixed: %v", err)
	}

	if err := st.DeleteVariant(ctx, archID); err != nil {
		t.Fatalf("DeleteVariant: %v", err)
	}

	var opArch CreateOpnameInput
	opArch.Items = append(opArch.Items, struct {
		VariantID  int64 `json:"variant_id"`
		CountedQty int   `json:"counted_qty"`
	}{archID, 5})
	if _, err := st.CreateStockOpname(ctx, opArch); !errors.Is(err, ErrNotFound) {
		t.Fatalf("CreateStockOpname on archived variant = %v, want ErrNotFound", err)
	}

	if _, err := st.ApplyOpnameDraft(ctx, draftOnly.ID, "Owner"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("ApplyOpnameDraft all archived = %v, want ErrInvalidInput", err)
	}
	if drafts, _ := st.ListOpnameDrafts(ctx); len(drafts) != 2 {
		t.Fatalf("failed ApplyOpnameDraft should keep drafts, got %d", len(drafts))
	}

	applied, err := st.ApplyOpnameDraft(ctx, draftMixed.ID, "Owner")
	if err != nil {
		t.Fatalf("ApplyOpnameDraft mixed: %v", err)
	}
	if len(applied.Items) != 1 || applied.Items[0].VariantID != vid {
		t.Fatalf("ApplyOpnameDraft mixed items = %+v, want only active %d", applied.Items, vid)
	}
	if got := findVariant(t, st, vid).CurrentStock; got != 12 {
		t.Fatalf("active variant stock = %d, want 12", got)
	}
}
