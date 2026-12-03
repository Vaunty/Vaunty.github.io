"""Check finished exports and show all 72 at roughly list-card display size."""
import hashlib
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[2]
assets = root / 'assets' / 'section-portraits'
qa = root / 'test-results' / 'tab-portraits' / 'artist'
tabs = ['timeline', 'projects', 'research', 'security', 'experience', 'activity', 'research_resume', 'industry']
worlds = ['base', 'castle-baile', 'chowder-swirl', 'flat-sunshine', 'last-call', 'ooo-dusk',
          'slap-vinyl', 'transmutation', 'tv-left-on']
sheet = Image.new('RGB', (8 * 160, 9 * 194), '#17201f')
draw = ImageDraw.Draw(sheet)
fingerprints = set()
result = []
for row, world in enumerate(worlds):
    for col, tab in enumerate(tabs):
        for suffix, size in [('', 256), ('@3x', 960)]:
            file = assets / world / (tab + suffix + '.webp')
            data = file.read_bytes()
            with Image.open(BytesIO(data)) as im:
                assert im.size == (size, size) and im.mode == 'RGBA', file
                alpha = im.getchannel('A')
                assert alpha.getextrema() == (0, 255), file
                x0, y0, x1, y1 = alpha.point(lambda a: 255 if a > 32 else 0).getbbox()
                margin = min(x0, y0, size - x1, size - y1)
                assert margin >= int(size * .020), (file, margin)
                assert max(x1 - x0, y1 - y0) >= size * .92, file
                digest = hashlib.sha256(data).digest()
                assert digest not in fingerprints, f'Duplicate portrait: {file}'
                fingerprints.add(digest)
                result.append((size, len(data), margin))
                if suffix:
                    continue
                # A loose hand, floating cuff or detached piece of headwear
                # shows up as a second island at the actual display resolution.
                mask = alpha.point(lambda a: 255 if a > 64 else 0)
                islands = []
                remaining = mask.histogram()[255]
                while remaining:
                    _, top, _, _ = mask.getbbox()
                    start = mask.crop((0, top, size, top + 1)).getbbox()[0]
                    ImageDraw.floodfill(mask, (start, top), 0)
                    after = mask.histogram()[255]
                    islands.append(remaining - after)
                    remaining = after
                if len(islands) > 1:
                    assert sorted(islands, reverse=True)[1] < 9, (file, islands)
                thumb = im.resize((156, 156), Image.Resampling.LANCZOS)
                x, y = col * 160, row * 194
                sheet.paste(thumb, (x + 2, y), thumb)
                draw.text((x + 4, y + 156), tab, fill='#ffffff')
                draw.text((x + 4, y + 172), world, fill='#abd4ac')
qa.mkdir(parents=True, exist_ok=True)
sheet.save(qa / 'wardrobe.png')
for size in [256, 960]:
    records = [(b, m) for s, b, m in result if s == size]
    print(f'{len(records)} unique transparent {size}px renders, {sum(b for b, _ in records):,} B; '
          f'smallest clear border {min(m for _, m in records)} px.')
