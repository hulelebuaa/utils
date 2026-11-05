"""Package standalone backends without development source files."""
from pathlib import Path
import hashlib
import json
import argparse
import stat
import zipfile

root = Path(__file__).resolve().parent.parent
release = root / 'release'
release.mkdir(exist_ok=True)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--platform', choices=['windows', 'macos', 'all'], default='windows')
platform = parser.parse_args().platform
targets = {'windows':['DevBench.exe'], 'macos':['devbench-macos-amd64', 'devbench-macos-arm64']}
selected = list(targets) if platform == 'all' else [platform]
binaries = [release / name for target in selected for name in targets[target]]
for binary in binaries:
    if not binary.is_file():
        raise SystemExit(f'Missing binary: {binary}. Build the selected platform targets first.')
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
archives = []
for target in selected:
    archive = release / f'DevBench-{version}-{target}.zip'
    archives.append(archive)
    target_binaries = [release / name for name in targets[target]]
    launchers = [root / 'start-macos.command'] if target == 'macos' else []
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as output:
        for item in target_binaries + launchers:
            relative = item.name if item in target_binaries else item.relative_to(root).as_posix()
            data = item.read_bytes()
            if item.suffix in ['.bat', '.ps1']:
                data = data.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
            entry = zipfile.ZipInfo.from_file(item, 'DevBench/' + relative)
            executable = item.name.startswith('devbench-macos-') or item.name == 'start-macos.command'
            entry.external_attr = (stat.S_IFREG | (0o755 if executable else 0o644)) << 16
            entry.compress_type = zipfile.ZIP_DEFLATED
            output.writestr(entry, data)
    print(f'Created {archive} ({archive.stat().st_size:,} bytes)')
offline = release / f'DevBench-{version}-windows-offline-setup.exe'
with (release / 'SHA256SUMS.txt').open('w', encoding='ascii', newline='\n') as output:
    for item in binaries + archives + ([offline] if offline.is_file() else []):
        digest = hashlib.sha256()
        with item.open('rb') as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b''):
                digest.update(chunk)
        output.write(digest.hexdigest() + '  ' + item.name + '\n')
