"""QA contact sheet: the shipped WebP on light/dark/mid backgrounds at full
size and at ~70 px, plus the Blender preview angles. Writes previews/qa_sheet.png."""
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
src = Image.open(REPO / "assets" / "gallery-camera.webp").convert("RGBA")
bgs = [(245, 241, 232), (34, 36, 44), (120, 170, 210)]

cells = []
for bg in bgs:
    full = Image.new("RGBA", src.size, bg + (255,))
    full.alpha_composite(src)
    cells.append(full)
small_row = Image.new("RGBA", (src.width * 3, 120), (255, 255, 255, 255))
for i, bg in enumerate(bgs):
    w = 70
    h = round(src.height * w / src.width)
    s = src.resize((w, h), Image.LANCZOS)
    tile = Image.new("RGBA", (src.width, 120), bg + (255,))
    tile.alpha_composite(s, ((src.width - w) // 2, (120 - h) // 2))
    # 2x nearest blow-up of the 70 px copy so it can be judged at a glance
    big = s.resize((w * 2, h * 2), Image.NEAREST)
    tile.alpha_composite(big, (src.width - w * 2 - 6, (120 - h * 2) // 2))
    small_row.paste(tile, (i * src.width, 0))

prev = [Image.open(p).convert("RGBA") for p in sorted((HERE / "previews").glob("*.png")) if p.name != "qa_sheet.png"]
pw = src.width
prow = Image.new("RGBA", (src.width * 3, 0))
if prev:
    th = [p.resize((pw * 3 // len(prev), round(p.height * (pw * 3 // len(prev)) / p.width))) for p in prev]
    prow = Image.new("RGBA", (src.width * 3, max(t.height for t in th)), (200, 200, 200, 255))
    x = 0
    for t in th:
        bg = Image.new("RGBA", t.size, (200, 200, 200, 255))
        bg.alpha_composite(t)
        prow.paste(bg, (x, 0))
        x += t.width

sheet = Image.new("RGBA", (src.width * 3, src.height + 120 + prow.height), (255, 255, 255, 255))
for i, c in enumerate(cells):
    sheet.paste(c, (i * src.width, 0))
sheet.paste(small_row, (0, src.height))
sheet.paste(prow, (0, src.height + 120))
ImageDraw.Draw(sheet)
out = HERE / "previews" / "qa_sheet.png"
sheet.convert("RGB").save(out)
print(out, src.size, "alpha bbox", src.getchannel("A").getbbox())
