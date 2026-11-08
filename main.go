package main

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"runtime"
	"strings"
	"syscall"
	"time"
)

const appVersion = "1.12.11"

//go:embed public/* engine/*.py engine/*.txt
var assets embed.FS

func appHandler() http.Handler {
	return appHandlerWithPDF(newPDFEngineManager(context.Background(), ""))
}

func appHandlerWithPDF(pdfManager *pdfEngineManager) http.Handler {
	root, err := fs.Sub(assets, "public")
	if err != nil {
		panic(err)
	}
	files := http.FileServer(http.FS(root))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		if strings.HasPrefix(r.URL.Path, "/api/pdf/") {
			pdfManager.serve(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if r.URL.Path == "/healthz" {
			body, _ := json.Marshal(map[string]string{"application": "devbench-toolbox", "version": appVersion, "offline": offlineDistribution})
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("Content-Length", fmt.Sprint(len(body)))
			if r.Method != http.MethodHead {
				_, _ = w.Write(body)
			}
			return
		}
		// Only embedded application files are served; no directory listing.
		if r.URL.Path != "/" {
			info, err := fs.Stat(root, r.URL.Path[1:])
			if err != nil || info.IsDir() {
				http.NotFound(w, r)
				return
			}
		}
		// Module scripts require a JavaScript MIME type even when the OS
		// associates .mjs with application/octet-stream.
		if ext := path.Ext(r.URL.Path); ext == ".js" || ext == ".mjs" {
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		}
		files.ServeHTTP(w, r)
	})
}

func browserCommand(platform, url string) (string, []string) {
	switch platform {
	case "windows":
		return "rundll32.exe", []string{"url.dll,FileProtocolHandler", url}
	case "darwin":
		return "/usr/bin/open", []string{url}
	default:
		return "", nil
	}
}

func openBrowser(url string) {
	name, args := browserCommand(runtime.GOOS, url)
	if name == "" {
		return
	}
	cmd := exec.Command(name, args...)
	if err := cmd.Start(); err != nil {
		log.Printf("Open %s in your browser: %v", url, err)
	} else {
		go func() { _ = cmd.Wait() }()
	}
}

// Only reuse the same version of DevBench. Legacy source servers can be
// recognized by their exact current index.html bytes. Redirects are disabled.
func isCurrentDevBench(url string, client *http.Client) bool {
	response, err := client.Get(url + "/healthz")
	if err != nil {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, 4096))
	response.Body.Close()
	if err != nil {
		return false
	}
	if response.StatusCode == http.StatusOK {
		var health struct {
			Application string `json:"application"`
			Version     string `json:"version"`
			Offline     string `json:"offline"`
		}
		return json.Unmarshal(body, &health) == nil && health.Application == "devbench-toolbox" && health.Version == appVersion && health.Offline == offlineDistribution
	}
	if response.StatusCode != http.StatusNotFound {
		return false
	}
	if offlineDistribution == "1" {
		return false
	}
	index, err := assets.ReadFile("public/index.html")
	if err != nil {
		return false
	}
	response, err = client.Get(url + "/")
	if err != nil {
		return false
	}
	defer response.Body.Close()
	body, err = io.ReadAll(io.LimitReader(response.Body, int64(len(index)+1)))
	return err == nil && response.StatusCode == http.StatusOK && bytes.Equal(body, index)
}

func main() {
	var port int
	var noBrowser bool
	flag.IntVar(&port, "Port", 8765, "Local HTTP port (1024-65535)")
	flag.IntVar(&port, "port", 8765, "Local HTTP port (1024-65535)")
	flag.BoolVar(&noBrowser, "NoBrowser", false, "Do not open browser automatically")
	flag.BoolVar(&noBrowser, "no-browser", false, "Do not open browser automatically")
	flag.Parse()
	if port < 1024 || port > 65535 {
		log.Fatal("Port must be between 1024 and 65535")
	}
	address := fmt.Sprintf("127.0.0.1:%d", port)
	url := "http://" + address
	listener, err := net.Listen("tcp4", address)
	if err != nil {
		if errors.Is(err, syscall.EADDRINUSE) {
			client := &http.Client{Timeout: 1500 * time.Millisecond, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
			if isCurrentDevBench(url, client) {
				fmt.Printf("DevBench v%s is already running: %s\nReusing the existing service.\n", appVersion, url)
				if !noBrowser {
					openBrowser(url)
				}
				return
			}
		}
		log.Fatalf("Cannot start DevBench: %v. Try another port: -Port 8766", err)
	}
	fmt.Printf("DevBench v%s is ready: %s\nData stays local. Optional PDF recognition uses the local engine.\nKeep this window open. Press Ctrl+C to stop.\n", appVersion, url)
	if !noBrowser {
		openBrowser(url)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	server := &http.Server{Handler: appHandlerWithPDF(newPDFEngineManager(ctx, "")), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second}
	go func() { <-ctx.Done(); time.Sleep(500 * time.Millisecond); _ = server.Close() }()
	if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
