package main

import (
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"strings"

	"furnistock"
	"furnistock/internal/api"
	"furnistock/internal/store"

	"github.com/go-chi/chi/v5"
)

func main() {
	dbPath := os.Getenv("FURNISTOCK_DB")
	if dbPath == "" {
		dbPath = "furnistock.db"
	}
	addr := os.Getenv("FURNISTOCK_ADDR")
	if addr == "" {
		addr = ":8080"
	}

	st, err := store.NewSQLiteStore(dbPath)
	if err != nil {
		log.Fatalf("gagal inisialisasi database: %v", err)
	}
	defer func() { _ = st.Close() }()

	r := chi.NewRouter()
	r.Mount("/", api.NewRouter(st))

	serveManual := func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/pdf")
		w.Header().Set("Content-Disposition", `inline; filename="USER_MANUAL_FURNISTOCK.pdf"`)
		w.Header().Set("Cache-Control", "no-cache")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(furnistock.OwnerManualPDF)
	}
	r.Get("/manual", serveManual)
	r.Get("/manual.pdf", serveManual)
	r.Get("/docs/USER_MANUAL_FURNISTOCK.pdf", serveManual)

	distFS, err := fs.Sub(furnistock.WebDist, "web/dist")
	if err != nil {
		log.Fatalf("gagal membuka embedded web/dist: %v", err)
	}
	fileServer := http.FileServer(http.FS(distFS))

	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		if strings.HasPrefix(req.URL.Path, "/api/") {
			http.NotFound(w, req)
			return
		}
		clean := strings.TrimPrefix(path.Clean(req.URL.Path), "/")
		if clean == "" || clean == "." {
			clean = "index.html"
		}
		if clean == "index.html" {
			w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
		}
		if _, err := fs.Stat(distFS, clean); err == nil {
			fileServer.ServeHTTP(w, req)
			return
		}
		if strings.HasPrefix(req.URL.Path, "/assets/") {
			http.NotFound(w, req)
			return
		}
		w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
		req2 := req.Clone(req.Context())
		req2.URL.Path = "/"
		fileServer.ServeHTTP(w, req2)
	})

	log.Printf("FurniStock berjalan di http://%s (DB: %s)", addr, dbPath)
	if err := http.ListenAndServe(addr, r); err != nil {
		log.Fatal(err)
	}
}
