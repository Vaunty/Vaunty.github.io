"""Recolor assets/chowder-pattern.webp into Chowder's deep plum, keeping the motif.

The damask is two-tone. Each pixel's luminance, normalised between the 5th and
95th percentiles, picks a point between the motif and ground colours below, so
the shapes stay exactly where they were and running this again changes nothing.

The same texture is the page's Chowder wallpaper (src/playlist-themes.js) and
the frog's screen-locked sweater pattern (src/frog-outfits.js), so it has to
stay dark: plums taken from the Chowder logo plate (#602070 / #481850).
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PATH = ROOT / 'assets' / 'chowder-pattern.webp'
MOTIF = (0x2e, 0x0d, 0x38)   # deep plum shapes
GROUND = (0x4b, 0x1a, 0x5a)  # sweater plum


def main():
    im = Image.open(PATH).convert('RGB')
    px = list(im.getdata()) if not hasattr(im, 'get_flattened_data') else list(im.get_flattened_data())
    lum = [0.2126 * r + 0.7152 * g + 0.0722 * b for r, g, b in px]
    ranked = sorted(lum)
    lo, hi = ranked[len(ranked) // 20], ranked[len(ranked) * 19 // 20]
    span = max(hi - lo, 1e-6)
    out = []
    for value in lum:
        t = min(1.0, max(0.0, (value - lo) / span))
        out.append(tuple(round(m + (g - m) * t) for m, g in zip(MOTIF, GROUND)))
    recolored = Image.new('RGB', im.size)
    recolored.putdata(out)
    recolored.save(PATH, 'WEBP', quality=92, method=6)
    print(f'CHOWDER_PATTERN_RECOLORED {PATH} {im.size} lum {lo:.1f}..{hi:.1f}')


if __name__ == '__main__':
    main()
