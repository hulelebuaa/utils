# DevBench v1.10.2 · 两张 4.7 GB DVD

以下镜像均低于单张 4,700,000,000 字节，位于 `release/DevBench-1.10.2-DVD/`。

| 镜像 | 字节数 |
| --- | ---: |
| `DevBench-1.10.2-DVD1.iso` | 4,123,004,928 |
| `DevBench-1.10.2-DVD2.iso` | 4,101,062,656 |

在刻录软件中选择“刻录光盘映像 / Burn image”，分别刻录到两张单层 4.7 GB DVD。这是数据光盘，不是系统启动盘。

第一张含 Windows x64 / x86 免安装 EXE、全量安装器、第一份数据；第二张含剩余安装数据，以及从旧盘完整保留的 mrpc 备份（669 个文件，含 Git 历史）。

## 完整离线安装

1. 在目标 Windows 的硬盘创建一个文件夹。
2. 将两张光盘上的 `OfflineSetup` 文件夹内容复制到该硬盘文件夹的同一个 `OfflineSetup` 中，允许合并文件夹。
3. 确认包含 `DevBench-Setup.exe`、`DevBench-Setup.data.001`、`DevBench-Setup.data.002`。
4. 双击 `DevBench-Setup.exe`；安装器直接读取分卷，无需手工合并，也不下载依赖或模型。

全量版支持 Windows 10/11 x64，包含 Python、CPU 依赖、OCR / 版面 / 表格 / 公式识别，以及 SmolVLM 和 Granite 两种图像说明模型。建议至少 24 GB 可用空间，默认识别建议 16 GB 内存，质量优先图像说明建议 32 GB。

免安装版位于第一张盘的 `Portable` 文件夹。其基础工具、轻量文档转换不需要额外环境；完整 OCR 等高级功能使用全量离线安装版。Windows 7 使用兼容浏览器，IE 不支持。

## 已完成的验证

两份 ISO 的全部目录文件与源文件逐项核对大小及 SHA-256。使用真实安装器代码，从两个数据分卷完整解压并校验了 29,930 个文件。mrpc 备份也已逐文件校验。构建全部使用本地旧数据，没有联网下载。

Windows 包在 macOS 交叉构建，尚未进行 Windows 实机安装或物理光盘刻录。安装器将在目标 Windows 机器检查运行环境，并实际转换一页 PDF，通过后才完成安装。
