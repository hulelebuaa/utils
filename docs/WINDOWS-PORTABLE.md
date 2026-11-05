# Windows 7 免安装版

当前版本 v1.10.2，包含 19 个工具，包括 29 位 CAN ID 解析与编码。

- `DevBench-1.10.2-windows-win7-x64.exe`：64 位 Windows 7 / 10 / 11。
- `DevBench-1.10.2-windows-win7-x86.exe`：32 位 Windows 7，也可在 x64 Windows 上运行。
- `DevBench.exe`：与 x64 文件完全相同，方便直接复制。

双击程序后，在浏览器打开 `http://127.0.0.1:8765`；保持控制台窗口开启，按 Ctrl+C 停止。端口冲突时运行 `DevBench.exe -Port 8766`。

基础工具、DOCX / HTML / 文本转 Markdown、PDF 轻量文字提取不需要另装 Python、Node.js、Go 或 Office。Windows 7 使用 Chrome 109 或 Firefox 115 ESR；默认浏览器为 IE 时，请将控制台显示的地址复制到上述浏览器，IE 无法运行界面。

高质量 PDF OCR / 公式 / 图像说明使用 Python 3.12 及模型，要求 Windows 10 / 11 x64。Windows 7 请在“文件转 Markdown”中选择“轻量 · 仅提取文字”；需要完整识别能力时，在较新 Windows 上使用全量离线安装包。

构建固定为 Go 1.20.14、`CGO_ENABLED=0`；x64 使用基础指令集 `GOAMD64=v1`，x86 使用 `GO386=sse2`。已核对两个 EXE 的 PE 架构、Windows 6.1 系统 / 子系统标记及系统 DLL 导入。当前在 macOS 交叉构建，未在真实 Windows 7 机器上运行验证。

官方兼容性依据：[Go 1.21 Windows 最低版本](https://go.dev/doc/go1.21#windows)、[Chrome 109 与 Windows 7](https://support.google.com/chrome/a/answer/7100626?hl=en)、[Firefox 115 ESR 与 Windows 7](https://support.mozilla.org/en-US/kb/firefox-users-windows-7-8-and-81-moving-extended-support)。
