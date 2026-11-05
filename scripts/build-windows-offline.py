"""Build a self-contained Windows x64 installer on macOS, Linux, or Windows.

Builder dependencies: installer==0.7.0 and packaging. Windows is only required
to execute the packaged runtime; target installation never invokes pip/network.
"""
import argparse
import collections
import concurrent.futures
import email
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import struct
import subprocess
import tarfile
import urllib.request
import zipfile


ROOT = Path(__file__).resolve().parent.parent
REPOS = ['ds4sd--CodeFormulaV2', 'ds4sd--docling-layout-heron', 'ds4sd--docling-models']
VISION_REPOS = {'fast': 'HuggingFaceTB--SmolVLM-256M-Instruct',
                'quality': 'ibm-granite--granite-vision-3.3-2b'}

def sha256(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()

def fetch(entry, path, download):
    if not path.is_file():
        if not download:
            raise RuntimeError(f'Missing cached artifact: {path}. Use --download on the build machine.')
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(path.suffix + '.tmp')
        urllib.request.urlretrieve(entry['url'], temporary)
        temporary.replace(path)
    if sha256(path) != entry['sha256']:
        raise RuntimeError(f'SHA-256 mismatch: {path}. Refusing to package changed upstream content.')
    return path

def audit_wheels(wheels, python_version):
    from packaging.markers import default_environment
    from packaging.requirements import Requirement
    from packaging.tags import compatible_tags, cpython_tags
    from packaging.utils import canonicalize_name, parse_wheel_filename

    environment = default_environment()
    environment.update(sys_platform='win32', platform_system='Windows', platform_machine='AMD64',
                       os_name='nt', python_version='3.12', python_full_version=python_version,
                       implementation_name='cpython', platform_python_implementation='CPython')
    accepted = set(cpython_tags((3, 12), abis=['cp312'], platforms=['win_amd64']))
    accepted.update(compatible_tags((3, 12), interpreter='cp312', platforms=['win_amd64']))
    packages = {}
    for path in wheels:
        name, version, _, tags = parse_wheel_filename(path.name)
        if not tags & accepted:
            raise RuntimeError(f'Not a CPython 3.12 Windows x64 wheel: {path.name}')
        with zipfile.ZipFile(path) as source:
            metadata = email.message_from_bytes(source.read(next(p for p in source.namelist() if p.endswith('.dist-info/METADATA'))))
        name = canonicalize_name(name)
        if name in packages:
            raise RuntimeError(f'Duplicate wheel: {name}')
        packages[name] = (version, [Requirement(r) for r in metadata.get_all('Requires-Dist', [])])
    extras = collections.defaultdict(set)
    def required(name, requirement):
        return not requirement.marker or any(requirement.marker.evaluate(dict(environment, extra=e)) for e in {'', *extras[name]})
    # Propagate extras to a fixed point, using Windows markers rather than the
    # build host's markers (pip --platform alone can miss Windows-only deps).
    changed = True
    while changed:
        changed = False
        for name, (_, requirements) in packages.items():
            for requirement in requirements:
                if required(name, requirement):
                    key = canonicalize_name(requirement.name)
                    previous = len(extras[key]); extras[key].update(requirement.extras)
                    changed |= len(extras[key]) != previous
    errors = []
    for name, (_, requirements) in packages.items():
        for requirement in requirements:
            if not required(name, requirement):
                continue
            target = packages.get(canonicalize_name(requirement.name))
            if not target or not requirement.specifier.contains(target[0], prereleases=True):
                errors.append(f'{name} requires {requirement}')
    if errors:
        raise RuntimeError('Missing/incompatible Windows dependencies:\n' + '\n'.join(errors))
    assert str(packages['torch'][0]) == '2.6.0+cpu'
    assert str(packages['torchvision'][0]) == '0.21.0+cpu'
    print(f'Windows wheel tags and complete dependency closure checked: {len(packages)} packages.', flush=True)

def unpack_python(source, target):
    target.mkdir(parents=True)
    with tarfile.open(source, 'r:gz') as archive:
        for entry in archive:
            parts = Path(entry.name).parts
            if not parts or parts[0] != 'python' or any(p in ('..', '') for p in parts):
                raise RuntimeError('Unexpected Python runtime archive path')
            if '__pycache__' in parts:
                continue
            path = target.joinpath(*parts[1:])
            if entry.isdir():
                path.mkdir(parents=True, exist_ok=True)
            elif entry.isfile():
                path.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(entry) as source_file, path.open('wb') as output:
                    shutil.copyfileobj(source_file, output)
            else:
                raise RuntimeError(f'Unsupported runtime archive entry: {entry.name}')

def safe_name(name):
    if not isinstance(name, str) or not name or any(c in name for c in '\\:\x00') or name.startswith('/'):
        return False
    for part in name.split('/'):
        base = part.split('.')[0].upper()
        if part in ('', '.', '..') or part.rstrip(' .') != part or base in ('CON', 'PRN', 'AUX', 'NUL'):
            return False
        if re.fullmatch(r'(COM|LPT)[1-9]', base):
            return False
    return True

def extract_base(source, target):
    """Reuse only a fully verified, self-contained installer built with this lock."""
    with source.open('rb') as stream:
        stream.seek(-56, os.SEEK_END)
        magic, offset, size, expected = struct.unpack('<8sQQ32s', stream.read(56))
        if magic == b'DBOFF002':
            payload_source = source.with_suffix('.data')
            if offset != 0 or not payload_source.is_file() or payload_source.stat().st_size != size:
                raise RuntimeError('Missing or incorrectly sized base installer data')
        elif magic == b'DBOFF001' and offset + size + 56 == source.stat().st_size:
            payload_source = source
        else:
            raise RuntimeError('The base must be a complete embedded or external-data offline installer.')
    with payload_source.open('rb') as stream:
        stream.seek(offset)
        digest = hashlib.sha256()
        remaining = size
        while remaining:
            chunk = stream.read(min(1024 * 1024, remaining))
            if not chunk:
                raise RuntimeError('Truncated base installer')
            digest.update(chunk); remaining -= len(chunk)
        if digest.digest() != expected:
            raise RuntimeError('Base installer payload SHA-256 mismatch')
    with zipfile.ZipFile(payload_source) as archive:
        if archive.getinfo('manifest.json').file_size > 16 * 1024**2:
            raise RuntimeError('Base installer manifest is too large')
        metadata = json.loads(archive.read('manifest.json'))
        entries = metadata['files']
        expected = {entry['path']: entry for entry in entries}
        names = archive.namelist()
        if (metadata.get('schema') != 1 or metadata.get('target') != 'windows-amd64'
                or len(expected) != len(entries) or len(names) != len(expected) + 1
                or len(set(name.lower() for name in names)) != len(names)
                or set(names) != set(expected) | {'manifest.json'}
                or sum(entry['size'] for entry in entries) > 16 * 1024**3):
            raise RuntimeError('Invalid base installer manifest')
        if archive.read('COMPONENTS.lock.json') != (ROOT / 'engine/windows-offline.lock.json').read_bytes():
            raise RuntimeError('The base installer uses a different Windows dependency lock')
        print(f'Reusing {len(entries)} files from verified Windows runtime…', flush=True)
        target.mkdir(parents=True)
        for info in archive.infolist():
            if info.filename == 'manifest.json':
                continue
            entry = expected[info.filename]
            mode = info.external_attr >> 16
            if (not safe_name(info.filename) or not stat.S_ISREG(mode)
                    or not 0 <= entry['size'] <= 8 * 1024**3
                    or info.file_size != entry['size']
                    or not re.fullmatch('[a-f0-9]{64}', entry['sha256'])):
                raise RuntimeError(f'Invalid base installer entry: {info.filename}')
            destination = target / info.filename
            destination.parent.mkdir(parents=True, exist_ok=True)
            digest = hashlib.sha256(); count = 0
            with archive.open(info) as original, destination.open('xb') as output:
                while chunk := original.read(1024 * 1024):
                    count += len(chunk)
                    if count > entry['size']:
                        raise RuntimeError('Oversized base installer entry')
                    digest.update(chunk); output.write(chunk)
            if count != entry['size'] or digest.hexdigest() != entry['sha256']:
                raise RuntimeError(f'Base file SHA-256 mismatch: {info.filename}')

def package(args):
    version = json.loads((ROOT / 'package.json').read_text())['version']
    lock = json.loads((ROOT / 'engine/windows-offline.lock.json').read_text())
    work = args.work.resolve()
    cache = args.cache.resolve() if args.cache else work.parent / 'cache'
    if work.exists():
        raise RuntimeError(f'Staging directory already exists: {work}. Choose a new --work directory.')
    cache.mkdir(parents=True, exist_ok=True)
    if args.base_installer:
        extract_base(args.base_installer.resolve(), work)
    else:
        from installer import install
        from installer.destinations import SchemeDictionaryDestination
        from installer.sources import WheelFile
        artifacts = [(lock['python'], cache / lock['python']['filename']),
                     (lock['vcredist'], cache / lock['vcredist']['filename'])]
        artifacts.extend((entry, cache / 'wheels' / entry['filename']) for entry in lock['wheels'])
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(lambda item: fetch(*item, args.download), artifacts))
        wheels = [cache / 'wheels' / entry['filename'] for entry in lock['wheels']]
        audit_wheels(wheels, lock['python']['version'])
        work.mkdir(parents=True); (work / 'engine').mkdir()
        print('Preparing portable Windows Python and installing verified wheels…', flush=True)
        python = work / 'engine/python'
        unpack_python(cache / lock['python']['filename'], python)
        site = python / 'Lib/site-packages'
        destination = SchemeDictionaryDestination(
            scheme_dict={name: str(path) for name, path in dict(purelib=site, platlib=site,
                           scripts=python / 'Scripts', data=python, headers=python / 'Include').items()},
            interpreter='python.exe', script_kind='win-amd64', bytecode_optimization_levels=[])
        for path in wheels:
            with WheelFile.open(path) as source:
                source.validate_record()
                install(source, destination, additional_metadata={'INSTALLER': b'DevBench-offline-builder'})
    engine = work / 'engine'
    (engine / 'ready.json').unlink(missing_ok=True)
    # The standalone runtime's stdlib is portable. No host venv, registry, PATH
    # change, global Python, or package installer is needed by the application.
    for name in ['convert.py', 'verify_offline.py']:
        shutil.copyfile(ROOT / 'engine' / name, engine / name)
    vision = list(VISION_REPOS) if args.vision == 'all' else ([] if args.vision == 'none' else [args.vision])
    (engine / 'offline.json').write_text(json.dumps({'schema': 1, 'version': version,
        'engine': 'docling-2.55.1-v2', 'visionModels': vision, 'cpuOnly': True}), encoding='utf-8')
    if args.models_root:
        model_root = args.models_root.resolve()
        revisions = {}
        print(f'Copying local models; image descriptions: {vision or "none"}…', flush=True)
        for repo in REPOS + [VISION_REPOS[kind] for kind in vision]:
            source = model_root / 'models' / repo
            if not source.is_dir():
                raise RuntimeError(f'Model snapshot missing: {source}')
            destination = engine / 'models' / repo
            if destination.exists():
                shutil.rmtree(destination)
            shutil.copytree(source, destination,
                            ignore=shutil.ignore_patterns('.cache', '.git', '.gitattributes', '.gitignore', '.DS_Store'))
            revisions[repo] = sorted({p.read_text().splitlines()[0] for p in (source / '.cache').rglob('*.metadata')})
        ocr = engine / 'ocr'; ocr.mkdir(exist_ok=True)
        for name in ['craft_mlt_25k.pth', 'zh_sim_g2.pth']:
            shutil.copyfile(model_root / 'ocr' / name, ocr / name)
    elif args.base_installer:
        # Model bytes and revision records have already passed the base manifest hashes.
        for repo in REPOS + [VISION_REPOS[kind] for kind in vision]:
            if not (engine / 'models' / repo).is_dir():
                raise RuntimeError(f'Required model missing from verified base: {repo}')
        for name in ['craft_mlt_25k.pth', 'zh_sim_g2.pth']:
            if not (engine / 'ocr' / name).is_file():
                raise RuntimeError(f'Required OCR model missing from verified base: {name}')
        revisions = json.loads((work / 'MODEL-REVISIONS.json').read_text())
        print('Reusing verified packaged models; no network or external model cache required.', flush=True)
    else:
        raise RuntimeError('--models-root is required without --base-installer')
    prerequisites = work / 'prerequisites'; prerequisites.mkdir(exist_ok=True)
    if not args.base_installer:
        shutil.copyfile(cache / lock['vcredist']['filename'], prerequisites / 'VC_redist.x64.exe')
    shutil.copyfile(ROOT / 'engine/windows-offline.lock.json', work / 'COMPONENTS.lock.json')
    (work / 'MODEL-REVISIONS.json').write_text(json.dumps(revisions, indent=2), encoding='utf-8')
    notices = ROOT / 'engine/licenses'
    shutil.copytree(notices, work / 'licenses', dirs_exist_ok=True)
    shutil.copyfile(ROOT / 'public/vendor/THIRD_PARTY_NOTICES.txt', work / 'licenses/BROWSER-COMPONENTS.txt')
    shutil.copyfile(ROOT / 'docs/WINDOWS-OFFLINE.md', work / '使用说明.md')
    build_env = dict(os.environ, GOOS='windows', GOARCH='amd64', GOAMD64='v1', CGO_ENABLED='0', GOCACHE=str(cache / 'go-build'))
    subprocess.run([args.go, 'build', '-trimpath', '-ldflags=-s -w -X main.offlineDistribution=1',
                    '-o', str(work / 'DevBench.exe'), '.'], cwd=ROOT, env=build_env, check=True)
    stub = cache / 'installer-stub.exe'
    subprocess.run([args.go, 'build', '-trimpath', '-ldflags=-s -w', '-o', str(stub), './cmd/offline-installer'],
                   cwd=ROOT, env=build_env, check=True)
    files = []
    for path in sorted(p for p in work.rglob('*') if p.is_file()):
        files.append(dict(path=path.relative_to(work).as_posix(), size=path.stat().st_size, sha256=sha256(path)))
    metadata = dict(schema=1, version=version, target='windows-amd64', files=files)
    (work / 'manifest.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding='utf-8')
    payload = cache / f'payload-{version}.zip'
    print(f'Compressing {len(files)} verified files ({sum(f["size"] for f in files):,} bytes)…', flush=True)
    with zipfile.ZipFile(payload, 'w', zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as archive:
        for path in sorted(p for p in work.rglob('*') if p.is_file()):
            entry = zipfile.ZipInfo(path.relative_to(work).as_posix(), date_time=(2026, 10, 31, 0, 0, 0))
            entry.external_attr = (stat.S_IFREG | 0o644) << 16
            # Model tensors compress poorly; storing them keeps full rebuilds practical.
            entry.compress_type = zipfile.ZIP_STORED if path.suffix == '.safetensors' else zipfile.ZIP_DEFLATED
            with path.open('rb') as source, archive.open(entry, 'w', force_zip64=True) as output:
                shutil.copyfileobj(source, output, length=1024*1024)
    output = args.output or ROOT / 'release' / f'DevBench-{version}-windows-offline-setup.exe'
    output = output.resolve(); output.parent.mkdir(exist_ok=True, parents=True)
    payload_size = payload.stat().st_size
    payload_digest = bytes.fromhex(sha256(payload))
    external = stub.stat().st_size + payload_size + 56 >= 2 * 1024**3
    data_file = output.with_suffix('.data')
    if external:
        shutil.move(str(payload), str(data_file))
    with output.open('wb') as target:
        with stub.open('rb') as source:
            shutil.copyfileobj(source, target)
        offset = 0 if external else target.tell()
        if not external:
            with payload.open('rb') as source:
                shutil.copyfileobj(source, target)
        target.write(struct.pack('<8sQQ32s', b'DBOFF002' if external else b'DBOFF001', offset, payload_size, payload_digest))
    digest = sha256(output)
    output.with_suffix('.exe.sha256').write_text(f'{digest}  {output.name}\n', encoding='ascii')
    sums = output.parent / 'SHA256SUMS.txt'
    existing = sums.read_text(encoding='ascii').splitlines() if sums.is_file() else []
    existing = [line for line in existing if line.rsplit('  ', 1)[-1] != output.name]
    sums.write_text('\n'.join(existing + [f'{digest}  {output.name}']) + '\n', encoding='ascii')
    if external:
        data_file.with_suffix('.data.sha256').write_text(f'{payload_digest.hex()}  {data_file.name}\n', encoding='ascii')
        with sums.open('a', encoding='ascii') as target:
            target.write(f'{payload_digest.hex()}  {data_file.name}\n')
        print(f'Keep the installer and {data_file.name} together ({payload_size:,} payload bytes).', flush=True)
    print(f'Created {output}\nSize: {output.stat().st_size:,} bytes\nSHA-256: {digest}', flush=True)
    print('Cross-built artifact; execute the bundled self-test on Windows before claiming Windows runtime validation.', flush=True)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path)
    parser.add_argument('--base-installer', type=Path, help='Reuse a complete local embedded or external-data installer with the identical dependency lock')
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--models-root', type=Path, help='Optional local model source; defaults to verified models from the base installer')
    parser.add_argument('--output', type=Path)
    parser.add_argument('--vision', choices=['none', 'fast', 'quality', 'all'], default='none')
    parser.add_argument('--go', default='go', help='Go compiler executable')
    parser.add_argument('--download', action='store_true', help='Allow downloads on the BUILD machine only')
    package(parser.parse_args())
