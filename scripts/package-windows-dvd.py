"""Create verified single-layer DVD images from the Windows offline release."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess

ROOT = Path(__file__).resolve().parent.parent
DVD_LIMIT = 4_700_000_000
PART_SIZE = 4_100_000_000
SECTOR = 2048


def digest_file(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(4 * 1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def iso_files(image):
    """Read Joliet directory entries without mounting the image or using a helper."""
    with image.open('rb') as source:
        root = None
        for sector in range(16, 64):
            source.seek(sector * SECTOR)
            block = source.read(SECTOR)
            if block[1:6] != b'CD001':
                raise RuntimeError('Invalid ISO9660 volume descriptor')
            if block[0] == 2 and block[88:91] in (b'%/@', b'%/C', b'%/E'):
                root = block[156:190]
            if block[0] == 255:
                break
        if root is None:
            raise RuntimeError('Joliet volume descriptor is missing')
        found = {}

        def directory(record, prefix=''):
            address = int.from_bytes(record[2:6], 'little') * SECTOR
            length = int.from_bytes(record[10:14], 'little')
            if length > 16 * 1024 * 1024:
                raise RuntimeError('Unexpectedly large ISO directory')
            source.seek(address)
            data = source.read(length)
            cursor = 0
            while cursor < len(data):
                size = data[cursor]
                if size == 0:
                    cursor = (cursor // SECTOR + 1) * SECTOR
                    continue
                entry = data[cursor:cursor + size]
                cursor += size
                if len(entry) < 34:
                    raise RuntimeError('Truncated ISO directory entry')
                name = entry[33:33 + entry[32]]
                if name in (b'\x00', b'\x01'):
                    continue
                name = name.decode('utf-16-be')
                if name.endswith(';1'):
                    name = name[:-2]
                if name in ('', '.', '..') or '/' in name or '\\' in name:
                    raise RuntimeError('Unexpected Joliet path')
                relative = prefix + name
                if entry[25] & 2:
                    directory(entry, relative + '/')
                else:
                    if entry[25] & 0x80 or relative in found:
                        raise RuntimeError('Unexpected multi-extent or duplicate ISO file')
                    found[relative] = (int.from_bytes(entry[2:6], 'little') * SECTOR,
                                       int.from_bytes(entry[10:14], 'little'))

        directory(root)
        return found


def verify_iso(image, expected):
    files = iso_files(image)
    if set(files) != set(expected):
        raise RuntimeError(f'ISO contents differ: {set(files) ^ set(expected)}')
    with image.open('rb') as source:
        for name, (address, size) in files.items():
            if size != expected[name]['size']:
                raise RuntimeError(f'ISO file size mismatch: {name}')
            source.seek(address)
            remaining = size
            digest = hashlib.sha256()
            while remaining:
                chunk = source.read(min(4 * 1024 * 1024, remaining))
                if not chunk:
                    raise RuntimeError(f'Truncated ISO data: {name}')
                digest.update(chunk)
                remaining -= len(chunk)
            if digest.hexdigest() != expected[name]['sha256']:
                raise RuntimeError(f'ISO SHA-256 mismatch: {name}')
    return len(files)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--go', default='go')
    args = parser.parse_args()
    version = json.loads((ROOT / 'package.json').read_text())['version']
    release = ROOT / 'release'
    offline = release / f'DevBench-{version}-windows-offline'
    original_setup = offline / f'DevBench-{version}-windows-offline-setup.exe'
    data_file = original_setup.with_suffix('.data')
    with original_setup.open('rb') as source:
        source.seek(-56, 2)
        footer = source.read(56)
    magic, offset, size, expected_digest = struct.unpack('<8sQQ32s', footer)
    if magic != b'DBOFF002' or offset != 0 or size != data_file.stat().st_size:
        raise RuntimeError('The source must be the complete external-data installer')
    if not 0 < size <= PART_SIZE * 2:
        raise RuntimeError('This release cannot fit the two-DVD layout')
    work = args.work.resolve()
    output = (args.output or release / f'DevBench-{version}-DVD').resolve()
    if work.exists() or output.exists():
        raise RuntimeError('Use fresh work and output directories')
    work.mkdir(parents=True)
    output.mkdir(parents=True)
    discs = [work / 'DVD1', work / 'DVD2']
    for disc in discs:
        (disc / 'OfflineSetup').mkdir(parents=True)
    go_cache = work.parent / 'devbench-dvd-go-cache'
    env = dict(os.environ, GOOS='windows', GOARCH='amd64', GOAMD64='v1', CGO_ENABLED='0',
               GOCACHE=str(go_cache))
    stub = work / 'installer-stub.exe'
    subprocess.run([args.go, 'build', '-trimpath', '-ldflags=-s -w', '-o', str(stub),
                    './cmd/offline-installer'], cwd=ROOT, env=env, check=True)
    disc_setup = discs[0] / 'OfflineSetup/DevBench-Setup.exe'
    disc_setup.write_bytes(stub.read_bytes() + footer)
    combined = work / 'combined-test'
    combined.mkdir()
    os.link(disc_setup, combined / disc_setup.name)
    whole_digest = hashlib.sha256()
    parts = []
    with data_file.open('rb') as source:
        for index, disc in enumerate(discs, 1):
            target = disc / f'OfflineSetup/DevBench-Setup.data.{index:03d}'
            count = 0
            digest = hashlib.sha256()
            with target.open('wb') as destination:
                while count < PART_SIZE:
                    chunk = source.read(min(4 * 1024 * 1024, PART_SIZE - count))
                    if not chunk:
                        break
                    destination.write(chunk)
                    whole_digest.update(chunk)
                    digest.update(chunk)
                    count += len(chunk)
            if not count:
                raise RuntimeError('Empty DVD data part')
            parts.append({'file': target.name, 'size': count, 'sha256': digest.hexdigest()})
            os.link(target, combined / target.name)
            print(f'DVD {index} data: {count:,} bytes', flush=True)
        if source.read(1) or whole_digest.digest() != expected_digest:
            raise RuntimeError('Source payload SHA-256 mismatch')
    portable = discs[0] / 'Portable'
    portable.mkdir()
    for architecture in ['x64', 'x86']:
        shutil.copyfile(release / f'DevBench-{version}-windows-win7-{architecture}.exe',
                        portable / f'DevBench-Win7-{architecture}.exe')
    portable.joinpath('README.txt').write_text(
        f'DevBench v{version} Windows 7 免安装版\n\n'
        '64 位系统运行 DevBench-Win7-x64.exe；32 位系统运行 DevBench-Win7-x86.exe。\n'
        '可直接运行，也可复制到硬盘后运行。使用期间保持程序窗口开启。\n'
        '在 Chrome 109 / Firefox 115 ESR 中访问 http://127.0.0.1:8765 ，IE 不支持。\n'
        '基础工具与轻量文档转换无需额外依赖。高质量 PDF 功能要求 Windows 10 / 11 x64，\n'
        '请使用两张光盘中的全量安装包。\n'
        '本版本在 macOS 交叉构建，未在真实 Windows 电脑运行验证。\n', encoding='utf-8-sig')
    instructions = (
        f'DevBench v{version} Windows 完整离线安装 - 两张 4.7 GB DVD\n\n'
        '1. 在硬盘创建一个文件夹，例如 D:\\DevBenchDVD。\n'
        '2. 将第一张光盘的 OfflineSetup 文件夹复制到该硬盘文件夹。\n'
        '3. 放入第二张光盘，也将 OfflineSetup 文件夹复制到相同位置，允许合并文件夹。\n'
        '4. 打开硬盘上的 OfflineSetup，确认有 DevBench-Setup.exe、\n'
        '   DevBench-Setup.data.001 和 DevBench-Setup.data.002 三个文件。\n'
        '5. 双击 DevBench-Setup.exe。安装器直接读取两个分卷，无需手工合并。\n\n'
        '完整安装要求 Windows 10 / 11 64 位；建议至少 24 GB 可用空间。\n'
        '含 Python、CPU 依赖、OCR / 版面 / 表格 / 公式，以及两种图像说明模型。\n'
        '安装和转换均不需要联网。默认识别建议 16 GB 内存，质量优先图像说明建议 32 GB。\n'
        '安装器会核对所有数据并在目标 Windows 电脑实际转换一页 PDF，自检成功后才完成安装。\n\n'
        'Windows 7 免安装程序位于第一张光盘的 Portable 文件夹。\n'
        '本版本在 macOS 交叉构建，未在真实 Windows 电脑运行验证。\n')
    manifest = {'version': version, 'discCount': 2, 'capacityLimitBytes': DVD_LIMIT,
                'payloadBytes': size, 'payloadSHA256': expected_digest.hex(), 'parts': parts, 'images': []}
    for index, disc in enumerate(discs, 1):
        (disc / 'README.txt').write_text(f'这是第 {index} / 2 张光盘。\n\n' + instructions,
                                       encoding='utf-8-sig')
        (disc / 'DVD-MANIFEST.json').write_text(json.dumps({key: value for key, value in manifest.items()
                                                          if key != 'images'}, indent=2), encoding='utf-8')
        expected = {}
        for item in sorted(disc.rglob('*')):
            if item.is_file():
                name = item.relative_to(disc).as_posix()
                part = next((part for part in parts if part['file'] == item.name), None)
                digest = part['sha256'] if part else digest_file(item)
                expected[name] = {'size': item.stat().st_size, 'sha256': digest}
        sums = ''.join(f'{value["sha256"]}  {name}\n' for name, value in sorted(expected.items()))
        (disc / 'SHA256SUMS.txt').write_text(sums, encoding='ascii')
        expected['SHA256SUMS.txt'] = {'size': len(sums.encode('ascii')),
                                     'sha256': hashlib.sha256(sums.encode('ascii')).hexdigest()}
        image = output / f'DevBench-{version}-DVD{index}.iso'
        label = f'DEVBENCH_{version.replace(".", "")}_DVD{index}'
        print(f'Creating {image.name}…', flush=True)
        subprocess.run(['hdiutil', 'makehybrid', '-iso', '-joliet', '-iso-volume-name', label,
                        '-joliet-volume-name', label, '-o', str(image), str(disc)], check=True)
        if image.stat().st_size > DVD_LIMIT:
            raise RuntimeError(f'{image.name} exceeds a single-layer DVD')
        verified = verify_iso(image, expected)
        manifest['images'].append({'file': image.name, 'size': image.stat().st_size,
                                   'sha256': digest_file(image), 'verifiedFiles': verified})
        print(f'Verified {image.name}: {image.stat().st_size:,} bytes; {verified} files.', flush=True)
    (output / 'DVD-MANIFEST.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    (output / 'SHA256SUMS.txt').write_text(''.join(f'{item["sha256"]}  {item["file"]}\n'
                                                for item in manifest['images']), encoding='ascii')
    (output / '刻录与安装说明.txt').write_text(
        '分别将 DVD1.iso 和 DVD2.iso 刻录到两张单层 4.7 GB DVD。\n'
        '在刻录软件中选择“刻录光盘映像 / Burn image”。两份镜像均已核对容量和全部文件内容。\n\n'
        + instructions, encoding='utf-8-sig')
    print(f'Created {output}\nCombined installer test folder: {combined}', flush=True)


if __name__ == '__main__':
    main()
