# DevBench Windows 完全离线版

适用 Windows 10 / 11 x64，CPU 运行，不要求 NVIDIA 显卡。推荐 16 GB 内存；内存较少时先转换 1–3 页。安装和首次运行都可断网，不需要提前安装 Python、Node.js、Office 或 Go。

当前 v1.10.2 全量版包含两种图像说明模型，展开内容约 **9 GiB**；建议保留至少 **24 GB** 可用空间。完整安装介质由同名的 `-setup.exe` 和 `-setup.data` 两个文件组成，必须放在同一文件夹。

需要刻录单层 4.7 GB DVD 时，使用 `release/DevBench-1.10.2-DVD/` 中的两份 ISO。安装器支持直接读取 `.data.001` / `.data.002`；先将两张光盘的 `OfflineSetup` 内容复制到同一个硬盘文件夹，再运行该文件夹内的 `DevBench-Setup.exe`。Win7 免安装 EXE 位于第一张光盘的 `Portable` 文件夹。详见 [DVD 交付说明](WINDOWS-DVD.md)。

## 安装

1. 将 `DevBench-1.10.2-windows-offline-setup.exe` 和 `DevBench-1.10.2-windows-offline-setup.data` 一起完整复制到 Windows 电脑，建议准备至少 24 GB 可用磁盘空间。
2. 双击安装程序。程序会核对全部文件、解压到当前用户的 `%LOCALAPPDATA%\Programs\DevBench`，再加载模型转换一页测试 PDF。自检可能持续几分钟，请等待。
3. 如果电脑缺少 Microsoft VC++ 运行库，安装程序会调用随包携带的官方安装程序；Windows 可能弹出管理员授权。这个步骤也无需下载。
4. 自检通过后会创建桌面和开始菜单快捷方式，自动打开工具箱。选择“文档转 Markdown”，直接转换即可，无需点击安装引擎。

安装窗口显示“安装完成”才表示本机自检已通过。出错日志：`%LOCALAPPDATA%\Programs\DevBench\install.log`。如提示需要重启，重启后重新运行安装包。

## 包含的能力

- PDF：正文、版面、中英文 OCR、表格、公式转 LaTeX，保留图片与原页核对图。
- DOCX、HTML、29 位 CAN ID 解析 / 编码及其余工具均随应用内置。
- Python 3.12 x64、CPU PyTorch、Docling、所有默认识别权重，以及缺失时使用的 Microsoft VC++ 安装程序。
- SmolVLM 256M 速度优先、Granite Vision 2B 质量优先两种图像 / 图表说明模型。

16 GB 内存、无独显电脑可使用默认 OCR / 公式识别，图像说明建议先用速度优先；质量优先建议 32 GB 内存，CPU 推理较慢。两种图像说明模型均已随包携带，勾选“生成图像 / 图表说明”即可离线使用。模型识别可能有遗漏或误读，公式与图表数值请对照原页检查。

离线版禁用联网安装 / 下载，运行时也禁用模型联网与外部 DNS / TCP 连接。缺失或损坏的组件会报错，需要重新运行完整离线安装包修复，不会转为联网安装。

## 更新、卸载与搬运

更新或修复时重新运行新安装包，每个版本独立安装，不覆盖正在使用的旧版本。先关闭旧版窗口和控制台，再打开新快捷方式。可在 Windows“设置 → 应用”中卸载各版本；旧版本卸载不会移除已指向新版的快捷方式。转换结果保存在你自行下载的位置，不属于安装目录。

安装后的版本文件夹也可以整体复制到另一台 Windows x64 电脑，通过其中的 `DevBench.exe` 启动；目标机若缺少 VC++ 运行库，请先运行 `prerequisites\VC_redist.x64.exe`。优先使用安装包，以便自动执行运行库检查、转换自检和快捷方式设置。

本安装程序尚未进行代码签名，Windows 可能显示未知发布者提示。旁边的 `.sha256` 文件用于校验复制是否完整。安装程序自身还会校验内嵌负载和逐个文件的 SHA-256。

## 验证范围

该包由 macOS 交叉构建，已核对 Windows x64 / CPython 3.12 依赖、Windows 条件依赖、文件哈希与安全解压逻辑。本地相同模型已执行断网转换验证。尚未在真实 Windows 电脑完成安装和推理测试；本安装程序会在目标机实际执行自检，失败时保留日志并停止，不会误报成功。

## 维护者重建

`engine/windows-offline.lock.json` 固定运行时、Windows wheels 和哈希。构建机需要 Go、Python 3.12，以及 `installer==0.7.0`、`packaging`；已有默认模型目录通过 `--models-root` 提供，不能复制 macOS 的 venv。

```sh
python scripts/build-windows-offline.py \
  --cache /path/to/download-cache \
  --work /path/to/new-staging-directory \
  --models-root /path/to/pdf-engine \
  --download
```

`--download` 只允许构建机下载固定哈希的依赖。省略该参数则构建本身也只读本地缓存。模型卡、模型许可证、Python 和 wheel 的原始许可证随包保留；组件清单及哈希记录于 `COMPONENTS.lock.json`、`MODEL-REVISIONS.json` 与 `manifest.json`。

已有采用相同依赖锁的完整旧安装包时，可复用经过 SHA-256 逐文件校验的 Windows 运行环境及全部模型，不需要联网，也不需要构建端安装 `installer` / `packaging` 模块。支持内嵌数据的旧 EXE，以及同目录有同名 `.data` 文件的安装器：

```sh
GOPROXY=off GOSUMDB=off PIP_NO_INDEX=1 python3.12 scripts/build-windows-offline.py \
  --base-installer /path/to/previous-setup.exe \
  --work /path/to/new-staging-directory \
  --cache /path/to/local-build-cache \
  --vision all
```

本次 v1.10.2 正是复用了 v1.10.1 的本地 `.exe` + `.data`，没有传入 `--download`，没有下载依赖或模型。29,919 个运行环境、模型及运行库文件的大小和 SHA-256 与旧版完全相同，仅替换主程序、版本配置及使用说明。复用记录见交付目录的 `DevBench-1.10.2-REUSE-REPORT.json`。

需要更换模型来源时才传入 `--models-root /path/to/pdf-engine`；未传入时直接使用已经校验的旧包内模型。`--vision` 可选 `none`、`fast`、`quality`、`all`；完整包使用 `all`。

大型安装介质使用小型 EXE 加同名 `.data` 数据文件；安装器核对整个数据文件和每个解压文件的 SHA-256。不要只复制安装器 EXE。下次更新时保留当前新版作为复用源即可，无需保留已被替代的旧安装包。
