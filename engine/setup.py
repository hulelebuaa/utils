"""Install the optional, fully local Docling engine and prefetch its models."""
import argparse
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import venv

VERSION = 'docling-2.55.1-v2'

def phase(message):
    print('DEVBENCH_PHASE:' + message, flush=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--models', action='store_true')
    parser.add_argument('--vision', choices=['quality', 'fast', 'none'], default='none')
    args = parser.parse_args()
    root = args.root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    if args.models:
        # Fetch only the pipeline and enrichment models actually used by DevBench.
        from docling.utils.model_downloader import download_models
        phase('下载版面、表格与公式模型（首次安装可能较久）')
        download_models(output_dir=root / 'models', with_layout=True, with_tableformer=True,
                        with_code_formula=True, with_picture_classifier=False,
                        with_smolvlm=False, with_easyocr=False, progress=True)
        from huggingface_hub import snapshot_download
        if args.vision != 'none':
            repo = 'ibm-granite/granite-vision-3.3-2b' if args.vision == 'quality' else 'HuggingFaceTB/SmolVLM-256M-Instruct'
            phase('下载所选图像说明模型：' + repo)
            snapshot_download(repo, local_dir=root / 'models' / repo.replace('/', '--'),
                allow_patterns=['*.json', '*.txt', '*.safetensors', '*.model', 'README.md', 'LICENSE*'])
        phase('下载中文 / 英文 OCR 模型')
        import easyocr
        easyocr.Reader(['ch_sim', 'en'], gpu=False, model_storage_directory=str(root / 'ocr'),
                       download_enabled=True, verbose=False)
        phase('检查公式与图像识别依赖')
        import torch
        from transformers import AutoModelForImageTextToText, AutoProcessor
        from docling.document_converter import DocumentConverter
        marker = {'version': VERSION, 'docling': '2.55.1', 'torch': torch.__version__,
                  'machine': platform.machine(), 'python': platform.python_version()}
        (root / 'ready.json').write_text(json.dumps(marker), encoding='utf-8')
        phase('本地识别引擎安装完成')
        return
    if not (3, 10) <= sys.version_info[:2] <= (3, 12):
        raise RuntimeError('需要 Python 3.10–3.12（推荐 3.12），请安装后重试。')
    phase('创建独立 Python 环境')
    environment = root / 'venv'
    if not (environment / 'pyvenv.cfg').exists():
        venv.EnvBuilder(with_pip=True).create(environment)
    python = environment / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    phase('安装 Docling 与本地视觉识别依赖')
    # PyTorch 2.2.2 is the final Intel macOS wheel; other platforms can use 2.6.
    intel_mac = sys.platform == 'darwin' and platform.machine() == 'x86_64'
    torch = ['torch==2.2.2', 'torchvision==0.17.2'] if intel_mac else ['torch==2.6.0', 'torchvision==0.21.0']
    subprocess.run([str(python), '-m', 'pip', 'install', '--disable-pip-version-check', '--only-binary=:all:',
                    '-r', str(Path(__file__).with_name('requirements.txt')), *torch], check=True)
    subprocess.run([str(python), str(Path(__file__).resolve()), '--root', str(root), '--models', '--vision', args.vision], check=True)

if __name__ == '__main__':
    main()
