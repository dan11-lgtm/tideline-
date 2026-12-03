# Minimal zipalign: STORED entries start on 4-byte boundaries (resources.arsc must be uncompressed + aligned on API 30+).
import sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
with zipfile.ZipFile(dst, 'w') as zout:
    for info in zin.infolist():
        data = zin.read(info.filename)
        ni = zipfile.ZipInfo(info.filename, date_time=(2026, 12, 3, 0, 0, 0))
        ni.external_attr = info.external_attr
        store = info.filename == 'resources.arsc' or info.compress_type == zipfile.ZIP_STORED or info.filename.endswith('.png')
        ni.compress_type = zipfile.ZIP_STORED if store else zipfile.ZIP_DEFLATED
        if store:
            off = zout.fp.tell() + 30 + len(ni.filename.encode())
            pad = (4 - off % 4) % 4
            ni.extra = b'\x00' * pad
        zout.writestr(ni, data)
# verify
for i in zipfile.ZipFile(dst).infolist():
    if i.compress_type == zipfile.ZIP_STORED:
        off = i.header_offset + 30 + len(i.filename.encode()) + len(i.extra)
        assert off % 4 == 0, i.filename
print('aligned', dst)
