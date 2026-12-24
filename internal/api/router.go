package api

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"time"

	"furnistock/internal/store"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const sessionCookieName = "furnistock_session"

type ctxKey string

const userCtxKey ctxKey = "auth_user"

type Handler struct {
	store store.Store
}

func NewRouter(s store.Store) http.Handler {
	h := &Handler{store: s}

	r := chi.NewRouter()
	r.Use(middleware.Recoverer)
	r.Use(requestTimingLog)
	r.Use(middleware.RealIP)

	r.Route("/api", func(r chi.Router) {
		r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		})

		r.Post("/auth/login", h.login)
		r.Post("/auth/logout", h.logout)

		r.Group(func(r chi.Router) {
			r.Use(h.requireAuth)

			r.Get("/auth/me", h.me)
			r.Put("/auth/password", h.changePassword)

			r.Get("/users", h.listUsers)
			r.Post("/users", h.createUser)
			r.Put("/users/{id}", h.updateUser)
			r.Delete("/users/{id}", h.deleteUser)

			// Phase 2: Categories, Products, Variants & Stock Movements
			r.Get("/categories", h.listCategories)
			r.Post("/categories", h.createCategory)
			r.Put("/categories/{id}", h.updateCategory)
			r.Delete("/categories/{id}", h.deleteCategory)
			r.Get("/products", h.listProducts)
			r.Post("/products", h.createProduct)
			r.Post("/variants", h.createVariant)
			r.Post("/products/{id}/variants", h.createVariants)
			r.Put("/products/{id}/options", h.setProductOptions)
			r.Put("/variants/{id}", h.updateVariant)
			r.Delete("/variants/{id}", h.deleteVariant)
			r.Get("/variants/archived", h.listArchivedVariants)
			r.Post("/variants/{id}/restore", h.restoreVariant)
			r.Get("/variants/{id}/movements", h.listStockMovements)
			r.Post("/stock-movements", h.recordStockMovement)
			r.Get("/purchases", h.listPurchases)
			r.Post("/purchases", h.createPurchase)
			r.Post("/purchases/{id}/void", h.voidPurchase)
			r.Get("/stock-opnames", h.listStockOpnames)
			r.Post("/stock-opnames", h.createStockOpname)
			r.Get("/stock-opname-drafts", h.listOpnameDrafts)
			r.Post("/stock-opname-drafts", h.createOpnameDraft)
			r.Put("/stock-opname-drafts/{id}", h.updateOpnameDraft)
			r.Delete("/stock-opname-drafts/{id}", h.deleteOpnameDraft)
			r.Post("/stock-opname-drafts/{id}/apply", h.applyOpnameDraft)

			// Phase 3: Sales, Split Payments, Receivables & Expenses
			r.Get("/sales", h.listSales)
			r.Post("/sales", h.createSale)
			r.Post("/sales/{id}/payments", h.addSalePayment)
			r.Post("/sales/{id}/void", h.voidSale)
			r.Get("/expenses", h.listExpenses)
			r.Post("/expenses", h.createExpense)
			r.Delete("/expenses/{id}", h.deleteExpense)
			r.Get("/expense-categories", h.listExpenseCategories)
			r.Post("/expense-categories", h.createExpenseCategory)
			r.Put("/expense-categories/{id}", h.updateExpenseCategory)
			r.Delete("/expense-categories/{id}", h.deleteExpenseCategory)

			// Phase 4: Reports, Excel Export & Backup
			r.Get("/dashboard", h.getDashboardData)
			r.Put("/dashboard/target", h.setMonthlyTarget)
			r.Get("/reports/daily", h.getDailyReport)
			r.Get("/reports/monthly", h.getMonthlyReport)
			r.Get("/export/items.xlsx", h.exportItemsXLSX)
			r.Get("/export/report.xlsx", h.exportReportXLSX)
			r.Get("/backup", h.downloadBackup)
		})
	})

	return r
}

func (h *Handler) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(sessionCookieName)
		if err != nil || c.Value == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "silakan login terlebih dahulu"})
			return
		}
		u, err := h.store.GetSessionUser(r.Context(), c.Value)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "sesi berakhir, silakan login ulang"})
			return
		}
		ctx := context.WithValue(r.Context(), userCtxKey, u)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func currentUser(r *http.Request) store.User {
	u, _ := r.Context().Value(userCtxKey).(store.User)
	return u
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		log.Printf("err 404 %s", err.Error())
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
	case errors.Is(err, store.ErrUnauthorized):
		log.Printf("err 401 %s", err.Error())
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
	case errors.Is(err, store.ErrInsufficientStock),
		errors.Is(err, store.ErrDuplicateCode),
		errors.Is(err, store.ErrDuplicateUser),
		errors.Is(err, store.ErrCategoryInUse),
		errors.Is(err, store.ErrVariantInUse),
		errors.Is(err, store.ErrLastOwner),
		errors.Is(err, store.ErrInvalidInput):
		log.Printf("err 400 %s", err.Error())
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	default:
		// Detail internal hanya masuk log, tidak ditampilkan ke user.
		log.Printf("err 500 %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "terjadi kesalahan server"})
	}
}

// requestTimingLog mencatat durasi mutasi dan request lambat (>300ms)
// supaya keluhan save lambat/gagal bisa dilacak dari log container.
type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

func nowWIB() time.Time {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return time.Now().In(loc)
}

func requestTimingLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		dur := time.Since(start)
		isMutation := r.Method != http.MethodGet && r.Method != http.MethodHead
		if isMutation || dur > 300*time.Millisecond {
			log.Printf("req %s %s %d %dms", r.Method, r.URL.Path, rec.status, dur.Milliseconds())
		}
		if rec.status >= 400 && rec.status != http.StatusNotFound && rec.status != http.StatusUnauthorized {
			// Kegagalan di luar writeErr (mis. 403 owner-only, JSON tidak valid)
			// tetap tercatat; pesan rinci 400/500 sudah dicatat writeErr.
			if rec.status == http.StatusForbidden {
				log.Printf("err 403 %s %s", r.Method, r.URL.Path)
			}
		}
	})
}
