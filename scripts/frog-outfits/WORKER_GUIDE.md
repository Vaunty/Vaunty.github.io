# Frog outfit worker guide

The portfolio's 3D mascot is a green frog with red cat-eye visor glasses, holding a
Yoo-hoo carton. Each of 8 Spotify playlists ("worlds") dresses it as a character.
Matthew (the site owner) wants every outfit to read as that character at a glance:
studio-quality stylized 3D (toy-like, Nintendo/Pixar polish), built from many real
reference images, with no floating, clipping or janky pieces.

## How outfits are made

* `scripts/build-frog-outfits.py` (the "lib") builds every accessory mesh in Blender 5.2
  and exports `assets/frog-outfits.glb`. Only the lead agent edits it.
* A world can be built by a **part module** instead: `scripts/frog-outfits/parts/<name>.py`
  defining `build(lib, ref)` that returns the group object named `Outfit_<effect>`.
  Part slots: `doom.py` -> `slap-vinyl`, `finn.py` -> `ooo-dusk`, `chowder.py` ->
  `chowder-swirl`, `gintoki.py` -> `last-call`, `edward.py` -> `transmutation`,
  `mulelove.py` -> `flat-sunshine`, `numbuh5.py` -> `tv-left-on`, `mario.py` ->
  `castle-baile`. If the file exists it replaces the built-in builder in the lib.
  To start a slot that has no file yet, port that world's built-in builder from the
  lib into your part (call lib helpers as `lib.<name>`), confirm the preview matches
  the old one, then improve it.
* Clothing on the frog's own shirt / sleeves / shorts / forearms+hands is a GLSL
  shader in `src/frog-outfits.js` (style per world). Workers do not edit it; describe
  the garment precisely in your report (colours, where each panel/stripe/print goes in
  the coordinates below) and optionally include a GLSL branch.

## Preview loop (Blender CLI, safe to run in parallel)

```
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python scripts/frog-outfits/preview_part.py -- --effect <effect> --out <your preview folder>
```

About 50 s. Run at most two Blender previews at once: four or more in parallel can crash
the AMD driver when Blender exits (the PNGs are usually written already). Writes
front / three4 / side / back / top / head PNGs with the frog, and
`report.json`: per-piece clearance (frog units) to the visor, lips and the held
drink, and triangle counts. Look at every render after every change.

## Coordinates (Blender axes, frog's rest pose, 1 unit ~ head radius)

* **+X = the frog's left** (viewer's right), **-Y = the front** (face side, toward the
  viewer), **+Z = up**. The floor is z = -2.549.
* Head: x within +/-1.05, y -0.89..0.83, z -0.14..1.37. Crown top about z 1.32-1.34.
* Cat-eye visor (glasses): x +/-1.17, front at y -0.87, z 0.66..1.29.
  `lib.visor_line(x)` = lowest height a hat may reach above the visor in front;
  `lib.visor_low(x)` = the visor's lower edge. Nothing may touch the visor.
* Lips (wide mouth): x +/-0.76, z 0.24..0.49, front y -0.98.
* Held Yoo-hoo carton: x -0.26..0.33, y -1.16..-0.76, z -0.50..0.09; its straw rises
  from the carton top to the mouth (x 0.07..0.38, up to z 0.41). Keep clear.
* **Two frog bodies.** The head, visor, lips and drink are identical, but the
  torso is not: `tailored` (the full-body review frog Matthew looks at; shirt x +/-0.91,
  z -1.235..0.052; sleeves to x +/-1.09) and `wide` (the original bell jacket, which
  is also the live default bust's shirt: x +/-1.17, z -1.151..0.041; sleeves to
  x +/-1.26). `ref['bodies'][tag]` holds each body's `Base, Sleeves, Shorts, Legs` and
  `base_bvh, sleeves_bvh, shorts_bvh, legs_bvh`; `ref['base_bvh']` etc. default to
  `tailored`. **Anything that touches the torso (backpacks, straps, scarves' tails,
  belts) must be built for both bodies** with `lib.per_body(group, ref, build)`,
  where `build(body, tag)` makes that body's pieces; the runtime keeps only the set
  matching the loaded frog. Head-only pieces are built once.
* Sleeves end near the elbows; forearms+hands are skin. Shorts z -1.715..-0.92.
* Feet: centres x +/-0.49, sole z -2.549, toes toward -y (to y -0.78), heel y 0.26.
* The preview harness renders the `tailored` frog by default (`--body wide` for the
  other); check both if you build torso pieces.

## Mount points and naming

Every mesh you create is a child of your `Outfit_<effect>` group and is named
`<Mount>__<Piece>`: `HeadSquash__` follows the head (hats, hair, masks), `Chest__`
the upper torso (backpacks, scarves that sit on the shoulders), `Pelvis__` the hips,
`FootL__` / `FootR__` the feet. One material per mesh (`lib.mat`, or
`lib.textured_mat` + `lib.pattern_image` for small patterns; textures <= 256 px).

## Useful lib helpers (read the source for signatures)

`mat, textured_mat, pattern_image, set_uvs, make_group, finish, bm_sphere, bm_box,
bm_torus, bm_tube (sweep along a path; `flat=` keeps a ribbon against a surface),
resample, smooth_polyline, head_shell (a region of the real head surface, offset
out), seam_loop (the edge of such a region), crown_from_rim (a dome rising from a
hat line), shell_object (solidify + smooth), cap_pred, ray_frame, face_point,
torso_point, visor_line, visor_low, clearance_report`.
`ref` holds the real frog: `ref['Head']` (verts, faces) and BVH trees
`head_bvh, visor_bvh, lips_bvh, drink_bvh, base_bvh, legs_bvh`.

## Quality bar (each item is checked by independent reviewers)

* Recognizable from 3 m away against several reference images.
* Smooth, deliberate forms: subdivide or use enough segments; no faceting, no
  pinched or self-intersecting geometry, believable cloth thickness, clean seams.
* Sits ON the frog: no gaps, nothing floating, nothing sunk through the head/shirt;
  no contact with the visor, lips or drink (report.json > 0.01) unless deliberate.
* Readable silhouette from front, three-quarter and side; good from the back too.
* <= 12,000 triangles per outfit.

## Rules

* Only create/modify: your `parts/<name>.py`, files in your own folders under the
  scratchpad paths you were given. Do not edit the lib, `src/`, `assets/`, tests or
  `index.html`; do not run npm, git write commands, servers, or the Blender MCP.
* Save the reference images you gather (with source URLs) and cite them.
