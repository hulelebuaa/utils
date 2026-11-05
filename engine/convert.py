"""Local PDF -> Markdown, LaTeX formulas, picture descriptions and image assets."""
import argparse
import json
import os
import re
from pathlib import Path
import zipfile
import socket

def _local_address(address):
    return not isinstance(address, tuple) or str(address[0]).lower() in ('localhost', '::1') or str(address[0]).startswith('127.')

# Fail closed even if a dependency ignores its own offline setting. Local
# multiprocessing remains available, but external DNS and connections do not.
_socket_connect = socket.socket.connect
_socket_connect_ex = socket.socket.connect_ex
_getaddrinfo = socket.getaddrinfo
def _offline_connect(self, address):
    if not _local_address(address):
        raise OSError('Document conversion is offline; external connections are disabled')
    return _socket_connect(self, address)
def _offline_connect_ex(self, address):
    if not _local_address(address):
        raise OSError('Document conversion is offline; external connections are disabled')
    return _socket_connect_ex(self, address)
def _offline_getaddrinfo(host, *args, **kwargs):
    if host is not None and not _local_address((host, 0)):
        raise OSError('Document conversion is offline; external DNS is disabled')
    return _getaddrinfo(host, *args, **kwargs)
socket.socket.connect = _offline_connect
socket.socket.connect_ex = _offline_connect_ex
socket.getaddrinfo = _offline_getaddrinfo

# Installation downloads the models; document conversion must never contact a service.
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['TOKENIZERS_PARALLELISM'] = 'false'
os.environ.setdefault('OMP_NUM_THREADS', '4')

def phase(message):
    print('DEVBENCH_PHASE:' + message, flush=True)

def normalize_formula(text, original=''):
    """Keep alignment markers valid and recover a visibly truncated native function name."""
    native = re.match(r'^\s*([A-Za-z]{3,})\s*\(', original)
    recognized = re.match(r'^\s*((?:[A-Za-z]\s*){3,})(?=\()', text)
    if native and recognized:
        name = re.sub(r'\s+', '', recognized.group(1))
        if native.group(1).startswith(name) and native.group(1) != name:
            text = r'\operatorname{' + native.group(1) + '}' + text[recognized.end():]
    if '&' in text and not re.search(r'\\begin\s*\{', text):
        text = r'\begin{aligned}' + text + r'\end{aligned}'
    return text

def read_picture_text(document, root):
    import easyocr
    import numpy as np
    from docling_core.types.doc import PictureItem
    from docling_core.types.doc.document import PictureDescriptionData
    pictures = [item for item, _ in document.iterate_items() if isinstance(item, PictureItem)]
    if not pictures:
        return
    reader = easyocr.Reader(['ch_sim', 'en'], gpu=False,
                           model_storage_directory=str(root / 'ocr'), download_enabled=False, verbose=False)
    for number, item in enumerate(pictures, 1):
        phase(f'识别图中文字 {number} / {len(pictures)}（OCR）')
        image = item.get_image(document)
        if image is None:
            continue
        labels = reader.readtext(np.asarray(image.convert('RGB')), detail=0)
        if labels:
            item.annotations.append(PictureDescriptionData(text='图中文字（OCR，需核对）：\n\n' + '\n'.join(labels[:200]),
                                                           provenance='EasyOCR local'))

def describe_pictures(document, root, quality='quality'):
    """Use eager inference: Docling's compiled caption pipeline is unsuitable on Intel CPU."""
    import torch
    from transformers import AutoModelForImageTextToText, AutoProcessor
    from docling_core.types.doc import PictureItem
    from docling_core.types.doc.document import PictureDescriptionData
    pictures = [item for item, _ in document.iterate_items() if isinstance(item, PictureItem)]
    if not pictures:
        return
    phase(f'加载本地图像说明模型，共 {len(pictures)} 个图像区域')
    repo = 'ibm-granite/granite-vision-3.3-2b' if quality == 'quality' else 'HuggingFaceTB/SmolVLM-256M-Instruct'
    folder = root / 'models' / repo.replace('/', '--')
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    processor = AutoProcessor.from_pretrained(folder, local_files_only=True)
    dtype = torch.float32
    if device == 'cuda':
        torch.cuda.empty_cache()
        dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    model = AutoModelForImageTextToText.from_pretrained(folder, local_files_only=True,
        torch_dtype=dtype, _attn_implementation='eager').to(device).eval()
    for number, item in enumerate(pictures, 1):
        phase(f'生成图像说明 {number} / {len(pictures)}（本地模型）')
        image = item.get_image(document)
        if image is None:
            continue
        prompt = 'Return concise factual content only. For a chart, output a Markdown table of visible categories and values, without a narrative. '
        prompt += 'For a diagram, list its labelled components and direct connections. For other images, give a short description. Do not infer unreadable values.'
        messages = [{'role': 'user', 'content': [{'type': 'image'}, {'type': 'text', 'text': prompt}]}]
        text = processor.apply_chat_template(messages, add_generation_prompt=True)
        inputs = processor(text=text, images=[image.convert('RGB')], return_tensors='pt').to(device)
        with torch.inference_mode():
            generated = model.generate(**inputs, max_new_tokens=160, do_sample=False)
        caption = processor.batch_decode(generated[:, inputs['input_ids'].shape[1]:], skip_special_tokens=True)[0].strip()
        if caption:
            item.annotations.append(PictureDescriptionData(text='图像说明（模型生成，需核对）：\n\n' + caption, provenance=repo + ' (local)'))

def export_result(document, output, warnings):
    from docling_core.types.doc import ImageRefMode, PictureItem, DocItemLabel
    output.mkdir(parents=True, exist_ok=True)
    assets = output / 'assets'
    assets.mkdir(exist_ok=True)
    target = output / 'document.md'
    for item, _ in document.iterate_items():
        if getattr(item, 'label', None) == DocItemLabel.FORMULA:
            item.text = normalize_formula(item.text, getattr(item, 'orig', ''))
    document.save_as_markdown(target, artifacts_dir=assets, image_mode=ImageRefMode.REFERENCED,
                              include_annotations=False)
    markdown = target.read_text(encoding='utf-8')
    # Keep references portable, regardless of the installed serializer's path policy.
    markdown = markdown.replace(assets.as_posix() + '/', 'assets/').replace(str(assets) + os.sep, 'assets/')
    appendix, descriptions = [], []
    formulas, pictures, picture_ocr, generated_descriptions = 0, 0, 0, 0
    for item, _ in document.iterate_items():
        if getattr(item, 'label', None) == DocItemLabel.FORMULA:
            formulas += 1
        if isinstance(item, PictureItem):
            pictures += 1
            parts = []
            has_ocr, has_description = False, False
            for annotation in item.annotations:
                text = getattr(annotation, 'text', '')
                if text:
                    parts.append(text.strip())
                    if getattr(annotation, 'provenance', '') == 'EasyOCR local':
                        has_ocr = True
                    else:
                        has_description = True
            picture_ocr += int(has_ocr)
            generated_descriptions += int(has_description)
            if parts:
                descriptions.append(f'### 图 {pictures}：识别内容\n\n' + '\n\n'.join(parts))
    for number, page in sorted(document.pages.items()):
        if page.image is not None:
            name = f'page-{number:04d}.png'
            page.image.pil_image.save(assets / name, format='PNG')
            appendix.append(f'### 第 {number} 页原图\n\n![第 {number} 页原图](assets/{name})')
    if descriptions:
        markdown += '\n\n## 图像内容（OCR 与可选模型说明，请核对原图）\n\n' + '\n\n'.join(descriptions)
    if appendix:
        markdown += '\n\n## 原页图像（用于核对公式、图表及遗漏内容）\n\n' + '\n\n'.join(appendix)
    if len(markdown) > 4 * 1024 * 1024:
        raise RuntimeError('Markdown 超过 4 Mi 字符，请缩小页码范围。')
    target.write_text(markdown, encoding='utf-8')
    paths = sorted(p for p in assets.rglob('*') if p.is_file())
    if sum(p.stat().st_size for p in paths) + target.stat().st_size > 128 * 1024 * 1024:
        raise RuntimeError('图片与结果合计超过 128 MiB，请缩小页码范围。')
    metadata = {'schema': 1, 'markdown': 'document.md',
                'assets': [p.relative_to(output).as_posix() for p in paths],
                'warnings': warnings, 'stats': {'formulas': formulas, 'pictures': pictures,
                'descriptions': generated_descriptions, 'picture_ocr': picture_ocr, 'pages': len(document.pages)}}
    (output / 'result.json').write_text(json.dumps(metadata, ensure_ascii=False), encoding='utf-8')
    with zipfile.ZipFile(output / 'result.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
        for item in [target, output / 'result.json', *paths]:
            archive.write(item, item.relative_to(output).as_posix())
    return metadata

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--input', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--describe', action='store_true')
    parser.add_argument('--vision', choices=['quality', 'fast'], default='quality')
    parser.add_argument('--no-formula', action='store_true')
    parser.add_argument('--start', type=int, default=1)
    parser.add_argument('--end', type=int, default=0)
    args = parser.parse_args()
    if args.start < 1 or args.end < 0 or args.end > 100000 or (args.end and args.end < args.start):
        raise RuntimeError('页码范围无效。')
    import pypdfium2
    source = pypdfium2.PdfDocument(args.input)
    try:
        total_pages = len(source)
    finally:
        source.close()
    end = min(args.end or total_pages, total_pages)
    if args.start > end:
        raise RuntimeError('起始页超过 PDF 总页数。')
    if end - args.start >= 200:
        raise RuntimeError('高质量模式每次最多转换 200 页，请分批设置页码范围。')
    phase('加载本地版面、OCR 与公式模型')
    from docling.datamodel.base_models import InputFormat, ConversionStatus
    from docling.datamodel.pipeline_options import PdfPipelineOptions, EasyOcrOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption
    from docling.datamodel.accelerator_options import AcceleratorOptions
    options = PdfPipelineOptions()
    options.artifacts_path = args.root / 'models'
    options.accelerator_options = AcceleratorOptions(num_threads=4)
    options.enable_remote_services = False
    options.generate_page_images = True
    options.generate_picture_images = True
    options.images_scale = 2
    options.do_ocr = True
    options.ocr_options = EasyOcrOptions(lang=['ch_sim', 'en'], download_enabled=False,
                                       model_storage_directory=str(args.root / 'ocr'))
    options.do_formula_enrichment = not args.no_formula
    options.do_picture_description = False
    converter = DocumentConverter(allowed_formats=[InputFormat.PDF],
        format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)})
    phase('识别正文、表格与公式；图像说明可能耗时较长')
    result = converter.convert(args.input, max_num_pages=100000, max_file_size=32*1024*1024,
                               page_range=(args.start, end))
    if result.status not in [ConversionStatus.SUCCESS, ConversionStatus.PARTIAL_SUCCESS]:
        raise RuntimeError('Docling 未能转换该 PDF，请检查文件或缩小页码范围。')
    warnings = ['公式与图中文字由本地识别模型提取，请对照导出的原页图像核对；图表数值不保证精确。']
    try:
        read_picture_text(result.document, args.root)
    except Exception as error:
        warnings.append('部分图中文字 OCR 未完成：' + str(error)[:500] + '；原图已保留。')
    if args.describe:
        import gc
        del converter
        gc.collect()
        try:
            describe_pictures(result.document, args.root, args.vision)
        except Exception as error:
            warnings.append('图像说明未完成：' + str(error)[:1000] + '；已保留文字、公式与原图，可缩小范围或切换速度优先模型重试。')
            phase('图像说明未完成，继续保存已识别内容和原图')
    if result.status == ConversionStatus.PARTIAL_SUCCESS:
        warnings.append('文档仅部分转换成功，请检查原页图像和识别内容。')
    warnings.append(f'本次转换第 {args.start}–{end} 页，PDF 共 {total_pages} 页。')
    phase('保存 Markdown、图片与原页核对图')
    metadata = export_result(result.document, args.output, warnings)
    phase('完成：' + json.dumps(metadata['stats'], ensure_ascii=False))

if __name__ == '__main__':
    main()
