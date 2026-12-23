#!/usr/bin/env python3
"""Pack a folder of photos into the archive that life.html shows.

    python3 scripts/build-life-pack.py <photos> --portrait <image> [--birth 1944] [--name "…"]
                                       [--ages 81] [--per-year 48] [--fill] [--credits <page.html>]

Needs Pillow. With --birth, each photo is filed under the age at which it was
taken (EXIF date). With --fill, the same photos are spread over every age,
which is only meant for demonstrations.

Writes public/local/life/, which Git ignores and production builds leave out:
private photos never reach the repository or the public site.
"""
import argparse, json, random, re, shutil
from pathlib import Path
from PIL import Image, ImageOps

THUMB, PAGE = 64, 32            # px per thumbnail, thumbnails per page side
COLS, ROWS = 8, 6               # photos per sheet
IMAGE = {".jpg", ".jpeg", ".png", ".webp"}


def year_taken(image):
    exif = image.getexif()
    for value in (exif.get_ifd(0x8769).get(36867), exif.get(306)):
        found = re.match(r"(\d{4}):", str(value or ""))
        if found:
            return int(found.group(1))
    return None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("photos", type=Path)
    p.add_argument("--portrait", type=Path)
    p.add_argument("--birth", type=int)
    p.add_argument("--name", default="示例人物")
    p.add_argument("--ages", type=int, default=81)
    p.add_argument("--per-year", type=int, default=COLS * ROWS)
    p.add_argument("--fill", action="store_true")
    p.add_argument("--cell", type=int, default=400, help="px per photo in the detail sheets")
    p.add_argument("--credits", type=Path, help="page naming the authors and licences of the photos")
    p.add_argument("--out", type=Path, default=Path(__file__).resolve().parent.parent / "public/local/life")
    a = p.parse_args()
    if not a.fill and a.birth is None:
        p.error("give --birth, or --fill for a demonstration")

    filed = []
    for path in sorted(f for f in a.photos.iterdir() if f.suffix.lower() in IMAGE):
        try:
            with Image.open(path) as image:
                taken = year_taken(image)
                age = None if a.fill else (taken - a.birth if taken else None)
                if not a.fill and (age is None or not 0 <= age < a.ages):
                    print(f"skipped {path.name}: no usable date")
                    continue
                square = ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"), (a.cell, a.cell), Image.LANCZOS)
        except OSError as error:
            print(f"skipped {path.name}: {error}")
            continue
        filed.append((age, square))

    if a.fill:
        # Whole sheets only, so that every age shows one full sheet.
        filed = filed[: len(filed) // a.per_year * a.per_year]
        sheets = len(filed) // a.per_year
        if not sheets:
            p.error(f"--fill needs at least {a.per_year} photos")
        years = [[(age * 8 % sheets) * a.per_year + k for k in range(a.per_year)] for age in range(a.ages)]
    else:
        filed.sort(key=lambda f: f[0])
        years = [[i for i, f in enumerate(filed) if f[0] == age] for age in range(a.ages)]
        random.seed(1)
        years = [sorted(random.sample(ids, a.per_year)) if len(ids) > a.per_year else ids for ids in years]

    if a.out.exists():
        shutil.rmtree(a.out)
    a.out.mkdir(parents=True)
    files = {"thumbs": [], "sheets": []}
    for name, per_side, size, quality in (("thumbs", (PAGE, PAGE), THUMB, 86), ("sheets", (COLS, ROWS), a.cell, 80)):
        per = per_side[0] * per_side[1]
        for start in range(0, len(filed), per):
            page = Image.new("RGB", (per_side[0] * size, per_side[1] * size))
            for k, (_, square) in enumerate(filed[start : start + per]):
                page.paste(square.resize((size, size), Image.LANCZOS), (k % per_side[0] * size, k // per_side[0] * size))
            file = f"{name}-{start // per:02d}.webp"
            page.save(a.out / file, quality=quality)
            files[name].append(file)
    average = [square.resize((1, 1), Image.BOX).getpixel((0, 0)) for _, square in filed]
    if a.portrait:
        with Image.open(a.portrait) as image:
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1000, 1000))
            image.save(a.out / "portrait.webp", quality=88)
    pack = {"name": a.name, "sample": a.fill, "birth": a.birth, "cell": a.cell, "years": years, "average": average, **files}
    if a.portrait:
        pack["portrait"] = "portrait.webp"
    if a.credits:
        shutil.copy(a.credits, a.out / "credits.html")
        pack["credits"] = "credits.html"
    (a.out / "pack.json").write_text(json.dumps(pack, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(filed)} photos, {a.ages} ages → {a.out}")


if __name__ == "__main__":
    main()
