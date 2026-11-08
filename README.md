# DevBench 开发工具箱

云端修改、远程预览及本地离线交付流程见 [云端开发说明](docs/CLOUD-DEVELOPMENT.md)。

为 Windows 7 / 10 / 11、macOS 和现代浏览器准备的本地 B/S 工具箱。常规工具在浏览器本地计算；PDF 高质量模式调用本机 Docling 引擎，文档不发送到云端。无 npm 运行依赖、无 CDN、无账号要求。Windows 7 使用免安装版及 Chrome 109 / Firefox 115 ESR；高质量 PDF 引擎和全量离线安装包要求 Windows 10 / 11 x64。

界面按“数值与换算 / 编码与文本 / 校验与生成”组织 24 个工具，侧栏支持搜索。浅色与暗黑使用统一的灰白 / 炭灰背景和蓝色强调；输入、操作和结果区域分层，窄窗口自动调整布局。

右上角“主题”提供**跟随系统 / 浅色 / 暗黑**。暗黑模式使用炭灰背景、灰白文字和蓝色交互强调。默认跟随系统，可手动选择；主题偏好保存到浏览器本地，刷新或重新打开同一地址后恢复。系统配色变化会实时跟随，同源页面之间也会同步选择。本地存储不可用时，仍可切换当前页面的主题。主题脚本在样式加载前执行，以尽早应用已保存的配色；输入、输出、代码、表格、差异行和提示消息均有暗色样式。

## macOS 后端完整启动

1. 解压 `release/DevBench-1.10.2-macos.zip`。
2. 解压后双击 **`DevBench-1.10.2-macos.app`**，也可拖到“应用程序”后运行。
3. 启动器自动选择 Intel / Apple Silicon 后端程序，默认浏览器打开 **http://127.0.0.1:8765**。
4. 保持启动的终端窗口开启，按 Control+C 停止新启动的服务。

网页、脚本、主题和文件处理 Worker 全部嵌入后端程序，不需要安装 Node.js、Go，不需要单独启动前端。应用包自动在终端启动对应架构的服务，所有资源随包携带。

终端中可以指定端口：

```sh
./release/DevBench-1.10.2-macos.app/Contents/Resources/start-macos.command -Port 8766
```

只启动后端、不自动打开浏览器：

```sh
./release/DevBench-1.10.2-macos.app/Contents/Resources/start-macos.command -Port 8766 -NoBrowser
```

也可以直接运行对应架构的后端程序，例如 Intel：

```sh
./devbench-macos-amd64 -Port 8766
```

端口已有同版本 DevBench 时，会复用现有服务；较早的 Node 源码服务可通过完全一致的主页内容识别。复用不会接管或关闭原进程，应在原服务窗口中停止。如果端口被其他应用或不同版本占用，则提示修改 `-Port`，不会终止其他程序。

健康检查地址为 `/healthz`，返回应用名称和版本，例如 `http://127.0.0.1:8765/healthz`。仅监听 `127.0.0.1`。

## Windows 完全离线安装（含 PDF 识别）

单张光盘容量为 4.7 GB 时，使用 `release/DevBench-1.10.2-DVD/` 中的两份 ISO，分别刻录两张光盘；第一张同时带有 Win7 x64 / x86 免安装 EXE。安装时将两张光盘的 `OfflineSetup` 内容复制到同一硬盘文件夹，直接运行安装器，无需手工合并分卷。详见 [DVD 交付说明](docs/WINDOWS-DVD.md)。

复制整个 `release/DevBench-1.10.2-windows-offline/` 文件夹，双击其中的 `DevBench-1.10.2-windows-offline-setup.exe`，保留同名 `.data` 文件。安装程序内置 Windows x64 Python、CPU 依赖、OCR / 版面 / 表格 / 公式模型、两种图像说明模型和 VC++ 运行库安装程序。首次安装、自检及后续转换都可断网，无需提前安装 Python。建议 16 GB 内存、至少 24 GB 空闲磁盘；质量优先图像说明建议 32 GB 内存，无需 NVIDIA 显卡。自检通过后创建桌面与开始菜单快捷方式。

默认保留图中文字 OCR、图片和原页；可勾选图像说明，直接使用随包携带的 SmolVLM 速度优先 / Granite Vision 质量优先模型。离线版禁用联网安装入口；修复请重新运行完整安装包。日志、卸载、搬运、构建方法及验证范围见 [Windows 离线版说明](docs/WINDOWS-OFFLINE.md)。此包由 macOS 交叉构建，尚未进行 Windows 实机安装测试；安装器会在目标机加载模型并实际转换一页 PDF，自检失败则停止。

## Windows 7 / 10 / 11 免安装版启动

1. 解压交付包 `release/DevBench-1.10.2-windows.zip` 到任意目录，或直接复制 `release/DevBench.exe`。
2. 双击 `DevBench.exe`，默认浏览器会打开 **http://127.0.0.1:8765**。
3. 保持启动窗口打开；关闭窗口或按 Ctrl+C 停止服务。

Windows 轻量 ZIP 只包含一个 64 位 `DevBench.exe`，不附带源码、测试、启动脚本或其他文件。网页资源已嵌入 EXE，基础工具无需安装 Node.js、Python、Go，无需管理员权限。Windows 7 请使用 Chrome 109 或 Firefox 115 ESR；IE 无法运行界面。另提供 `DevBench-1.10.2-windows-win7-x86.exe`，用于 32 位 Windows 7。高质量 PDF 识别要求 Windows 10 / 11 x64，并需另装 Python 与模型；上面的全量离线安装包已携带这些组件。

从源码目录启动而未编译 EXE 时，脚本回退到 Windows 10 自带的 Windows PowerShell 5.1 和 .NET TCPListener。临时执行策略仅作用于此启动进程，不修改系统策略。如果组织策略禁止 PowerShell 脚本，可使用交付包 EXE 或下面的 Node.js 方式。

端口被占用时，在 EXE 所在目录命令行运行：

```bat
DevBench.exe -Port 8766
```

仅在开发源码目录中，也可直接运行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\server.ps1 -Port 8765 -NoBrowser
```

支持 Windows 10 上的现代 Microsoft Edge、Chrome、Firefox；不支持 Internet Explorer / 旧版 EdgeHTML。检测到 IE 或 Edge 的 IE 模式时，会显示独立的浏览器提示页，建议改用 Edge、Chrome 或 Firefox，并提供原页面地址供复制。无需联网，但应通过本地 HTTP 服务访问，直接打开 HTML 会限制 Worker 和文件处理。浏览器的全屏 F11 可让工作台获得更多空间。

## 其他系统 / Node.js 启动

安装 Node.js 18 或更高版本后，在项目根目录运行（不需要 `npm install`）：

```sh
npm start
```

打开 http://127.0.0.1:8765 。可用 `PORT` 环境变量调整端口。两个服务均只监听本机回环地址。

## 工具

| 工具 | 能力 |
| --- | --- |
| HEX 报文查看器 | 粘贴 HEX / 导入二进制（最大 4 MiB）；偏移定位；单击 / Shift 范围选择；跨页选区；大小端 Uint/Int 8/16/32/64 和 Float32/64；ASCII / UTF-8；复制 HEX、导出选区 .bin |
| 文本批量处理 | 去首尾空白、去空行、去重、大小写、排序、每行前后缀；行数与字符数；复制和下载 |
| 数值缩放与定点数 | 批量比例/偏移双向换算；2–32 位有符号/无符号定点数；补码、HEX、二进制、可表示范围、量化误差 |
| IPv4 子网计算 | CIDR / 点分掩码；网络、广播、可用地址范围；/0、/31、/32；同网段比较 |
| 数据统计 | 最多 50,000 个值；均值、中位数、总体/样本标准差、线性插值百分位；无效值报错 |
| 浮点数转换 | 单个 / 批量双向转换；IEEE 754 Float32 / Float64；大小端；科学计数法；±0、±Infinity、NaN、次正规数；单个位模式展示；批量逐行报错、复制及下载 |
| CRC 与校验和 | HEX 文本 / 任意二进制文件导入，Worker 分块计算；CRC-8/16/32；16 个工业常用预设；自定义 Width、Poly、Init、RefIn、RefOut、XorOut；结果同时显示 BE / LE 字节；SUM-8/16/32、XOR-8、LRC-8 |
| MD5 文件校验 | 单文件、多选及拖放批量；Worker 分块计算；进度；期望值比对；复制及导出 `.md5` 清单；UTF-8 文本 MD5 |
| Base64 | UTF-8 文本、HEX、文件输入；标准 / URL-safe；Base64 Data URL 解码；严格格式校验；解码后二进制预览与原字节下载 |
| CRC 代码生成 | 独立 C99 函数；256 项静态表 / 逐位算法；完整参数配置；自定义函数名；复制、下载 `.c`；内嵌标准样例 Check |
| 进制与字节 | 8/16/32/64 位整数 DEC / HEX / BIN；有符号补码；BigInt 保证 64 位精度；字节序分组反转；UTF-8 与 HEX 互转 |
| CAN ID 解析与编码 | 自定义 29 位扩展帧；PF / AF / SA / DA / 分包标识；单个 / 批量双向转换；HEX / DEC / BIN；字段位模式；逐行报错；复制与 TSV 导出 |
| JSON 格式化 | 严格 JSON 语法校验；2 / 4 空格或 Tab 缩进；逆向压缩为单行；输出结果一键压缩 / 回填输入；文件导入；复制与下载；保留大整数、数字字面量、字符串转义及键顺序 |
| 文件转 Markdown | PDF / DOCX / HTML / TXT / MD / CSV / TSV；多选与拖放；中文编码；可编辑结果；复制、MD 下载、批量 ZIP；DOCX 内嵌图片一同导出 |
| UUID 生成器 | RFC 9562 UUID v4；使用 `crypto.getRandomValues`；一次生成 1–1000 个；标准 / 紧凑 / 花括号 / URN；大小写；复制与下载 |
| 角度与弧度 | 十进制度、度分秒与弧度互转；正负号 / 度 / 分 / 秒四个独立控件；正负角、多圈角；π 表达式；结果复制 |
| 三维旋转与四元数 | 欧拉角或轴角生成 3 × 3 旋转矩阵；矩阵与四元数双向转换；非零四元数自动归一化；旋转矩阵有效性校验；复制 / JSON 下载 |
| 正则表达式 | 常用模板；匹配位置、编号 / 命名捕获组；替换、分割、字面量转义；Unicode 与常用 flags；Worker 超时终止；结果下载 |
| 时间与时间戳 | Unix 秒 / 毫秒与日期时间双向转换；负时间戳；毫秒精度；UTC / UTC+08:00 / 自定义固定偏移；当前时间填充和实时设备时钟；复制结果 |
| 文本编码与转义 | Unicode 转义、JSON 字符串转义 / 反转义、常用 HTML 实体、UTF-8 HEX；反向转换；结果回填和下载 |
| URL 与参数 | 参数值 / 完整 URI / 表单值编解码；HTTP(S) URL 结构解析；Query ↔ JSON 键值对数组；保留重复参数 |
| JWT 解析 | 三段式 Token 的 Header / Payload 解码；iat / nbf / exp 时间说明；保留大整数原文；始终标明未校验签名 |
| 文本差异对比 | 按行比较配置、日志和代码；行号及增删标记；可忽略行首尾空白；仅显示变化；导出差异文本 |
| SHA-256 校验 | 单文件 / 批量 / 拖放；Worker 以 2 MiB 分块读取；进度；期望值比对；导出 `.sha256` 清单；文本或 HEX 校验 |

CRC 预设：CRC-16/MODBUS、ARC、IBM-3740（CCITT-FALSE）、XMODEM、KERMIT、IBM-SDLC（X-25）、USB、DNP、MAXIM-DOW；CRC-32/ISO-HDLC（Ethernet / ZIP）、ISCSI（CRC-32C）、MPEG-2、BZIP2、JAMCRC；CRC-8/SMBUS、MAXIM-DOW。

## CAN ID 解析与编码

侧栏选择 **CAN ID 解析与编码**，或搜索 CAN、扩展帧、PF。支持单个 / 批量，以及 **CAN ID → 字段**、**字段 → CAN ID** 两个方向。采用以下自定义扩展帧布局，从最低位开始：

| 字段 | 位位置 | 位宽 | 范围与含义 |
| --- | --- | --- | --- |
| 主题号 PF | bit 0–13 | 14 | 0–16383 |
| 应答标识 AF | bit 14 | 1 | 0 需要应答；1 不需要应答 |
| 源地址 SA | bit 15–20 | 6 | 0–63 |
| 目的地址 DA | bit 21–26 | 6 | 0–63 |
| 分包标识 | bit 27–28 | 2 | 00 单包；01 多包首包；10 多包的中间包；11 多包的尾包 |

编码公式：`CAN_ID = PF + (AF << 14) + (SA << 15) + (DA << 21) + (分包标识 << 27)`。

解析时，CAN ID 无前缀默认按所选进制解释（初始为 HEX）；`0x` / `0b` 前缀始终指定十六进制 / 二进制。有效范围为 `0–0x1FFFFFFF`。编码时 PF、AF、SA、DA 默认十进制，可使用 `0x` / `0b` 前缀；单个模式的 AF 与分包使用含义明确的下拉选择。结果同时显示 8 位 HEX、十进制和 29 位二进制，另有每个字段的数值、位位置、二进制和含义。位图按高位到低位显示，可将结果一键回填做反向转换。

批量解析每行一个 CAN ID；批量编码每行依次输入 `PF, AF, SA, DA, 分包标识`，无表头，支持英文 / 中文逗号、Tab 或空格分列。例如：

```text
291, 1, 1, 2, 01
0x123, 0, 63, 42, 10
16383, 1, 63, 63, 11
```

分包列的两位字符串 `00 / 01 / 10 / 11` 按二进制标识解释，也接受十进制 `0–3`。第一行编码为 `0x0840C123`。空行忽略，大量输入自动分块转换；错误独立列出并保留原始行号，其余行继续转换。支持 Ctrl / Command + Enter、复制全部和带 UTF-8 BOM 的 TSV 下载，可用表格软件打开。修改输入或转换设置会清除对应旧结果。

当前 macOS 独立版、Windows 免安装版和全量离线安装包均为 v1.10.2，均包含 CAN ID 工具；macOS 已发布包为 v1.10.2。CAN ID 工具直接在浏览器本地运行，无需 PDF 引擎。

## 文件转 Markdown

在侧栏选择 **文件转 Markdown**，或搜索 PDF、Word、DOCX、HTML。添加本地文件后点击“开始转换”，在列表中选择文件即可查看和编辑 Markdown；复制和下载使用当前编辑后的内容。也可展开“粘贴 HTML 源码”，将 HTML 添加到队列。

- **DOCX**：使用 Mammoth 读取文档结构，再用 Turndown 转换。保留语义标题、加粗、斜体、列表、链接及简单表格；内嵌图片导出为 `assets/`，单文档下载会自动生成包含 `.md` 与图片的 ZIP。无显式表头的表格以首行为表头；合并单元格展开，其他合并位置留空并提示。Word 的分页、字体、复杂排版不保证还原。旧版 `.doc` 需先另存为 `.docx`。
- **HTML / HTM**：保留标题、列表、表格、链接、图片地址和代码块。HTML 在隔离的惰性模板内解析，脚本、事件和嵌入框架不执行；结果以 Markdown 源码展示。基准网址可补全相对地址；转换不会访问该网址或下载外部图片，本地相对图片需要自行配套保存。
- **PDF 高质量（推荐）**：通过本机 Docling 进行版面分析、中文 / 英文 OCR、表格识别和公式 LaTeX 识别；图片单独导出，并识别图中文字；可选生成图像 / 图表的文字说明。默认关闭大模型说明，适合 16 GB、无 NVIDIA 显卡的电脑。保留每页原图供核对，结果区可切换预览图片；公式及图像说明由模型生成，尤其是图表的精确数值需要人工检查。单份 PDF 可指定连续页码范围，如 `2-5` 或 `3`，留空转换全部，单次最多 200 页；不会悄悄截断长文档。
- **PDF 轻量**：保留原有 PDF.js 文字提取，用于无需模型的快速处理；按字号识别标题、保留分页标记。此模式不做 OCR / 公式识别，不导出 PDF 图片。受密码保护的 PDF 请先解密。
- **TXT / Markdown / CSV / TSV**：文本自动识别 UTF-8、UTF-16 BOM，并在 UTF-8 无效时尝试 GB18030；也可手动指定编码。TXT 和 Markdown 保留原文；CSV / TSV 转为 Markdown 表格，以首行为表头，支持带引号的分隔符、转义双引号与多行字段，不计算公式。

每批最多 30 个文件，输入合计 128 MiB；单个 PDF / DOCX 最大 32 MiB，文本类最大 4 MiB；PDF 轻量模式最多 500 页、高质量模式单次最多 200 页；DOCX 解压后最大 64 MiB；单文档输出最多 4 Mi 字符、DOCX 导出图片合计最多 32 MiB。本批保留结果及导出内容合计最多 128 MiB。CSV / TSV 表格最多 10000 行、200 列。单文件失败不影响后续文件，支持取消与清空；常规转换限时 90 秒，高质量 PDF 任务最长 30 分钟，安装最长 60 分钟。设置在下一次转换时生效，重新转换会覆盖结果编辑。浏览器刷新会清空队列；高质量引擎的输入文件处理完成后删除，临时结果与任务日志保留 30 分钟后清理。

“打包已完成结果”只收集成功项，每份文档在独立目录内，重名自动编号。带图 PDF / DOCX 的 `.md` 下载会改为 ZIP，以保证相对图片链接可用；解压时保留目录结构。

DOCX / HTML 等轻量引擎随程序内置、按需加载，不需要安装 Python、Node、Office 或连接云服务。选用 [PDF.js](https://github.com/mozilla/pdf.js)、[Mammoth](https://github.com/mwilliamson/mammoth.js)、[Turndown](https://github.com/mixmark-io/turndown)、[GFM 插件](https://github.com/mixmark-io/turndown-plugin-gfm) 和 [fflate](https://github.com/101arrowz/fflate)，版本与文件哈希记录于 `public/vendor/manifest.json`，许可与依赖声明见 `public/vendor/THIRD_PARTY_NOTICES.txt`。维护者可用 `scripts/vendor-document-libs.py` 从临时 npm 目录更新本地资源。PDF.js 的 Node 引擎要求仅影响直接在 Node 中运行该库；当前应用在浏览器中动态加载，Node 18 仍可作为静态服务器。

高质量 PDF 需要用新版独立程序（Windows EXE / macOS 后端）启动。完全离线安装包已内置所需组件，下面的首次联网安装步骤仅适用于普通轻量包。选择“高质量 · Docling 本地识别”后，首次点击“安装本地识别引擎”：需要本机已有 64 位 Python 3.10–3.12（推荐 3.12）；依赖安装在专用 venv，模型另存，不修改全局 Python。安装只下载所选功能需要的模型：默认安装 OCR、版面与公式模型；勾选图像说明后，再下载当前选择的视觉模型。首次从 PyPI、Hugging Face 与 EasyOCR 官方资源下载依赖及模型，之后识别进程设置离线模式，不调用云端服务。页面可检查状态、查看日志、取消安装或转换。CPU 处理大文档、密集公式与图像说明可能较慢，建议先测试几页。

引擎目录使用系统用户配置目录下的 `DevBench/pdf-engine`，macOS 通常为 `~/Library/Application Support/DevBench/pdf-engine`，Windows 通常为 `%APPDATA%/DevBench/pdf-engine`。普通轻量包内置调用脚本，模型另行安装；完全离线版把运行环境与默认模型封入自解压 EXE，安装后模型位于程序版本目录的 `engine/`。高质量视觉权重约 5.54 GiB，公式约 0.59 GiB，速度优先视觉权重约 0.48 GiB；默认只装正文 / OCR / 公式时预计约 2–3 GB；加入质量优先视觉模型后约 8–10 GB，具体随平台而异。普通 Windows 包联网完成首次安装后可离线转换；首次安装也需要断网时，请使用完全离线安装包，不能直接复制 macOS 的 venv。Docling 固定为 2.55.1，依赖见 `engine/requirements.txt`；Intel macOS 使用最后可用的 PyTorch 2.2.2 轮子，其他平台使用 2.6.0。公式模型为 CodeFormulaV2，图像说明默认关闭；需要时可启用 SmolVLM-256M-Instruct 的速度优先模式，或在内存充足时选择 Granite Vision 3.3 2B 的质量优先模式；同时输出图中文字的 OCR 结果。质量优先模式保留视觉模型精度，CPU 需要较多内存（建议 32 GB），运行会较慢；速度优先模式内存占用较少。模型说明仍可能漏读或误读，因此随结果保留原页图像。

Node / PowerShell / 纯静态托管继续提供轻量工具，暂不启动 Docling；高质量模式会提示使用独立程序。引擎参考：[Docling](https://github.com/docling-project/docling)、[公式与图像增强](https://docling-project.github.io/docling/usage/enrichments/)。

## 参数与边界

- CRC 使用 Rocksoft / CRC RevEng 参数模型：Poly 是省略最高项的正常表示（例如 Modbus 为 `8005`，不要填写反射多项式 `A001`）。反射由算法根据 RefIn 自动处理；RefOut 与 RefIn 不同时会执行最终反射。
- CRC 校验向量为 ASCII `123456789`，对应 HEX `31 32 33 34 35 36 37 38 39`。Modbus RTU 示例 `01 03 00 00 00 0A` 的结果为 `0xCDC5`，通常发送 `C5 CD`。协议的 CRC 字节序须单独决定。
- HEX 接受连续字节或以空格、逗号、冒号、连字符分隔的字节，支持每组 `0x` 前缀；拒绝奇数位和非法字符，不会静默丢弃输入。
- 空数据是有效输入。MD5 与 Base64 保留文本原有的空格、换行。浮点数按浏览器 IEEE 754 规则舍入，特殊 NaN 的 payload 不作十进制往返保留。
- 浮点数的“批量转换”支持数值 → HEX 与 HEX → 数值，使用上方统一的精度和字节顺序。每行一项，忽略空行；HEX 每行需恰好 4 字节（Float32）或 8 字节（Float64），可使用连续 HEX、空格、逗号或 0x 前缀。大量输入自动分块转换。结果按非空输入行顺序输出，错误占据对应结果行并标出原始行号，不中断其他项；可复制全部或下载 `.txt`，修改输入、方向或精度后需重新转换；批量模式已有非空输入时，切换大小端会自动重新转换。支持 Ctrl / Command + Enter 执行批量转换。
- 角度与弧度的“批量转换”支持十进制度、度分秒及弧度输入。选择输入格式后每行填写一项，输出保留原始行号，包含三种单位和逐行错误，可复制或下载 TSV。
- SUM-N 为逐字节累加后取低 N 位。XOR-8 为所有字节异或，LRC-8 为累加和的 8 位二进制补码。
- MD5 在 Worker 中按 2 MiB 读取文件，每批列表最多 500 项；文件不会整份读入内存。MD5 仅用于完整性比对，不用于密码存储或安全签名。
- Base64 最大输入为 32 MiB（编码时也检查 UTF-8 实际字节数），结果保存在内存；文件名和 MIME 不可仅凭 Base64 可靠推断，解码下载默认 `.bin` / `.decoded`。
- CRC 手动 HEX 输入、Base64 和代码生成在主线程执行，超长报文会占用浏览器。CRC 文件导入在 Worker 中分块计算。此版本不持久保存用户输入、文件或历史记录，刷新页面会清空。
- JSON 格式化仅调整结构外空白，不执行 `JSON.stringify(JSON.parse(...))`，避免大整数、浮点数字面量或数字键顺序被改写。支持顶层标量，保留重复键；拒绝注释、尾随逗号和非法 JSON。文件上限 2 MiB，文本上限 2 MiB 字符，嵌套上限 256 层。
- UUID v4 使用加密随机数，固定标准版本位和变体位，每个 UUID 有 122 位随机数据。输出格式设置可直接转换当前批次；数量设置在下次点击生成时生效。
- 度分秒输入使用正负号、度、分、秒四个独立控件，适用于角度转换和三维旋转中的欧拉角 / 轴角。度和分须为非负整数，秒可含小数；分 / 秒范围 `[0,60)`。负号作用于整个角度，`-0°30′00″ = -0.5°`。弧度可输入十进制数、科学计数法或 `pi/2`、`-3*pi/4`、`2π` 等简单表达式，不执行任意代码。角度绝对值不超过 JavaScript 安全整数上限（9007199254740991°）；保留多圈角度，DMS 秒舍入至最多 6 位小数，结果基于 IEEE 754 双精度。
- 三维旋转固定使用**右手系、主动旋转、列向量**：`v′ = Rv`；四元数为 Hamilton 约定的 **[w, x, y, z]（实部 w 在前，三个虚部系数 x、y、z 在后）**。欧拉角顺序为固定轴外旋 XYZ，即 `R = Rz(yaw) Ry(pitch) Rx(roll)`，与 SciPy `Rotation.from_euler('xyz', [roll,pitch,yaw])` 一致。轴角输入自动归一化旋转轴。矩阵输入必须满足 `RᵀR ≈ I`、`det(R) ≈ +1`，容差 `1e-5`，拒绝缩放、镜像与无效数值。通过校验后，输出矩阵由单位四元数重建以消除小的舍入误差；输出选择 w ≥ 0 的等价四元数，q 与 -q 表示同一姿态。页面显示最多 15 位有效数字，完整 JSON 使用双精度原值。
- 正则采用当前浏览器的 JavaScript RegExp 引擎，支持 `d g i m s u y`（部分 flags 依赖浏览器版本）。匹配下标为 UTF-16 半开区间；零宽匹配自动推进，`u` 模式按 Unicode 码点推进。匹配最多预览 1000 项；替换最多 1000 次、输出最多 2 Mi 字符；分割最多预览 1000 项。文本最大 256 Ki 字符、表达式 16 Ki 字符、替换模板 8 Ki 字符。每次操作在独立 Worker 中执行，1.5 秒超时后终止，可修改后重试。分割输出 JSON，未参与的捕获组显示为 null；字面量转义针对普通模式，不是字符类或 JSON 字符串转义。邮箱、URL 和日期预设仅作简化格式匹配。
- 时间转换明确区分秒与毫秒，不猜测位数。秒可带最多 3 位小数，毫秒必须为整数，数值解析使用 BigInt 避免浮点乘法误差；允许 1970 年前的负时间戳。日期时间通过严格分量和闰年检查，不会将无效日期悄悄滚动到下个月。日期控件按所选固定 UTC 偏移解释，输出同时提供 UTC ISO 8601；秒结果保留毫秒小数，另显示向下取整的整秒值。UTC 和偏移后时间均限于 0001–9999 年。不自动应用地区夏令时，不接受闰秒；“使用本机当前偏移”只采集设备此刻的偏移。当前时间来自设备时钟，不通过网络校时。
- 新增文本和 URL 工具每次最多 256 Ki 字符。Unicode 编码按 UTF-16 单元输出 `\uXXXX`，支持反解 `\u{码点}`；JSON 字符串转义包含外层双引号。HTML 仅处理五个常用命名实体与数字实体，未知实体保持原样，不作为 HTML 执行。普通 URL 参数解码保留 `+`，表单值解码把 `+` 转为空格；Query 按浏览器 URLSearchParams 规则处理，以键值对数组保留重复项。URL 解析只处理字符串，不访问地址。
- JWT 最多 64 Ki 字符，只解析三段式 JWT / JWS，不支持 JWE 或未编码 Payload。**不执行签名、发行方、受众验证**，时间说明不能证明 Token 可信；不收集密钥，不上传 Token。格式校验仍会拒绝无效 Base64URL、JSON 或不一致的 `alg=none` / 签名字段。
- 文本差异每侧最多 1500 行和 256 Ki 字符，采用最长公共子序列按行比较；CRLF / CR 统一成 LF，末尾换行参与比较。忽略空白选项仅处理行首尾。导出为带增删前缀的文本，不是可直接应用的补丁。
- SHA-256 在独立 Worker 中按 2 MiB 分块计算，不整份读入文件；最多保留 500 个文件。文本 / HEX 输入最多 256 Ki 字符，保留原始空格与换行。SHA-256 实现通过 NIST 标准向量、分块边界与 Node crypto 交叉验证。新增侧边栏搜索支持按工具名称过滤。
- 生成的 C 为一次性计算接口，`data` 指向 `length` 个字节；空输入可传 `NULL, 0`，非空输入必须是有效指针。查表项以 `uint32_t` 存储，表占 1 KiB，逐位算法无需静态表。

## 验证

```sh
npm test
npm run test:c
go test ./...
```

核心测试使用 Node.js 自带测试框架，覆盖预设标准向量、Modbus 报文、CRC 反射组合、IEEE 754 边界、MD5 RFC 向量 / 分块边界 / Node crypto 交叉验证、Base64 RFC 向量与非法输入、64 位整数溢出、29 位 CAN ID 字段边界 / 编解码往返 / 批量错误隔离、JSON 精度保留与语法边界、UUID 版本及变体位。C 验证需要本机 `cc`（或设置 `CC`），将所有预设和自定义反射组合的两种实现实际编译，以严格警告和未定义行为检测运行。Go 测试覆盖嵌入资源分发、Worker MIME、HEAD、非法路径及方法边界。实际验收记录见 `docs/VALIDATION.md`。

可选离线 DOM 集成测试：在应用目录以外安装 `jsdom@26.1.0`，将 `DEVBENCH_JSDOM_PATH` 指向该模块目录后执行 `npm run test:dom`。此测试不启动浏览器、不发出网络请求；使用 Node VM 执行真实 Worker 源文件，检查批量分块文件计算、清单生成和页面事件。jsdom 仅供可选测试使用，不属于应用运行依赖，不随 Windows 包分发。文档转换的 HTML / DOCX / 图片 / ZIP 集成验证使用同一 jsdom 路径，运行 `npm run test:documents`；`npm run test:dom` 还覆盖转换队列、编辑、重名、错误与取消流程。

## 编译各平台单文件后端

无第三方 Go 模块。Windows 7 免安装版必须固定使用 Go 1.20.14，Go 1.21 起最低要求 Windows 10；可使用 `python3 scripts/build-windows-portable.py --go /path/to/go1.20.14/bin/go` 一次生成 x64 / x86 EXE 和 Windows ZIP。其他平台可用 Go 1.20 或更高版本。在 macOS / Linux 交叉编译：

```sh
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o release/DevBench.exe .
GOOS=darwin GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o release/devbench-macos-amd64 .
GOOS=darwin GOARCH=arm64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o release/devbench-macos-arm64 .
python3 scripts/package-release.py --platform all
```

打包脚本默认只打 Windows 包；可显式选择 macOS：

```sh
python3 scripts/package-release.py --platform macos
```

只打 Windows 包：

```sh
python3 scripts/package-release.py
```

资源发生变化后需重新编译 EXE。Windows ZIP 中只有 `DevBench/DevBench.exe`；新版 macOS ZIP 包含双架构的 `.app` 和使用说明，使用 `GOPROXY=off GOSUMDB=off python3 scripts/package-macos.py` 从本地工具链直接生成。旧版 `package-release.py` 仍可生成命令行布局。打包脚本使用明确的文件白名单，不打入开发源码。SHA-256 校验清单单独生成在 `release/`，仅维护时需要 Python。

## 目录与架构

```text
public/index.html        页面结构与二十四个工具面板
public/style.css         响应式界面（桌面 / 窄屏）
public/browser-check.js  IE / IE 模式识别与提示页跳转
public/browser-notice.*  独立的浏览器兼容提示页（IE 可读）
public/theme.js          主题初始化、系统跟随和本地偏好
public/theme.css         暗黑配色及主题选择器
public/core.js           独立算法核心，浏览器 / Worker / Node 共用
public/extras.js         编码、URL、JWT、行差异与增量 SHA-256
public/canid.js          29 位 CAN ID 解析、编码与批量算法
public/canid-ui.js       CAN ID 单个 / 批量交互、字段显示与 TSV 导出
public/app.js            交互、文件队列、复制和下载
public/document-core.js  文档边界、编码、CSV / TSV、PDF 文本组合
public/document-html.js  惰性 HTML 解析与 Markdown 规则
public/document-ui.js    转换队列、编辑、取消、图像预览与导出
public/document-local.js 本地识别任务、安装、状态与取消客户端
public/document-worker.js DOCX 转换与 ZIP 打包
public/vendor/           内置开源转换引擎、CMap、标准字体与许可
public/md5-worker.js     MD5 分块处理
public/regex-worker.js   正则隔离执行（前端超时终止）
public/hash-worker.js    SHA-256 文件分块处理
server.js               Node 静态服务器（可选）
main.go                 Go 嵌入式后端，支持 Windows / macOS
pdf_engine.go           本机识别任务 API、输入限制与临时文件清理
engine/                 Docling 独立安装、离线识别与图片导出脚本
scripts/server.ps1      Windows 内置 PowerShell 静态服务器
start-windows.bat       Windows 双击入口
start-macos.command     Mac 双击入口，自动选择处理器架构
tests/                  算法测试与生成 C 的编译验证
release/                Windows / Mac 后端、交付 ZIP 及 SHA-256 清单
```

架构：浏览器 UI → 本地算法核心 / Web Worker；常规 HTTP 路由提供静态资源；独立后端的高质量 PDF API 接收本机页面提交的 PDF，在本机临时目录处理。可将 `public/` 放在现有 Nginx、IIS 静态站点中使用，注意配置 `.js` / `.mjs` 的 JavaScript MIME 与字体资源的静态分发。未引入数据库或云服务。CSP 仅允许同源连接，用于读取内置 PDF 字体 / CMap；静态路由仅接受 GET / HEAD；PDF 任务 API 检查回环 Host、同源 Origin 与自定义请求头，不允许跨源浏览器发起安装 / 转换。

算法依据：[CRC RevEng 16 位目录](https://reveng.sourceforge.io/crc-catalogue/16.htm)、[CRC RevEng 32 位目录](https://reveng.sourceforge.io/crc-catalogue/17plus.htm)、[MD5 RFC 1321](https://www.rfc-editor.org/rfc/rfc1321)、[Base64 RFC 4648](https://www.rfc-editor.org/rfc/rfc4648)。

旋转约定参考：[SciPy 四元数](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.transform.Rotation.from_quat.html)、[SciPy 欧拉角](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.transform.Rotation.from_euler.html)、[SciPy 旋转矩阵](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.transform.Rotation.as_matrix.html)。

新增工具参考：[JWT RFC 7519](https://www.rfc-editor.org/rfc/rfc7519.html)、[WHATWG URL Standard](https://url.spec.whatwg.org/)、[SHA-256 FIPS 180-4](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.180-4.pdf)。


### v1.10.3 旧浏览器兼容与增量升级
网页构建目标为 Firefox 52 / Chrome 84；维护代码位于 browser-src，执行 npm ci 和 npm run build:browser 生成 public 中离线使用的脚本。兼容库随程序打包，无需联网。64 位整数使用 JSBI 保证精度。旧浏览器轻量 PDF 使用兼容版 PDF.js（禁用 eval）；OCR 仍调用原本地引擎。尚需在目标浏览器和 Windows 实机验收。

CRC 可导入 UTF-8 纯 HEX 文本（最大 4 MiB），支持换行、空格、逗号及 0x 字节前缀；按解析后的字节计算，不按文件文本编码计算。不接受 Intel HEX 记录格式。

已有完整离线 OCR 版本只需退出程序、备份并替换安装目录中的 DevBench.exe。不要删除或替换 engine、prerequisites、模型及配置目录，无需全量安装。

### Windows EXE 图标
沿用 public/icon.svg 的标识。assets/devbench.ico 含 16/24/32/48/64/128/256 像素的 32 位 BMP 图像与 AND 蒙版，按 Windows 图标资源格式嵌入。resource_windows_amd64.syso 和 resource_windows_386.syso 由 Go 自动链接，仅影响 Windows 主程序。
重新生成：用 Pillow 运行 scripts/create-windows-icon.py，再使用 github.com/akavel/rsrc v0.10.2 分别执行 `rsrc -arch amd64 -ico assets/devbench.ico -o resource_windows_amd64.syso` 和 386 对应命令。验证用 scripts/verify-windows-icon.py（需要 pefile）。
独立版使用 Go 1.20.14 构建；完整 OCR 安装目录替换必须使用带 main.offlineDistribution=1 的升级包 EXE，保留原引擎与模型。原完整安装包不修改。

## v1.11.0

新增四个纯本地工具，现共 23 个。Windows 完整 OCR 版使用最小增量包 `release/DevBench-1.11.0-windows-offline-update.zip`，仅替换主程序，保留引擎、Python、模型和配置。无需重新安装 OCR。旧版完整离线安装包继续保留。

## v1.11.1 · 数值缩放 HEX 输入

数值缩放与定点数的“输入进制”可选择 DEC 或 HEX。HEX 支持 `0x0190`、`0190`、`-FF`，每行一个完整整数，不支持字节间空格；比例和偏移始终为十进制。比例 0.1、偏移 -40 时，`0x0190` → `0`。普通比例换算不自动解释补码；定点数解码按所选位宽及符号解释，例如 16 位、8 位小数、有符号时，`0xFFE0` → `-0.125`。超过安全整数范围的 HEX 输入会报错。输入进制切换会清除旧结果，避免误用。

## v1.12.0 · HEX 报文查看器

新增第 24 个工具。HEX 文本支持连续字节、0x 前缀及空白/逗号/冒号/短横线分隔；不支持带偏移列的 hexdump 或 Intel HEX。二进制文件直接按原始字节读取，最大 4 MiB。每页 256 字节，偏移从 0 开始；偏移和长度可填十进制或 0x 十六进制。

单击选择一个字节，Shift+单击扩展选区，可跨页；也可填写起点和长度后“应用选区”。数值解释均从选区起点读取所需字节，不足时提示。64 位整数保持精度；Int 按补码解释。UTF-8 严格校验，文本预览最多前 4096 字节。字节序仅改变解释结果，复制 HEX 和下载选区 .bin 保持原字节顺序。修改报文会清除旧结果；异步文件读取不会覆盖后来输入。

macOS 使用固定的 DevBench.app / DevBench-macos.zip；Windows 完整 OCR 版只需应用 DevBench-1.12.0-windows-offline-update.zip，保留原 OCR、Python、模型和配置。

## v1.12.1 · HEX 视图行宽与查询

字节视图可选每行 8 / 16 / 32 / 64 / 128 / 256 字节，或自定义每行 1–256 字节，每页仍为 256 字节；切换行宽保留选区和分页。复制选区 HEX 按钮位于字节视图顶部，以主按钮突出。

输入 HEX 字节序列后“查询并计数”（或 Enter），在整个报文中按原始字节顺序精确搜索，不受大小端设置影响。支持连续 HEX 或分隔字节，查询序列最大 4096 字节，包含重叠匹配。例如 AA AA AA 内查询 AA AA，计数为 2。所有命中字节有下划线，当前命中自动成为选区；可循环上一处/下一处，或输入匹配序号直接定位。跨行、跨页匹配也会统计。修改查询或载入新报文会清除旧查询结果。

## v1.12.2 · 自定义行宽

新增 64/128/256 字节预设和自定义每行 1–256 字节，输入后点击“应用行宽”或按 Enter。宽行横向滚动；每页仍为 256 字节。任意行宽支持末行不足、查询高亮与跨行选区。

## v1.12.3 · 每页行数

每页最多行数可选 8/16/32/64/128/256 或自定义 1–256 行，独立于行宽。每页容量 = 每行字节数 × 每页最多行数；默认 16×16=256 字节。自定义输入后点击应用行数或 Enter。切换行宽或行数会将当前选区起点保留在可见页内；查询、计数、跨页定位继续对整个报文生效。末页只显示实际剩余数据。此项取代旧版固定每页 256 字节的限制。

## v1.12.4 · 复制快捷键与成功提示

HEX 查看器的有效字节选区支持 Windows Ctrl+C，macOS 同时支持 ⌘C。快捷键及按钮复制成功后，均在按钮旁和浮动提示中显示“已复制 N 字节 HEX”。剪贴板失败则显示失败，不显示成功。 Windows 7 / Firefox 52 使用兼容复制路径：选区 HEX 提前准备，点击或按 Ctrl+C 时同步调用剪贴板，避免异步读取导致用户操作授权失效。文件选区准备期间暂时禁用复制，过期读取不会覆盖新选区。输入框、可编辑区域和普通文本选区仍使用原生复制；无报文、选区尚未应用、其他工具页面均不接管快捷键。Ctrl+Shift+C 等组合保持原有行为。

## v1.12.5 · ASCII 分隔和独立工具图标

HEX 字节视图的 ASCII 区与原始字节区增加竖向分隔线和留白，表头及所有数据行统一，适用于全部行宽及浅色/暗黑主题。为数值缩放、IPv4 子网、数据统计、HEX 查看器、文本批量处理增加独立线条图标，24 个工具不再复用同一图标；侧栏和页面标题保持一致，无新增外部依赖。

## v1.12.6 · ASCII 选区联动

右侧 ASCII 区逐字节对应 HEX，选中状态与左侧同步，包含不可打印字节的占位点和空格。跨行/跨页选择、查询定位、更改行宽/每页行数时保持一致；查询命中也在 ASCII 区显示下划线。复制和导出仍使用原字节，ASCII 保持纯文本显示。

## v1.12.7 · 文件转换与紧凑 HEX 工作区

新增 HEX 文本文件与二进制文件互转并直接下载；CRC 文件分块计算，不设文件大小上限。二进制查看器按页读取，不设大小上限，查询分块执行。HEX 页面操作集中到工具栏，行宽与页行数收进设置菜单，支持点击外部、移出焦点及 Esc 关闭。文件选择样式、导出与查询图标、说明默认展开及全工具占位符配色同步优化。浮点单项和批量支持 Pi / π。

Windows 完整离线版使用仅替换 DevBench.exe 的最小升级 ZIP，保留现有 OCR 引擎、Python、模型及配置；不用于首次安装。

Firefox 52 页面间距兼容：网格布局保留 `grid-gap` / `grid-row-gap` / `grid-column-gap` 别名；启动时实际测量 Flex gap 支持情况，仅对不支持的浏览器启用 `layout-compat.css` 外边距回退，覆盖按钮图标、表单、换行工具栏和 HEX 设置。HEX 字节单元继续使用独立的固定间距。

文件转换下载兼容：二进制转 HEX 与 HEX 转二进制生成结果后尝试自动下载，并保留“下载转换文件”链接供手动下载。状态显示文件已生成，不把发起下载等同于已保存。结果链接在更换文件、切换方向、再次转换或离开页面时释放；通用下载链接先加入页面，以兼容 Firefox 52。

Firefox 52 的系统性排查、已修复项目、自动化证据及实机验收边界见 [兼容性检查记录](docs/FIREFOX52-COMPATIBILITY-AUDIT.md)。

## v1.12.8 · HEX 操作与浏览器兼容修复

修复 Firefox 52 的复制授权、文件下载和布局间距；HEX 复制成功改为醒目提示，文件转换保留手动下载入口，转换按钮与文件输入框对齐。修复轻量 PDF 旧版参数及 CSP 模块加载，补齐正则日期示例、长文本换行回退。Windows 增量升级只替换主程序，保留原 OCR / Python / 模型 / 配置。

## v1.12.9 · HEX 分页与固定标尺

HEX 字节视图新增页码按钮、总页数和直接跳转。点击省略号可前后跳 5 页，输入页码后按 Enter 或移开焦点可跳转。翻页箭头位置固定，连续点击不会误跳到末页。翻页保留选区，并显示本页行数和偏移范围。

横向滚动时左侧 OFFSET 栏固定，纵向滚动时顶部标尺固定。标尺每 8 字节显示一条长刻线，底部分隔线延伸至 ASCII 列末端，适配浅色和暗黑主题。

Windows 10/11 x64 完整离线 OCR 版使用 `release/DevBench-1.12.9-windows-offline-update.zip`，仅替换原安装目录中的 `DevBench.exe`，保留 OCR 引擎、Python、模型和配置。

## v1.12.10 · 批量转换与 HEX 文件诊断

- HEX 转二进制会说明 UTF-8 编码、非法字符、不完整字节和 Intel HEX 等错误；非法字符会标出行列位置。文件转换区的选择按钮和下载按钮新增图标，复制 HEX 成功后只显示浮动提示，分页控件更紧凑。
- 浮点数和 CAN ID 批量转换移除原有的项数和字符数上限，大量输入自动分块转换并显示进度。
- 角度与弧度新增批量模式，支持十进制度、度分秒和弧度输入，结果可复制或下载 TSV。

Windows 10/11 x64 完整离线 OCR 版可使用 `release/DevBench-1.12.10-windows-offline-update.zip` 升级，只需替换 `DevBench.exe`。

## v1.12.11 · 旧浏览器界面兼容

修复提示条居中计算和旧浏览器字重回退。Windows 10/11 x64 完整离线 OCR 版使用 `release/DevBench-1.12.11-windows-offline-update.zip`，仅替换主程序，保留引擎、Python、模型和配置。Firefox 52 / Chrome 84 的 Windows 实机功能与布局验收仍待完成。
