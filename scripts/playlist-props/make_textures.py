"""Generate high-resolution bespoke textures for the 8 hand-crafted 3D playlist
collectibles and the smooth pre-blurred Moebius ambient sky wash.
"""
import math
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
TEX = Path(__file__).resolve().parent / 'textures'
TEX.mkdir(parents=True, exist_ok=True)
FONTS = Path(os.environ.get('WINDIR', r'C:\Windows')) / 'Fonts'


def font(name, size):
    p = FONTS / name
    return ImageFont.truetype(str(p), size) if p.exists() else ImageFont.load_default()


def make_moebius_sky():
    src = ROOT / 'assets' / 'moebius-ooo.webp'
    if not src.exists():
        return
    img = Image.open(src).convert('RGB')
    small = img.resize((64, 192), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(radius=5))
    small.save(ROOT / 'assets' / 'moebius-ooo-sky.webp', 'WEBP', quality=84, method=6)


def make_doom_sticker():
    """Crisp authentic USPS Priority Mail Label 228 'DOOM' slap sticker."""
    w, h = 512, 340
    img = Image.new('RGB', (w, h), (246, 244, 236))
    d = ImageDraw.Draw(img)
    # Subtle paper grain speckle
    for y in range(0, h, 4):
        shade = 244 + int(3 * math.sin(y * 0.35))
        d.line([(0, y), (w, y)], fill=(shade, shade - 2, shade - 9), width=2)
    # Classic USPS Priority Mail red & navy bands
    d.rectangle([0, 0, w, 78], fill=(208, 32, 44))
    d.rectangle([0, 78, w, 98], fill=(22, 52, 134))
    f_top = font('impact.ttf', 48)
    t = 'PRIORITY MAIL'
    bb = d.textbbox((0, 0), t, font=f_top)
    d.text(((w - (bb[2] - bb[0])) / 2 - bb[0], 14), t, font=f_top, fill=(252, 250, 244))
    # USPS address rule lines
    f_lbl = font('arialbd.ttf', 18)
    d.text((26, 110), 'FROM: ALL CAPS', font=f_lbl, fill=(22, 52, 134))
    d.text((344, 110), 'LABEL 228', font=f_lbl, fill=(140, 42, 48))
    d.line([(24, 138), (w - 24, 138)], fill=(176, 180, 174), width=2)
    d.text((26, 148), 'TO:', font=f_lbl, fill=(22, 52, 134))
    d.line([(24, 272), (w - 24, 272)], fill=(176, 180, 174), width=2)
    # Bold marker throw-up 'DOOM' with subtle drop-shadow handstyle
    f_tag = font('impact.ttf', 102)
    bb2 = d.textbbox((0, 0), 'DOOM', font=f_tag)
    tx = (w - (bb2[2] - bb2[0])) / 2 - bb2[0]
    ty = 152
    d.text((tx + 5, ty + 5), 'DOOM', font=f_tag, fill=(24, 28, 22))
    d.text((tx, ty), 'DOOM', font=f_tag, fill=(58, 92, 44))
    # Tiny bottom USPS barcode
    bx = 34
    for i in range(42):
        bw = 4 if (i * 7 + 3) % 5 < 2 else 2
        if i % 2 == 0 or (i % 5 == 0):
            d.rectangle([bx, 286, bx + bw, 322], fill=(24, 26, 28))
        bx += bw + 4
        if bx > w - 40:
            break
    d.rectangle([6, 6, w - 6, h - 6], outline=(34, 38, 32), width=4)
    img.save(TEX / 'doom_sticker.png')


def make_enchiridion_cover():
    """Authentic Adventure Time 'The Enchiridion' illustrated leather cover."""
    w, h = 512, 640
    img = Image.new('RGB', (w, h), (146, 102, 74))
    d = ImageDraw.Draw(img)
    # Warm distressed leather grain
    for y in range(h):
        wave = int(6 * math.sin(y * 0.08) + 3 * math.cos(y * 0.27))
        d.line([(0, y), (w, y)], fill=(146 + wave, 102 + int(wave * 0.8), 74 + int(wave * 0.6)))
    # Outer dark border line + inner tan recessed parchment panel
    d.rounded_rectangle([18, 18, w - 18, h - 18], radius=16, outline=(52, 34, 22), width=6)
    d.rounded_rectangle([62, 66, w - 62, h - 68], radius=22, fill=(184, 146, 108), outline=(56, 38, 24), width=5)

    # 'ENCHIRIDION' arched serif header (comfortable margins inside parchment panel)
    f_title = font('georgiab.ttf', 40)
    title = 'ENCHIRIDION'
    bb = d.textbbox((0, 0), title, font=f_title)
    tw = bb[2] - bb[0]
    d.text(((w - tw) / 2 - bb[0], 92), title, font=f_title, fill=(32, 24, 20))

    # Stone princess-gem ring in center
    cx, cy = w // 2, 355
    d.ellipse([cx - 148, cy - 148, cx + 148, cy + 148], fill=(166, 128, 96), outline=(54, 38, 26), width=5)
    d.ellipse([cx - 100, cy - 100, cx + 100, cy + 100], fill=(188, 152, 114), outline=(54, 38, 26), width=5)
    # Stone ring segment lines & colorful princess jewels
    gem_colors = [(52, 158, 220), (46, 178, 108), (58, 72, 158), (64, 178, 124), (218, 52, 108), (94, 84, 168)]
    for i in range(6):
        ang = math.radians(i * 60 - 65)
        a_sep = math.radians(i * 60 - 95)
        d.line([(cx + math.cos(a_sep) * 100, cy + math.sin(a_sep) * 100),
                (cx + math.cos(a_sep) * 148, cy + math.sin(a_sep) * 148)], fill=(54, 38, 26), width=4)
        gx, gy = cx + math.cos(ang) * 124, cy + math.sin(ang) * 124
        d.ellipse([gx - 14, gy - 14, gx + 14, gy + 14], fill=gem_colors[i], outline=(42, 30, 22), width=3)
        d.ellipse([gx - 6, gy - 8, gx, gy - 2], fill=(245, 245, 250))

    # Skull on right, grape cluster on left, dove behind, central lavender sword
    # Skull
    d.ellipse([cx + 12, cy - 22, cx + 76, cy + 36], fill=(224, 212, 184), outline=(42, 32, 24), width=4)
    d.rectangle([cx + 26, cy + 20, cx + 64, cy + 52], fill=(224, 212, 184), outline=(42, 32, 24), width=4)
    d.ellipse([cx + 26, cy - 4, cx + 40, cy + 12], fill=(38, 28, 22))
    d.ellipse([cx + 50, cy - 4, cx + 64, cy + 12], fill=(38, 28, 22))
    # Grapes
    for gx, gy in ((-52, 12), (-36, 16), (-62, 28), (-44, 34), (-30, 34), (-52, 48), (-38, 50)):
        d.ellipse([cx + gx - 12, cy + gy - 12, cx + gx + 12, cy + gy + 12], fill=(122, 74, 102), outline=(42, 28, 34), width=3)
    # Central purple ceremonial sword
    d.polygon([(cx, cy - 118), (cx + 18, cy - 82), (cx + 18, cy + 72), (cx - 18, cy + 72), (cx - 18, cy - 82)],
              fill=(152, 134, 168), outline=(42, 30, 44), width=4)
    d.line([(cx, cy - 112), (cx, cy + 70)], fill=(96, 82, 112), width=3)
    d.rounded_rectangle([cx - 46, cy + 66, cx + 46, cy + 88], radius=8, fill=(138, 120, 154), outline=(42, 30, 44), width=4)
    d.rectangle([cx - 12, cy + 88, cx + 12, cy + 130], fill=(138, 120, 154), outline=(42, 30, 44), width=4)
    d.ellipse([cx - 22, cy + 124, cx + 22, cy + 158], fill=(152, 134, 168), outline=(42, 30, 44), width=4)

    # Bottom corner mini heraldic shields
    for sx in (cx - 114, cx + 114):
        d.polygon([(sx - 28, cy + 122), (sx + 28, cy + 122), (sx + 24, cy + 174), (sx, cy + 194), (sx - 24, cy + 174)],
                  fill=(140, 110, 126), outline=(44, 30, 32), width=4)
        d.line([(sx, cy + 122), (sx, cy + 192)], fill=(44, 30, 32), width=3)
        d.line([(sx - 26, cy + 154), (sx + 26, cy + 154)], fill=(44, 30, 32), width=3)

    img.save(TEX / 'enchiridion_cover.png')


def make_bokuto_kanji():
    """Rich dark walnut hardwood grain matching Gintoki's actual Lake Toya bokuto,
    with bold vertical burnt-in '洞爺湖' calligraphy along the bare wooden handle!
    """
    w, h = 512, 128
    img = Image.new('RGB', (w, h), (132, 96, 64))
    d = ImageDraw.Draw(img)
    for y in range(h):
        wave = math.sin(y * 0.24) * 7 + math.sin(y * 0.08) * 9 + math.cos(y * 0.55) * 3
        r = max(0, min(255, int(134 + wave)))
        g = max(0, min(255, int(98 + wave * 0.80)))
        b = max(0, min(255, int(65 + wave * 0.58)))
        d.line([(0, y), (w, y)], fill=(r, g, b))
    for i in range(22):
        yy = int((i * 6.1) % h)
        d.line([(0, yy), (w, yy + (i % 3 - 1) * 3)], fill=(96, 68, 42), width=1)
    # Crisp high-contrast dark burnt-in '洞 爺 湖' directly on the bare walnut wooden handle
    f = font('YuGothB.ttc', 72)
    if f == ImageFont.load_default():
        f = font('msgothic.ttc', 72)
    text = '洞 爺 湖'
    bbox = d.textbbox((0, 0), text, font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (w - tw) // 2 - bbox[0]
    ty = (h - th) // 2 - bbox[1]
    # Subtle warm carved rim + crisp burnt ink fill (bold double-pass)
    d.text((tx + 2, ty + 2), text, font=f, fill=(166, 128, 90))
    for dx, dy in ((0, 0), (1, 0), (0, 1)):
        d.text((tx + dx, ty + dy), text, font=f, fill=(22, 14, 9))
    img.save(TEX / 'bokuto_kanji.png')


def make_fma_transmutation():
    """Obsidian stone disc inlaid with an authentic crimson & silver FMA Human Transmutation Circle."""
    s = 512
    cx = cy = s // 2
    img = Image.new('RGB', (s, s), (22, 22, 26))
    d = ImageDraw.Draw(img)
    # Subtle radial stone texture
    for r in range(254, 4, -2):
        v = 22 + int(4 * math.sin(r * 0.16))
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(v, v, v + 4), width=2)
    # Concentric crimson transmutation rings
    crimson = (218, 46, 54)
    crimson_soft = (156, 32, 38)
    silver = (206, 210, 218)
    d.ellipse([18, 18, s - 18, s - 18], outline=crimson, width=5)
    d.ellipse([34, 34, s - 34, s - 34], outline=crimson, width=3)
    d.ellipse([66, 66, s - 66, s - 66], outline=silver, width=3)
    d.ellipse([78, 78, s - 78, s - 78], outline=crimson_soft, width=2)
    d.ellipse([168, 168, s - 168, s - 168], outline=crimson, width=3)
    # Alchemical rune ticks between outer two rings
    for i in range(36):
        a = math.radians(i * 10)
        r0, r1 = 224, 236
        d.line([(cx + math.cos(a) * r0, cy + math.sin(a) * r0),
                (cx + math.cos(a) * r1, cy + math.sin(a) * r1)], fill=crimson if i % 3 == 0 else silver, width=3 if i % 3 == 0 else 2)
    # Inscribed hexagram (two opposing equilateral triangles)
    for rot in (-90, 90):
        pts = [(cx + math.cos(math.radians(rot + k * 120)) * 184,
                cy + math.sin(math.radians(rot + k * 120)) * 184) for k in range(3)]
        d.polygon(pts, outline=crimson, width=4)
    # Secondary inner diamond / square array
    sq = [(cx + math.cos(math.radians(45 + k * 90)) * 128,
           cy + math.sin(math.radians(45 + k * 90)) * 128) for k in range(4)]
    d.polygon(sq, outline=silver, width=2)
    # 6 cardinal alchemy node circles around the hexagram vertices
    for k in range(6):
        a = math.radians(k * 60 - 90)
        nx, ny = cx + math.cos(a) * 184, cy + math.sin(a) * 184
        d.ellipse([nx - 14, ny - 14, nx + 14, ny + 14], fill=(24, 20, 24), outline=crimson, width=3)
        d.ellipse([nx - 5, ny - 5, nx + 5, ny + 5], fill=crimson)
    # Central glowing blood-seal core dot
    d.ellipse([cx - 32, cy - 32, cx + 32, cy + 32], outline=crimson, width=3)
    d.ellipse([cx - 10, cy - 10, cx + 10, cy + 10], fill=crimson)
    img.save(TEX / 'fma_transmutation.png')


def make_fma_flamel():
    """Iconic crimson Flamel emblem (crowned winged cross + coiled serpent) on dark stone plaque."""
    w, h = 256, 256
    img = Image.new('RGB', (w, h), (22, 22, 26))
    d = ImageDraw.Draw(img)
    c = (214, 38, 46)
    cx = w // 2
    # Crown at top
    d.polygon([(cx - 34, 48), (cx - 36, 18), (cx - 16, 34), (cx, 16), (cx + 16, 34), (cx + 36, 18), (cx + 34, 48)], fill=c)
    # Twin stylized wings flanking top of cross
    d.polygon([(cx - 18, 62), (cx - 98, 42), (cx - 82, 58), (cx - 64, 66), (cx - 36, 72)], fill=c)
    d.polygon([(cx + 18, 62), (cx + 98, 42), (cx + 82, 58), (cx + 64, 66), (cx + 36, 72)], fill=c)
    # Pointed alchemical cross
    d.rectangle([cx - 6, 62, cx + 6, 232], fill=c)
    d.rectangle([cx - 72, 114, cx + 72, 126], fill=c)
    d.polygon([(cx, 48), (cx + 12, 66), (cx - 12, 66)], fill=c)
    d.polygon([(cx, 244), (cx + 12, 226), (cx - 12, 226)], fill=c)
    d.polygon([(cx - 86, 120), (cx - 68, 108), (cx - 68, 132)], fill=c)
    d.polygon([(cx + 86, 120), (cx + 68, 108), (cx + 68, 132)], fill=c)
    # Smooth circle-brushed coiled serpent S-curve around the cross (zero segment gaps)
    pts = []
    for i in range(96):
        t = i / 95.0
        y = 84 + t * 144
        x = cx + math.sin(t * math.pi * 2.35) * (36 * (1 - 0.35 * t))
        r = 7.5 * (1 - 0.32 * t)
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
        pts.append((x, y))
    # Serpent head on upper curve
    hx, hy = pts[8]
    d.ellipse([hx - 14, hy - 10, hx + 14, hy + 12], fill=c)
    img.save(TEX / 'fma_flamel.png')


if __name__ == '__main__':
    make_moebius_sky()
    make_doom_sticker()
    make_enchiridion_cover()
    make_bokuto_kanji()
    make_fma_transmutation()
    make_fma_flamel()
    print('PROP_TEXTURES_V2_READY', sorted(p.name for p in TEX.iterdir()))
