package api

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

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
