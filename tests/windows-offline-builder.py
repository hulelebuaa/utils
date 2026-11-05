"""Exercise local installer reuse without requiring Windows or any downloads."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import stat
import struct
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('offline_builder', ROOT / 'scripts/build-windows-offline.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)

class ReuseTests(unittest.TestCase):
    def fixture(self, directory, external=True, filename='engine/model.txt', wrong_lock=False):
        lock = (ROOT / 'engine/windows-offline.lock.json').read_bytes()
        files = {'COMPONENTS.lock.json': b'{}' if wrong_lock else lock, filename: b'local runtime and model'}
        manifest = dict(schema=1,target='windows-amd64',files=[dict(path=n,size=len(data),sha256=hashlib.sha256(data).hexdigest()) for n,data in files.items()])
        stream = io.BytesIO()
        with zipfile.ZipFile(stream,'w') as z:
            for name,data in {**files,'manifest.json':json.dumps(manifest).encode()}.items():
                info=zipfile.ZipInfo(name); info.external_attr=(stat.S_IFREG | 0o644)<<16
                z.writestr(info,data)
        payload=stream.getvalue(); stub=b'MZ test stub'
        footer=struct.pack('<8sQQ32s',b'DBOFF002' if external else b'DBOFF001',0 if external else len(stub),len(payload),hashlib.sha256(payload).digest())
        exe=directory/'setup.exe';exe.write_bytes(stub+(b'' if external else payload)+footer)
        if external:exe.with_suffix('.data').write_bytes(payload)
        return exe

    def test_embedded_and_external_reuse(self):
        for external in (True,False):
            with self.subTest(external=external), tempfile.TemporaryDirectory() as d:
                d=Path(d);exe=self.fixture(d,external);builder.extract_base(exe,d/'output')
                self.assertEqual((d/'output/engine/model.txt').read_bytes(),b'local runtime and model')

    def test_missing_truncated_or_corrupted_data(self):
        for kind in ('missing','truncated','corrupted'):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as d:
                d=Path(d);exe=self.fixture(d);data=exe.with_suffix('.data');content=data.read_bytes()
                if kind=='missing':data.unlink()
                elif kind=='truncated':data.write_bytes(content[:-1])
                else:data.write_bytes(bytes([content[0]^1])+content[1:])
                with self.assertRaises(RuntimeError):builder.extract_base(exe,d/'output')
                self.assertFalse((d/'output').exists())

    def test_lock_and_path_validation(self):
        for filename,wrong_lock in [('../escape.txt',False),('engine/model.txt',True)]:
            with self.subTest(filename=filename,wrong_lock=wrong_lock), tempfile.TemporaryDirectory() as d:
                d=Path(d);exe=self.fixture(d,filename=filename,wrong_lock=wrong_lock)
                with self.assertRaises(RuntimeError):builder.extract_base(exe,d/'output')
                self.assertFalse((d/'escape.txt').exists())

if __name__=='__main__':unittest.main()
