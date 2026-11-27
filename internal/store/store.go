package store

import (
	"context"
	"errors"
)

var (
	ErrNotFound          = errors.New("item tidak ditemukan")
	ErrInsufficientStock = errors.New("stok tidak mencukupi untuk mutasi ini")
	ErrDuplicateSKU      = errors.New("kode SKU sudah terdaftar")
	ErrInvalidInput      = errors.New("input tidak valid")
	ErrUnauthorized      = errors.New("username atau password salah")
	ErrDuplicateUser     = errors.New("username sudah digunakan")
)

type User struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	Role        string `json:"role"`
	CreatedAt   string `json:"created_at"`
}

type CreateUserInput struct {
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	Role        string `json:"role"`
	Password    string `json:"password"`
}

// Item represents a master furniture item or a specific finishing/size variant.
type Item struct {
	ID             int64  `json:"id"`
	ParentID       *int64 `json:"parent_id,omitempty"`
	SKU            string `json:"sku"`
	Name           string `json:"name"`
	Category       string `json:"category"`
	Material       string `json:"material"`
	Finishing      string `json:"finishing"`
	Dimensions     string `json:"dimensions"`
	LocationZone   string `json:"location_zone"`
	RackCode       string `json:"rack_code"`
	ColliCount     int    `json:"colli_count"`
	LeadTimeDays   int    `json:"lead_time_days"`
	QtyOnHand      int    `json:"qty_on_hand"`
	QtyAllocated   int    `json:"qty_allocated"`
	QtyShowroom    int    `json:"qty_showroom"`
	QtyRepair      int    `json:"qty_repair"`
	QtyDamaged     int    `json:"qty_damaged"`
	QtyMin         int    `json:"qty_min"`
	LastOutboundAt string `json:"last_outbound_at,omitempty"`
	CreatedAt      string `json:"created_at"`
	UpdatedAt      string `json:"updated_at"`
}

// Available returns sellable stock (OnHand - Allocated).
func (i Item) Available() int {
	avail := i.QtyOnHand - i.QtyAllocated
	if avail < 0 {
		return 0
	}
	return avail
}

type CreateItemInput struct {
	ParentID     *int64 `json:"parent_id,omitempty"`
	SKU          string `json:"sku"`
	Name         string `json:"name"`
	Category     string `json:"category"`
	Material     string `json:"material"`
	Finishing    string `json:"finishing"`
	Dimensions   string `json:"dimensions"`
	LocationZone string `json:"location_zone"`
	RackCode     string `json:"rack_code"`
	ColliCount   int    `json:"colli_count"`
	LeadTimeDays int    `json:"lead_time_days"`
	QtyOnHand    int    `json:"qty_on_hand"`
	QtyMin       int    `json:"qty_min"`
}

type UpdateItemInput struct {
	Name         string `json:"name"`
	Category     string `json:"category"`
	Material     string `json:"material"`
	Finishing    string `json:"finishing"`
	Dimensions   string `json:"dimensions"`
	LocationZone string `json:"location_zone"`
	RackCode     string `json:"rack_code"`
	ColliCount   int    `json:"colli_count"`
	LeadTimeDays int    `json:"lead_time_days"`
	QtyMin       int    `json:"qty_min"`
}

type Movement struct {
	ID          int64  `json:"id"`
	Code        string `json:"code"`
	ItemID      int64  `json:"item_id"`
	ItemSKU     string `json:"item_sku"`
	ItemName    string `json:"item_name"`
	Type        string `json:"type"`
	Qty         int    `json:"qty"`
	Party       string `json:"party"`
	ReferenceNo string `json:"reference_no"`
	Reason      string `json:"reason"`
	Notes       string `json:"notes"`
	CreatedBy   string `json:"created_by"`
	CreatedAt   string `json:"created_at"`
}

type RecordMovementInput struct {
	ItemID      int64  `json:"item_id"`
	Type        string `json:"type"`
	Qty         int    `json:"qty"`
	Party       string `json:"party"`
	ReferenceNo string `json:"reference_no"`
	Reason      string `json:"reason"`
	Notes       string `json:"notes"`
	CreatedBy   string `json:"-"`
}

type OpnameInput struct {
	ItemID    int64  `json:"item_id"`
	ActualQty int    `json:"actual_qty"`
	Notes     string `json:"notes"`
	CreatedBy string `json:"-"`
}

type Store interface {
	Authenticate(ctx context.Context, username, password string) (User, string, error)
	GetSessionUser(ctx context.Context, token string) (User, error)
	DeleteSession(ctx context.Context, token string) error
	ChangePassword(ctx context.Context, userID int64, oldPassword, newPassword string) error
	ListUsers(ctx context.Context) ([]User, error)
	CreateUser(ctx context.Context, in CreateUserInput) (User, error)
	DeleteUser(ctx context.Context, userID int64) error
	ListItems(ctx context.Context) ([]Item, error)
	CreateItem(ctx context.Context, in CreateItemInput) (Item, error)
	UpdateItem(ctx context.Context, id int64, in UpdateItemInput) (Item, error)
	ListMovements(ctx context.Context, movType string, limit int) ([]Movement, error)
	RecordMovement(ctx context.Context, in RecordMovementInput) (Movement, Item, error)
	RecordOpname(ctx context.Context, in OpnameInput) (Movement, Item, error)
	BackupPath() string
	Close() error
}
