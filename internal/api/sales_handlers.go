package api

import (
	"encoding/json"
	"net/http"
	"strconv"

	"furnistock/internal/store"

	"github.com/go-chi/chi/v5"
)

func maskSaleCosts(sa *store.Sale) {
	sa.TotalCost = 0
	sa.GrossProfit = 0
	for i := range sa.Items {
		sa.Items[i].CostPrice = 0
		sa.Items[i].SubtotalCost = 0
		sa.Items[i].GrossProfit = 0
	}
}

func (h *Handler) listSales(w http.ResponseWriter, r *http.Request) {
	dateFilter := r.URL.Query().Get("date")
	onlyRec := r.URL.Query().Get("receivable") == "1"

	sales, err := h.store.ListSales(r.Context(), dateFilter, onlyRec)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		for i := range sales {
			maskSaleCosts(&sales[i])
		}
	}
	writeJSON(w, http.StatusOK, sales)
}

func (h *Handler) createSale(w http.ResponseWriter, r *http.Request) {
	var in store.CreateSaleInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.CreatedBy = currentUser(r).DisplayName
	sa, err := h.store.CreateSale(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		maskSaleCosts(&sa)
	}
	writeJSON(w, http.StatusCreated, sa)
}

func (h *Handler) addSalePayment(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id nota tidak valid"})
		return
	}
	var in store.AddPaymentInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.SaleID = id
	in.CreatedBy = currentUser(r).DisplayName
	sa, err := h.store.AddSalePayment(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		maskSaleCosts(&sa)
	}
	writeJSON(w, http.StatusCreated, sa)
}

func (h *Handler) voidSale(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id nota tidak valid"})
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	sa, err := h.store.VoidSale(r.Context(), id, body.Reason)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		maskSaleCosts(&sa)
	}
	writeJSON(w, http.StatusOK, sa)
}

func (h *Handler) listExpenses(w http.ResponseWriter, r *http.Request) {
	monthFilter := r.URL.Query().Get("month")
	list, err := h.store.ListExpenses(r.Context(), monthFilter)
	if err != nil {
		writeErr(w, err)
		return
	}
	if list == nil {
		list = []store.Expense{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) createExpense(w http.ResponseWriter, r *http.Request) {
	var in store.CreateExpenseInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.CreatedBy = currentUser(r).DisplayName
	ex, err := h.store.CreateExpense(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, ex)
}

func (h *Handler) deleteExpense(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID pengeluaran tidak valid"})
		return
	}
	if err := h.store.DeleteExpense(r.Context(), id); err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (h *Handler) listExpenseCategories(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListExpenseCategories(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	if list == nil {
		list = []store.ExpenseCategory{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) createExpenseCategory(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	cat, err := h.store.CreateExpenseCategory(r.Context(), body.Name)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, cat)
}

func (h *Handler) updateExpenseCategory(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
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
	cat, err := h.store.UpdateExpenseCategory(r.Context(), id, body.Name)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cat)
}

func (h *Handler) deleteExpenseCategory(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ID kategori tidak valid"})
		return
	}
	if err := h.store.DeleteExpenseCategory(r.Context(), id); err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}
