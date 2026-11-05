"""Run with the installed engine's Python. No model downloads or inference."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
from PIL import Image
from docling_core.types.doc import DoclingDocument, DocItemLabel, ImageRef, Size
from docling_core.types.doc.document import PictureDescriptionData

spec = importlib.util.spec_from_file_location('devbench_pdf_convert', Path(__file__).resolve().parents[1] / 'engine/convert.py')
engine = importlib.util.module_from_spec(spec)
spec.loader.exec_module(engine)

class ExportTest(unittest.TestCase):
    def test_formula_alignment_is_valid_and_native_function_name_is_preserved(self):
        value = engine.normalize_formula(r'A t t e n t (Q,K,V)=x & & (1)', 'Attention(Q,K,V)=x')
        self.assertTrue(value.startswith(r'\begin{aligned}\operatorname{Attention}'))
        self.assertTrue(value.endswith(r'\end{aligned}'))
        self.assertEqual(engine.normalize_formula(r'\begin{matrix}a&b\end{matrix}'), r'\begin{matrix}a&b\end{matrix}')

    def test_formula_images_and_caption_are_portable_and_labelled(self):
        document = DoclingDocument(name='test')
        image = Image.new('RGB', (200, 200), '#e0f0ff')
        document.add_page(page_no=3, size=Size(width=200, height=200), image=ImageRef.from_pil(image, dpi=72))
        document.add_text(label=DocItemLabel.FORMULA, text=r'\frac{a}{b}=c & & (1)')
        document.add_picture(image=ImageRef.from_pil(image, dpi=72), annotations=[PictureDescriptionData(text='A blue chart.', provenance='test model')])
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)
            metadata = engine.export_result(document, output, ['review models'])
            self.assertEqual(metadata['stats'], {'formulas': 1, 'pictures': 1, 'descriptions': 1, 'picture_ocr': 0, 'pages': 1})
            markdown = (output / 'document.md').read_text()
            self.assertIn(r'\frac{a}{b}=c', markdown)
            self.assertIn(r'\begin{aligned}', markdown)
            self.assertIn('图像内容（OCR 与可选模型说明，请核对原图）', markdown)
            self.assertIn('assets/page-0003.png', markdown)
            self.assertNotIn(folder, markdown)
            with zipfile.ZipFile(output / 'result.zip') as archive:
                self.assertIsNone(archive.testzip())
                self.assertEqual(json.loads(archive.read('result.json'))['schema'], 1)
                for name in metadata['assets']:
                    self.assertIn(name, archive.namelist())
                    self.assertFalse(name.startswith('/'))

if __name__ == '__main__':
    unittest.main()
