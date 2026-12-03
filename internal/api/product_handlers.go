package api

import (
	"encoding/json"
	"net/http"
	"strconv"

	"furnistock/internal/store"

	"github.com/go-chi/chi/v5"
)

func (h *Handler) listCategories(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListCategories(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	if list == nil {
		list = []store.Category{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) createCategory(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	c, err := h.store.CreateCategory(r.Context(), body.Name)
	if err != nil {
		if err == store.ErrDuplicateCode {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "kategori sudah ada"})
			return
		}
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, c)
}

func (h *Handler) deleteCategory(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id kategori tidak valid"})
		return
	}
	if err := h.store.DeleteCategory(r.Context(), id); err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (h *Handler) listProducts(w http.ResponseWriter, r *http.Request) {
	products, err := h.store.ListProducts(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	if products == nil {
		products = []store.Product{}
	}
	// Hide cost price from non-owner staff
	if currentUser(r).Role != "owner" {
		for pi := range products {
			for vi := range products[pi].Variants {
				products[pi].Variants[vi].CostPrice = 0
			}
		}
	}
	writeJSON(w, http.StatusOK, products)
}

func (h *Handler) createProduct(w http.ResponseWriter, r *http.Request) {
	var in store.CreateProductInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	p, err := h.store.CreateProduct(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (h *Handler) createVariant(w http.ResponseWriter, r *http.Request) {
	var in store.CreateVariantInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	v, err := h.store.CreateVariant(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, v)
}

func (h *Handler) updateVariant(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id varian tidak valid"})
		return
	}
	var in store.UpdateVariantInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	v, err := h.store.UpdateVariant(r.Context(), id, in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *Handler) recordStockMovement(w http.ResponseWriter, r *http.Request) {
	var in store.RecordStockInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.CreatedBy = currentUser(r).DisplayName
	mov, v, err := h.store.RecordStockMovement(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"movement": mov,
		"variant":  v,
	})
}

func (h *Handler) updateCategory(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID kategori tidak valid"})
		return
	}
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	cat, err := h.store.UpdateCategory(r.Context(), id, body.Name)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cat)
}

func (h *Handler) deleteVariant(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID varian tidak valid"})
		return
	}
	if err := h.store.DeleteVariant(r.Context(), id); err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (h *Handler) listArchivedVariants(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
	list, err := h.store.ListArchivedVariants(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	if list == nil {
		list = []store.ProductVariant{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) restoreVariant(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID varian tidak valid"})
		return
	}
	v, err := h.store.RestoreVariant(r.Context(), id)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (h *Handler) listStockMovements(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID varian tidak valid"})
		return
	}
	list, err := h.store.ListStockMovements(r.Context(), id)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		for i := range list {
			list[i].UnitCost = 0
		}
	}
	if list == nil {
		list = []store.StockMovement{}
	}
	writeJSON(w, http.StatusOK, list)
}
