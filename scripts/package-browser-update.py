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
修复旧浏览器提示条居中及部分文字字重的兼容问题。
Firefox 52 / Chrome 84 尚需在 Windows 实机进行功能和界面验收。
HEX 转二进制会提示具体错误原因，非法字符会标出行列位置。
浮点数和 CAN ID 批量转换取消项数和字符数上限，大量输入自动分块并显示进度。
角度与弧度新增批量转换，支持十进制度、度分秒和弧度输入及 TSV 下载。
HEX 文件转换区新增图标，分页控件缩小，复制成功只显示浮动提示。
HEX 查看器新增页码与直接跳转，固定翻页箭头位置，避免连续翻页误跳末页。
左侧 OFFSET 栏横向固定，顶部刻度纵向固定，分隔线延伸到 ASCII 列末端。
修复 Firefox 52 的 HEX 按钮与 Ctrl+C 复制、文件转换下载及控件间距。
复制成功显示醒目提示；转换结果提供可再次点击的下载链接。
修正转换按钮与文件输入框对齐、旧版 PDF 提取参数及组件加载兼容性。
日期正则示例和长文本换行增加兼容回退。
所有常规工具均在浏览器本地计算，不安装任何额外依赖。
本包不含 OCR 引擎或模型，不能作为首次安装包单独运行。
原安装版本记录无需修改。原完整安装包和原 OCR 文件均未改动。
请在实际安装环境验证启动、HEX 查看及 OCR 识别。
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
