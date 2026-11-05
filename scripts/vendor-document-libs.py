"""Copy pinned browser bundles and license notices from a temporary npm install.

npm install --prefix /tmp/devbench-convert-deps --ignore-scripts --no-audit --no-fund \
  pdfjs-dist@6.4.299 mammoth@1.13.0 turndown@7.2.4 turndown-plugin-gfm@1.0.2 fflate@0.8.3
python3 scripts/vendor-document-libs.py /tmp/devbench-convert-deps/node_modules
No npm installation is needed to run the application.
"""
from pathlib import Path
import hashlib
import json
import shutil
import sys

source = Path(sys.argv[1])
target = Path(__file__).resolve().parent.parent / 'public' / 'vendor'
target.mkdir(exist_ok=True)
packages = {'pdfjs-dist': '6.4.299', 'mammoth': '1.13.0', 'turndown': '7.2.4',
            'turndown-plugin-gfm': '1.0.2', 'fflate': '0.8.3'}
for name, version in packages.items():
    actual = json.loads((source / name / 'package.json').read_text())['version']
    if actual != version:
        raise SystemExit(f'{name}: expected {version}, got {actual}')
files = {'pdfjs-dist/legacy/build/pdf.min.mjs': 'pdf/pdf.mjs',
         'pdfjs-dist/legacy/build/pdf.worker.min.mjs': 'pdf/pdf.worker.mjs',
         'mammoth/mammoth.browser.min.js': 'mammoth.browser.min.js',
         'turndown/dist/turndown.js': 'turndown.js',
         'turndown-plugin-gfm/dist/turndown-plugin-gfm.js': 'turndown-plugin-gfm.js',
         'fflate/umd/index.js': 'fflate.js'}
for original, name in files.items():
    destination = target / name
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source / original, destination)
for folder in ['cmaps', 'standard_fonts']:
    shutil.copytree(source / 'pdfjs-dist' / folder, target / 'pdf' / folder, dirs_exist_ok=True)

# Include the licenses of the browser bundles and their runtime dependencies.
visited = set()
notices = ['DevBench document conversion: bundled third-party licenses\n',
           'Pinned entry packages: ' + json.dumps(packages, sort_keys=True) + '\n']

def visit(folder):
    folder = folder.resolve()
    if folder in visited:
        return
    visited.add(folder)
    metadata = json.loads((folder / 'package.json').read_text())
    notices.append('\n' + '=' * 72 + '\n' + metadata['name'] + '@' + metadata['version'] + '\n')
    notices.append('License: ' + str(metadata.get('license', 'See package license')) + '\n')
    for path in sorted(folder.iterdir()):
        if path.is_file() and path.name.lower().startswith(('license', 'licence', 'copying', 'notice')):
            notices.append(path.name + '\n' + path.read_text(errors='replace') + '\n')
    for dependency in metadata.get('dependencies', {}):
        candidates = [folder / 'node_modules' / dependency, source / dependency]
        match = next((p for p in candidates if (p / 'package.json').is_file()), None)
        if match is None:
            raise SystemExit(f'Missing license dependency: {dependency}')
        visit(match)

for package in packages:
    visit(source / package)
(target / 'THIRD_PARTY_NOTICES.txt').write_text('\n'.join(notices), encoding='utf-8')
manifest = {'packages': packages, 'files': {p.relative_to(target).as_posix():
            hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(target.rglob('*'))
            if p.is_file() and p.name != 'manifest.json'}}
(target / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(f'Vendored {len(manifest["files"])} files, {len(visited)} package license notices.')
