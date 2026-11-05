package main

import (
	"io"
	"mime"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

type testTransport func(*http.Request) (*http.Response, error)

func (f testTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestHealthEndpoint(t *testing.T) {
	for _, method := range []string{"GET", "HEAD"} {
		w := httptest.NewRecorder()
		appHandler().ServeHTTP(w, httptest.NewRequest(method, "/healthz", nil))
		if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "application/json") {
			t.Fatalf("Bad health response: %d %v", w.Code, w.Header())
		}
		if method == "HEAD" && w.Body.Len() != 0 {
			t.Fatal("HEAD must have no body")
		}
		if method == "GET" && (!strings.Contains(w.Body.String(), appVersion) || !strings.Contains(w.Body.String(), "devbench-toolbox")) {
			t.Fatal("Missing health identity")
		}
	}
}

func TestExistingServiceRecognition(t *testing.T) {
	index, _ := assets.ReadFile("public/index.html")
	cases := []struct {
		name         string
		healthStatus int
		healthBody   string
		indexBody    string
		want         bool
	}{
		{"current", 200, `{"application":"devbench-toolbox","version":"` + appVersion + `"}`, "", true},
		{"other application", 200, `{"application":"other","version":"` + appVersion + `"}`, string(index), false},
		{"old version", 200, `{"application":"devbench-toolbox","version":"0.0.0"}`, string(index), false},
		{"offline distribution", 200, `{"application":"devbench-toolbox","version":"` + appVersion + `","offline":"1"}`, "", false},
		{"legacy current source server", 404, "Not found", string(index), true},
		{"other website", 404, "Not found", "<html>Other app</html>", false},
		{"redirect", 302, "", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			client := &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
				status, body := tc.healthStatus, tc.healthBody
				if r.URL.Path == "/" {
					status = 200
					body = tc.indexBody
				}
				return &http.Response{StatusCode: status, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
			})}
			if got := isCurrentDevBench("http://127.0.0.1:8765", client); got != tc.want {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestBrowserCommands(t *testing.T) {
	url := "http://127.0.0.1:8766"
	for _, tc := range []struct {
		platform, name string
		args           []string
	}{{"darwin", "/usr/bin/open", []string{url}}, {"windows", "rundll32.exe", []string{"url.dll,FileProtocolHandler", url}}, {"linux", "", nil}} {
		name, args := browserCommand(tc.platform, url)
		if name != tc.name || !reflect.DeepEqual(args, tc.args) {
			t.Fatalf("%s: %s %v", tc.platform, name, args)
		}
	}
}

func TestEmbeddedApplication(t *testing.T) {
	handler := appHandler()
	for _, path := range []string{"/", "/browser-check.js", "/browser-notice.html", "/browser-notice.css", "/browser-notice.js", "/theme.js", "/theme.css", "/core.js", "/extras.js", "/canid.js", "/canid-ui.js", "/document-core.js", "/document-html.js", "/document-local.js", "/document-ui.js", "/document-worker.js", "/vendor/pdf/pdf.mjs", "/vendor/pdf/pdf.worker.mjs", "/vendor/turndown.js", "/vendor/mammoth.browser.min.js", "/vendor/fflate.js", "/vendor/THIRD_PARTY_NOTICES.txt", "/vendor/pdf/cmaps/UniGB-UCS2-H.bcmap", "/vendor/pdf/standard_fonts/FoxitSerif.pfb", "/app.js", "/style.css", "/md5-worker.js", "/regex-worker.js", "/hash-worker.js", "/icon.svg"} {
		r := httptest.NewRequest("GET", path, nil)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != 200 || w.Body.Len() == 0 {
			t.Fatalf("%s: status %d, length %d", path, w.Code, w.Body.Len())
		}
		if path == "/" && !strings.Contains(w.Body.String(), "UUID 生成器") {
			t.Fatal("Embedded HTML does not contain the complete toolbox")
		}
		if path == "/" {
			for _, tool := range []string{"CAN ID 解析与编码", "角度与弧度", "三维旋转与四元数", "正则表达式", "时间与时间戳", "文本编码与转义", "URL 与参数", "JWT 解析", "文本差异对比", "SHA-256 校验", "文件转 Markdown"} {
				if !strings.Contains(w.Body.String(), tool) {
					t.Fatalf("Missing embedded tool: %s", tool)
				}
			}
		}
		if (strings.HasSuffix(path, ".js") || strings.HasSuffix(path, ".mjs")) && !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
			t.Fatalf("Wrong worker/script MIME: %s", w.Header().Get("Content-Type"))
		}
		if strings.HasSuffix(path, ".css") && !strings.Contains(w.Header().Get("Content-Type"), "text/css") {
			t.Fatalf("Wrong stylesheet MIME: %s", w.Header().Get("Content-Type"))
		}
		if !strings.Contains(w.Header().Get("Content-Security-Policy"), "connect-src 'self'") {
			t.Fatal("Missing local calculation policy")
		}
	}
}

func TestJavaScriptMIMEIgnoresSystemAssociations(t *testing.T) {
	for _, ext := range []string{".js", ".mjs"} {
		previous := mime.TypeByExtension(ext)
		if err := mime.AddExtensionType(ext, "application/octet-stream"); err != nil {
			t.Fatal(err)
		}
		ext, previous := ext, previous
		t.Cleanup(func() { _ = mime.AddExtensionType(ext, previous) })
	}
	handler := appHandler()
	for _, resource := range []string{"/app.js", "/vendor/pdf/pdf.mjs", "/vendor/pdf/pdf.worker.mjs"} {
		for _, method := range []string{"GET", "HEAD"} {
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, httptest.NewRequest(method, resource+"?v=mime-check", nil))
			if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "text/javascript; charset=utf-8" {
				t.Fatalf("%s %s: status %d, MIME %q", method, resource, w.Code, w.Header().Get("Content-Type"))
			}
			if method == "HEAD" && w.Body.Len() != 0 {
				t.Fatalf("HEAD %s must not return a body", resource)
			}
		}
	}
}

func TestStaticServerBoundaries(t *testing.T) {
	handler := appHandler()
	for _, path := range []string{"/README.md", "/../README.md", "/scripts/server.ps1", "/missing", "/app.js/"} {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 404 {
			t.Fatalf("%s must not be served (got %d)", path, w.Code)
		}
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest("POST", "/", strings.NewReader("data")))
	if w.Code != 405 {
		t.Fatalf("POST must be rejected, got %d", w.Code)
	}
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest("HEAD", "/", nil))
	if w.Code != 200 || w.Body.Len() != 0 {
		t.Fatalf("HEAD must return headers with no body, got %d/%d", w.Code, w.Body.Len())
	}
}
