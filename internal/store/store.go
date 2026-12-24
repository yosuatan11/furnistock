package store

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotFound          = errors.New("data tidak ditemukan")
	ErrInsufficientStock = errors.New("stok tidak mencukupi")
	ErrDuplicateCode     = errors.New("kode sudah terdaftar")
	ErrInvalidInput      = errors.New("input tidak valid")
	ErrUnauthorized      = errors.New("username atau password salah")
	ErrDuplicateUser     = errors.New("username sudah digunakan")
	ErrCategoryInUse     = errors.New("kategori masih dipakai oleh barang")
	ErrVariantInUse      = errors.New("barang tidak bisa dihapus karena masih ada stok atau sudah ada riwayat penjualan")
	ErrLastOwner         = errors.New("harus ada minimal satu owner")
)

type User struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	Role        string `json:"role"` // "owner" | "staff"
	CreatedAt   string `json:"created_at"`
}

type CreateUserInput struct {
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	Role        string `json:"role"`
	Password    string `json:"password"`
}

// UpdateUserInput edits an account. Password is optional: empty keeps the current one.
type UpdateUserInput struct {
	DisplayName string `json:"display_name"`
	Role        string `json:"role"`
	Password    string `json:"password"`
}

type Category struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	ProductCount int    `json:"product_count"`
	CreatedAt    string `json:"created_at"`
}

type Product struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Category  string `json:"category"`
	Brand     string `json:"brand"`
	Unit      string `json:"unit"`
	CreatedAt string `json:"created_at"`
	// Options are the variation dimensions (e.g. Ukuran, Tipe); empty for free-text variants.
	Options  []ProductOption  `json:"options"`
	Variants []ProductVariant `json:"variants"`
}

// ProductOption is one variation dimension and its allowed values, in display order.
type ProductOption struct {
	Name   string   `json:"name"`
	Values []string `json:"values"`
}

// OptionEdit is one option in a SetProductOptions request.
type OptionEdit struct {
	Name   string   `json:"name"`
	Values []string `json:"values"`
	// From is the index of the existing option this one continues; nil for a new option.
	From *int `json:"from"`
	// Renames maps an existing value to its new spelling.
	Renames map[string]string `json:"renames"`
}

type SetProductOptionsInput struct {
	Options []OptionEdit `json:"options"`
	// Assign sets a variant's values explicitly (variant id → one value per option).
	Assign map[int64][]string `json:"assign"`
}

type ProductVariant struct {
	ID          int64  `json:"id"`
	ProductID   int64  `json:"product_id"`
	ProductName string `json:"product_name,omitempty"`
	Category    string `json:"category,omitempty"`
	Brand       string `json:"brand,omitempty"`
	Unit        string `json:"unit,omitempty"`
	Code        string `json:"code"`
	VariantName string `json:"variant_name"`
	// OptionValues holds one value per product option, in option order.
	OptionValues     []string `json:"option_values"`
	CostPrice        int64    `json:"cost_price"`
	DefaultSellPrice int64    `json:"default_sell_price"`
	InitialStock     int      `json:"initial_stock"`
	StockIn          int      `json:"stock_in"`
	StockOut         int      `json:"stock_out"`
	CurrentStock     int      `json:"current_stock"`
	CreatedAt        string   `json:"created_at"`
}

type CreateProductInput struct {
	Name             string `json:"name"`
	Category         string `json:"category"`
	Brand            string `json:"brand"`
	Unit             string `json:"unit"`
	Code             string `json:"code"`
	VariantName      string `json:"variant_name"`
	CostPrice        int64  `json:"cost_price"`
	DefaultSellPrice int64  `json:"default_sell_price"`
	InitialStock     int    `json:"initial_stock"`
	// With Options and Variants set, the product is created with every listed
	// variant instead of the single one described by the fields above.
	Options  []ProductOption      `json:"options"`
	Variants []CreateVariantInput `json:"variants"`
}

type CreateVariantInput struct {
	ProductID        int64    `json:"product_id"`
	Code             string   `json:"code"`
	VariantName      string   `json:"variant_name"`
	OptionValues     []string `json:"option_values"`
	CostPrice        int64    `json:"cost_price"`
	DefaultSellPrice int64    `json:"default_sell_price"`
	InitialStock     int      `json:"initial_stock"`
}

type UpdateVariantInput struct {
	ProductName string `json:"product_name"`
	Category    string `json:"category"`
	Brand       string `json:"brand"`
	Unit        string `json:"unit"`
	VariantName string `json:"variant_name"`
	// OptionValues, when set on a product with options, replaces the variant's values (and name).
	OptionValues     []string `json:"option_values"`
	CostPrice        int64    `json:"cost_price"`
	DefaultSellPrice int64    `json:"default_sell_price"`
	// KeepCostPrice leaves cost_price untouched. Set by the API for staff, who
	// never see the real cost and so cannot send it back.
	KeepCostPrice bool `json:"-"`
}

type StockMovement struct {
	ID          int64  `json:"id"`
	VariantID   int64  `json:"variant_id"`
	VariantCode string `json:"variant_code"`
	ItemName    string `json:"item_name"`
	Type        string `json:"type"` // "initial" | "in" | "out"
	Qty         int    `json:"qty"`
	UnitCost    int64  `json:"unit_cost"`
	Reference   string `json:"reference"`
	Notes       string `json:"notes"`
	CreatedBy   string `json:"created_by"`
	CreatedAt   string `json:"created_at"`
}

type RecordStockInput struct {
	VariantID       int64  `json:"variant_id"`
	Type            string `json:"type"` // "in" | "out"
	Qty             int    `json:"qty"`
	UnitCost        int64  `json:"unit_cost"`
	UpdateCostPrice bool   `json:"update_cost_price"`
	Reference       string `json:"reference"`
	Notes           string `json:"notes"`
	CreatedBy       string `json:"-"`
}

type Sale struct {
	ID            int64         `json:"id"`
	InvoiceNo     string        `json:"invoice_no"`
	SaleDate      string        `json:"sale_date"`
	CustomerName  string        `json:"customer_name"`
	CustomerPhone string        `json:"customer_phone"`
	DueDate       string        `json:"due_date"`
	TotalAmount   int64         `json:"total_amount"`
	TotalCost     int64         `json:"total_cost"`
	GrossProfit   int64         `json:"gross_profit"`
	PaidAmount    int64         `json:"paid_amount"`
	Remaining     int64         `json:"remaining"`
	Status        string        `json:"status"` // "paid" | "partial" | "credit" | "void"
	Notes         string        `json:"notes"`
	CreatedBy     string        `json:"created_by"`
	CreatedAt     string        `json:"created_at"`
	Items         []SaleItem    `json:"items"`
	Payments      []SalePayment `json:"payments"`
}

type SaleItem struct {
	ID           int64  `json:"id"`
	SaleID       int64  `json:"sale_id"`
	VariantID    int64  `json:"variant_id"`
	VariantCode  string `json:"variant_code"`
	ProductName  string `json:"product_name"`
	VariantName  string `json:"variant_name"`
	Unit         string `json:"unit"`
	Qty          int    `json:"qty"`
	SellPrice    int64  `json:"sell_price"`
	CostPrice    int64  `json:"cost_price"`
	SubtotalSell int64  `json:"subtotal_sell"`
	SubtotalCost int64  `json:"subtotal_cost"`
	GrossProfit  int64  `json:"gross_profit"`
}

type SalePayment struct {
	ID          int64  `json:"id"`
	SaleID      int64  `json:"sale_id"`
	PaymentDate string `json:"payment_date"`
	Method      string `json:"method"`       // "cash" | "transfer" | "qris"
	PaymentType string `json:"payment_type"` // "full" | "dp" | "installment"
	Amount      int64  `json:"amount"`
	Notes       string `json:"notes"`
	CreatedBy   string `json:"created_by"`
	CreatedAt   string `json:"created_at"`
}

type CreateSaleItemInput struct {
	VariantID int64 `json:"variant_id"`
	Qty       int   `json:"qty"`
	SellPrice int64 `json:"sell_price"`
}

type CreateSalePaymentInput struct {
	Method      string `json:"method"`
	PaymentType string `json:"payment_type"`
	Amount      int64  `json:"amount"`
	Notes       string `json:"notes"`
}

type CreateSaleInput struct {
	SaleDate      string                   `json:"sale_date"`
	CustomerName  string                   `json:"customer_name"`
	CustomerPhone string                   `json:"customer_phone"`
	DueDate       string                   `json:"due_date"`
	Notes         string                   `json:"notes"`
	Items         []CreateSaleItemInput    `json:"items"`
	Payments      []CreateSalePaymentInput `json:"payments"`
	CreatedBy     string                   `json:"-"`
}

type AddPaymentInput struct {
	SaleID      int64  `json:"-"`
	PaymentDate string `json:"payment_date"`
	Method      string `json:"method"`
	Amount      int64  `json:"amount"`
	Notes       string `json:"notes"`
	CreatedBy   string `json:"-"`
}

type ExpenseCategory struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	CreatedAt string `json:"created_at"`
}

type Expense struct {
	ID            int64  `json:"id"`
	ExpenseDate   string `json:"expense_date"`
	Category      string `json:"category"`
	Description   string `json:"description"`
	Amount        int64  `json:"amount"`
	PaymentMethod string `json:"payment_method"` // "cash" | "transfer"
	CreatedBy     string `json:"created_by"`
	CreatedAt     string `json:"created_at"`
}

type CreateExpenseInput struct {
	ExpenseDate   string `json:"expense_date"`
	Category      string `json:"category"`
	Description   string `json:"description"`
	Amount        int64  `json:"amount"`
	PaymentMethod string `json:"payment_method"`
	CreatedBy     string `json:"-"`
}

type CategorySales struct {
	Category    string `json:"category"`
	QtySold     int    `json:"qty_sold"`
	TotalSales  int64  `json:"total_sales"`
	GrossProfit int64  `json:"gross_profit"`
}

type DailyReport struct {
	Date               string `json:"date"`
	TotalSales         int64  `json:"total_sales"`
	TotalUnitsSold     int    `json:"total_units_sold"`
	TotalCost          int64  `json:"total_cost"`
	GrossProfit        int64  `json:"gross_profit"`
	NewSaleCash        int64  `json:"new_sale_cash"`
	NewSaleTransfer    int64  `json:"new_sale_transfer"`
	NewSaleQRIS        int64  `json:"new_sale_qris"`
	SettlementCash     int64  `json:"settlement_cash"`
	SettlementTransfer int64  `json:"settlement_transfer"`
	SettlementQRIS     int64  `json:"settlement_qris"`
	TotalCash          int64  `json:"total_cash"`
	TotalTransfer      int64  `json:"total_transfer"`
	TotalQRIS          int64  `json:"total_qris"`
	NewReceivable      int64  `json:"new_receivable"`
	TotalExpenses      int64  `json:"total_expenses"`
}

type MonthlyReport struct {
	Month         string          `json:"month"`
	TotalSales    int64           `json:"total_sales"`
	TotalCost     int64           `json:"total_cost"`
	GrossProfit   int64           `json:"gross_profit"`
	TotalCash     int64           `json:"total_cash"`
	TotalTransfer int64           `json:"total_transfer"`
	TotalQRIS     int64           `json:"total_qris"`
	TotalPiutang  int64           `json:"total_piutang"`
	TotalExpenses int64           `json:"total_expenses"`
	NetProfit     int64           `json:"net_profit"`
	ByCategory    []CategorySales `json:"by_category"`
}

type MonthlyTrendPoint struct {
	Month       string `json:"month"`
	Label       string `json:"label"`
	StockInQty  int    `json:"stock_in_qty"`
	StockOutQty int    `json:"stock_out_qty"`
	SalesAmount int64  `json:"sales_amount"`
}

type TopProductItem struct {
	VariantID   int64  `json:"variant_id"`
	ProductName string `json:"product_name"`
	VariantName string `json:"variant_name"`
	Code        string `json:"code"`
	QtySold     int    `json:"qty_sold"`
	TotalSales  int64  `json:"total_sales"`
}

type RecentActivityItem struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"` // "stock_in" | "stock_out" | "sale" | "dp" | "settlement"
	Title     string `json:"title"`
	Subtitle  string `json:"subtitle"`
	TimeLabel string `json:"time_label"`
	SortAt    string `json:"-"`
}

type DashboardData struct {
	Date              string               `json:"date"`
	Month             string               `json:"month"`
	TodaySales        int64                `json:"today_sales"`
	TodayInvoiceCount int                  `json:"today_invoice_count"`
	TodayGrossProfit  int64                `json:"today_gross_profit"`
	YesterdaySales    int64                `json:"yesterday_sales"`
	MonthSales        int64                `json:"month_sales"`
	MonthInvoiceCount int                  `json:"month_invoice_count"`
	MonthlyTarget     int64                `json:"monthly_target"`
	MonthlyTargetSet  bool                 `json:"monthly_target_set"`
	TotalStockValue   int64                `json:"total_stock_value"`
	TotalStockUnits   int                  `json:"total_stock_units"`
	TotalProductCount int                  `json:"total_product_count"`
	TotalReceivable   int64                `json:"total_receivable"`
	ReceivableCount   int                  `json:"receivable_count"`
	LowStockCount     int                  `json:"low_stock_count"`
	OutOfStockCount   int                  `json:"out_of_stock_count"`
	TodayCash         int64                `json:"today_cash"`
	TodayTransfer     int64                `json:"today_transfer"`
	TodayQRIS         int64                `json:"today_qris"`
	TodayExpenses     int64                `json:"today_expenses"`
	MonthlyTrend      []MonthlyTrendPoint  `json:"monthly_trend"`
	TopProducts       []TopProductItem     `json:"top_products"`
	TopProductsScope  string               `json:"top_products_scope"` // "month" or "all"
	RecentActivities  []RecentActivityItem `json:"recent_activities"`
}

type Store interface {
	// Auth & Users
	Authenticate(ctx context.Context, username, password string, ttl time.Duration) (User, string, error)
	GetSessionUser(ctx context.Context, token string) (User, error)
	DeleteSession(ctx context.Context, token string) error
	ChangePassword(ctx context.Context, userID int64, oldPassword, newPassword string) error
	ListUsers(ctx context.Context) ([]User, error)
	CreateUser(ctx context.Context, in CreateUserInput) (User, error)
	UpdateUser(ctx context.Context, userID int64, in UpdateUserInput) (User, error)
	DeleteUser(ctx context.Context, userID int64) error

	// Products, Categories, Variants & Stock (Phase 2)
	ListCategories(ctx context.Context) ([]Category, error)
	CreateCategory(ctx context.Context, name string) (Category, error)
	UpdateCategory(ctx context.Context, id int64, name string) (Category, error)
	DeleteCategory(ctx context.Context, id int64) error
	ListProducts(ctx context.Context) ([]Product, error)
	CreateProduct(ctx context.Context, in CreateProductInput) (Product, error)
	CreateVariant(ctx context.Context, in CreateVariantInput) (ProductVariant, error)
	UpdateVariant(ctx context.Context, variantID int64, in UpdateVariantInput) (ProductVariant, error)
	CreateVariants(ctx context.Context, productID int64, list []CreateVariantInput) ([]ProductVariant, error)
	SetProductOptions(ctx context.Context, productID int64, in SetProductOptionsInput) error
	DeleteVariant(ctx context.Context, variantID int64) error
	ListArchivedVariants(ctx context.Context) ([]ProductVariant, error)
	RestoreVariant(ctx context.Context, variantID int64) (ProductVariant, error)
	RecordStockMovement(ctx context.Context, in RecordStockInput) (StockMovement, ProductVariant, error)
	ListStockMovements(ctx context.Context, variantID int64) ([]StockMovement, error)
	CreatePurchase(ctx context.Context, in CreatePurchaseInput) (Purchase, error)
	ListPurchases(ctx context.Context, month string) ([]Purchase, error)
	VoidPurchase(ctx context.Context, id int64, reason, by string) (Purchase, error)
	CreateStockOpname(ctx context.Context, in CreateOpnameInput) (StockOpname, error)
	ListStockOpnames(ctx context.Context) ([]StockOpname, error)
	ListOpnameDrafts(ctx context.Context) ([]OpnameDraft, error)
	CreateOpnameDraft(ctx context.Context, date, by string) (OpnameDraft, error)
	UpdateOpnameDraft(ctx context.Context, id int64, in UpdateOpnameDraftInput) (OpnameDraft, error)
	DeleteOpnameDraft(ctx context.Context, id int64) error
	ApplyOpnameDraft(ctx context.Context, id int64, by string) (StockOpname, error)

	// Sales, Split Payments, Receivables & Expenses (Phase 3)
	ListSales(ctx context.Context, dateFilter string, onlyReceivable bool) ([]Sale, error)
	CreateSale(ctx context.Context, in CreateSaleInput) (Sale, error)
	AddSalePayment(ctx context.Context, in AddPaymentInput) (Sale, error)
	VoidSale(ctx context.Context, saleID int64, reason string) (Sale, error)
	ListExpenses(ctx context.Context, monthFilter string) ([]Expense, error)
	CreateExpense(ctx context.Context, in CreateExpenseInput) (Expense, error)
	DeleteExpense(ctx context.Context, expenseID int64) error
	ListExpenseCategories(ctx context.Context) ([]ExpenseCategory, error)
	CreateExpenseCategory(ctx context.Context, name string) (ExpenseCategory, error)
	UpdateExpenseCategory(ctx context.Context, id int64, name string) (ExpenseCategory, error)
	DeleteExpenseCategory(ctx context.Context, id int64) error

	// Reports & Backup (Phase 4)
	GetDailyReport(ctx context.Context, date string) (DailyReport, error)
	GetMonthlyReport(ctx context.Context, month string) (MonthlyReport, error)
	GetDashboardData(ctx context.Context, date, month string, isOwner bool) (DashboardData, error)
	SetMonthlyTarget(ctx context.Context, target int64) (int64, error)

	BackupPath() string
	Close() error
}
