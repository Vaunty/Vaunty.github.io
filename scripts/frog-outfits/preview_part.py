"""Build one playlist outfit against the real frog and render review previews.

Blender CLI (works in parallel with other Blender processes):
  "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background ^
      --python scripts/frog-outfits/preview_part.py -- --effect tv-left-on --out <folder>

Options:
  --effect   playlist world (slap-vinyl, ooo-dusk, chowder-swirl, last-call,
             transmutation, flat-sunshine, tv-left-on, castle-baile)
  --out      folder for PNG renders and report.json (created if missing)
  --size     render width,height (default 640,800)
  --body     frog body to render on: tailored (default; the full-body review
             frog Matthew views) or wide (the original bell jacket, = the bust)

The outfit comes from scripts/frog-outfits/parts/<name>.py when that file exists
(see PART_FOR_EFFECT in scripts/build-frog-outfits.py), else the built-in
builder. Writes front / three-quarter / side / back / top renders with the frog,
plus report.json: per-piece clearance to the visor, lips and held drink (frog
units; > 0.01 means no contact), triangle counts, and piece names.
This never exports assets/frog-outfits.glb.
"""
import importlib.util
import json
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


def load_lib():
    path = ROOT / 'scripts' / 'build-frog-outfits.py'
    spec = importlib.util.spec_from_file_location('frog_outfits_lib', path)
    lib = importlib.util.module_from_spec(spec)
    sys.modules['frog_outfits_lib'] = lib
    spec.loader.exec_module(lib)
    return lib


VIEWS = {
    # name: (camera location, look-at target) in Blender axes (Z up, -Y = the frog's face side)
    'front': ((0.0, -9.5, 1.4), (0.0, 0.0, 0.2)),
    'three4': ((5.8, -6.6, 2.2), (0.0, 0.0, 0.2)),
    'side': ((9.0, -0.8, 1.2), (0.0, 0.0, 0.0)),
    'back': ((-5.5, 7.5, 2.4), (0.0, 0.0, 0.0)),
    'top': ((0.0, -3.5, 7.5), (0.0, 0.0, 0.9)),
    'head': ((1.2, -5.2, 1.9), (0.0, -0.2, 0.75)),
}


def main():
    effect = arg('--effect')
    out = Path(arg('--out', str(ROOT / 'scripts' / 'frog-outfits' / 'part-previews' / (effect or 'all'))))
    w, h = (int(v) for v in arg('--size', '640,800').split(','))
    body = arg('--body', 'tailored')
    out.mkdir(parents=True, exist_ok=True)
    lib = load_lib()
    ref, roots = lib.build_all(only={effect} if effect else None)
    report = {'effect': effect, 'body': body, 'clearance': lib.clearance_report(ref), 'pieces': {}}
    for root in roots:
        for ch in root.children:
            # Torso pieces exist once per body (ch['body']); show this body's set.
            if ch.get('body') not in (None, body):
                ch.hide_render = True
                continue
            if ch.type == 'MESH':
                ch.data.calc_loop_triangles()
                report['pieces'][ch.name] = len(ch.data.loop_triangles)
    report['triangles'] = sum(report['pieces'].values())
    # Frog + studio lights + camera.
    scene = bpy.context.scene
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(lib.BODIES[body]))
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.name.startswith(('ChatBubble', 'Icosphere')) or o.type == 'CAMERA':
            o.hide_render = True
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = w, h
    if not scene.world:
        scene.world = bpy.data.worlds.new('PartWorld')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.80, 0.83, 0.87, 1)
    cam = bpy.data.objects.new('PartCam', bpy.data.cameras.new('PartCam'))
    cam.data.lens = 60
    scene.collection.objects.link(cam)
    scene.camera = cam

    def look(obj, loc, target):
        obj.location = Vector(loc)
        obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

    for name, loc, energy in (('PKey', (-4, -6, 5), 900), ('PFill', (5, -5, 2), 420), ('PRim', (0, 6, 5), 650)):
        light = bpy.data.lights.new(name, 'AREA')
        light.energy, light.size = energy, 4
        lo = bpy.data.objects.new(name, light)
        scene.collection.objects.link(lo)
        look(lo, loc, (0, 0, -0.4))
    for name, (loc, target) in VIEWS.items():
        look(cam, loc, target)
        scene.render.filepath = str(out / f'{effect or "all"}_{name}.png')
        bpy.ops.render.render(write_still=True)
    (out / 'report.json').write_text(json.dumps(report, indent=2))
    print('PART_PREVIEW_DONE', out, json.dumps({'triangles': report['triangles']}))


if __name__ == '__main__':
    main()
