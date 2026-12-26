#!/usr/bin/env python3
"""Pack a folder of photos into the archive that the home page shows.

    python3 scripts/build-life-pack.py <photos> --portrait <image> --name "…" --birth 1944 [--death 2025]
                                       [--dedication "…"] [--closing "…"] [--words words.csv]
                                       [--ages 81] [--per-year 96] [--credits <page.html>] [--fill]

Needs Pillow. Each photo is filed under the age at which it was taken (EXIF
date), in the order they were taken. --words is a table of two columns, a year
or a photo's file name and a line about it. With --fill, the same photos are
spread over every age, which is only meant for demonstrations.

Writes public/local/life/, which Git ignores and production builds leave out:
private photos never reach the repository or the public site.
"""
import argparse, csv, json, random, re, shutil
from pathlib import Path
from PIL import Image, ImageOps

THUMB, PAGE = 64, 32            # px per thumbnail, thumbnails per page side
COLS, ROWS = 8, 6               # photos per sheet
IMAGE = {".jpg", ".jpeg", ".png", ".webp"}


def day_taken(image):
    """"1984-09-05" when the camera recorded it; a scan's or an edit's own date is not one to show."""
    found = re.match(r"([12]\d{3}):(0[1-9]|1[0-2]):(0[1-9]|[12]\d|3[01])", str(image.getexif().get_ifd(0x8769).get(36867) or ""))
    return "-".join(found.groups()) if found else None


def read_words(path, birth):
    """A CSV of two columns: a year or a photo's file name, and what to say about it."""
    notes, captions = {}, {}
    with open(path, encoding="utf-8-sig", newline="") as file:
        for row in csv.reader(file):
            if len(row) < 2 or not row[1].strip():
                continue
            about, text = row[0].strip(), row[1].strip()
            if re.fullmatch(r"\d{4}", about):
                notes[int(about) - birth] = text
            else:
                captions[about.lower()] = text
    return notes, captions


def date_taken(image):
    """(year, month, rest of the date), or None."""
    exif = image.getexif()
    for value in (exif.get_ifd(0x8769).get(36867), exif.get(306)):
        found = re.match(r"(\d{4}):(\d\d)(.*)", str(value or ""))
        if found:
            return int(found.group(1)), int(found.group(2)), found.group(3)
    return None


def spread(photos, ages, most):
    """Demonstration: share photos among every age, unevenly as in life, and split each age in two."""
    rng = random.Random(4)
    per_sheet = COLS * ROWS
    sheets = max(1, photos // per_sheet)
    years, halves = [], []
    for age in range(ages):
        count = min(most, photos, rng.choice((9, 14, 20, 26, 36, 48, 48, 60, 74, 96)))
        start = age * 8 % sheets * per_sheet
        years.append([(start + k) % photos for k in range(count)])
        halves.append(round(count * rng.uniform(0.25, 0.75)))
    return years, halves


def main():
    p = argparse.ArgumentParser()
    p.add_argument("photos", type=Path)
    p.add_argument("--portrait", type=Path)
    p.add_argument("--birth", type=int)
    p.add_argument("--death", type=int, help="year of death; the block then ends there")
    p.add_argument("--name")
    p.add_argument("--dedication", help="a line under the name")
    p.add_argument("--closing", help="the line at the end of the block")
    p.add_argument("--words", type=Path, help="CSV: a year or a photo's file name, and a line about it")
    p.add_argument("--ages", type=int, help="how many years to show, when --death is not given (81)")
    p.add_argument("--per-year", type=int, default=96)
    p.add_argument("--fill", action="store_true")
    p.add_argument("--cell", type=int, default=400, help="px per photo in the detail sheets")
    p.add_argument("--credits", type=Path, help="page naming the authors and licences of the photos")
    p.add_argument("--out", type=Path, default=Path(__file__).resolve().parent.parent / "public/local/life")
    a = p.parse_args()
    if not a.fill and a.birth is None:
        p.error("give --birth, or --fill for a demonstration")
    if not a.fill and not (a.name and a.portrait):
        p.error("give --name and --portrait, or the page would show the demonstration's")
    if a.death is not None and (a.birth is None or a.death < a.birth):
        p.error("--death needs an earlier --birth")
    a.ages = a.ages or (a.death - a.birth + 1 if a.death is not None else 81)
    notes, captions = read_words(a.words, a.birth) if a.words and a.birth is not None else ({}, {})

    filed = []
    for path in sorted(f for f in a.photos.iterdir() if f.suffix.lower() in IMAGE):
        try:
            with Image.open(path) as image:
                taken = date_taken(image)
                age = None if a.fill else (taken[0] - a.birth if taken else None)
                if not a.fill and (age is None or not 0 <= age < a.ages):
                    print(f"skipped {path.name}: no usable date")
                    continue
                day = day_taken(image)
                square = ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"), (a.cell, a.cell), Image.LANCZOS)
        except OSError as error:
            print(f"skipped {path.name}: {error}")
            continue
        filed.append((age, square, taken or (0, 0, ""), day, captions.pop(path.name.lower(), None)))

    if a.fill:
        years, halves = spread(len(filed), a.ages, a.per_year)
    else:
        filed.sort(key=lambda f: (f[0], f[2]))
        years = [[i for i, f in enumerate(filed) if f[0] == age] for age in range(a.ages)]
        random.seed(1)
        years = [sorted(random.sample(ids, a.per_year)) if len(ids) > a.per_year else ids for ids in years]
        halves = [sum(filed[i][2][1] <= 6 for i in ids) for ids in years]

    if a.out.exists():
        shutil.rmtree(a.out)
    a.out.mkdir(parents=True)
    files = {"thumbs": [], "sheets": []}
    for name, per_side, size, quality in (("thumbs", (PAGE, PAGE), THUMB, 86), ("sheets", (COLS, ROWS), a.cell, 80)):
        per = per_side[0] * per_side[1]
        for start in range(0, len(filed), per):
            page = Image.new("RGB", (per_side[0] * size, per_side[1] * size))
            for k, (_, square, *_) in enumerate(filed[start : start + per]):
                page.paste(square.resize((size, size), Image.LANCZOS), (k % per_side[0] * size, k // per_side[0] * size))
            file = f"{name}-{start // per:02d}.webp"
            page.save(a.out / file, quality=quality)
            files[name].append(file)
    average = [square.resize((1, 1), Image.BOX).getpixel((0, 0)) for _, square, *_ in filed]
    if a.portrait:
        with Image.open(a.portrait) as image:
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1000, 1000))
            image.save(a.out / "portrait.webp", quality=88)
    pack = {"name": a.name or "示例人物", "sample": a.fill, "birth": a.birth, "cell": a.cell, "years": years, "halves": halves, "average": average, **files}
    words = {
        "death": a.death,
        "dedication": a.dedication,
        "closing": a.closing,
        "notes": notes,
        "dates": [f[3] for f in filed] if not a.fill and any(f[3] for f in filed) else None,
        "captions": {i: f[4] for i, f in enumerate(filed) if f[4]},
    }
    pack.update({key: value for key, value in words.items() if value})
    for name in captions:
        print(f"no photo called {name} for the line in {a.words.name}")
    if a.portrait:
        pack["portrait"] = "portrait.webp"
    if a.credits:
        shutil.copy(a.credits, a.out / "credits.html")
        pack["credits"] = "credits.html"
    (a.out / "pack.json").write_text(json.dumps(pack, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(filed)} photos, {a.ages} ages → {a.out}")


if __name__ == "__main__":
    main()
