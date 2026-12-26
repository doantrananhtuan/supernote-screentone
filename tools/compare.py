# Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
"""Compare release contents with a clean build, excluding signing metadata."""
import hashlib
import io
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
name = 'Screentone-1.8.2.snplg'

def components(path):
    with ZipFile(path) as z:
        if z.testzip() or len(z.namelist()) != len(set(z.namelist())):
            raise ValueError(path)
        files = {n:z.read(n) for n in z.namelist()}
    with ZipFile(io.BytesIO(files.pop('app.npk'))) as apk:
        if apk.testzip() or len(apk.namelist()) != len(set(apk.namelist())):
            raise ValueError('app.npk')
        for n in apk.namelist():
            if not n.startswith('META-INF/'):
                files['app.npk/'+n] = apk.read(n)
    return files

original = components(root/'download'/name)
rebuilt = components(root/'source'/'dist'/name)
different = [n for n in sorted(set(original)|set(rebuilt)) if original.get(n)!=rebuilt.get(n)]
if different:
    raise SystemExit('Different files: '+', '.join(different))
print('Matching release components (excluding signing metadata):', len(original))
for n in sorted(original):
    print(hashlib.sha256(original[n]).hexdigest(), n)
