package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

const pdfEngineVersion = "docling-2.55.1-v2"
const pdfMaxInput = 32 << 20
const pdfMaxResult = 128 << 20

// Set only on the fully offline distribution. Its missing/damaged sidecar must
// never turn the app into the online installer.
var offlineDistribution string

type pdfJob struct {
	mu     sync.Mutex
	ID     string `json:"id"`
	Kind   string `json:"kind"`
	State  string `json:"state"`
	Stage  string `json:"stage"`
	Error  string `json:"error,omitempty"`
	Log    string `json:"log,omitempty"`
	dir    string
	cancel context.CancelFunc
	done   chan struct{}
}

func (job *pdfJob) Write(data []byte) (int, error) {
	job.mu.Lock()
	defer job.mu.Unlock()
	job.Log += string(data)
	if len(job.Log) > 8192 {
		job.Log = job.Log[len(job.Log)-8192:]
	}
	for _, line := range strings.Split(string(data), "\n") {
		if position := strings.Index(line, "DEVBENCH_PHASE:"); position >= 0 {
			job.Stage = strings.TrimSpace(line[position+len("DEVBENCH_PHASE:"):])
		}
	}
	return len(data), nil
}

func (job *pdfJob) snapshot() map[string]string {
	job.mu.Lock()
	defer job.mu.Unlock()
	return map[string]string{"id": job.ID, "kind": job.Kind, "state": job.State, "stage": job.Stage, "error": job.Error, "log": job.Log}
}

type pdfEngineManager struct {
	mu      sync.Mutex
	root    string
	offline bool
	jobs    map[string]*pdfJob
	active  *pdfJob
	ctx     context.Context
	run     func(context.Context, *pdfJob, string, ...string) error
}

func newPDFEngineManager(ctx context.Context, root string) *pdfEngineManager {
	if root == "" {
		// An offline installation carries its own portable runtime next to the app.
		// Select it even if damaged: repairs must never fall back to downloads.
		if runtime.GOOS == "windows" {
			if executable, err := os.Executable(); err == nil {
				candidate := filepath.Join(filepath.Dir(executable), "engine")
				if _, err := os.Stat(filepath.Join(candidate, "offline.json")); err == nil || offlineDistribution == "1" {
					root = candidate
				}
			}
		}
	}
	if root == "" {
		base, err := os.UserConfigDir()
		if err == nil {
			root = filepath.Join(base, "DevBench", "pdf-engine")
		}
	}
	_, offlineErr := os.Stat(filepath.Join(root, "offline.json"))
	return &pdfEngineManager{root: root, offline: offlineErr == nil || offlineDistribution == "1", jobs: make(map[string]*pdfJob), ctx: ctx, run: runPDFCommand}
}

func (manager *pdfEngineManager) python() string {
	if manager.offline {
		return filepath.Join(manager.root, "python", "python.exe")
	}
	if runtime.GOOS == "windows" {
		return filepath.Join(manager.root, "venv", "Scripts", "python.exe")
	}
	return filepath.Join(manager.root, "venv", "bin", "python")
}

func (manager *pdfEngineManager) installed() bool {
	data, err := os.ReadFile(filepath.Join(manager.root, "ready.json"))
	var marker struct {
		Version string `json:"version"`
	}
	if err != nil || json.Unmarshal(data, &marker) != nil || marker.Version != pdfEngineVersion {
		return false
	}
	info, err := os.Stat(manager.python())
	return err == nil && !info.IsDir()
}

func (manager *pdfEngineManager) visionReady(kind string) bool {
	repo := "ibm-granite--granite-vision-3.3-2b"
	if kind == "fast" {
		repo = "HuggingFaceTB--SmolVLM-256M-Instruct"
	}
	folder := filepath.Join(manager.root, "models", repo)
	if info, err := os.Stat(filepath.Join(folder, "model.safetensors")); err == nil && info.Size() > 0 {
		return true
	}
	data, err := os.ReadFile(filepath.Join(folder, "model.safetensors.index.json"))
	if err != nil {
		return false
	}
	var index struct {
		WeightMap map[string]string `json:"weight_map"`
	}
	if json.Unmarshal(data, &index) != nil || len(index.WeightMap) == 0 {
		return false
	}
	checked := map[string]bool{}
	for _, name := range index.WeightMap {
		if checked[name] {
			continue
		}
		checked[name] = true
		if filepath.Base(name) != name {
			return false
		}
		info, err := os.Stat(filepath.Join(folder, name))
		if err != nil || info.Size() == 0 {
			return false
		}
	}
	return true
}

func pdfJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

// POST/DELETE are local UI operations. A custom header forces cross-origin
// browsers through a rejected preflight; the Host check also prevents rebinding.
func pdfLocalRequest(r *http.Request) bool {
	host := strings.Split(r.Host, ":")[0]
	if host != "127.0.0.1" && host != "localhost" {
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
		return false
	}
	return r.Header.Get("X-DevBench-Local") == "1"
}

func (manager *pdfEngineManager) scripts() (string, error) {
	if manager.root == "" {
		return "", errors.New("无法定位用户目录。")
	}
	folder := filepath.Join(manager.root, "bundle-"+appVersion)
	if err := os.MkdirAll(folder, 0700); err != nil {
		return "", err
	}
	for _, name := range []string{"setup.py", "convert.py", "requirements.txt"} {
		data, err := assets.ReadFile("engine/" + name)
		if err != nil {
			return "", err
		}
		if err = os.WriteFile(filepath.Join(folder, name), data, 0600); err != nil {
			return "", err
		}
	}
	return folder, nil
}

func (manager *pdfEngineManager) start(kind string) (*pdfJob, error) {
	manager.mu.Lock()
	defer manager.mu.Unlock()
	if manager.active != nil {
		return nil, errors.New("已有识别或安装任务正在执行，请完成或取消后重试。")
	}
	key := make([]byte, 16)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	dir, err := os.MkdirTemp("", "devbench-pdf-")
	if err != nil {
		return nil, err
	}
	job := &pdfJob{ID: hex.EncodeToString(key), Kind: kind, State: "running", Stage: "正在准备", dir: dir, done: make(chan struct{})}
	manager.jobs[job.ID] = job
	manager.active = job
	return job, nil
}

func findPDFPython(ctx context.Context) (string, []string, error) {
	candidates := [][]string{{"python3.12"}, {"python3.11"}, {"python3.10"}, {"python3"}, {"python"}}
	if runtime.GOOS == "windows" {
		candidates = append([][]string{{"py", "-3.12"}, {"py", "-3.11"}, {"py", "-3.10"}}, candidates...)
	}
	if runtime.GOOS == "darwin" {
		for _, prefix := range []string{"/opt/anaconda3/bin", "/opt/homebrew/bin", "/usr/local/bin"} {
			for _, name := range []string{"python3.12", "python3.11", "python3.10"} {
				candidates = append(candidates, []string{filepath.Join(prefix, name)})
			}
		}
	}
	for _, candidate := range candidates {
		path, err := exec.LookPath(candidate[0])
		if err != nil {
			continue
		}
		probeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		args := append(append([]string{}, candidate[1:]...), "-c", "import sys;sys.exit(0 if (3,10)<=sys.version_info[:2]<=(3,12) else 1)")
		err = exec.CommandContext(probeCtx, path, args...).Run()
		cancel()
		if err == nil {
			return path, candidate[1:], nil
		}
	}
	return "", nil, errors.New("没有找到 Python 3.10–3.12。请安装 Python 3.12 后重试；其他工具仍可使用。")
}

func (manager *pdfEngineManager) execute(job *pdfJob, run func(context.Context) error) {
	deadline := 30 * time.Minute
	if job.Kind == "install" {
		deadline = 60 * time.Minute
	}
	ctx, cancel := context.WithTimeout(manager.ctx, deadline)
	job.mu.Lock()
	job.cancel = cancel
	job.mu.Unlock()
	go func() {
		defer cancel()
		err := run(ctx)
		job.mu.Lock()
		if ctx.Err() != nil {
			job.State = "cancelled"
			job.Error = "任务已取消。"
			if errors.Is(ctx.Err(), context.DeadlineExceeded) {
				job.State = "failed"
				job.Error = "任务超时，请缩小页码范围后重试。"
			}
		} else if err != nil {
			job.State = "failed"
			job.Error = err.Error()
		} else {
			job.State = "complete"
			job.Stage = "已完成"
		}
		job.mu.Unlock()
		_ = os.Remove(filepath.Join(job.dir, "input.pdf"))
		manager.mu.Lock()
		if manager.active == job {
			manager.active = nil
		}
		manager.mu.Unlock()
		close(job.done)
		time.AfterFunc(30*time.Minute, func() {
			manager.mu.Lock()
			delete(manager.jobs, job.ID)
			manager.mu.Unlock()
			_ = os.RemoveAll(job.dir)
		})
	}()
}

func runPDFCommand(ctx context.Context, job *pdfJob, python string, args ...string) error {
	cmd := exec.CommandContext(ctx, python, args...)
	cmd.Stdout = job
	cmd.Stderr = job
	cmd.Env = append(os.Environ(), "PYTHONUNBUFFERED=1", "PYTHONUTF8=1", "PYTHONNOUSERSITE=1", "HF_HUB_DISABLE_TELEMETRY=1")
	preparePDFProcess(cmd)
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("本地引擎执行失败：%w。请查看下方日志；可重试安装或缩小页码范围。", err)
	}
	return nil
}

func (manager *pdfEngineManager) serve(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if !pdfLocalRequest(r) {
		pdfJSON(w, 403, map[string]string{"error": "仅允许本机工具页面访问。"})
		return
	}
	if r.URL.Path == "/api/pdf/engine" && r.Method == "GET" {
		manager.mu.Lock()
		active := manager.active
		manager.mu.Unlock()
		models := []string{}
		for _, kind := range []string{"quality", "fast"} {
			if manager.visionReady(kind) {
				models = append(models, kind)
			}
		}
		response := map[string]any{"available": true, "installed": manager.installed(), "offline": manager.offline, "engine": "Docling", "version": pdfEngineVersion, "root": manager.root, "visionModels": models}
		if active != nil {
			response["activeJob"] = active.snapshot()
		}
		pdfJSON(w, 200, response)
		return
	}
	if r.URL.Path == "/api/pdf/engine/install" && r.Method == "POST" {
		if manager.offline {
			pdfJSON(w, 409, map[string]string{"error": "当前为完全离线版，已禁用联网安装。修复时请重新运行完整离线安装包。"})
			return
		}
		vision := r.URL.Query().Get("vision")
		if vision == "" {
			vision = "none"
		}
		if vision != "quality" && vision != "fast" && vision != "none" {
			pdfJSON(w, 400, map[string]string{"error": "识图模型选项无效。"})
			return
		}
		job, err := manager.start("install")
		if err != nil {
			pdfJSON(w, 409, map[string]string{"error": err.Error()})
			return
		}
		manager.execute(job, func(ctx context.Context) error {
			folder, err := manager.scripts()
			if err != nil {
				return err
			}
			python, prefix, err := findPDFPython(ctx)
			if err != nil {
				return err
			}
			args := append(prefix, filepath.Join(folder, "setup.py"), "--root", manager.root, "--vision", vision)
			return manager.run(ctx, job, python, args...)
		})
		pdfJSON(w, 202, job.snapshot())
		return
	}
	if r.URL.Path == "/api/pdf/jobs" && r.Method == "POST" {
		if !manager.installed() {
			pdfJSON(w, 503, map[string]string{"error": "请先安装本地高质量 PDF 引擎。"})
			return
		}
		if r.Header.Get("Content-Type") != "application/pdf" {
			pdfJSON(w, 415, map[string]string{"error": "请求内容必须是 PDF。"})
			return
		}
		if r.URL.Query().Get("describe") != "0" {
			vision := "quality"
			if r.URL.Query().Get("vision") == "fast" {
				vision = "fast"
			}
			if !manager.visionReady(vision) {
				pdfJSON(w, 503, map[string]string{"error": "所选识图模型尚未安装，请修复 / 更新引擎；也可关闭图像说明，仅识别公式、OCR 并保留原图。"})
				return
			}
		}
		start, end := 1, 0
		var err error
		if value := r.URL.Query().Get("start"); value != "" {
			start, err = strconv.Atoi(value)
		}
		if err == nil {
			if value := r.URL.Query().Get("end"); value != "" {
				end, err = strconv.Atoi(value)
			}
		}
		if err != nil || start < 1 || end < 0 || (end != 0 && end < start) || end > 100000 || end-start >= 200 {
			pdfJSON(w, 400, map[string]string{"error": "高质量模式每次最多 200 页，请填写有效页码范围。"})
			return
		}
		job, err := manager.start("convert")
		if err != nil {
			pdfJSON(w, 409, map[string]string{"error": err.Error()})
			return
		}
		// Bound the read before launching any Python process.
		input, readErr := io.ReadAll(http.MaxBytesReader(w, r.Body, pdfMaxInput))
		if readErr == nil && (len(input) < 5 || !bytes.Contains(input[:minPDF(1024, len(input))], []byte("%PDF-"))) {
			readErr = errors.New("不是有效的 PDF 文件。")
		}
		if readErr == nil {
			readErr = os.WriteFile(filepath.Join(job.dir, "input.pdf"), input, 0600)
		}
		input = nil
		if readErr != nil {
			manager.mu.Lock()
			delete(manager.jobs, job.ID)
			manager.active = nil
			manager.mu.Unlock()
			_ = os.RemoveAll(job.dir)
			close(job.done)
			pdfJSON(w, 400, map[string]string{"error": "无法读取 PDF（最大 32 MiB）：" + readErr.Error()})
			return
		}
		manager.execute(job, func(ctx context.Context) error {
			folder, err := manager.scripts()
			if err != nil {
				return err
			}
			args := []string{filepath.Join(folder, "convert.py"), "--root", manager.root, "--input", filepath.Join(job.dir, "input.pdf"), "--output", job.dir, "--start", strconv.Itoa(start), "--end", strconv.Itoa(end)}
			if manager.offline {
				args = append([]string{"-I", "-X", "utf8"}, args...)
			}
			if r.URL.Query().Get("describe") != "0" {
				args = append(args, "--describe")
			}
			if r.URL.Query().Get("vision") == "fast" {
				args = append(args, "--vision", "fast")
			}
			if r.URL.Query().Get("formula") == "0" {
				args = append(args, "--no-formula")
			}
			if err = manager.run(ctx, job, manager.python(), args...); err != nil {
				return err
			}
			stat, err := os.Stat(filepath.Join(job.dir, "result.zip"))
			if err != nil {
				return err
			}
			if stat.Size() > pdfMaxResult {
				return errors.New("识别结果超过 128 MiB，请缩小页码范围。")
			}
			return nil
		})
		pdfJSON(w, 202, job.snapshot())
		return
	}
	if strings.HasPrefix(r.URL.Path, "/api/pdf/jobs/") {
		parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/pdf/jobs/"), "/")
		manager.mu.Lock()
		job := manager.jobs[parts[0]]
		manager.mu.Unlock()
		if job == nil {
			pdfJSON(w, 404, map[string]string{"error": "任务不存在或已过期。"})
			return
		}
		if len(parts) == 1 && r.Method == "GET" {
			pdfJSON(w, 200, job.snapshot())
			return
		}
		if len(parts) == 1 && r.Method == "DELETE" {
			job.mu.Lock()
			cancel := job.cancel
			job.mu.Unlock()
			if cancel != nil {
				cancel()
			}
			pdfJSON(w, 200, map[string]string{"state": "cancelling"})
			return
		}
		if len(parts) == 2 && parts[1] == "result" && r.Method == "GET" {
			if job.snapshot()["state"] != "complete" || job.Kind != "convert" {
				pdfJSON(w, 409, map[string]string{"error": "结果尚未就绪。"})
				return
			}
			w.Header().Set("Content-Type", "application/zip")
			http.ServeFile(w, r, filepath.Join(job.dir, "result.zip"))
			return
		}
	}
	pdfJSON(w, 404, map[string]string{"error": "未找到此接口。"})
}

func minPDF(a, b int) int {
	if a < b {
		return a
	}
	return b
}
