# Gallery asset sources

| Asset | Source | Notes |
| --- | --- | --- |
| `breakbricks-scoring-playtest.webp` | [TECH3650-GAME-DEV, commit `833b341`](https://github.com/vcangelos/TECH3650-GAME-DEV/blob/833b3413b9d4b6c19656006b431103579ff7e3a0/Team%201/project2/evidence/05_scoring_playtest.png) | Authentic BreakBricks scoring playtest captured from the current one-ball arena build. The committed file is named `.png` but contains JFIF/JPEG bytes. `originals/breakbricks-scoring-playtest.jpg` preserves those exact 1483 × 780 bytes; the 960 px gallery preview and 320 px thumbnail are lossless WebP encodes made from that source. |
| `debate-coach-poster-session.webp` | [WiCyS Kean Conferences 2025–2026, photo 12](https://wicyskean.me/images/uploads/conferences-2025-2026/photos/12.jpg) | `originals/debate-coach-poster-session.jpg` preserves the official 1500 × 2000 JPEG byte-for-byte (SHA-256 `2cc20190eefe8518689623d5bb7a70bf721a96be95af358bcb8ff494273ba8a8`). The gallery derivatives are lossless WebP encodes from that JPEG. |
| `cabinet-evolution.webp` | Local Blender review renders | The 1560 × 870 master is reconstructed losslessly from the three registered PNG renders in `scripts/vending-machine/**/previews/cabinet-three-quarter.png`; it preserves the approved three-panel framing without the former lossy WebP generation. |
| `os-page-replacement.webp`, `game-preservation-outline.webp` | Their linked PDF originals | The preview and thumbnail use page 1 rendered from the PDF at the registered preview dimensions before lossless WebP export. |

## Derivative policy

The optional QA exporter is recorded at `test-results/interaction-qa-dec3/phone/rebuild-gallery-images.mjs`; it is not part of the normal build. Every served `.webp` preview and thumbnail is VP8L, exported directly from the native JPEG, lossless master crop, source PDF page, or Blender PNG render. Native full-size JPEGs stay byte-identical. Thumbnail exports fit within the strip's 180 × 132 physical-pixel target (3× its 60 × 44 CSS content box), except existing larger thumbnails are preserved.

WELL, UPE and Google already have full-size lossless crops at the same dimensions as their modal previews, so the gallery uses each served preview as its one full-size action. Byte-identical copies remain under `originals/` only to keep their previously published URLs resolving. The old Debate Coach `.webp` URL likewise remains as a lossless compatibility export while the gallery selects the native official JPEG. The Gen Z chart uses its preview as the master. Cursed Gear and Towerbound are the only entries whose best available full-size local artwork is already a lossy WebP; their derivatives are stored losslessly so the pipeline does not add another lossy encode.
