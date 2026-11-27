package api

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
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
			r.Get("/items", h.listItems)
			r.Post("/items", h.createItem)
			r.Put("/items/{id}", h.updateItem)
			r.Get("/movements", h.listMovements)
			r.Post("/movements", h.recordMovement)
			r.Post("/opname", h.recordOpname)
			r.Get("/export/items.csv", h.exportItemsCSV)
			r.Get("/export/movements.csv", h.exportMovementsCSV)
			r.Get("/backup", h.downloadBackup)

			r.Get("/users", h.listUsers)
			r.Post("/users", h.createUser)
			r.Delete("/users/{id}", h.deleteUser)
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

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	u, token, err := h.store.Authenticate(r.Context(), body.Username, body.Password)
	if err != nil {
		writeErr(w, err)
		return
	}

	isHTTPS := r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   isHTTPS,
		SameSite: http.SameSiteLaxMode,
		Expires:  time.Now().Add(7 * 24 * time.Hour),
	})
	writeJSON(w, http.StatusOK, u)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(sessionCookieName); err == nil && c.Value != "" {
		_ = h.store.DeleteSession(r.Context(), c.Value)
	}
	isHTTPS := r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   isHTTPS,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
	writeJSON(w, http.StatusOK, map[string]string{"status": "logged_out"})
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, currentUser(r))
}

func (h *Handler) changePassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		OldPassword string `json:"old_password"`
		NewPassword string `json:"new_password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	if err := h.store.ChangePassword(r.Context(), currentUser(r).ID, body.OldPassword, body.NewPassword); err != nil {
		if errors.Is(err, store.ErrUnauthorized) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "password lama tidak cocok"})
			return
		}
		if errors.Is(err, store.ErrInvalidInput) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "password baru minimal 6 karakter"})
			return
		}
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "password_updated"})
}

func (h *Handler) listUsers(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat mengelola staf"})
		return
	}
	users, err := h.store.ListUsers(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, users)
}

func (h *Handler) createUser(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat menambah staf"})
		return
	}
	var in store.CreateUserInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	u, err := h.store.CreateUser(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, u)
}

func (h *Handler) deleteUser(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat menghapus staf"})
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id user tidak valid"})
		return
	}
	if id == currentUser(r).ID {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "tidak dapat menghapus akun yang sedang dipakai"})
		return
	}
	if err := h.store.DeleteUser(r.Context(), id); err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (h *Handler) listItems(w http.ResponseWriter, r *http.Request) {
	items, err := h.store.ListItems(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	if items == nil {
		items = []store.Item{}
	}
	writeJSON(w, http.StatusOK, items)
}

func (h *Handler) createItem(w http.ResponseWriter, r *http.Request) {
	var in store.CreateItemInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	item, err := h.store.CreateItem(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, item)
}

func (h *Handler) updateItem(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id barang tidak valid"})
		return
	}
	var in store.UpdateItemInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	item, err := h.store.UpdateItem(r.Context(), id, in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func (h *Handler) listMovements(w http.ResponseWriter, r *http.Request) {
	movType := r.URL.Query().Get("type")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	list, err := h.store.ListMovements(r.Context(), movType, limit)
	if err != nil {
		writeErr(w, err)
		return
	}
	if list == nil {
		list = []store.Movement{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) recordMovement(w http.ResponseWriter, r *http.Request) {
	var in store.RecordMovementInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.CreatedBy = currentUser(r).DisplayName
	mov, item, err := h.store.RecordMovement(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"movement": mov,
		"item":     item,
	})
}

func (h *Handler) recordOpname(w http.ResponseWriter, r *http.Request) {
	var in store.OpnameInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.CreatedBy = currentUser(r).DisplayName
	mov, item, err := h.store.RecordOpname(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"movement": mov,
		"item":     item,
	})
}

func (h *Handler) downloadBackup(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat mengunduh backup database"})
		return
	}
	w.Header().Set("Content-Disposition", "attachment; filename=\"furnistock-backup.db\"")
	http.ServeFile(w, r, h.store.BackupPath())
}

func (h *Handler) exportItemsCSV(w http.ResponseWriter, r *http.Request) {
	items, err := h.store.ListItems(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", "attachment; filename=\"furnistock-inventori.csv\"")
	_, _ = w.Write([]byte("\xEF\xBB\xBF"))
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{
		"SKU", "Nama Furniture", "Kategori", "Material", "Finishing", "Dimensi",
		"Zona", "Rak", "Koli", "Lead Time (Hari)", "Fisik", "Dipesan", "Showroom", "Servis", "Rusak", "Tersedia", "Min Stok",
	})
	for _, it := range items {
		_ = cw.Write([]string{
			it.SKU, it.Name, it.Category, it.Material, it.Finishing, it.Dimensions,
			it.LocationZone, it.RackCode, strconv.Itoa(it.ColliCount), strconv.Itoa(it.LeadTimeDays),
			strconv.Itoa(it.QtyOnHand), strconv.Itoa(it.QtyAllocated), strconv.Itoa(it.QtyShowroom),
			strconv.Itoa(it.QtyRepair), strconv.Itoa(it.QtyDamaged), strconv.Itoa(it.Available()), strconv.Itoa(it.QtyMin),
		})
	}
	cw.Flush()
}

func (h *Handler) exportMovementsCSV(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListMovements(r.Context(), r.URL.Query().Get("type"), 200)
	if err != nil {
		writeErr(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", "attachment; filename=\"furnistock-mutasi.csv\"")
	_, _ = w.Write([]byte("\xEF\xBB\xBF"))
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{
		"Tanggal", "Kode", "Jenis", "SKU", "Nama Furniture", "Qty", "Pihak", "Referensi", "Alasan", "Catatan", "Oleh",
	})
	for _, m := range list {
		_ = cw.Write([]string{
			m.CreatedAt, m.Code, m.Type, m.ItemSKU, m.ItemName,
			strconv.Itoa(m.Qty), m.Party, m.ReferenceNo, m.Reason, m.Notes, m.CreatedBy,
		})
	}
	cw.Flush()
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
	case errors.Is(err, store.ErrUnauthorized):
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
	case errors.Is(err, store.ErrInsufficientStock),
		errors.Is(err, store.ErrDuplicateSKU),
		errors.Is(err, store.ErrDuplicateUser),
		errors.Is(err, store.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "terjadi kesalahan server"})
	}
}
