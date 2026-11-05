"""Package the prebuilt OCR-preserving Windows executable update only."""
from pathlib import Path
import hashlib
import json
import zipfile
root = Path(__file__).resolve().parent.parent
version = json.loads((root / 'package.json').read_text())['version']
folder = root / 'release' / f'DevBench-{version}-windows-offline-update'
exe = folder / 'DevBench.exe'
if not exe.is_file():
    raise SystemExit('Build the Windows x64 executable with main.offlineDistribution=1 first.')
(folder / '升级说明.txt').write_text(f'''DevBench {version} · 完整离线 OCR 版增量升级（Windows 10/11 x64）

1. 关闭原程序及控制台，停止正在进行的识别任务。
2. 从原快捷方式打开安装目录，确认同目录存在 engine 文件夹。
3. 仅用本包的 DevBench.exe 替换原文件，不需要保留旧 EXE 副本。
4. 保留 engine、prerequisites、Python、OCR、模型和配置目录，均不需要重新安装。
5. 使用原快捷方式启动，强制刷新浏览器（Ctrl+F5），确认版本 {version}。
6. 用已知 PDF 检查 OCR；如有异常，先核对模型与引擎路径，不要删除原有 OCR 数据。

主程序已嵌入兼容 Windows 7 图标格式的多尺寸图标；完整 OCR 仍适用于 Windows 10/11 x64。
HEX 报文查看器采用紧凑布局，设置菜单支持自动关闭；二进制文件按页读取，不设大小上限。
新增 HEX 文本文件与二进制文件互转并直接下载；CRC 文件分块计算，不设文件大小上限。
浮点数输入支持 Pi / π，统一转换按钮样式；全工具占位符颜色弱化。
所有常规工具均在浏览器本地计算，不安装任何额外依赖。
本包不含 OCR 引擎或模型，不能作为首次安装包单独运行。
原安装版本记录无需修改。原完整安装包和原 OCR 文件均未改动。
已通过自动计算、界面、文档和后端回归测试；尚未在目标旧浏览器及 Windows 实机验收。
''', encoding='utf-8-sig')
(folder / 'SHA256SUMS.txt').write_text(hashlib.sha256(exe.read_bytes()).hexdigest()+'  DevBench.exe\n')
archive = folder.parent / (folder.name + '.zip')
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as output:
    for name in ['DevBench.exe','升级说明.txt','SHA256SUMS.txt']:
        output.write(folder / name, folder.name + '/' + name)
with zipfile.ZipFile(archive) as check:
    assert check.testzip() is None
    assert len(check.namelist()) == 3
print(f'{archive} ({archive.stat().st_size:,} bytes)')
