"""Нормализует имена файлов внутри APK: Windows-разделители → '/'.

aapt2 на Windows умеет записать ассеты как `assets/public\\index.html`,
Android AssetManager такие имена не находит. Скрипт перепаковывает ZIP,
сохраняя способ сжатия (resources.arsc должен остаться STORED).
"""
import os
import sys
import zipfile


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: normalize-apk-assets.py <input.apk> <output.apk>")
        return 2

    source, target = sys.argv[1], sys.argv[2]
    tmp = target + ".tmp"

    with zipfile.ZipFile(source, "r") as src, zipfile.ZipFile(tmp, "w") as dst:
        for info in src.infolist():
            name = info.filename.replace("\\", "/")
            data = src.read(info.filename)
            item = zipfile.ZipInfo(name, date_time=info.date_time)
            item.compress_type = info.compress_type
            item.external_attr = info.external_attr
            item.create_system = info.create_system
            dst.writestr(item, data)

    os.replace(tmp, target)
    print(f"normalized: {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
