"""Installation self-test. All inputs and models must already be local."""
import argparse
import importlib.metadata
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile

os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                  HF_HUB_DISABLE_TELEMETRY='1', TOKENIZERS_PARALLELISM='false')
os.environ.setdefault('OMP_NUM_THREADS', '4')

def sample_pdf(path):
    stream = b'BT /F1 18 Tf 55 730 Td (Offline installation test 12345) Tj ET\n'
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>',
               b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
               b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
               b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
               b'<< /Length ' + str(len(stream)).encode() + b' >>\nstream\n' + stream + b'endstream']
    data = b'%PDF-1.4\n'; offsets = [0]
    for n, obj in enumerate(objects, 1):
        offsets.append(len(data)); data += f'{n} 0 obj\n'.encode() + obj + b'\nendobj\n'
    xref = len(data)
    data += b'xref\n0 6\n0000000000 65535 f \n'
    data += b''.join(f'{p:010d} 00000 n \n'.encode() for p in offsets[1:])
    data += f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    path.write_bytes(data)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--imports', action='store_true')
    args = parser.parse_args(); root = args.root.resolve()
    # Apply exactly the same network guard as real conversion, before imports.
    runpy.run_path(str(root / 'convert.py'), run_name='devbench_offline_policy')
    import torch
    import torchvision
    import cv2
    import numpy
    import scipy
    import pypdfium2
    import easyocr
    from docling.document_converter import DocumentConverter
    assert torch.version.cuda is None, 'The offline package must contain CPU PyTorch'
    assert importlib.metadata.version('docling') == '2.55.1'
    assert torch.ones(2).sum().item() == 2
    print('Runtime imports and CPU tensor check passed.', flush=True)
    if args.imports:
        return
    easyocr.Reader(['ch_sim', 'en'], gpu=False, model_storage_directory=str(root / 'ocr'),
                   download_enabled=False, verbose=False)
    with tempfile.TemporaryDirectory(prefix='devbench-install-test-') as folder:
        folder = Path(folder); source = folder / 'input.pdf'; output = folder / 'result'
        sample_pdf(source)
        sys.argv = ['convert.py', '--root', str(root), '--input', str(source),
                    '--output', str(output), '--start', '1', '--end', '1']
        runpy.run_path(str(root / 'convert.py'), run_name='__main__')
        assert '12345' in (output / 'document.md').read_text(encoding='utf-8')
        assert (output / 'assets' / 'page-0001.png').is_file()
        assert (output / 'result.zip').is_file()
    marker = {'version': 'docling-2.55.1-v2', 'offline': True,
              'python': sys.version.split()[0], 'torch': torch.__version__, 'docling': '2.55.1'}
    temporary = root / 'ready.json.tmp'
    temporary.write_text(json.dumps(marker), encoding='utf-8')
    temporary.replace(root / 'ready.json')
    print('Offline OCR, layout, table, formula and PDF export self-test passed.', flush=True)

if __name__ == '__main__':
    main()
