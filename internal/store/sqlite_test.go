package store

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

func TestPhase1AuthAndUsers(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test.db")
	st, err := NewSQLiteStore(dbPath)
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()

	ctx := context.Background()

	// Seeded users should exist
	users, err := st.ListUsers(ctx)
	if err != nil {
		t.Fatalf("ListUsers: %v", err)
	}
	if len(users) != 2 {
		t.Fatalf("expected 2 seeded users, got %d", len(users))
	}

	// Authenticate owner
	u, token, err := st.Authenticate(ctx, "admin", "furnistock123", time.Hour)
	if err != nil {
		t.Fatalf("Authenticate admin: %v", err)
	}
	if u.Role != "owner" || token == "" {
		t.Fatalf("unexpected user/token: %+v", u)
	}

	// Session lookup
	su, err := st.GetSessionUser(ctx, token)
	if err != nil || su.ID != u.ID {
		t.Fatalf("GetSessionUser: %v", err)
	}

	// Change password
	if err := st.ChangePassword(ctx, u.ID, "furnistock123", "newpass123"); err != nil {
		t.Fatalf("ChangePassword: %v", err)
	}
	if _, _, err := st.Authenticate(ctx, "admin", "furnistock123", time.Hour); err == nil {
		t.Fatalf("old password should fail")
	}
	if _, _, err := st.Authenticate(ctx, "admin", "newpass123", time.Hour); err != nil {
		t.Fatalf("new password should succeed: %v", err)
	}

	// Create & delete staff
	staff, err := st.CreateUser(ctx, CreateUserInput{
		Username:    "staf_b",
		DisplayName: "Staf B",
		Role:        "staff",
		Password:    "secret12",
	})
	if err != nil {
		t.Fatalf("CreateUser: %v", err)
	}
	if err := st.DeleteUser(ctx, staff.ID); err != nil {
		t.Fatalf("DeleteUser: %v", err)
	}
}

func TestPhase2ProductsAndStock(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test2.db")
	st, err := NewSQLiteStore(dbPath)
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()

	ctx := context.Background()

	products, err := st.ListProducts(ctx)
	if err != nil {
		t.Fatalf("ListProducts: %v", err)
	}
	if len(products) < 4 {
		t.Fatalf("expected seeded products, got %d", len(products))
	}

	created, err := st.CreateProduct(ctx, CreateProductInput{
		Name:             "Kursi Teras Rotan",
		Category:         "Kursi",
		Brand:            "Anyam",
		Unit:             "Set",
		Code:             "KRS-RTN-01",
		VariantName:      "Natural",
		CostPrice:        800000,
		DefaultSellPrice: 1200000,
		InitialStock:     5,
	})
	if err != nil {
		t.Fatalf("CreateProduct: %v", err)
	}

	v2, err := st.CreateVariant(ctx, CreateVariantInput{
		ProductID:        created.ID,
		Code:             "KRS-RTN-02",
		VariantName:      "Hitam",
		CostPrice:        850000,
		DefaultSellPrice: 1250000,
		InitialStock:     2,
	})
	if err != nil {
		t.Fatalf("CreateVariant: %v", err)
	}

	// Stock in + update cost price
	_, updated, err := st.RecordStockMovement(ctx, RecordStockInput{
		VariantID:       v2.ID,
		Type:            "in",
		Qty:             4,
		UnitCost:        900000,
		UpdateCostPrice: true,
		Reference:       "SJ-001",
		CreatedBy:       "Owner Toko",
	})
	if err != nil {
		t.Fatalf("RecordStockMovement in: %v", err)
	}
	if updated.CurrentStock != 6 || updated.StockIn != 4 || updated.CostPrice != 883333 {
		t.Fatalf("unexpected variant state after stock in: %+v", updated)
	}

	// Stock out exceeding stock should fail
	if _, _, err := st.RecordStockMovement(ctx, RecordStockInput{
		VariantID: v2.ID,
		Type:      "out",
		Qty:       99,
	}); err == nil {
		t.Fatalf("expected insufficient stock error")
	}

	// Category in use cannot be deleted, unused category can be deleted
	cats, err := st.ListCategories(ctx)
	if err != nil {
		t.Fatalf("ListCategories: %v", err)
	}
	for _, c := range cats {
		if c.Name == "Springbed" {
			if err := st.DeleteCategory(ctx, c.ID); err != ErrCategoryInUse {
				t.Fatalf("expected ErrCategoryInUse, got %v", err)
			}
		}
	}
	tempCat, err := st.CreateCategory(ctx, "Nakas")
	if err != nil {
		t.Fatalf("CreateCategory: %v", err)
	}
	if err := st.DeleteCategory(ctx, tempCat.ID); err != nil {
		t.Fatalf("DeleteCategory unused: %v", err)
	}
}

func TestPhase3SalesPaymentsAndExpenses(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test3.db")
	st, err := NewSQLiteStore(dbPath)
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()

	ctx := context.Background()
	products, err := st.ListProducts(ctx)
	if err != nil || len(products) == 0 {
		t.Fatalf("ListProducts: %v", err)
	}

	var targetVariant ProductVariant
	for _, p := range products {
		if len(p.Variants) > 0 && p.Variants[0].CurrentStock >= 2 {
			targetVariant = p.Variants[0]
			break
		}
	}

	// Split payment + partial DP -> remaining becomes receivable
	sale, err := st.CreateSale(ctx, CreateSaleInput{
		SaleDate:     "2026-12-03",
		CustomerName: "Ibu Maya",
		Items: []CreateSaleItemInput{
			{VariantID: targetVariant.ID, Qty: 2, SellPrice: targetVariant.DefaultSellPrice - 100000},
		},
		Payments: []CreateSalePaymentInput{
			{Method: "cash", PaymentType: "dp", Amount: 1000000},
			{Method: "transfer", PaymentType: "dp", Amount: 500000},
		},
		CreatedBy: "Owner Toko",
	})
	if err != nil {
		t.Fatalf("CreateSale: %v", err)
	}
	if sale.Status != "partial" || sale.PaidAmount != 1500000 || sale.Remaining != sale.TotalAmount-1500000 {
		t.Fatalf("unexpected sale state: %+v", sale)
	}

	// Settle remaining receivable
	settled, err := st.AddSalePayment(ctx, AddPaymentInput{
		SaleID:      sale.ID,
		PaymentDate: "2026-12-03",
		Method:      "qris",
		Amount:      sale.Remaining,
		CreatedBy:   "Owner Toko",
	})
	if err != nil {
		t.Fatalf("AddSalePayment: %v", err)
	}
	if settled.Status != "paid" || settled.Remaining != 0 {
		t.Fatalf("expected paid after settlement, got %+v", settled)
	}

	// Void sale restores stock
	voided, err := st.VoidSale(ctx, sale.ID, "Salah input")
	if err != nil || voided.Status != "void" {
		t.Fatalf("VoidSale: %v", err)
	}

	// Record expense
	exp, err := st.CreateExpense(ctx, CreateExpenseInput{
		ExpenseDate:   "2026-12-03",
		Category:      "Operasional",
		Description:   "BBM Armada",
		Amount:        250000,
		PaymentMethod: "cash",
		CreatedBy:     "Owner Toko",
	})
	if err != nil || exp.Amount != 250000 {
		t.Fatalf("CreateExpense: %v", err)
	}
}

func TestPhase4ReportsAndMovingAvg(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test.db")
	st, err := NewSQLiteStore(dbPath)
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()

	ctx := context.Background()

	cats, err := st.ListCategories(ctx)
	if err != nil || len(cats) == 0 {
		t.Fatalf("ListCategories: %v", err)
	}

	prod, err := st.CreateProduct(ctx, CreateProductInput{
		Name:             "Lemari Uji",
		Category:         cats[0].Name,
		Brand:            "Jati",
		Unit:             "pcs",
		Code:             "TST-MA-01",
		VariantName:      "Jati 2 Pintu",
		CostPrice:        1000000,
		DefaultSellPrice: 2000000,
		InitialStock:     2,
	})
	if err != nil || len(prod.Variants) == 0 {
		t.Fatalf("CreateProduct: %v", err)
	}
	v := prod.Variants[0]

	// Moving average: (2 * 1_000_000 + 2 * 2_000_000) / 4 = 1_500_000
	_, updatedV, err := st.RecordStockMovement(ctx, RecordStockInput{
		VariantID:       v.ID,
		Type:            "in",
		Qty:             2,
		UnitCost:        2000000,
		UpdateCostPrice: true,
		CreatedBy:       "Owner",
	})
	if err != nil {
		t.Fatalf("RecordStockMovement: %v", err)
	}
	if updatedV.CurrentStock != 4 || updatedV.CostPrice != 1500000 {
		t.Fatalf("expected stock=4 cost=1500000, got stock=%d cost=%d", updatedV.CurrentStock, updatedV.CostPrice)
	}

	// Sale on 2026-12-01: 2 pcs @ 2,200,000 = 4,400,000 (cost = 3,000,000, gross = 1,400,000), DP cash 2,000,000
	sale, err := st.CreateSale(ctx, CreateSaleInput{
		SaleDate:     "2026-12-01",
		CustomerName: "Pak Budi",
		Items:        []CreateSaleItemInput{{VariantID: v.ID, Qty: 2, SellPrice: 2200000}},
		Payments:     []CreateSalePaymentInput{{Method: "cash", PaymentType: "dp", Amount: 2000000}},
		CreatedBy:    "Owner",
	})
	if err != nil {
		t.Fatalf("CreateSale: %v", err)
	}

	// Settlement on 2026-12-02: transfer 1,000,000 (remaining = 1,400,000)
	if _, err := st.AddSalePayment(ctx, AddPaymentInput{
		SaleID:      sale.ID,
		PaymentDate: "2026-12-02",
		Method:      "transfer",
		Amount:      1000000,
		CreatedBy:   "Owner",
	}); err != nil {
		t.Fatalf("AddSalePayment: %v", err)
	}

	// Expense on 2026-12-02: 400,000
	if _, err := st.CreateExpense(ctx, CreateExpenseInput{
		ExpenseDate:   "2026-12-02",
		Category:      "Listrik",
		Description:   "Token Listrik",
		Amount:        400000,
		PaymentMethod: "cash",
		CreatedBy:     "Owner",
	}); err != nil {
		t.Fatalf("CreateExpense: %v", err)
	}

	d1, err := st.GetDailyReport(ctx, "2026-12-01")
	if err != nil {
		t.Fatalf("GetDailyReport d1: %v", err)
	}
	if d1.TotalSales != 4400000 || d1.TotalCost != 3000000 || d1.GrossProfit != 1400000 || d1.NewSaleCash != 2000000 || d1.NewReceivable != 1400000 {
		t.Fatalf("unexpected d1 report: %+v", d1)
	}

	d2, err := st.GetDailyReport(ctx, "2026-12-02")
	if err != nil {
		t.Fatalf("GetDailyReport d2: %v", err)
	}
	if d2.SettlementTransfer != 1000000 || d2.TotalExpenses != 400000 {
		t.Fatalf("unexpected d2 report: %+v", d2)
	}

	m, err := st.GetMonthlyReport(ctx, "2026-12")
	if err != nil {
		t.Fatalf("GetMonthlyReport: %v", err)
	}
	if m.TotalSales != 4400000 || m.GrossProfit != 1400000 || m.TotalExpenses != 400000 || m.NetProfit != 1000000 || m.TotalPiutang != 1400000 {
		t.Fatalf("unexpected monthly report: %+v", m)
	}
	if len(m.ByCategory) == 0 || m.ByCategory[0].QtySold != 2 {
		t.Fatalf("unexpected ByCategory: %+v", m.ByCategory)
	}

	movs, err := st.ListStockMovements(ctx, v.ID)
	if err != nil || len(movs) < 2 {
		t.Fatalf("ListStockMovements: %v (len=%d)", err, len(movs))
	}

	exps, err := st.ListExpenses(ctx, "2026-12")
	if err != nil || len(exps) == 0 {
		t.Fatalf("ListExpenses: %v", err)
	}
	if err := st.DeleteExpense(ctx, exps[0].ID); err != nil {
		t.Fatalf("DeleteExpense: %v", err)
	}
}

func TestPhase6ExpenseCategoriesSoftDelete(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test.db")
	st, err := NewSQLiteStore(dbPath)
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()

	ctx := context.Background()

	// Seeded 5 categories
	cats, err := st.ListExpenseCategories(ctx)
	if err != nil || len(cats) != 5 {
		t.Fatalf("expected 5 seeded expense categories, got %d (err=%v)", len(cats), err)
	}

	// Create expense with category "Operasional"
	exp, err := st.CreateExpense(ctx, CreateExpenseInput{
		ExpenseDate:   "2026-12-03",
		Category:      "Operasional",
		Description:   "Beli Lakban",
		Amount:        25000,
		PaymentMethod: "cash",
		CreatedBy:     "Owner",
	})
	if err != nil {
		t.Fatalf("CreateExpense: %v", err)
	}

	// Opsi A: Rename "Operasional" -> "Operasional Toko"; existing expense history stays "Operasional"
	updated, err := st.UpdateExpenseCategory(ctx, cats[0].ID, "Operasional Toko")
	if err != nil || updated.Name != "Operasional Toko" {
		t.Fatalf("UpdateExpenseCategory: %+v err=%v", updated, err)
	}
	exps, err := st.ListExpenses(ctx, "2026-12")
	if err != nil || len(exps) != 1 || exps[0].ID != exp.ID || exps[0].Category != "Operasional" {
		t.Fatalf("expected existing expense category unchanged, got %+v", exps)
	}

	// Soft delete "Operasional Toko" -> hidden from ListExpenseCategories, history still intact
	if err := st.DeleteExpenseCategory(ctx, updated.ID); err != nil {
		t.Fatalf("DeleteExpenseCategory: %v", err)
	}
	afterDel, err := st.ListExpenseCategories(ctx)
	if err != nil || len(afterDel) != 4 {
		t.Fatalf("expected 4 active categories after soft delete, got %d", len(afterDel))
	}
	expsAfter, _ := st.ListExpenses(ctx, "2026-12")
	if len(expsAfter) != 1 {
		t.Fatalf("expected expense history preserved, got %d", len(expsAfter))
	}

	// Re-create same name -> restores soft-deleted row
	restored, err := st.CreateExpenseCategory(ctx, "operasional toko")
	if err != nil || restored.ID != updated.ID {
		t.Fatalf("expected restore of id=%d, got %+v err=%v", updated.ID, restored, err)
	}

	// Phase 9: Credit sale Payments slice must be non-nil, UpdateCategory, DeleteVariant guard
	pZero, err := st.CreateProduct(ctx, CreateProductInput{
		Name:             "Kursi Hapus Uji",
		Category:         "Kursi",
		Unit:             "Unit",
		Code:             "DEL-001",
		VariantName:      "Standard",
		CostPrice:        50000,
		DefaultSellPrice: 100000,
		InitialStock:     0,
	})
	if err != nil || len(pZero.Variants) == 0 {
		t.Fatalf("CreateProduct zero stock: %v", err)
	}
	if err := st.DeleteVariant(ctx, pZero.Variants[0].ID); err != nil {
		t.Fatalf("DeleteVariant zero stock no sales should succeed: %v", err)
	}

	// Credit sale (empty payments) -> Payments must be non-nil []
	prods, _ := st.ListProducts(ctx)
	creditSale, err := st.CreateSale(ctx, CreateSaleInput{
		SaleDate:     "2026-12-03",
		CustomerName: "Kredit Uji",
		Items:        []CreateSaleItemInput{{VariantID: prods[0].Variants[0].ID, Qty: 1, SellPrice: 100000}},
		Payments:     nil,
		CreatedBy:    "Owner",
	})
	if err != nil {
		t.Fatalf("CreateSale credit: %v", err)
	}
	if creditSale.Payments == nil {
		t.Fatalf("expected non-nil empty Payments slice on credit sale")
	}

	// Phase 13: Archive (soft-delete) variant with stock/sales, list archived, and restore
	if err := st.DeleteVariant(ctx, prods[0].Variants[0].ID); err != nil {
		t.Fatalf("DeleteVariant archive: %v", err)
	}
	archived, err := st.ListArchivedVariants(ctx)
	if err != nil || len(archived) == 0 {
		t.Fatalf("ListArchivedVariants: %v len=%d", err, len(archived))
	}
	restoredV, err := st.RestoreVariant(ctx, prods[0].Variants[0].ID)
	if err != nil || restoredV.ID != prods[0].Variants[0].ID {
		t.Fatalf("RestoreVariant: %v", err)
	}
}

func TestDateWIBDiniHari(t *testing.T) {
	// 01:00 WIB 15 Des 2026 = 18:00 UTC 14 Des 2026.
	// Tanggal nota harus 15 Des (WIB), bukan 14 Des (UTC).
	utc := time.Date(2026, 12, 14, 18, 0, 0, 0, time.UTC)
	if got := dateWIB(utc); got != "2026-12-15" {
		t.Fatalf("dateWIB dini hari = %s, mau 2026-12-15", got)
	}
	if got := invoiceDatePart(dateWIB(utc)); got != "1215" {
		t.Fatalf("invoiceDatePart = %s, mau 1215", got)
	}
	// 06:59 WIB masih tanggal WIB yang sama; 23:30 WIB belum ganti hari.
	if got := dateWIB(time.Date(2026, 12, 14, 23, 59, 0, 0, time.UTC)); got != "2026-12-15" {
		t.Fatalf("dateWIB 06:59 WIB = %s, mau 2026-12-15", got)
	}
	if got := dateWIB(time.Date(2026, 12, 15, 16, 30, 0, 0, time.UTC)); got != "2026-12-15" {
		t.Fatalf("dateWIB 23:30 WIB = %s, mau 2026-12-15", got)
	}
}

// Staff never see cost_price, so their edits and stock-ins must not change it.
func TestCostPriceProtectedFromStaffWrites(t *testing.T) {
	st, err := NewSQLiteStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()
	ctx := context.Background()

	p, err := st.CreateProduct(ctx, CreateProductInput{
		Name: "Kursi Tes", Category: "Kursi", Unit: "Unit", Code: "KRS-TES",
		CostPrice: 1000000, DefaultSellPrice: 1500000, InitialStock: 2,
	})
	if err != nil {
		t.Fatalf("CreateProduct: %v", err)
	}
	vid := p.Variants[0].ID

	v, err := st.UpdateVariant(ctx, vid, UpdateVariantInput{
		ProductName: "Kursi Tes", Category: "Kursi", Unit: "Unit",
		CostPrice: 0, DefaultSellPrice: 1600000, KeepCostPrice: true,
	})
	if err != nil {
		t.Fatalf("UpdateVariant: %v", err)
	}
	if v.CostPrice != 1000000 || v.DefaultSellPrice != 1600000 {
		t.Fatalf("staff edit: cost=%d sell=%d, want cost 1000000 sell 1600000", v.CostPrice, v.DefaultSellPrice)
	}

	_, v, err = st.RecordStockMovement(ctx, RecordStockInput{VariantID: vid, Type: "in", Qty: 2, UnitCost: 0, UpdateCostPrice: true})
	if err != nil {
		t.Fatalf("RecordStockMovement: %v", err)
	}
	if v.CostPrice != 1000000 || v.CurrentStock != 4 {
		t.Fatalf("zero-cost stock in: cost=%d stock=%d, want 1000000 and 4", v.CostPrice, v.CurrentStock)
	}
}

func TestUpdateUser(t *testing.T) {
	st, err := NewSQLiteStore(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("NewSQLiteStore: %v", err)
	}
	defer func() { _ = st.Close() }()
	ctx := context.Background()

	staff, err := st.CreateUser(ctx, CreateUserInput{Username: "budi", DisplayName: "Budi", Role: "staff", Password: "rahasia1"})
	if err != nil {
		t.Fatalf("CreateUser: %v", err)
	}
	_, token, err := st.Authenticate(ctx, "budi", "rahasia1", time.Hour)
	if err != nil {
		t.Fatalf("Authenticate: %v", err)
	}

	u, err := st.UpdateUser(ctx, staff.ID, UpdateUserInput{DisplayName: " Budi S ", Role: "staff", Password: "baru1234"})
	if err != nil {
		t.Fatalf("UpdateUser: %v", err)
	}
	if u.DisplayName != "Budi S" || u.Role != "staff" {
		t.Fatalf("unexpected user %+v", u)
	}
	if _, err := st.GetSessionUser(ctx, token); err == nil {
		t.Fatalf("old session should end after a password reset")
	}
	if _, _, err := st.Authenticate(ctx, "budi", "baru1234", time.Hour); err != nil {
		t.Fatalf("new password should work: %v", err)
	}

	if _, err := st.UpdateUser(ctx, staff.ID, UpdateUserInput{DisplayName: "Budi", Role: "staff", Password: "123"}); err != ErrInvalidInput {
		t.Fatalf("short password: got %v", err)
	}

	users, _ := st.ListUsers(ctx)
	var owner User
	for _, x := range users {
		if x.Role == "owner" {
			owner = x
		}
	}
	if _, err := st.UpdateUser(ctx, owner.ID, UpdateUserInput{DisplayName: owner.DisplayName, Role: "staff"}); err != ErrLastOwner {
		t.Fatalf("demoting the last owner: got %v", err)
	}
}
