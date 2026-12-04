package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

func (h *Handler) getDashboardData(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	date := r.URL.Query().Get("date")
	month := r.URL.Query().Get("month")
	data, err := h.store.GetDashboardData(r.Context(), date, month, u.Role == "owner")
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, data)
}

func (h *Handler) setMonthlyTarget(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u.Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}
	var body struct {
		Target int64 `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	target, err := h.store.SetMonthlyTarget(r.Context(), body.Target)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int64{"monthly_target": target})
}

func (h *Handler) getDailyReport(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u.Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}

	date := r.URL.Query().Get("date")
	if date == "" {
		date = time.Now().Format("2006-01-02")
	}

	rep, err := h.store.GetDailyReport(r.Context(), date)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (h *Handler) getMonthlyReport(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u.Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}

	month := r.URL.Query().Get("month")
	if month == "" {
		month = time.Now().Format("2006-01")
	}

	rep, err := h.store.GetMonthlyReport(r.Context(), month)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (h *Handler) downloadBackup(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u.Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "khusus owner"})
		return
	}

	dbPath := h.store.BackupPath()
	if dbPath == "" {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "file database tidak ditemukan"})
		return
	}

	if _, err := os.Stat(dbPath); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "file database tidak tersedia"})
		return
	}

	filename := fmt.Sprintf("furnistock-backup-%s%s", time.Now().Format("2006-01-02"), filepath.Ext(dbPath))
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	http.ServeFile(w, r, dbPath)
}
