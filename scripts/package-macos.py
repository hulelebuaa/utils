"""Build an offline macOS application bundle and ZIP for Intel and Apple silicon."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import stat
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent
version = json.loads((ROOT / 'package.json').read_text())['version']
release = ROOT / 'release'
release.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=release) as workspace:
    staging = Path(workspace)
    bundle = staging / 'DevBench.app'
    macos = bundle / 'Contents/MacOS'
    resources = bundle / 'Contents/Resources'
    macos.mkdir(parents=True)
    resources.mkdir()
    for arch in ['amd64', 'arm64']:
        env = dict(os.environ, GOOS='darwin', GOARCH=arch, CGO_ENABLED='0', GOPROXY='off',
                   GOSUMDB='off', GOCACHE='/private/tmp/devbench-1102-go-cache')
        subprocess.run(['go', 'build', '-trimpath', '-ldflags=-s -w', '-o',
                        str(resources / f'devbench-macos-{arch}'), '.'], cwd=ROOT, env=env, check=True)
    shutil.copyfile(ROOT / 'start-macos.command', resources / 'start-macos.command')
    (resources / 'start-macos.command').chmod(0o755)
    launcher = macos / 'DevBench'
    launcher.write_text('''#!/bin/sh
resources="$(cd "$(dirname "$0")/../Resources" && pwd)"
exec /usr/bin/open -a Terminal "$resources/start-macos.command"
''')
    launcher.chmod(0o755)
    with (bundle / 'Contents/Info.plist').open('wb') as output:
        plistlib.dump(dict(CFBundleName='DevBench', CFBundleDisplayName='DevBench',
            CFBundleIdentifier='local.devbench.toolbox', CFBundleExecutable='DevBench',
            CFBundlePackageType='APPL', CFBundleShortVersionString=version,
            CFBundleVersion=version, LSMinimumSystemVersion='10.13', LSUIElement=True,
            NSHighResolutionCapable=True), output)
    readme = '''DevBench macOS 独立版

将 DevBench.app 拖到“应用程序”或任意文件夹，双击运行。
同时包含 Intel 与 Apple silicon 程序，自动选择对应架构。
程序会打开终端和本机浏览器。使用期间保持终端窗口开启；按 Ctrl+C 停止。
如果 macOS 提示未知开发者，可在 Finder 中右键程序并选择“打开”。本程序未签名或公证。
基础工具和轻量文件转 Markdown 不需要安装 Go、Node.js、Python 或 Office。
完整 OCR / 公式 / 表格 / 图像说明引擎的全离线安装包为 Windows 10/11 x64 版本。
四元数采用 Hamilton 约定，实部在前：[w, x, y, z]。
'''
    archive = staging / 'DevBench-macos.zip'
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as output:
        output.writestr('使用说明.txt', readme)
        for path in sorted(bundle.rglob('*')):
            if path.is_file():
                entry = zipfile.ZipInfo.from_file(path, path.relative_to(staging).as_posix())
                entry.external_attr = (stat.S_IFREG | stat.S_IMODE(path.stat().st_mode)) << 16
                entry.compress_type = zipfile.ZIP_DEFLATED
                output.writestr(entry, path.read_bytes())
    archive.with_suffix('.zip.sha256').write_text(hashlib.sha256(archive.read_bytes()).hexdigest()+'  '+archive.name+'\n')
    with zipfile.ZipFile(archive) as check:
        if check.testzip() is not None:
            raise ValueError('Invalid macOS ZIP')

    previous = staging / 'previous'
    previous.mkdir()
    saved = []
    published = []
    try:
        for item in [bundle, archive, archive.with_suffix('.zip.sha256')]:
            target = release / item.name
            if target.exists():
                target.rename(previous / item.name)
                saved.append(target)
            item.rename(target)
            published.append(target)
    except OSError:
        for target in reversed(published):
            target.rename(staging / target.name)
        for target in saved:
            (previous / target.name).rename(target)
        raise
print(f'Created {release / bundle.name} and {release / archive.name}')
