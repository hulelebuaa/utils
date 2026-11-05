"""Build self-contained Windows 7 executables with the last compatible Go release."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--go', default='go')
    args = parser.parse_args()
    compiler = subprocess.check_output([args.go, 'version'], text=True).strip()
    if compiler.split()[2] != 'go1.20.14':
        raise SystemExit('Windows 7 builds require Go 1.20.14. Select it using --go.')
    root = Path(__file__).resolve().parent.parent
    release = root / 'release'
    release.mkdir(exist_ok=True)
    version = json.loads((root / 'package.json').read_text())['version']
    outputs = []
    for arch, label in [('amd64', 'x64'), ('386', 'x86')]:
        output = release / f'DevBench-{version}-windows-win7-{label}.exe'
        env = dict(os.environ, GOOS='windows', GOARCH=arch, GOAMD64='v1', GO386='sse2', CGO_ENABLED='0',
                   GOCACHE=str(Path(tempfile.gettempdir()) / 'devbench-go-cache'))
        subprocess.run([args.go, 'build', '-trimpath', '-ldflags=-s -w', '-o', str(output), '.'],
                       cwd=root, env=env, check=True)
        outputs.append(output)
        print(f'Created {output.name}: {output.stat().st_size:,} bytes ({compiler})', flush=True)
    application = release / 'DevBench.exe'
    shutil.copyfile(outputs[0], application)
    outputs.append(application)
    archive = release / f'DevBench-{version}-windows.zip'
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as target:
        target.write(application, 'DevBench/DevBench.exe')
    outputs.append(archive)
    for output in outputs:
        digest = hashlib.sha256(output.read_bytes()).hexdigest()
        output.with_suffix(output.suffix + '.sha256').write_text(f'{digest}  {output.name}\n', encoding='ascii')


if __name__ == '__main__':
    main()
