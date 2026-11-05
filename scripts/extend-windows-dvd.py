"""Add a complete source directory to DVD 2 without changing DVD 1 or installer data."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('dvd', ROOT / 'scripts/package-windows-dvd.py')
dvd = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dvd)


def source_files(directory):
    files = {}
    aliases = set()
    for item in sorted(directory.rglob('*')):
        if item.is_symlink() or not (item.is_dir() or item.is_file()):
            raise RuntimeError(f'Symlink or special source entry needs explicit handling: {item}')
        relative = item.relative_to(directory)
        for name in relative.parts:
            if (len(name.encode('utf-16-be')) > 128 or any(c in name for c in '<>:"\\|?*')
                    or name.endswith((' ', '.'))):
                raise RuntimeError(f'Source filename is not portable to Joliet / Windows: {relative}')
        key = relative.as_posix().lower()
        if key in aliases:
            raise RuntimeError(f'Case-insensitive source path collision: {relative}')
        aliases.add(key)
        if item.is_file():
            info = item.stat()
            files[relative.as_posix()] = (info.st_size, info.st_mtime_ns)
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--work', type=Path, required=True)
    args = parser.parse_args()
    source = args.source.absolute()
    if not source.is_dir() or source.is_symlink():
        raise RuntimeError('Source must be a regular directory')
    snapshot = source_files(source)
    version = json.loads((ROOT / 'package.json').read_text())['version']
    release = ROOT / 'release'
    folder = release / f'DevBench-{version}-DVD'
    metadata_path = folder / 'DVD-MANIFEST.json'
    metadata = json.loads(metadata_path.read_text())
    old = next(item for item in metadata['images'] if item['file'] == f'DevBench-{version}-DVD2.iso')
    image = folder / old['file']
    first = folder / f'DevBench-{version}-DVD1.iso'
    first_state = (first.stat().st_size, first.stat().st_mtime_ns)
    work = args.work.absolute()
    if work.exists():
        raise RuntimeError('Use a fresh temporary work directory')
    stage = work / 'contents'
    stage.mkdir(parents=True)
    if dvd.digest_file(image) != old['sha256']:
        raise RuntimeError('Existing DVD 2 checksum mismatch')
    extracted = {}
    with image.open('rb') as original:
        for name, (address, size) in dvd.iso_files(image).items():
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            original.seek(address)
            remaining = size
            digest = hashlib.sha256()
            with target.open('xb') as output:
                while remaining:
                    chunk = original.read(min(4 * 1024 * 1024, remaining))
                    if not chunk:
                        raise RuntimeError('Truncated existing DVD image')
                    output.write(chunk)
                    digest.update(chunk)
                    remaining -= len(chunk)
            extracted[name] = {'size': size, 'sha256': digest.hexdigest()}
    for part in metadata['parts']:
        name = 'OfflineSetup/' + part['file']
        if name in extracted and extracted[name] != {'size': part['size'], 'sha256': part['sha256']}:
            raise RuntimeError('Installer data differs from the DVD volume manifest')
    destination = stage / source.name
    if destination.exists():
        raise RuntimeError(f'DVD 2 already contains {source.name}')
    shutil.copytree(source, destination, copy_function=shutil.copyfile)
    if source_files(source) != snapshot:
        raise RuntimeError('Source files changed while copying; retry with a stable directory')
    source_sums = []
    for relative, (size, _) in snapshot.items():
        copied = destination / relative
        digest = dvd.digest_file(copied)
        if copied.stat().st_size != size or dvd.digest_file(source / relative) != digest:
            raise RuntimeError(f'Source copy differs: {relative}')
        source_sums.append(f'{digest}  {source.name}/{relative}\n')
    sources_manifest = source.name.upper() + '-SHA256SUMS.txt'
    (stage / sources_manifest).write_text(''.join(source_sums), encoding='utf-8')
    extra = {'disc': 2, 'directory': source.name, 'fileCount': len(snapshot),
             'bytes': sum(size for size, _ in snapshot.values()), 'includesGit': (source / '.git').exists(),
             'fileManifest': sources_manifest}
    on_disc = json.loads((stage / 'DVD-MANIFEST.json').read_text())
    on_disc.setdefault('extraSources', []).append(extra)
    (stage / 'DVD-MANIFEST.json').write_text(json.dumps(on_disc, indent=2), encoding='utf-8')
    readme = stage / 'README.txt'
    text = readme.read_text(encoding='utf-8-sig')
    text += f'\n附加代码：光盘根目录的 {source.name} 文件夹。已完整保留当前目录及 Git 历史，复制到硬盘即可使用。\n'
    readme.write_text(text, encoding='utf-8-sig')
    expected = {}
    for item in sorted(stage.rglob('*')):
        if not item.is_file() or item == stage / 'SHA256SUMS.txt':
            continue
        name = item.relative_to(stage).as_posix()
        if name.startswith('OfflineSetup/'):
            expected[name] = extracted[name]
        else:
            expected[name] = {'size': item.stat().st_size, 'sha256': dvd.digest_file(item)}
    sums = ''.join(f'{value["sha256"]}  {name}\n' for name, value in sorted(expected.items()))
    (stage / 'SHA256SUMS.txt').write_text(sums, encoding='utf-8')
    expected['SHA256SUMS.txt'] = {'size': len(sums.encode('utf-8')),
                                 'sha256': hashlib.sha256(sums.encode('utf-8')).hexdigest()}
    if sum(entry['size'] for entry in expected.values()) > dvd.DVD_LIMIT - 16 * 1024 * 1024:
        raise RuntimeError('Not enough space left for DVD filesystem metadata')
    new_image = work / image.name
    label = f'DEVBENCH_{version.replace(".", "")}_DVD2'
    print(f'Adding {source.name}: {len(snapshot)} files, {extra["bytes"]:,} bytes.', flush=True)
    subprocess.run(['hdiutil', 'makehybrid', '-iso', '-joliet', '-keep-mac-specific',
                    '-iso-volume-name', label, '-joliet-volume-name', label,
                    '-o', str(new_image), str(stage)], check=True)
    if new_image.stat().st_size > dvd.DVD_LIMIT:
        raise RuntimeError('Updated image exceeds single-layer DVD capacity')
    verified = dvd.verify_iso(new_image, expected)
    new_hash = dvd.digest_file(new_image)
    updated = dict(old, size=new_image.stat().st_size, sha256=new_hash, verifiedFiles=verified)
    assert (first.stat().st_size, first.stat().st_mtime_ns) == first_state
    new_image.replace(image)
    metadata['images'] = [updated if entry['file'] == image.name else entry for entry in metadata['images']]
    metadata.setdefault('extraSources', []).append(extra)
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding='utf-8')
    (folder / 'SHA256SUMS.txt').write_text(''.join(f'{entry["sha256"]}  {entry["file"]}\n'
                                                for entry in metadata['images']), encoding='ascii')
    checksums = release / 'SHA256SUMS.txt'
    relative_image = image.relative_to(release).as_posix()
    lines = []
    for line in checksums.read_text().splitlines():
        if line.strip():
            digest, name = line.split(maxsplit=1)
            lines.append(f'{new_hash if name == relative_image else digest}  {name}')
    checksums.write_text('\n'.join(lines) + '\n', encoding='ascii')
    instructions = folder / '刻录与安装说明.txt'
    text = instructions.read_text(encoding='utf-8-sig')
    text += f'\n第二张光盘根目录另含 {source.name} 源码文件夹，含完整 Git 历史及当前文件。\n'
    instructions.write_text(text, encoding='utf-8-sig')
    print(f'Updated {image}\nSize: {updated["size"]:,} bytes\nSHA-256: {new_hash}\nVerified files: {verified}', flush=True)
    print('DVD 1 and installer data are unchanged. Source directory was only read.', flush=True)
    shutil.rmtree(work)


if __name__ == '__main__':
    main()
