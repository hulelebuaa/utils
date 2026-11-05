package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func pdfRequest(handler http.Handler, method, path, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://127.0.0.1:8770"+path, strings.NewReader(body))
	r.Header.Set("X-DevBench-Local", "1")
	if method == "POST" {
		r.Header.Set("Content-Type", "application/pdf")
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func readyPDFManager(t *testing.T) *pdfEngineManager {
	t.Helper()
	manager := newPDFEngineManager(context.Background(), t.TempDir())
	if err := os.MkdirAll(filepath.Dir(manager.python()), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(manager.python(), []byte("placeholder"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(manager.root, "ready.json"), []byte(`{"version":"`+pdfEngineVersion+`"}`), 0600); err != nil {
		t.Fatal(err)
	}
	return manager
}

func TestOfflineEngineCannotFallBackToNetworkInstallation(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "offline.json"), []byte(`{}`), 0600); err != nil {
		t.Fatal(err)
	}
	manager := newPDFEngineManager(context.Background(), root)
	if !manager.offline || manager.python() != filepath.Join(root, "python", "python.exe") {
		t.Fatal("portable runtime not selected")
	}
	manager.run = func(context.Context, *pdfJob, string, ...string) error {
		t.Fatal("offline install must not execute Python/pip")
		return nil
	}
	w := pdfRequest(appHandlerWithPDF(manager), "POST", "/api/pdf/engine/install?vision=quality", "")
	if w.Code != 409 || !strings.Contains(w.Body.String(), "禁用联网安装") {
		t.Fatalf("offline installation not blocked: %d %s", w.Code, w.Body.String())
	}
	if w = pdfRequest(appHandlerWithPDF(manager), "GET", "/api/pdf/engine", ""); !strings.Contains(w.Body.String(), `"offline":true`) || !strings.Contains(w.Body.String(), `"installed":false`) {
		t.Fatal("damaged offline runtime must report repair required")
	}
	if err := os.Remove(filepath.Join(root, "offline.json")); err != nil {
		t.Fatal(err)
	}
	offlineDistribution = "1"
	defer func() { offlineDistribution = "" }()
	manager = newPDFEngineManager(context.Background(), root)
	if w = pdfRequest(appHandlerWithPDF(manager), "POST", "/api/pdf/engine/install", ""); w.Code != 409 {
		t.Fatal("missing sidecar enabled online installation")
	}
}

func TestPDFAPIRejectsCrossOriginAndRebinding(t *testing.T) {
	handler := appHandlerWithPDF(newPDFEngineManager(context.Background(), t.TempDir()))
	for _, tc := range []struct{ host, origin, header string }{{"127.0.0.1:8770", "http://evil.test", "1"}, {"rebind.test:8770", "", "1"}, {"127.0.0.1:8770", "", ""}} {
		r := httptest.NewRequest("POST", "http://"+tc.host+"/api/pdf/engine/install", nil)
		r.Header.Set("Origin", tc.origin)
		r.Header.Set("X-DevBench-Local", tc.header)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatalf("must reject %+v: %d", tc, w.Code)
		}
	}
	w := pdfRequest(handler, "GET", "/api/pdf/engine", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"installed":false`) {
		t.Fatalf("status: %d %s", w.Code, w.Body.String())
	}
	if w = pdfRequest(handler, "POST", "/api/pdf/jobs?describe=0", "%PDF-1.4"); w.Code != 503 {
		t.Fatal("missing engine must not launch conversion")
	}
}

func TestPDFJobsValidateInputAndIsolateResults(t *testing.T) {
	manager := readyPDFManager(t)
	handler := appHandlerWithPDF(manager)
	if w := pdfRequest(handler, "POST", "/api/pdf/jobs", "%PDF-1.4"); w.Code != 503 || !strings.Contains(w.Body.String(), "识图模型尚未安装") {
		t.Fatal("missing optional vision weights must be explained")
	}
	for _, tc := range []struct{ query, body string }{{"?start=0&end=2", "%PDF-1.4"}, {"?start=1&end=201", "%PDF-1.4"}, {"?end=abc", "%PDF-1.4"}, {"", "not-pdf"}} {
		query := tc.query
		if query == "" {
			query = "?describe=0"
		} else {
			query += "&describe=0"
		}
		if w := pdfRequest(handler, "POST", "/api/pdf/jobs"+query, tc.body); w.Code != 400 {
			t.Fatalf("bad input accepted: %+v %d", tc, w.Code)
		}
	}
	started, finish := make(chan struct{}), make(chan struct{})
	manager.run = func(ctx context.Context, job *pdfJob, python string, args ...string) error {
		close(started)
		<-finish
		return os.WriteFile(filepath.Join(job.dir, "result.zip"), []byte("test-result"), 0600)
	}
	w := pdfRequest(handler, "POST", "/api/pdf/jobs?start=3&end=5&describe=0", "%PDF-1.4\ncontent")
	if w.Code != 202 {
		t.Fatalf("start: %d %s", w.Code, w.Body.String())
	}
	var response map[string]string
	_ = json.Unmarshal(w.Body.Bytes(), &response)
	id := response["id"]
	<-started
	if w = pdfRequest(handler, "POST", "/api/pdf/jobs?describe=0", "%PDF-1.4"); w.Code != 409 {
		t.Fatal("parallel engine jobs must be bounded")
	}
	if w = pdfRequest(handler, "GET", "/api/pdf/jobs/"+id+"/result", ""); w.Code != 409 {
		t.Fatal("unfinished result must not be served")
	}
	close(finish)
	<-manager.jobs[id].done
	w = pdfRequest(handler, "GET", "/api/pdf/jobs/"+id+"/result", "")
	if w.Code != 200 || w.Body.String() != "test-result" {
		t.Fatalf("result: %d %q", w.Code, w.Body.String())
	}
	if _, err := os.Stat(filepath.Join(manager.jobs[id].dir, "input.pdf")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("input must be removed after processing")
	}
	if w = pdfRequest(handler, "GET", "/api/pdf/jobs/../../ready.json", ""); w.Code != 404 {
		t.Fatal("job path traversal accepted")
	}
	_ = os.RemoveAll(manager.jobs[id].dir)
}

func TestPDFJobCancellationAndBoundedLogs(t *testing.T) {
	manager := readyPDFManager(t)
	handler := appHandlerWithPDF(manager)
	manager.run = func(ctx context.Context, job *pdfJob, python string, args ...string) error {
		_, _ = job.Write([]byte(strings.Repeat("x", 10000) + "\nDEVBENCH_PHASE:识别公式\n"))
		<-ctx.Done()
		return ctx.Err()
	}
	w := pdfRequest(handler, "POST", "/api/pdf/jobs?describe=0", "%PDF-1.4\ncontent")
	var response map[string]string
	_ = json.Unmarshal(w.Body.Bytes(), &response)
	job := manager.jobs[response["id"]]
	w = pdfRequest(handler, "DELETE", "/api/pdf/jobs/"+job.ID, "")
	if w.Code != 200 {
		t.Fatal("cancel failed")
	}
	select {
	case <-job.done:
	case <-time.After(2 * time.Second):
		t.Fatal("job did not stop")
	}
	snapshot := job.snapshot()
	if snapshot["state"] != "cancelled" || len(snapshot["log"]) > 8192 {
		t.Fatalf("bad cancellation: %+v", snapshot)
	}
	_ = os.RemoveAll(job.dir)
}
