package api

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"furnistock/internal/store"
)

func (h *Handler) listPurchases(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListPurchases(r.Context(), r.URL.Query().Get("month"))
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		for i := range list {
			maskPurchaseCosts(&list[i])
		}
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) createPurchase(w http.ResponseWriter, r *http.Request) {
	var in store.CreatePurchaseInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.CreatedBy = currentUser(r).DisplayName
	in.HideCost = currentUser(r).Role != "owner"
	p, err := h.store.CreatePurchase(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	if in.HideCost {
		maskPurchaseCosts(&p)
	}
	writeJSON(w, http.StatusCreated, p)
}

func maskPurchaseCosts(p *store.Purchase) {
	p.TotalAmount = 0
	for i := range p.Items {
		p.Items[i].UnitCost = 0
	}
}

func (h *Handler) listStockOpnames(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListStockOpnames(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		for i := range list {
			for j := range list[i].Items {
				list[i].Items[j].UnitCost = 0
			}
		}
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) createStockOpname(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat menerapkan hasil stok opname"})
		return
	}
	var in store.CreateOpnameInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.CreatedBy = currentUser(r).DisplayName
	o, err := h.store.CreateStockOpname(r.Context(), in)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		for j := range o.Items {
			o.Items[j].UnitCost = 0
		}
	}
	writeJSON(w, http.StatusCreated, o)
}

func (h *Handler) voidPurchase(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat membatalkan pembelian"})
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id pembelian tidak valid"})
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	p, err := h.store.VoidPurchase(r.Context(), id, body.Reason, currentUser(r).DisplayName)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		maskPurchaseCosts(&p)
	}
	writeJSON(w, http.StatusOK, p)
}

func draftID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id draft tidak valid"})
		return 0, false
	}
	return id, true
}

func (h *Handler) listOpnameDrafts(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListOpnameDrafts(r.Context())
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *Handler) createOpnameDraft(w http.ResponseWriter, r *http.Request) {
	var body struct {
		OpnameDate string `json:"opname_date"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	d, err := h.store.CreateOpnameDraft(r.Context(), body.OpnameDate, currentUser(r).DisplayName)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, d)
}

func (h *Handler) updateOpnameDraft(w http.ResponseWriter, r *http.Request) {
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	var in store.UpdateOpnameDraftInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	in.By = currentUser(r).DisplayName
	d, err := h.store.UpdateOpnameDraft(r.Context(), id, in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, d)
}

func (h *Handler) deleteOpnameDraft(w http.ResponseWriter, r *http.Request) {
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteOpnameDraft(r.Context(), id); err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) applyOpnameDraft(w http.ResponseWriter, r *http.Request) {
	if currentUser(r).Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat menerapkan hasil stok opname"})
		return
	}
	id, ok := draftID(w, r)
	if !ok {
		return
	}
	o, err := h.store.ApplyOpnameDraft(r.Context(), id, currentUser(r).DisplayName)
	if err != nil {
		writeErr(w, err)
		return
	}
	if currentUser(r).Role != "owner" {
		for j := range o.Items {
			o.Items[j].UnitCost = 0
		}
	}
	writeJSON(w, http.StatusCreated, o)
}
