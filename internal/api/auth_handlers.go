package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"furnistock/internal/store"

	"github.com/go-chi/chi/v5"
)

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Remember bool   `json:"remember"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	// "Ingat saya": a persistent 30-day cookie. Otherwise a browser-session cookie
	// backed by a short server-side session.
	ttl := 12 * time.Hour
	if body.Remember {
		ttl = 30 * 24 * time.Hour
	}
	u, token, err := h.store.Authenticate(r.Context(), body.Username, body.Password, ttl)
	if err != nil {
		writeErr(w, err)
		return
	}

	isHTTPS := r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
	cookie := &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   isHTTPS,
		SameSite: http.SameSiteLaxMode,
	}
	if body.Remember {
		cookie.Expires = time.Now().Add(ttl)
	}
	http.SetCookie(w, cookie)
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
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat melihat daftar staf"})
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

func (h *Handler) updateUser(w http.ResponseWriter, r *http.Request) {
	me := currentUser(r)
	if me.Role != "owner" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "hanya owner yang dapat mengubah staf"})
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id user tidak valid"})
		return
	}
	var in store.UpdateUserInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format JSON tidak valid"})
		return
	}
	if id == me.ID {
		// Your own role and password stay as they are here: the password goes through Change password, which asks for the old one.
		in.Role = me.Role
		in.Password = ""
	}
	u, err := h.store.UpdateUser(r.Context(), id, in)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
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
