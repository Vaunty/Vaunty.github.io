"""Build the per-playlist outfit accessories the frog wears, in Blender 5.2.

Run either way:
  blender --background --python scripts/build-frog-outfits.py -- [--preview]
  Blender MCP: exec this file into a module and call main(preview=True)

Exports assets/frog-outfits.glb. Every accessory is fitted against the real
frog in assets/mascot-rigged.glb: hats are grown from the head's own surface
(so they sit on it without floating) and kept clear of the cat-eye visor, and
the geta are sized to the actual feet. Geometry is authored in the frog's
Mascot rest frame. The runtime (src/frog-outfits.js) moves each mesh onto the
node named before its double underscore, using that node's rest frame, so a
hat follows the head and a sandal follows its foot.

Root groups, one per playlist world (effects in src/playlist-themes.js):
  Outfit_slap-vinyl     MF DOOM: steel gladiator mask over the lower face
  Outfit_ooo-dusk       Adventure Time: Finn's white bear hat framing the face, green backpack
  Outfit_chowder-swirl  Chowder: puffy purple hat whose two points are trouser legs
  Outfit_last-call      Gintama: wooden geta with red hanao, Lake Toya bokuto at the hip
  Outfit_transmutation  Fullmetal Alchemist: Ed's blond antenna strand and braid
  Outfit_flat-sunshine  Tower of God: Mule Love's flat-brim gingham snapback cap and chunky navy/blue scarf
  Outfit_tv-left-on     Codename: KND: Numbuh 5's sideways berry cap, braid, gold hoops, and white sneakers
  Outfit_castle-baile   Super Mario 64: red M cap and a bushy mustache

The clothing itself (sweater, kimono, coat, overalls, sleeves, gloves) is a
shader on the frog's own shirt, sleeves, shorts and arms; see src/frog-outfits.js.
Pieces named Chest__ / Pelvis__ ride those bones on the full-body frog and the
shirt (Base) on the bust.
"""
import importlib.util
import math
import sys
from collections import defaultdict
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT_DIR = Path(__file__).resolve().parents[1]
FROG = ROOT_DIR / 'assets' / 'mascot-rigged.glb'
OUTPUT = ROOT_DIR / 'assets' / 'frog-outfits.glb'
PREVIEW_DIR = ROOT_DIR / 'scripts' / 'frog-outfits' / 'previews'
# One file per outfit can replace a built-in builder: parts/<name>.py defines
# build(lib, ref) -> the 'Outfit_<effect>' group, using this module as lib.
PARTS_DIR = ROOT_DIR / 'scripts' / 'frog-outfits' / 'parts'
PART_FOR_EFFECT = {'tv-left-on': 'numbuh5', 'castle-baile': 'mario', 'ooo-dusk': 'finn', 'transmutation': 'edward',
                   'slap-vinyl': 'doom', 'last-call': 'gintoki', 'chowder-swirl': 'chowder', 'flat-sunshine': 'mulelove'}
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def load_part(name):
    """Load parts/<name>.py fresh (None when it does not exist)."""
    path = PARTS_DIR / f'{name}.py'
    if not path.exists():
        return None
    spec = importlib.util.spec_from_file_location(f'frog_outfit_part_{name}', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

# Geta platform + teeth height. The runtime lifts the frog by exactly this much
# (Mascot units) while the sandals are on, so the teeth stand on the floor.
GETA_LIFT = 0.165
FLOOR_Z = -2.549  # sole plane of the rest frog (Blender Z up)

MAT_CACHE = {}


# ----------------------------------------------------------------------------- utilities
def srgb(hex_color):
    h = hex_color.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def mat(name, color, roughness=0.6, metallic=0.0, emission=None, strength=1.0, coat=0.0):
    if name in MAT_CACHE:
        return MAT_CACHE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*srgb(color), 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Coat Weight'].default_value = coat
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*srgb(emission), 1.0)
        bsdf.inputs['Emission Strength'].default_value = strength
    MAT_CACHE[name] = m
    return m


def pattern_image(name, size, pixel):
    """A small packed RGBA image; pixel(u, v) -> sRGB hex for texel centres in [0, 1)."""
    img = bpy.data.images.get(name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, size, size, alpha=False)
    data = []
    for j in range(size):
        for i in range(size):
            h = pixel((i + 0.5) / size, (j + 0.5) / size).lstrip('#')
            data.extend((int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255, 1.0))
    img.pixels.foreach_set(data)
    img.pack()
    return img


def textured_mat(name, image, roughness=0.8):
    """Material whose base colour is an image (exported to the GLB with the UVs)."""
    if name in MAT_CACHE:
        return MAT_CACHE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Closest' if image.size[0] <= 16 else 'Linear'
    links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    MAT_CACHE[name] = m
    return m


def set_uvs(obj, uv_of):
    """Per-loop UVs from positions; uv_of(co) -> (u, v). Wraps u across a cylindrical seam."""
    me = obj.data
    layer = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    for poly in me.polygons:
        uvs = [uv_of(me.vertices[me.loops[li].vertex_index].co) for li in poly.loop_indices]
        ref = uvs[0][0]
        for li, (u, v) in zip(poly.loop_indices, uvs):
            while u - ref > 0.5 * PERIOD_U.get(obj.name, 1e9):
                u -= PERIOD_U[obj.name]
            while ref - u > 0.5 * PERIOD_U.get(obj.name, 1e9):
                u += PERIOD_U[obj.name]
            layer.data[li].uv = (u, v)


PERIOD_U = {}


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def outfits_collection():
    coll = bpy.data.collections.get('Outfits')
    if not coll:
        coll = bpy.data.collections.new('Outfits')
        bpy.context.scene.collection.children.link(coll)
    return coll


def make_group(name):
    obj = bpy.data.objects.new(name, None)
    outfits_collection().objects.link(obj)
    return obj


def finish(name, bm, material, parent, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = smooth
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    outfits_collection().objects.link(obj)
    obj.parent = parent
    return obj


def bm_append(dst, src, matrix=None):
    if matrix is not None:
        bmesh.ops.transform(src, matrix=matrix, verts=src.verts)
    vmap = {}
    for v in src.verts:
        vmap[v] = dst.verts.new(v.co)
    for f in src.faces:
        try:
            dst.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            pass
    src.free()
    return dst


def bm_sphere(r, segs=24, rings=14, scale=(1, 1, 1), center=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ Matrix.Diagonal((*scale, 1.0)), verts=bm.verts)
    return bm


def bm_box(size, center=(0, 0, 0), bevel=0.0, segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    return bm


def bm_torus(major, minor, majs=48, mins=12):
    bm = bmesh.new()
    rings = []
    for i in range(majs):
        th = i / majs * math.tau
        ring = []
        for j in range(mins):
            ph = j / mins * math.tau
            rr = major + minor * math.cos(ph)
            ring.append(bm.verts.new((rr * math.cos(th), rr * math.sin(th), minor * math.sin(ph))))
        rings.append(ring)
    for i in range(majs):
        a, b = rings[i], rings[(i + 1) % majs]
        for j in range(mins):
            jn = (j + 1) % mins
            bm.faces.new((a[j], b[j], b[jn], a[jn]))
    return bm


def resample(points, step, closed=False):
    pts = [Vector(p) for p in points]
    if closed:
        pts = pts + [pts[0]]
    out = [pts[0].copy()]
    carry = 0.0
    for a, b in zip(pts, pts[1:]):
        seg = (b - a).length
        d = step - carry
        while d <= seg:
            out.append(a.lerp(b, d / seg))
            d += step
        carry = seg - (d - step)
    if closed:
        if (out[-1] - out[0]).length < step * 0.5:
            out.pop()
    else:
        out.append(pts[-1].copy())
    return out


def smooth_polyline(points, iters=4, closed=False, keep_ends=True):
    pts = [p.copy() for p in points]
    n = len(pts)
    for _ in range(iters):
        nxt = [p.copy() for p in pts]
        for i in range(n):
            if not closed and keep_ends and i in (0, n - 1):
                continue
            a = pts[(i - 1) % n] if closed or i > 0 else pts[i]
            b = pts[(i + 1) % n] if closed or i < n - 1 else pts[i]
            nxt[i] = pts[i] * 0.5 + (a + b) * 0.25
        pts = nxt
    return pts


def bm_tube(points, radii, segs=12, closed=False, cap=True, aspect=1.0, up=Vector((0, 0, 1)), flat=None):
    """Sweep a circle (or ellipse) along a polyline with parallel-transported frames.

    flat: optional per-point directions; the ellipse's short axis (radius * aspect)
    then lies along them, so a ribbon hugs a surface without twisting.
    """
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    n = len(pts)
    rings = []
    prev = None
    for i, p in enumerate(pts):
        if closed:
            tan = (pts[(i + 1) % n] - pts[(i - 1) % n]).normalized()
        elif i == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[i + 1] - pts[i - 1]).normalized()
        if flat is not None:
            nrm = tan.cross(Vector(flat[i])).normalized()
        elif prev is None:
            ref = Vector((1, 0, 0)) if abs(tan.dot(up)) > 0.9 else up
            nrm = tan.cross(ref).normalized()
        else:
            nrm = prev - tan * prev.dot(tan)
            nrm = nrm.normalized() if nrm.length > 1e-6 else tan.orthogonal().normalized()
        prev = nrm
        bin_ = tan.cross(nrm).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        ring = []
        for k in range(segs):
            a = k / segs * math.tau
            ring.append(bm.verts.new(p + nrm * (math.cos(a) * r) + bin_ * (math.sin(a) * r * aspect)))
        rings.append(ring)
    last = n if closed else n - 1
    for i in range(last):
        a, b = rings[i], rings[(i + 1) % n]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    if cap and not closed:
        c0 = bm.verts.new(pts[0])
        c1 = bm.verts.new(pts[-1])
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((c0, rings[0][kn], rings[0][k]))
            bm.faces.new((c1, rings[-1][k], rings[-1][kn]))
    return bm


def apply_modifiers(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = obj.data
    material = old.materials[0] if old.materials else None
    obj.modifiers.clear()
    obj.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    me.materials.clear()
    me.materials.append(material)
    return obj


# ----------------------------------------------------------------------------- reference frog
def reset_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for coll in list(bpy.data.collections):
        bpy.data.collections.remove(coll)
    for blocks in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures,
                   bpy.data.actions, bpy.data.cameras, bpy.data.lights, bpy.data.curves):
        for block in list(blocks):
            if block.users == 0:
                blocks.remove(block)
    MAT_CACHE.clear()


# The two frog bodies an outfit can be worn on. Their heads, visor, lips and held
# drink are identical; the jacket, sleeves, shorts and legs are not. 'tailored'
# is the full-body review frog Matthew is designing with; 'wide' is the original
# bell-shaped jacket of mascot-rigged.glb, which matches the default bust's shirt.
BODIES = {
    'tailored': ROOT_DIR / 'assets' / 'mascot-rigged-arm-review.glb',
    'wide': FROG,
}


def import_rest_meshes(path, names):
    """Import a frog GLB, return {name: (verts, faces)} of its rest meshes and its markers, then remove it."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    out = {}
    for obj in imported:
        key = obj.name.split('.')[0]
        if obj.type != 'MESH' or key not in names:
            continue
        ev = obj.evaluated_get(dg)
        me = ev.to_mesh()
        out[key] = ([ev.matrix_world @ v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
        ev.to_mesh_clear()
    markers = {o.name: o.matrix_world.translation.copy() for o in imported if o.type == 'EMPTY'}
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    return out, markers


def load_reference():
    """Rest geometry of the frog as plain data: the shared head and, per body, the torso and legs."""
    ref, markers = import_rest_meshes(FROG, {'Head', 'VisorFrame', 'VisorLenses', 'Lips', 'Box', 'Straw'})
    ref['markers'] = markers
    ref['head_bvh'] = BVHTree.FromPolygons(*ref['Head'])
    vv = ref['VisorFrame'][0] + ref['VisorLenses'][0]
    off = len(ref['VisorFrame'][0])
    vf = ref['VisorFrame'][1] + [tuple(i + off for i in f) for f in ref['VisorLenses'][1]]
    ref['visor'] = (vv, vf)
    ref['visor_bvh'] = BVHTree.FromPolygons(vv, vf)
    ref['lips_bvh'] = BVHTree.FromPolygons(*ref['Lips'])
    # The held Yoo-hoo carton and its straw ride the head (hero.js holds them
    # head-relative), so head-worn pieces must clear them at rest.
    bv, bf = ref['Box']
    sv, sf = ref['Straw']
    ref['drink_bvh'] = BVHTree.FromPolygons(bv + sv, bf + [tuple(i + len(bv) for i in f) for f in sf])
    ref['bodies'] = {}
    for tag, path in BODIES.items():
        meshes, _m = import_rest_meshes(path, {'Base', 'Sleeves', 'Shorts', 'Legs'})
        body = {'tag': tag}
        for name, data in meshes.items():
            body[name] = data
            body[f'{name.lower()}_bvh'] = BVHTree.FromPolygons(*data)
        ref['bodies'][tag] = body
    # Defaults (single-body code): the tailored review frog.
    for key in ('Base', 'Sleeves', 'Shorts', 'Legs', 'base_bvh', 'sleeves_bvh', 'shorts_bvh', 'legs_bvh'):
        ref[key] = ref['bodies']['tailored'][key]
    reset_scene()
    return ref


def per_body(grp, ref, build):
    """Build torso-fitted pieces once per frog body: build(body, tag) where body
    has Base/Sleeves/Shorts/Legs and their *_bvh. Each new child is tagged
    obj['body'] = tag; the runtime keeps only the set matching the loaded frog."""
    for tag, body in ref['bodies'].items():
        before = set(grp.children)
        build(body, tag)
        for child in set(grp.children) - before:
            child['body'] = tag


# ----------------------------------------------------------------------------- head-fitted shells
def visor_line(x):
    """Height the hat may come down to above the cat-eye visor at lateral position x."""
    ax = min(abs(x), 0.95) / 0.95
    return 1.19 + 0.11 * ax * ax


def boundary_loops(bm):
    """Ordered boundary chains as (points, closed). Pinch points end a chain."""
    adj = defaultdict(list)
    for e in bm.edges:
        if e.is_boundary:
            a, b = e.verts
            adj[a].append(b)
            adj[b].append(a)
    chains, used = [], set()
    # Start open chains at pinch/end points first, then sweep the remaining closed loops.
    starts = [v for v in adj if len(adj[v]) != 2] + [v for v in adj if len(adj[v]) == 2]
    for start in starts:
        if start in used:
            continue
        loop, cur = [start], start
        used.add(start)
        while True:
            nxt = next((c for c in adj[cur] if c not in used), None)
            if nxt is None:
                break
            loop.append(nxt)
            used.add(nxt)
            cur = nxt
            if len(adj[cur]) != 2:
                break
        closed = len(loop) > 2 and start in adj[loop[-1]]
        if len(loop) > 8:
            chains.append(([v.co.copy() for v in loop], closed))
    return chains


def clean_run(points, closed):
    """Split a chain at jumps and keep the longest continuous run."""
    n = len(points)
    if n < 3:
        return points, False
    lengths = [(points[(i + 1) % n] - points[i]).length for i in range(n if closed else n - 1)]
    med = sorted(lengths)[len(lengths) // 2]
    limit = max(0.14, med * 6.0)  # only real jumps (pinches), not a long edge after decimation
    cuts = [i for i, d in enumerate(lengths) if d > limit]
    if closed and not cuts:
        return points, True
    if not cuts:
        return points, False
    runs, start = [], 0
    if closed:
        order = points[cuts[-1] + 1:] + points[:cuts[-1] + 1]
        shift = cuts[-1] + 1
        cuts = [(c - shift) % n for c in cuts[:-1]] + [n - 1]
        points = order
    for c in sorted(cuts):
        runs.append(points[start:c + 1])
        start = c + 1
    runs.append(points[start:])
    best = max(runs, key=len)
    return best, False


def head_shell(ref, pred, gap, smooth_iters=14, decimate=0.5, keep_all=False):
    """Region of the head surface satisfying pred, offset outward by gap, as a bmesh.
    Keeps the largest connected island, or every sizeable one with keep_all."""
    verts, faces = ref['Head']
    bvh = ref['head_bvh']
    bm = bmesh.new()
    bv = [bm.verts.new(v) for v in verts]
    for f in faces:
        try:
            bm.faces.new([bv[i] for i in f])
        except ValueError:
            pass
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    keep = [pred(v.co) for v in bm.verts]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep[v.index] for v in f.verts)], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    # Largest connected island (or every island over a fifth of its size).
    seen, islands = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        island, stack = [], [f]
        seen.add(f)
        while stack:
            cur = stack.pop()
            island.append(cur)
            for e in cur.edges:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g)
                        stack.append(g)
        islands.append(island)
    islands.sort(key=len, reverse=True)
    kept = [i for i in islands if len(i) >= 0.2 * len(islands[0])] if keep_all else islands[:1]
    keep_faces = set(f for island in kept for f in island)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in keep_faces], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    # Relax the jagged cut into a clean seam that stays on the head surface.
    for _ in range(smooth_iters):
        moves = {}
        for v in bm.verts:
            if not v.is_boundary:
                continue
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) != 2:
                continue
            moves[v] = v.co.lerp((nb[0].co + nb[1].co) * 0.5, 0.65)
        for v, co in moves.items():
            loc, _n, _i, _d = bvh.find_nearest(co)
            if loc is not None:
                v.co = loc
    # Even out the triangles next to the seam a little.
    for _ in range(3):
        moves = {}
        for v in bm.verts:
            if v.is_boundary:
                continue
            if any(e.other_vert(v).is_boundary for e in v.link_edges):
                avg = sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges)
                moves[v] = v.co.lerp(avg, 0.5)
        for v, co in moves.items():
            loc, _n, _i, _d = bvh.find_nearest(co)
            if loc is not None:
                v.co = loc
    if decimate < 1.0:
        me = bpy.data.meshes.new('tmp_shell')
        bm.to_mesh(me)
        bm.free()
        tmp = bpy.data.objects.new('tmp_shell', me)
        bpy.context.scene.collection.objects.link(tmp)
        mod = tmp.modifiers.new('Decimate', 'DECIMATE')
        mod.ratio = decimate
        mod.use_collapse_triangulate = False
        dg = bpy.context.evaluated_depsgraph_get()
        ev = tmp.evaluated_get(dg)
        bm = bmesh.new()
        bm.from_mesh(ev.to_mesh())
        ev.to_mesh_clear()
        bpy.data.objects.remove(tmp, do_unlink=True)
        bpy.data.meshes.remove(me)
    bm.normal_update()
    center = Vector((0, 0, 0.62))
    for v in bm.verts:
        loc, n, _i, _d = bvh.find_nearest(v.co)
        nn = v.normal.copy() if v.normal.length > 0.5 else n
        if nn.dot(v.co - center) < 0:
            nn = -nn
        v.co = (loc if loc is not None else v.co) + nn.normalized() * gap
    return bm


def dome(z0, height, ax, ay, y0=0.0, k=0.1):
    """Deformer that raises a shell onto a smooth ellipsoidal crown (smooth max)."""
    def deform(co):
        q = 1.0 - (co.x / ax) ** 2 - ((co.y - y0) / ay) ** 2
        if q <= 0.0:
            return co.copy()
        top = z0 + height * math.sqrt(q)
        h = max(k - abs(top - co.z), 0.0) / k
        z = max(top, co.z) + h * h * k * 0.25
        return Vector((co.x, co.y, z))
    return deform


def ray_frame(obj, origin, direction, required=True):
    """Hit point and outward normal where a ray first meets obj (world = local here)."""
    me = obj.data
    bvh = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    loc, n, _i, _d = bvh.ray_cast(Vector(origin), Vector(direction).normalized())
    if loc is None:
        if required:
            raise RuntimeError(f'ray missed {obj.name}')
        return None, None
    n = n.normalized()
    if n.dot(Vector(direction)) > 0:
        n = -n
    return loc, n


def crown_from_rim(ref, rim, apex, rows=10, bulge=0.06, clearance=0.06):
    """Dome surface rising from a closed hat line on the head to an apex, kept off the head."""
    bvh = ref['head_bvh']
    n = len(rim)
    cx = sum(p.x for p in rim) / n
    cy = sum(p.y for p in rim) / n
    apex = Vector(apex)
    bm = bmesh.new()
    grid = []
    for k in range(rows):
        th = (k / rows) * math.pi / 2
        c, s = math.cos(th), math.sin(th)
        axis = Vector((cx, cy, 0)).lerp(Vector((apex.x, apex.y, 0)), s)
        row = []
        for p in rim:
            radial = Vector((p.x - cx, p.y - cy, 0))
            out = radial * c + radial.normalized() * (bulge * math.sin(2 * th))
            q = Vector((axis.x + out.x, axis.y + out.y, p.z + (apex.z - p.z) * s))
            if k > 0:
                loc, nn, _i, d = bvh.find_nearest(q)
                if loc is not None and ((q - loc).dot(nn) < 0 or d < clearance):
                    q = loc + nn.normalized() * clearance
            row.append(bm.verts.new(q))
        grid.append(row)
    top = bm.verts.new(apex)
    for k in range(rows - 1):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((grid[k][i], grid[k][j], grid[k + 1][j], grid[k + 1][i]))
    for i in range(n):
        bm.faces.new((grid[-1][i], grid[-1][(i + 1) % n], top))
    return bm


def shell_object(name, bm, thickness, material, parent, deform=None, subsurf=0):
    if deform:
        for v in bm.verts:
            v.co = deform(v.co.copy())
    obj = finish(name, bm, material, parent)
    if subsurf:
        sub = obj.modifiers.new('Subsurf', 'SUBSURF')
        sub.levels = subsurf
    mod = obj.modifiers.new('Solidify', 'SOLIDIFY')
    mod.thickness = thickness
    mod.offset = 1.0
    mod.use_rim = True
    # Even thickness flings pinched seam corners metres away; clamp instead.
    mod.use_even_offset = False
    mod.thickness_clamp = 1.0
    mod.use_quality_normals = True
    apply_modifiers(obj)
    obj.data.shade_smooth()
    return obj


def seam_loop(bm_or_loop, ref, lift, step=0.03, smooth=5, deform=None):
    """Ordered, smoothed seam of a shell, lift above the head; also returns the head normals."""
    if isinstance(bm_or_loop, list):
        pts, closed = bm_or_loop, True
    else:
        chains = boundary_loops(bm_or_loop)
        chains.sort(key=lambda c: len(c[0]), reverse=True)
        pts, closed = clean_run(*chains[0])
    pts = smooth_polyline(resample(pts, step, closed=closed), smooth, closed=closed)
    out, normals = [], []
    for p in pts:
        loc, n, _i, _d = ref['head_bvh'].find_nearest(p)
        n = n.normalized()
        q = loc + n * lift
        out.append(deform(q) if deform else q)
        normals.append(n)
    return out, normals, closed


# ----------------------------------------------------------------------------- 1. Chowder hat
def cap_pred(lift_front=0.03, z_back=0.90):
    """Head region above a hat line: just over the visor in front, lower behind."""
    def pred(p):
        zf = visor_line(p.x) + lift_front
        if p.y <= 0:
            return p.z > zf
        return p.z > zf + (z_back - zf) * smoothstep(0.0, 0.7, p.y)
    return pred


META_SURFACE = 0.574  # visible radius / element radius of a Blender metaball ball (stiffness 2, threshold 0.6)


def metaball_bmesh(balls, res=0.045, threshold=0.6):
    """One smooth merged surface from (centre, visible radius) balls, as a bmesh."""
    mb = bpy.data.metaballs.new('TmpMeta')
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = threshold
    for centre, radius in balls:
        el = mb.elements.new(type='BALL')
        el.co = Vector(centre)
        el.radius = radius / META_SURFACE
    obj = bpy.data.objects.new('TmpMetaObj', mb)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.metaballs.remove(mb)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return bm


def bumpify(bm, count, radius, height, seed=7, keep=None):
    """Raise soft, distinct cloud bumps on a surface: well-spaced centres on it,
    each pushing nearby vertices out along their normals (max, not sum, so the
    outline scallops instead of swelling). keep(co) -> False excludes a vertex."""
    import random
    rng = random.Random(seed)
    bm.normal_update()
    verts = [v for v in bm.verts if keep is None or keep(v.co)]
    rng.shuffle(verts)
    centres = []
    for v in verts:
        if all((v.co - c).length > radius * 1.35 for c in centres):
            centres.append(v.co.copy())
        if len(centres) >= count:
            break
    moves = []
    for v in verts:
        lift = 0.0
        for c in centres:
            d = (v.co - c).length
            if d < radius:
                lift = max(lift, height * (1.0 - (d / radius) ** 2) ** 2)
        moves.append((v, v.normal.copy() * lift))
    for v, m in moves:
        v.co += m
    return len(centres)


def decimated(obj, ratio):
    mod = obj.modifiers.new('Decimate', 'DECIMATE')
    mod.ratio = ratio
    apply_modifiers(obj)
    obj.data.shade_smooth()
    return obj


def build_chowder(ref):
    """Chowder's hat (references: 12-episode-hat-fit.png, 05-utensils-front.png):
    one big, soft, lumpy cloud-scalloped mass pulled LOW and SNUG right down to the
    brow and temples (never perched high/floating above the head!), rising into two
    thick trouser-leg lobes in a V, each ending in three stubby tufts. Its swirl
    pattern is the same screen-locked damask as his tunic (material name
    ChowderDamaskMat is swapped for that shader at runtime)."""
    grp = make_group('Outfit_chowder-swirl')
    felt = mat('ChowderDamaskMat', '#5c1d68', roughness=0.86)
    balls = []
    # Band hugging LOW and SNUG around the brow & temples (just kissing above the real visor!).
    bm = head_shell(ref, cap_pred(-0.005, 0.80), gap=0.024, decimate=0.3)
    rim, rim_n, closed = seam_loop(bm, ref, lift=0.052, step=0.12)
    bm.free()
    if not closed:
        raise RuntimeError('Chowder hat line must be a closed loop')
    for p in rim:
        balls.append((p, 0.195))
    # Crown mass cradling the head deeply (lowered ~0.20 vs earlier perched version so it sits worn, not floating).
    balls += [((0.0, 0.05, 1.18), 0.62), ((0.0, -0.32, 1.18), 0.45), ((0.0, 0.40, 1.12), 0.50),
              ((0.50, 0.02, 1.20), 0.56), ((-0.50, 0.02, 1.20), 0.56)]
    # Two thick lobes rising up and out in a V, rooted snugly into the lowered crown.
    tips = []
    for side in (-1, 1):
        a = Vector((side * 0.36, 0.06, 1.46))
        b = Vector((side * 0.96, 0.15, 2.04))
        for k in range(7):
            t = k / 6
            balls.append((a.lerp(b, t), 0.42 - 0.17 * t))
        tips.append((b, (b - a).normalized(), side))
    # Cloud scallops round the lowered crown and along the lobes' outer edges.
    for k in range(12):
        ang = k / 12 * math.tau
        balls.append(((0.88 * math.cos(ang), 0.05 + 0.72 * math.sin(ang), 1.26 + 0.045 * math.sin(3 * ang)), 0.24))
    for side in (-1, 1):
        for t, up in ((0.25, 1), (0.55, 1), (0.4, -1), (0.75, -1)):
            p = Vector((side * (0.36 + 0.60 * t), 0.10, 1.46 + 0.58 * t))
            out = Vector((side * -0.69, 0.0, 0.72)).normalized() * up
            balls.append((p + out * 0.29, 0.17))
    hat = metaball_bmesh(balls, res=0.035)
    # Cloud scallops on everything above the snug brim band.
    bumpify(hat, 46, 0.20, 0.062, seed=11, keep=lambda co: co.z > 1.18)
    bumpify(hat, 18, 0.13, 0.032, seed=5, keep=lambda co: co.z > 1.08)
    # Push ONLY vertices genuinely near the real cat-eye visor cleanly upward/away so the brim hugs right
    # down onto the frog's forehead without floating or clipping the white visor frame!
    # (NOTE: visor_bvh is an open thin shell, so guard by proximity d < 0.085 & front y < -0.25!)
    visor_bvh = ref['visor_bvh']
    head_bvh = ref['head_bvh']
    for v in hat.verts:
        if v.co.y < -0.20 and v.co.z < 1.38:
            loc, n, _i, d = visor_bvh.find_nearest(v.co)
            if loc is not None and d < 0.085:
                inside = (v.co - loc).dot(n) < 0
                if inside or d < 0.036:
                    push = Vector((0.0, 0.22, 0.98)).normalized()
                    need = (0.040 + d) if inside else (0.040 - d)
                    v.co += push * need
        # Keep the outer front rim hugging outside the frog skull (no dipping inside eyes).
        if v.co.y < 0.05 and v.co.z < 1.18:
            hloc, hn, _hi, hd = head_bvh.find_nearest(v.co)
            if hloc is not None and hd < 0.12 and (v.co - hloc).dot(hn) < 0.012:
                v.co = hloc + hn.normalized() * 0.016
    obj = finish('HeadSquash__ChowderHat', hat, felt, grp)
    smooth = obj.modifiers.new('Smooth', 'SMOOTH')
    smooth.factor, smooth.iterations = 0.5, 3
    apply_modifiers(obj)
    # Re-verify strict visor clearance after smoothing (strictly proximity-guarded!).
    me = obj.data
    for v in me.vertices:
        if v.co.y < -0.20 and v.co.z < 1.38:
            loc, n, _i, d = visor_bvh.find_nearest(v.co)
            if loc is not None and d < 0.075:
                inside = (v.co - loc).dot(n) < 0
                if inside or d < 0.028:
                    push = Vector((0.0, 0.20, 0.98)).normalized()
                    v.co += push * ((0.032 + d) if inside else (0.032 - d))
    me.update()
    decimated(obj, 0.2)
    # Three stubby tufts at each lowered lobe tip, fanned in the lobe's plane.
    tufts = bmesh.new()
    for tip, axis, side in tips:
        side_dir = Vector((side, 0.0, 0.0))
        perp = (side_dir - axis * side_dir.dot(axis)).normalized()
        for k, spread in enumerate((-0.95, 0.0, 0.95)):
            d = (axis * math.cos(spread) + perp * math.sin(spread)).normalized()
            centre = tip + axis * 0.16 + d * 0.125
            rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            bm_append(tufts, bm_sphere(0.082, 16, 10, scale=(1.0, 1.0, 1.55)), Matrix.Translation(centre) @ rot)
    finish('HeadSquash__ChowderHatTufts', tufts, felt, grp)
    return grp


# ----------------------------------------------------------------------------- 2. Finn hat
def build_finn(ref):
    grp = make_group('Outfit_ooo-dusk')
    white = mat('OutfitFinnHatWhite', '#f5f6f2', roughness=0.86)

    def pred(p):
        # Finn's hat leaves only a face hole: here the visor, cheeks and lips.
        if p.z > visor_line(p.x) and p.y > -0.9:
            return True
        if p.y > -0.02 and p.z > 0.04:
            return True
        # Round the cheeks under the cat-eye tips...
        if p.y > -0.48 and 0.04 < p.z < 0.62 and abs(p.x) > 0.56:
            return True
        # ...and under the chin, below the lips, to close the face frame (above
        # the held carton's top edge).
        return (0.135 if abs(p.x) < 0.55 else 0.04) < p.z < 0.2

    bm = head_shell(ref, pred, gap=0.03, decimate=0.3)
    seam, _n, closed = seam_loop(bm, ref, lift=0.055, step=0.04)
    shell_object('HeadSquash__FinnHat', bm, 0.05, white, grp)
    finish('HeadSquash__FinnHatSeam', bm_tube(seam, 0.038, segs=8, closed=closed), white, grp)
    # Two round bear ears on the top of the hat.
    ears = bmesh.new()
    for side in (-1, 1):
        e = bm_sphere(0.21, 24, 14, scale=(1.0, 0.62, 1.0))
        rot = Matrix.Rotation(math.radians(-14 * side), 4, 'Y') @ Matrix.Rotation(math.radians(8), 4, 'X')
        bm_append(ears, e, Matrix.Translation((side * 0.5, 0.1, 1.41)) @ rot)
    finish('HeadSquash__FinnHatEars', ears, white, grp)
    build_backpack(ref, grp)
    return grp


def torso_point(ref, x, theta, axis_z=-0.36, lift=0.0):
    """Point on the shirt at lateral x, angle theta round a horizontal axis (0 = back)."""
    d = Vector((0, math.cos(theta), math.sin(theta)))
    origin = Vector((x, 0, axis_z)) + d * 3.0
    loc, n, _i, _d = ref['base_bvh'].ray_cast(origin, -d)
    if loc is None:
        return None, None
    n = n.normalized()
    if n.dot(d) < 0:
        n = -n
    return loc + n * lift, n


def build_backpack(ref, grp):
    """Finn's green backpack on the Chest bone, straps over the shoulders."""
    pack_m = mat('OutfitFinnPack', '#3f9a48', roughness=0.7)
    flap_m = mat('OutfitFinnPackFlap', '#5cb85a', roughness=0.7)
    strap_m = mat('OutfitFinnPackStrap', '#2f7a39', roughness=0.7)
    back, _n = torso_point(ref, 0.0, math.radians(-20))
    y0 = back.y + 0.17
    finish('Chest__FinnBackpack', bm_box((0.82, 0.34, 0.74), center=(0.0, y0, -0.50), bevel=0.12, segs=4), pack_m, grp)
    finish('Chest__FinnBackpackFlap', bm_box((0.86, 0.38, 0.26), center=(0.0, y0 + 0.005, -0.24), bevel=0.11, segs=4), flap_m, grp)
    straps = bmesh.new()
    for side in (-1, 1):
        pts, ups = [], []
        for k in range(26):
            th = math.radians(-12 + k * 9.0)
            p, n = torso_point(ref, side * 0.34, th, lift=0.035)
            if p is not None:
                pts.append(p)
                ups.append(n)
        bm_append(straps, bm_tube(pts, 0.07, segs=10, aspect=0.32, flat=ups))
    finish('Chest__FinnBackpackStraps', straps, strap_m, grp)


# ----------------------------------------------------------------------------- 3. Gintama geta
def build_geta(ref):
    grp = make_group('Outfit_last-call')
    wood = mat('OutfitGetaWood', '#d8b47f', roughness=0.62)
    teeth_m = mat('OutfitGetaTeeth', '#a87c4b', roughness=0.7)
    hanao = mat('OutfitGetaHanao', '#c0202b', roughness=0.55)
    knot = mat('OutfitGetaKnot', '#1d1416', roughness=0.5)
    legs = ref['legs_bvh']
    top = FLOOR_Z
    for side, bone in ((1, 'FootL'), (-1, 'FootR')):
        xc = side * 0.49
        y_heel, y_toe = 0.31, -0.79
        plat = bm_box((0.58, y_heel - y_toe, 0.065), center=(xc, (y_heel + y_toe) / 2, top - 0.0325), bevel=0.022, segs=3)
        finish(f'{bone}__GetaPlatform', plat, wood, grp)
        teeth = bmesh.new()
        for ty in (0.08, -0.52):
            bm_append(teeth, bm_box((0.52, 0.08, GETA_LIFT - 0.065), center=(xc, ty, top - 0.065 - (GETA_LIFT - 0.065) / 2), bevel=0.012))
        finish(f'{bone}__GetaTeeth', teeth, teeth_m, grp)
        # Hanao: a V from the front hole between the toes back to both sides,
        # arched just over the toes (sampled against the real foot).
        front = Vector((xc - side * 0.05, -0.60, top + 0.005))
        straps = bmesh.new()
        for s in (-1, 1):
            ctrl = [front,
                    Vector((xc - side * 0.05 + s * 0.06, -0.55, top + 0.12)),
                    Vector((xc + s * 0.17, -0.47, top + 0.135)),
                    Vector((xc + s * 0.27, -0.40, top + 0.06)),
                    Vector((xc + s * 0.295, -0.37, top + 0.004))]
            path = smooth_polyline(resample(ctrl, 0.02), 3)
            lifted = []
            for p in path:
                loc, n, _i, d = legs.find_nearest(p)
                if loc is not None and p.z > top + 0.02:
                    inside = (p - loc).dot(n) < 0
                    if inside or d < 0.045:
                        p = loc + n.normalized() * 0.045
                lifted.append(p)
            lifted = smooth_polyline(lifted, 2)
            bm_append(straps, bm_tube(lifted, 0.026, segs=10))
        finish(f'{bone}__GetaHanao', straps, hanao, grp)
        finish(f'{bone}__GetaKnot', bm_sphere(0.04, 14, 10, scale=(1.0, 1.2, 0.8), center=(front.x, front.y, front.z + 0.02)), knot, grp)
    build_bokuto(ref, grp)
    return grp


def body_radius(body, angle, z, half=0.06, center=(0.0, -0.01)):
    """Distance from the torso axis to the shirt surface at a heading (0 = the
    frog's left, +90 deg = its back) around height z (max over z +/- half)."""
    d = Vector((math.cos(angle), math.sin(angle), 0.0))
    best = 0.0
    for zz in (z - half, z, z + half):
        origin = Vector((center[0], center[1], zz))
        loc, _n, _i, _d = body['base_bvh'].ray_cast(origin + d * 3.0, -d)
        if loc is not None:
            best = max(best, (Vector((loc.x, loc.y, zz)) - origin).length)
    return best


def build_bokuto(ref, grp):
    """Gintoki's Lake Toya bokuto thrust through a dark obi on the frog's left
    hip, hilt forward and a little up, curved bare wooden blade back and down
    (no tsuba, no grip wrap — canonically carved bare wood). Built per body."""
    wood = mat('OutfitBokutoWood', '#7c5634', roughness=0.48, coat=0.18)
    obi_m = mat('OutfitGintokiObi', '#24262f', roughness=0.7)
    z_c, sword_r, cx, cy = -0.95, 0.056, 0.0, -0.01

    def build(body, tag):
        # The obi: a band hugging the shirt, bulging over the sword at the left hip.
        n = 64
        ring, normals = [], []
        for k in range(n):
            a = k / n * math.tau
            bump = 2.1 * sword_r * math.exp(-((math.atan2(math.sin(a), math.cos(a))) / 0.2) ** 2)
            r = body_radius(body, a, z_c) + 0.042 + bump
            out = Vector((math.cos(a), math.sin(a), 0.0))
            ring.append(Vector((cx, cy, z_c)) + out * r)
            normals.append(out)
        ring = smooth_polyline(ring, 2, closed=True)
        finish('Pelvis__GintokiObi', bm_tube(ring, 0.085, segs=10, closed=True, aspect=0.45, flat=normals), obi_m, grp)
        # Bare Lake Toya wooden bokuto with gentle upward katana curve (sori), no tsuba, no grip wrap.
        r0 = body_radius(body, 0.0, z_c)
        p0 = Vector((cx + r0 + sword_r + 0.004, cy, z_c))
        d = Vector((-0.10, -1.0, 0.24)).normalized()   # toward the hilt: forward, slightly in, slightly up
        hilt_end, blade_end = p0 + d * 0.76, p0 - d * 1.18
        up_curve = Vector((0.0, 0.0, 1.0))
        pts, radii = [], []
        for i in range(49):
            t = i / 48
            # Subtle katana sori curvature along the blade (t > 0.30).
            sori = 0.075 * max(0.0, (t - 0.28) / 0.72) ** 2
            pts.append(hilt_end.lerp(blade_end, t) + up_curve * sori)
            if t < 0.30:
                radii.append(sword_r * 1.04)
            elif t < 0.94:
                radii.append(sword_r * (1.0 - 0.24 * (t - 0.30) / 0.64))
            else:
                # Tapered kissaki tip
                u = (t - 0.94) / 0.06
                radii.append(sword_r * (0.76 * (1.0 - 0.68 * u)))
        finish('Pelvis__Bokuto', bm_tube(pts, radii, segs=12, aspect=0.72, up=Vector((0, 0, 1))), wood, grp)

    per_body(grp, ref, build)


# ----------------------------------------------------------------------------- 4. Edward Elric hair
def build_ed(ref):
    grp = make_group('Outfit_transmutation')
    blond = mat('OutfitEdHair', '#e8c158', roughness=0.42, coat=0.2)
    tie = mat('OutfitEdHairTie', '#1c1c1f', roughness=0.5)
    ahoge = [(0.0, -0.06, 1.24), (0.01, -0.09, 1.44), (0.03, -0.15, 1.62), (0.07, -0.26, 1.76),
             (0.12, -0.40, 1.81), (0.17, -0.53, 1.76), (0.19, -0.59, 1.68)]
    pts = smooth_polyline(resample(ahoge, 0.03), 3)
    n = len(pts)
    radii = [0.095 * (1 - i / (n - 1)) ** 0.75 + 0.006 for i in range(n)]
    finish('HeadSquash__EdAntenna', bm_tube(pts, radii, segs=14, aspect=0.55, up=Vector((1, 0, 0))), blond, grp)
    # Braid hanging from the back of the head.
    braid = bmesh.new()
    lobes = 7
    for i in range(lobes):
        t = i / (lobes - 1)
        z = 0.62 - 0.70 * t
        y = 0.80 + 0.10 * math.sin(t * math.pi * 0.5)
        x = 0.035 * (1 if i % 2 else -1)
        r = 0.105 - 0.035 * t
        lobe = bm_sphere(r, 18, 12, scale=(0.85, 0.75, 1.25))
        rot = Matrix.Rotation(math.radians(24 * (1 if i % 2 else -1)), 4, 'Y')
        bm_append(braid, lobe, Matrix.Translation((x, y, z)) @ rot)
    root = bm_sphere(0.13, 18, 12, scale=(1.0, 0.8, 1.0), center=(0, 0.74, 0.74))
    bm_append(braid, root)
    tip = bm_sphere(0.075, 16, 10, scale=(0.9, 0.7, 1.6), center=(0, 0.905, -0.24))
    bm_append(braid, tip)
    finish('HeadSquash__EdBraid', braid, blond, grp)
    finish('HeadSquash__EdBraidTie', bm_tube([Vector((0.06 * math.cos(a), 0.905 + 0.045 * math.sin(a), -0.14)) for a in
                                              [k / 24 * math.tau for k in range(24)]], 0.022, segs=8, closed=True), tie, grp)
    return grp


# ----------------------------------------------------------------------------- 5. Tower of God: Mule Love
# Reference: Tower of God Season 2 anime (01-03) and SIU's webtoon (04-13):
# a rounded gingham snapback cap with broad parallel crisscrossing blue/white
# checks (no top button) and a FLAT ochre-gold snapback bill; a cozy snug winter
# scarf in bold angular navy and blue blocks hugging the neck/chin with two
# broad flat tails hanging down the back; the plaid jacket, patches and gold
# armband are the shader in src/frog-outfits.js.
GINGHAM = ('#dfeeff', '#b5ceed', '#6091ee')  # pale check, band blue, intersecting blue (refs/mule-love-more)
SCARF_BLUE, SCARF_NAVY = '#5d97ee', '#1b2c4e'


def gingham(u, v):
    a = (u % 1.0) < 0.5
    b = (v % 1.0) < 0.5
    return GINGHAM[2] if a and b else GINGHAM[1] if a != b else GINGHAM[0]


def scarf_blocks(u, v):
    """Bold wavy alternating navy & sky-blue vertical scarf bands (refs/mule-love-more/01-anime-official-chest.png)."""
    w = (u + 0.14 * math.sin(v * math.tau)) % 1.0
    return SCARF_NAVY if w < 0.48 else SCARF_BLUE


def section_ring(center, outward, up, half_depth, half_height, k=18, squish=0.55):
    """A rounded-rectangle cross-section (superellipse) around a point of a loop."""
    pts = []
    for i in range(k):
        th = i / k * math.tau
        c, s = math.cos(th), math.sin(th)
        rx = math.copysign(abs(c) ** squish, c) * half_depth
        ry = math.copysign(abs(s) ** squish, s) * half_height
        pts.append(center + outward * rx + up * ry)
    return pts


def loft(rings, closed_loop=True, cap_ends=False):
    """Quad skin through equal-length rings."""
    bm = bmesh.new()
    vr = [[bm.verts.new(p) for p in ring] for ring in rings]
    n, k = len(vr), len(vr[0])
    last = n if closed_loop else n - 1
    for i in range(last):
        a, b = vr[i], vr[(i + 1) % n]
        for j in range(k):
            jn = (j + 1) % k
            bm.faces.new((a[j], a[jn], b[jn], b[j]))
    if cap_ends and not closed_loop:
        bm.faces.new(list(reversed(vr[0])))
        bm.faces.new(vr[-1])
    return bm


def radius_at(bvhs, angle, z_lo, z_hi, center=(0.0, 0.0), samples=5):
    """Largest distance from a vertical axis to any of the surfaces over a height band."""
    d = Vector((math.cos(angle), math.sin(angle), 0.0))
    best = 0.0
    for i in range(samples):
        z = z_lo + (z_hi - z_lo) * i / max(1, samples - 1)
        origin = Vector((center[0], center[1], z))
        for bvh in bvhs:
            loc, _n, _i, _d = bvh.ray_cast(origin + d * 3.0, -d)
            if loc is not None:
                best = max(best, (Vector((loc.x, loc.y, z)) - origin).length)
    return best


def build_mule_love(ref):
    grp = make_group('Outfit_flat-sunshine')
    check = textured_mat('OutfitMuleCapGingham', pattern_image('MuleGingham', 64, lambda u, v: gingham(u * 2, v * 2)), roughness=0.84)
    gold = mat('OutfitMuleCapBill', '#f0c169', roughness=0.52)
    blocks = textured_mat('OutfitMuleScarf', pattern_image('MuleScarfBlocks', 256, scarf_blocks), roughness=0.88)

    # --- Cap: structured snapback dome on the hat line just above the visor, NO top button.
    bm = head_shell(ref, cap_pred(0.035, 0.86), gap=0.03, decimate=0.3)
    rim, _n, closed = seam_loop(bm, ref, lift=0.045, step=0.05)
    band, _n2, _c = seam_loop(bm, ref, lift=0.072, step=0.04)
    bm.free()
    if not closed:
        raise RuntimeError('cap hat line must be a closed loop')
    apex = (0.0, 0.03, 1.94)
    crown_bm = crown_from_rim(ref, rim, apex=apex, rows=10, bulge=0.055, clearance=0.07)
    crown = shell_object('HeadSquash__MuleCap', crown_bm, 0.05, check, grp)
    # Gently smooth the top crown dome so the pole rounds off buttery-smooth (no pointy cone tip).
    sm_c = crown.modifiers.new('Smooth', 'SMOOTH')
    sm_c.factor, sm_c.iterations = 0.5, 4
    apply_modifiers(crown)
    crown.data.shade_smooth()
    # Parallel crisscrossing gingham grid over the dome (azimuthal equidistant projection:
    # zero radial spoke pinch at the apex, matching webtoon panel 10-webtoon-crown-grid.png).
    centre = Vector((0.0, 0.04, 1.10))
    grid_period = 0.68

    def cap_uv(co):
        d = (co - centre).normalized()
        r_xy = math.hypot(d.x, d.y)
        ang = math.acos(max(-1.0, min(1.0, d.z)))
        sc = (ang / r_xy) if r_xy > 1e-5 else 1.0
        return (d.x * sc / grid_period, d.y * sc / grid_period)

    set_uvs(crown, cap_uv)
    band_obj = finish('HeadSquash__MuleCapBand', bm_tube(band, 0.028, segs=8, closed=True), check, grp)
    set_uvs(band_obj, cap_uv)

    # --- FLAT SNAPBACK BILL: completely planar across X (zero downward U-curve!),
    # broad rounded-D snapback silhouette projecting cleanly straight out over the visor.
    front = min((p for p in rim if abs(p.x) < 0.12), key=lambda p: p.y)
    bill_z_top = max(front.z + 0.042, 1.29)   # flush with cap brow while clearing visor tips cleanly
    bill_thick = 0.038
    bill_len = 0.66
    bill_half_w = 0.66
    cols, rows = 30, 8
    top_g, bot_g = [], []
    bm = bmesh.new()
    for j in range(rows + 1):
        t = j / rows
        # Classic flat snapback plan silhouette: wide parallel sides rounding cleanly into a broad front arc.
        width_curve = (max(0.0, 1.0 - (t * 0.96) ** 2.6)) ** 0.40
        half = bill_half_w * width_curve + 0.03 * (1.0 - t)
        # Rear edge tucks deeply inside the cap brow (+0.24) so there is zero gap from the side view.
        y_back = front.y + 0.24
        y = y_back - (bill_len + 0.16) * t
        # FLAT snapback plane: constant Z across u (zero u*u curve!), crisp subtle ~2.5-deg forward angle.
        z_top = bill_z_top - 0.026 * t
        z_bot = z_top - bill_thick
        trow, brow = [], []
        for i in range(cols + 1):
            u = i / cols * 2 - 1
            x = u * half
            trow.append(bm.verts.new((x, y, z_top)))
            brow.append(bm.verts.new((x, y, z_bot)))
        top_g.append(trow)
        bot_g.append(brow)
    for j in range(rows):
        for i in range(cols):
            bm.faces.new((top_g[j][i], top_g[j][i + 1], top_g[j + 1][i + 1], top_g[j + 1][i]))
            bm.faces.new((bot_g[j + 1][i], bot_g[j + 1][i + 1], bot_g[j][i + 1], bot_g[j][i]))
        for i in (0, cols):
            bm.faces.new((top_g[j][i], top_g[j + 1][i], bot_g[j + 1][i], bot_g[j][i]))
    for i in range(cols):
        bm.faces.new((top_g[rows][i], top_g[rows][i + 1], bot_g[rows][i + 1], bot_g[rows][i]))
        bm.faces.new((bot_g[0][i], bot_g[0][i + 1], top_g[0][i + 1], top_g[0][i]))
    # Crisp snapback bevel along the rim edges (keeps top & bottom planes razor-flat!).
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0.0) > 0.7],
                    offset=0.011, segments=2, affect='EDGES', clamp_overlap=True)
    bill = finish('HeadSquash__MuleCapBill', bm, gold, grp)
    bill.data.shade_smooth()

    # --- Scarf: ONE unified plush cozy winter muffler mounted on CHEST (built per frog body!).
    # Matches refs/mule-love-more/01-anime-official-chest.png: bold wavy alternating navy & sky-blue
    # bands, resting LOW on the collarbones below the cheeks (using ONLY base_bvh, strictly narrower
    # than the head so proportions stay natural!), with a cute soft front-center V-tuck behind the
    # Yoo-hoo carton and a gentle sculpted knit wrap-crease (zero intersecting rings!).
    def build(body, tag):
        n = 56
        rings = []
        for k in range(n):
            a = -math.pi / 2 + (k / n) * math.tau
            # Shortest angular distance from front center (-pi/2)
            a_rel = ((a + math.pi / 2 + math.pi) % math.tau) - math.pi
            front_v = math.exp(-((a_rel / 0.36) ** 2))
            back = 0.5 - 0.5 * math.cos(a_rel)       # 0 front .. 1 back
            ease = back * back * (3 - 2 * back)
            sides = math.sin(a_rel) ** 2             # 1 on left/right shoulders, 0 front/back

            # Low collarbone drape: tucks gently down at the front-center V-overlap, rises softly at nape.
            z_lo = -0.22 + 0.06 * ease - 0.015 * sides + 0.025 * front_v
            z_hi = 0.055 + 0.115 * ease + 0.018 * sides - 0.045 * front_v

            # Hug ONLY the upper torso collar/neck (never the wide cheeks above z > 0.04!)
            r_neck = radius_at([body['base_bvh']], a, -0.26, 0.02, samples=4)
            r_base = r_neck + 0.026 + 0.032 * ease - 0.026 * front_v
            thick = 0.062 + 0.024 * ease + 0.012 * sides - 0.012 * front_v
            d = Vector((math.cos(a), math.sin(a), 0.0))
            zc, half_h = (z_lo + z_hi) * 0.5, (z_hi - z_lo) * 0.5
            ring = []
            for i in range(20):
                th = i / 20 * math.tau
                c, s_ = math.cos(th), math.sin(th)
                # Soft plump rounded cushion profile (tucks softly in at both top & bottom edges!)
                h = math.copysign(abs(s_) ** 0.72, s_)
                w = math.copysign(abs(c) ** 0.78, c) * thick
                # Subtle outer sculpted wrap-crease groove so it reads like a plush folded muffler
                crease = -0.014 * max(0.0, c) * math.exp(-(((s_ - 0.06) / 0.30) ** 2))
                # Gentle organic knit undulation around shoulders & back
                fold = 0.012 * math.sin(5.0 * a + 0.6) * (0.25 + 0.75 * ease) * max(0.0, c)
                # Slight soft collarbone hug at the bottom (never jutting awkwardly past the sleeves)
                drape = 0.022 * max(0.0, -h) * (0.4 + 0.6 * ease) - 0.028 * max(0.0, h)
                ring.append(Vector((0.0, 0.0, zc)) + d * (r_base + w + crease + fold + drape) + Vector((0.0, 0.0, h * half_h)))
            rings.append(ring)

        wrap = finish('Chest__MuleScarf', loft(rings, closed_loop=True), blocks, grp)
        wrap.data.shade_smooth()
        # 8 crisp alternating navy & sky-blue vertical wavy bands around the collar (~4 across front!)
        PERIOD_U[wrap.name] = 8.0
        set_uvs(wrap, lambda co: (math.atan2(co.y, co.x) / math.tau * 8.0, co.z * 2.0))

        # --- Two long broad tails hanging down the back from beneath the cozy shoulder wrap.
        tails = bmesh.new()
        for side in (-1, 1):
            a0 = math.pi / 2 - side * 0.42          # back, either side of the spine
            rows_t, cols_t = 20, 6
            grid = []
            for j in range(rows_t + 1):
                t = j / rows_t
                z = 0.06 - 1.44 * t
                width = 0.38 + 0.12 * t
                row = []
                for i in range(cols_t + 1):
                    s_ = (i / cols_t - 0.5) * width
                    a = a0 + s_ / 0.95
                    r = radius_at([body['base_bvh'], body['shorts_bvh']], a, z - 0.05, z + 0.05, samples=3)
                    r = max(r, 0.55) + 0.05 + 0.08 * t * t
                    # Angled, pointed ends like the design sheet.
                    zz = z - (0.18 * (i / cols_t if side > 0 else 1 - i / cols_t)) * smoothstep(0.85, 1.0, t)
                    row.append(Vector((math.cos(a) * r, math.sin(a) * r, zz)))
                grid.append(row)
            bt = bmesh.new()
            gv = [[bt.verts.new(p) for p in row] for row in grid]
            for j in range(rows_t):
                for i in range(cols_t):
                    bt.faces.new((gv[j][i], gv[j][i + 1], gv[j + 1][i + 1], gv[j + 1][i]))
            bm_append(tails, bt)
        tail_obj = finish('Chest__MuleScarfTails', tails, blocks, grp)
        mod = tail_obj.modifiers.new('Solidify', 'SOLIDIFY')
        mod.thickness, mod.offset = 0.036, 1.0
        apply_modifiers(tail_obj)
        tail_obj.data.shade_smooth()
        PERIOD_U[tail_obj.name] = 8.0
        set_uvs(tail_obj, lambda co: (math.atan2(co.y, co.x) / math.tau * 8.0, co.z * 2.0))

    per_body(grp, ref, build)
    return grp


# ----------------------------------------------------------------------------- 6. KND: Numbuh 3
def build_numbuh3(ref):
    """Numbuh 3's long, straight black hair: a fringe cut straight above the visor,
    the crown, and a curtain falling behind the shoulders to a straight-cut end.
    (Her oversized green sweater is the fabric shader in src/frog-outfits.js.)"""
    grp = make_group('Outfit_tv-left-on')
    hair = mat('OutfitNumbuh3Hair', '#141218', roughness=0.42, coat=0.25)
    head = ref['head_bvh']
    # Hair line: straight across just above the visor, then down the sides and
    # back of the head to where the curtain takes over.
    def pred(p):
        if p.y <= -0.05:
            return p.z > visor_line(p.x) + 0.025
        return p.z > 0.55 or (abs(p.x) > 0.72 and p.z > 0.45)
    bm = head_shell(ref, pred, gap=0.03, decimate=0.3)
    rim, _n, closed = seam_loop(bm, ref, lift=0.045, step=0.05)
    bm.free()
    if not closed:
        raise RuntimeError('hair line must be a closed loop')
    crown = crown_from_rim(ref, rim, apex=(0.0, 0.08, 1.43), rows=16, bulge=0.0, clearance=0.06)
    shell_object('HeadSquash__Numbuh3Crown', crown, 0.06, hair, grp)
    # A thick, straight-cut fringe along the front of the hair line.
    fringe = [p for p in rim if p.y < -0.05 and p.z > 1.0]
    fringe.sort(key=lambda p: p.x)
    if len(fringe) >= 4:
        path = smooth_polyline(resample(fringe, 0.03), 3)
        finish('HeadSquash__Numbuh3Fringe', bm_tube(path, 0.055, segs=12, aspect=0.7), hair, grp)
    # The curtain: a curved sheet behind the head that drops past the shoulders,
    # kept clear of the head and the shirt at every height, with soft strand
    # clumps that deepen toward a straight-cut end.
    cols, rows = 40, 24
    z_top, z_bot = 0.95, -1.02  # the top tucks under the crown's back edge (z 0.55)
    rings = []
    for j in range(rows + 1):
        t = j / rows
        z = z_top + (z_bot - z_top) * t
        row = []
        for i in range(cols + 1):
            u = i / cols
            # Behind the shoulders, narrowing as it falls so it hangs like hair, not a cape.
            a = math.radians(14 + 24 * t + (152 - 48 * t) * u)
            d = Vector((math.cos(a), math.sin(a), 0.0))
            r = 0.0
            for zz in (z - 0.08, z, z + 0.08):
                for bvh in (head, ref['base_bvh']):
                    loc, _n, _i, _d = bvh.ray_cast(Vector((0, 0.05, zz)) + d * 3.0, -d)
                    if loc is not None:
                        r = max(r, Vector((loc.x, loc.y - 0.05, 0)).length)
            clump = 0.5 + 0.5 * math.cos(u * math.tau * 9)
            r = max(r, 0.55) + 0.05 + 0.03 * t + (0.012 + 0.03 * t) * clump
            # Slightly longer strands in the middle of each clump.
            zz = z - 0.05 * clump * (t ** 4)
            row.append(Vector((d.x * r, 0.05 + d.y * r, zz)))
        rings.append(row)
    # Relax the sheet so the shirt's hem and the head's jaw do not dent it.
    for _ in range(6):
        nxt = [[p.copy() for p in row] for row in rings]
        for j in range(1, rows):
            for i in range(1, cols):
                avg = (rings[j - 1][i] + rings[j + 1][i] + rings[j][i - 1] + rings[j][i + 1]) * 0.25
                cand = rings[j][i].lerp(avg, 0.5)
                # never pull inward past the original clearance
                if Vector((cand.x, cand.y - 0.05, 0)).length >= Vector((rings[j][i].x, rings[j][i].y - 0.05, 0)).length - 1e-4:
                    nxt[j][i] = cand
        rings = nxt
    sheet = bmesh.new()
    verts = [[sheet.verts.new(p) for p in row] for row in rings]
    for j in range(rows):
        for i in range(cols):
            sheet.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
    shell_object('HeadSquash__Numbuh3Curtain', sheet, 0.06, hair, grp)
    return grp


# ----------------------------------------------------------------------------- 7. MF DOOM mask
VISOR_LOW = [(0.0, 0.70), (0.1, 0.665), (0.85, 0.665), (0.95, 0.75), (1.05, 0.86), (1.25, 1.02)]


def visor_low(x):
    """Lower edge of the cat-eye visor at lateral position x (measured from the rig)."""
    ax = abs(x)
    for (x0, z0), (x1, z1) in zip(VISOR_LOW, VISOR_LOW[1:]):
        if ax <= x1:
            return z0 + (z1 - z0) * (ax - x0) / (x1 - x0)
    return VISOR_LOW[-1][1]


def face_point(ref, x, z, lift):
    loc, n, _i, _d = ref['head_bvh'].ray_cast(Vector((x, -3.0, z)), Vector((0, 1.0, 0)))
    if loc is None:
        return None, None
    n = n.normalized()
    if n.y > 0:
        n = -n
    return loc + n * lift, n


def behind_visor(ref, p, margin):
    """True when head point p is hidden behind the visor seen from the front, or near it."""
    loc, _n, _i, d = ref['visor_bvh'].find_nearest(p)
    if loc is not None and d < margin:
        return True
    for dx, dz in ((0, 0), (margin, 0), (-margin, 0), (0, margin), (0, -margin)):
        hit, _n2, _i2, _d2 = ref['visor_bvh'].ray_cast(Vector((p.x + dx, p.y, p.z + dz)), Vector((0, -1.0, 0)), 0.6)
        if hit is not None:
            return True
    return False


def surface_path(ref, pts, lift):
    """Project guide points onto the head along its normals, lifted off the surface."""
    out = []
    for p in pts:
        loc, n, _i, _d = ref['head_bvh'].find_nearest(Vector(p))
        out.append(loc + n.normalized() * lift)
    return out


def build_doom_mask(ref):
    """MF DOOM's forged steel Gladiator mask (Madvillainy / Gladiator helmet).
    Clean sculpted brow dome dipping into the V between the lenses (the visor
    is the eye slit), bold trapezoidal nose guard, tapered cheek guards flanking
    the open mouth and chin, sculpted brow/crest/cheek ridges, flush rivets, and
    a leather head strap behind the head. Zero stray boundary wire loops."""
    grp = make_group('Outfit_slap-vinyl')
    steel = mat('OutfitDoomMaskSteel', '#969fa9', roughness=0.28, metallic=0.92, coat=0.3)
    edge_m = mat('OutfitDoomMaskEdge', '#c5ccd4', roughness=0.20, metallic=0.95)
    rivet_m = mat('OutfitDoomMaskRivet', '#4f565f', roughness=0.32, metallic=0.90)
    strap_m = mat('OutfitDoomMaskStrap', '#261e1a', roughness=0.72)
    gap, thick = 0.042, 0.072

    def pred(p):
        if abs(p.x) > 0.96 or p.z < 0.04:
            return False
        # Forehead dome sweeps cleanly over the front half of the crown; cheek guards
        # stay cleanly on the forward face and taper gracefully to twin jaw tips.
        if p.y > (0.08 if p.z > 1.05 else -0.22):
            return False
        if abs(p.x) < 0.62 and p.z < 0.37:
            return False  # open chin between the twin gladiator jaw tips
        if (p.x / 0.85) ** 2 + ((p.z - 0.366) / 0.17) ** 2 < 1.0:
            return False  # clean open mouth clearing the lips
        return not behind_visor(ref, p, 0.055)

    bm = head_shell(ref, pred, gap=gap, smooth_iters=18, decimate=0.65, keep_all=True)
    # Clean smooth steel plate (NO post-decimate that ripples metallic reflections!).
    mask_obj = shell_object('HeadSquash__DoomMask', bm, thick, steel, grp)
    sm = mask_obj.modifiers.new('Smooth', 'SMOOTH')
    sm.factor, sm.iterations = 0.5, 5
    apply_modifiers(mask_obj)
    mask_obj.data.shade_smooth()

    ridges = bmesh.new()
    # Embed ridges slightly into the outer mask skin (gap + thick - 0.004) so they fuse cleanly.
    top = gap + thick - 0.004
    # 1. Iconic central helmet crest from the brow V up over the forehead crown.
    crest = surface_path(ref, [(0.0, -0.9, 0.99), (0.0, -0.78, 1.09), (0.0, -0.62, 1.19),
                               (0.0, -0.42, 1.27), (0.0, -0.20, 1.33), (0.0, 0.02, 1.33)], top + 0.008)
    crest = smooth_polyline(resample(crest, 0.03), 2)
    n = len(crest)
    bm_append(ridges, bm_tube(crest, [0.050 - 0.024 * (i / (n - 1)) for i in range(n)], segs=12, aspect=0.55, up=Vector((1, 0, 0))))
    # 2. Symmetric forged brow plates arching cleanly ABOVE both visor lenses.
    for side in (-1, 1):
        brow = surface_path(ref, [(side * x, -0.92, z) for x, z in ((0.08, 1.04), (0.28, 1.18), (0.50, 1.27), (0.72, 1.31))], top + 0.006)
        brow = smooth_polyline(resample(brow, 0.03), 2)
        n = len(brow)
        bm_append(ridges, bm_tube(brow, [0.040 - 0.016 * (i / (n - 1)) for i in range(n)], segs=10, aspect=0.55, up=Vector((0, 0, 1))))
    # 3. Bold sculpted trapezoidal nose guard from lens bridge down to just above the upper lip.
    nose = surface_path(ref, [(0.0, -0.98, z) for z in (0.68, 0.64, 0.60, 0.57)], top + 0.014)
    bm_append(ridges, bm_tube(nose, [0.058, 0.068, 0.070, 0.050], segs=12, aspect=0.52, up=Vector((0, 1, 0))))
    # 4. Crisp symmetric cheek ridges hugging the outer steel cheek plates (clear of the mouth!).
    for side in (-1, 1):
        cheek = surface_path(ref, [(side * x, -0.70, z) for x, z in ((0.76, 0.56), (0.88, 0.45), (0.93, 0.30), (0.89, 0.16))], top)
        cheek = smooth_polyline(resample(cheek, 0.03), 2)
        n = len(cheek)
        bm_append(ridges, bm_tube(cheek, [0.024 * (1 - 0.40 * (i / (n - 1)) ** 2) + 0.01 for i in range(n)], segs=8))
    finish('HeadSquash__DoomMaskRidges', ridges, edge_m, grp)

    rivets = bmesh.new()
    for x, z in ((0.42, 1.28), (-0.42, 1.28), (0.88, 0.52), (-0.88, 0.52), (0.74, 0.16), (-0.74, 0.16)):
        p, nrm = face_point(ref, x, z, gap + thick - 0.004)
        if p is not None and not behind_visor(ref, p, 0.055):
            rot = nrm.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            bm_append(rivets, bm_sphere(0.032, 12, 8, scale=(1, 1, 0.52)), Matrix.Translation(p) @ rot)
    # Iconic horizontal temple spikes at ear/temple level (refs/doom/replica_ebay_metal_1.jpg).
    for side in (-1, 1):
        p_t, n_t = face_point(ref, side * 0.90, 0.58, gap + thick - 0.006)
        if p_t is not None:
            spike_dir = Vector((side * 0.96, -0.22, 0.06)).normalized()
            spike_pts = [p_t - spike_dir * 0.02, p_t + spike_dir * 0.05, p_t + spike_dir * 0.18]
            bm_append(rivets, bm_tube(spike_pts, [0.055, 0.048, 0.008], segs=10))
    finish('HeadSquash__DoomMaskRivets', rivets, rivet_m, grp)

    # Iconic ruby-red diamond brow gem seated proudly on the center forehead crest (refs/doom/spec.md).
    gem_m = mat('OutfitDoomMaskGem', '#cc162c', roughness=0.14, metallic=0.1, coat=0.85)
    p_gem, n_gem = face_point(ref, 0.0, 1.05, gap + thick + 0.044)
    if p_gem is not None:
        rot_g = n_gem.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        gem_bm = bm_sphere(0.066, 4, 3, scale=(0.82, 1.18, 0.45))
        finish('HeadSquash__DoomMaskGem', bm_append(bmesh.new(), gem_bm, Matrix.Translation(p_gem) @ rot_g), gem_m, grp, smooth=False)

    # Leather strap round the back of the head from temple to temple.
    strap = []
    for k in range(25):
        a = math.radians(-10 + k * (200 / 24))
        d = Vector((math.cos(a), math.sin(a), 0.0))
        loc, nrm, _i, _d = ref['head_bvh'].ray_cast(Vector((0, 0, 1.00)) + d * 3.0, -d)
        if loc is not None:
            strap.append(loc + nrm.normalized() * 0.028)
    if len(strap) > 4:
        strap = smooth_polyline(strap, 2)
        flat = [ref['head_bvh'].find_nearest(p)[1].normalized() for p in strap]
        finish('HeadSquash__DoomMaskStrap', bm_tube(strap, 0.056, segs=10, aspect=0.35, flat=flat), strap_m, grp)
    return grp


# ----------------------------------------------------------------------------- 8. SM64 cap
def build_cap(ref):
    grp = make_group('Outfit_castle-baile')
    red = mat('OutfitCapRed', '#d3211f', roughness=0.55)
    white = mat('OutfitCapEmblem', '#f7f5ef', roughness=0.5)

    bm = head_shell(ref, cap_pred(0.035, 0.92), gap=0.03, decimate=0.3)
    rim, _n, closed = seam_loop(bm, ref, lift=0.045, step=0.055)
    seam, _n2, _c = seam_loop(bm, ref, lift=0.07, step=0.04)
    bm.free()
    if not closed:
        raise RuntimeError('cap hat line must be a closed loop')
    crown = shell_object('HeadSquash__CapCrown', crown_from_rim(ref, rim, apex=(0.0, 0.12, 1.62), rows=14, bulge=0.05), 0.05, red, grp)
    finish('HeadSquash__CapSeam', bm_tube(seam, 0.032, segs=8, closed=True), red, grp)
    finish('HeadSquash__CapButton', bm_sphere(0.055, 16, 10, scale=(1, 1, 0.6), center=(0.0, 0.12, 1.665)), red, grp)
    # Bill: short, curved plate out over the visor from the front of the hat line.
    front = min((p for p in rim if abs(p.x) < 0.12), key=lambda p: p.y)
    bm = bmesh.new()
    cols, rows = 24, 6
    top_g, bot_g = [], []
    for j in range(rows + 1):
        t = j / rows
        trow, brow = [], []
        for i in range(cols + 1):
            u = i / cols * 2 - 1
            half = 0.56 * math.sqrt(max(0.0, 1 - (t * 0.92) ** 2)) + 0.03
            x = u * half
            y = front.y + 0.05 - 0.48 * t
            z = front.z + 0.045 - 0.03 * t - 0.08 * (u * u) * t
            trow.append(bm.verts.new((x, y, z)))
            brow.append(bm.verts.new((x, y, z - 0.035)))
        top_g.append(trow)
        bot_g.append(brow)
    for j in range(rows):
        for i in range(cols):
            bm.faces.new((top_g[j][i], top_g[j][i + 1], top_g[j + 1][i + 1], top_g[j + 1][i]))
            bm.faces.new((bot_g[j + 1][i], bot_g[j + 1][i + 1], bot_g[j][i + 1], bot_g[j][i]))
    for j in range(rows):
        for g in ((0, 0), (cols, cols)):
            i = g[0]
            bm.faces.new((top_g[j][i], top_g[j + 1][i], bot_g[j + 1][i], bot_g[j][i]))
    for i in range(cols):
        bm.faces.new((top_g[rows][i], top_g[rows][i + 1], bot_g[rows][i + 1], bot_g[rows][i]))
        bm.faces.new((bot_g[0][i], bot_g[0][i + 1], top_g[0][i + 1], top_g[0][i]))
    finish('HeadSquash__CapBill', bm, red, grp).data.shade_smooth()
    # The white roundel with the red M, facing forward on the crown front.
    loc, n = ray_frame(crown, (0.0, -3.0, front.z + 0.17), (0, 1.0, 0.0))
    c = loc + n * 0.004
    rot = n.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    disc = bmesh.new()
    bmesh.ops.create_cone(disc, cap_ends=True, cap_tris=False, segments=36, radius1=0.185, radius2=0.185, depth=0.022)
    finish('HeadSquash__CapEmblem', bm_append(bmesh.new(), disc, Matrix.Translation(c) @ rot), white, grp)
    outline = [(-0.5, -0.5), (-0.5, 0.5), (-0.26, 0.5), (0.0, 0.1), (0.26, 0.5), (0.5, 0.5), (0.5, -0.5),
               (0.28, -0.5), (0.28, 0.12), (0.05, -0.22), (-0.05, -0.22), (-0.28, 0.12), (-0.28, -0.5)]
    letter = bmesh.new()
    size = 0.2
    front_v = [letter.verts.new((x * size, y * size, 0.027)) for x, y in outline]
    back_v = [letter.verts.new((x * size, y * size, 0.008)) for x, y in outline]
    letter.faces.new(front_v)
    letter.faces.new(list(reversed(back_v)))
    for k in range(len(outline)):
        kn = (k + 1) % len(outline)
        letter.faces.new((front_v[k], back_v[k], back_v[kn], front_v[kn]))
    bmesh.ops.triangulate(letter, faces=letter.faces[:], quad_method='BEAUTY', ngon_method='EAR_CLIP')
    finish('HeadSquash__CapLetter', bm_append(bmesh.new(), letter, Matrix.Translation(c) @ rot), red, grp, smooth=False)
    build_mustache(ref, grp)
    return grp


def build_mustache(ref, grp):
    """A big, bushy plumber's mustache between the lips and the visor."""
    hair = mat('OutfitMustache', '#2a1a13', roughness=0.7)
    lobes = bmesh.new()
    for x in (-0.68, -0.54, -0.38, -0.21, -0.07, 0.07, 0.21, 0.38, 0.54, 0.68):
        ax = abs(x) / 0.68
        z = 0.585 - 0.085 * ax ** 2
        p, n = face_point(ref, x, z, 0.06)
        if p is None:
            continue
        r = 0.122 - 0.03 * ax
        yaw = math.atan2(n.x, -n.y)
        rot = Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(math.copysign(0.38 * ax, x), 4, 'Y')
        bm_append(lobes, bm_sphere(r, 18, 12, scale=(1.25, 0.72, 0.54)), Matrix.Translation(p) @ rot)
    finish('HeadSquash__Mustache', lobes, hair, grp)


# ----------------------------------------------------------------------------- checks
def clearance_report(ref):
    """Closest approach of every head accessory to the visor and the lips (must stay > 0)."""
    report = {}
    dg = bpy.context.evaluated_depsgraph_get()
    for obj in outfits_collection().objects:
        if obj.type != 'MESH' or not obj.name.startswith('HeadSquash__'):
            continue
        ev = obj.evaluated_get(dg)
        me = ev.to_mesh()
        best = {'visor': 9.0, 'lips': 9.0, 'drink': 9.0}
        for v in me.vertices:
            co = ev.matrix_world @ v.co
            for key, bvh in (('visor', ref['visor_bvh']), ('lips', ref['lips_bvh']), ('drink', ref['drink_bvh'])):
                loc, _n, _i, d = bvh.find_nearest(co)
                if loc is not None:
                    best[key] = min(best[key], d)
        ev.to_mesh_clear()
        report[obj.name] = {k: round(v, 4) for k, v in best.items()}
    return report


def triangle_count():
    total = 0
    for obj in outfits_collection().objects:
        if obj.type == 'MESH':
            obj.data.calc_loop_triangles()
            total += len(obj.data.loop_triangles)
    return total


# ----------------------------------------------------------------------------- previews
def render_previews(roots):
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(FROG))
    frog = [o for o in bpy.data.objects if o not in before]
    for o in frog:
        # The importer's bone-display icosphere is not part of the frog.
        if o.name.startswith(('ChatBubble', 'Icosphere')) or o.type == 'CAMERA':
            o.hide_render = True
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 720, 900
    if not scene.world:
        scene.world = bpy.data.worlds.new('OutfitPreviewWorld')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.80, 0.83, 0.87, 1)
    cam = bpy.data.objects.new('OutfitCam', bpy.data.cameras.new('OutfitCam'))
    cam.data.lens = 60
    scene.collection.objects.link(cam)
    scene.camera = cam

    def look(obj, loc, target):
        obj.location = Vector(loc)
        obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

    lights = []
    for nm, loc, en in (('OKey', (-4, -6, 5), 900), ('OFill', (5, -5, 2), 420), ('ORim', (0, 6, 5), 650)):
        ld = bpy.data.lights.new(nm, 'AREA')
        ld.energy, ld.size = en, 4
        lo = bpy.data.objects.new(nm, ld)
        scene.collection.objects.link(lo)
        look(lo, loc, (0, 0, -0.4))
        lights.append(lo)
    views = {'front': ((0, -10.5, 1.2), (0, 0, -0.3)), 'three4': ((6.5, -7.5, 2.4), (0, 0, -0.3))}
    for r in roots:
        for other in roots:
            hide = other is not r
            for ch in other.children:
                ch.hide_render = hide
        is_feet = r.name == 'Outfit_last-call'
        for name, (loc, tgt) in views.items():
            if is_feet:
                loc = (loc[0], loc[1], loc[2] - 1.0)
                tgt = (0, 0, -1.2)
            look(cam, loc, tgt)
            scene.render.filepath = str(PREVIEW_DIR / f'{r.name}_{name}.png')
            bpy.ops.render.render(write_still=True)
    for r in roots:
        for ch in r.children:
            ch.hide_render = False
    for o in frog + lights + [cam]:
        bpy.data.objects.remove(o, do_unlink=True)


# ----------------------------------------------------------------------------- main
def export_glb():
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in outfits_collection().objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT),
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_extras=True,
    )
    return OUTPUT.stat().st_size


BUILTIN = {
    'slap-vinyl': lambda ref: build_doom_mask(ref),
    'ooo-dusk': lambda ref: build_finn(ref),
    'chowder-swirl': lambda ref: build_chowder(ref),
    'last-call': lambda ref: build_geta(ref),
    'transmutation': lambda ref: build_ed(ref),
    'flat-sunshine': lambda ref: build_mule_love(ref),
    'tv-left-on': lambda ref: build_numbuh3(ref),
    'castle-baile': lambda ref: build_cap(ref),
}


def build_outfit(effect, ref):
    """A parts/ module (if present) replaces the built-in builder for its world."""
    part = load_part(PART_FOR_EFFECT[effect]) if effect in PART_FOR_EFFECT else None
    group = part.build(sys.modules[__name__], ref) if part else BUILTIN[effect](ref)
    if group is None or group.name != f'Outfit_{effect}':
        raise RuntimeError(f'{effect}: builder must return the Outfit_{effect} group')
    return group


def build_all(only=None):
    reset_scene()
    ref = load_reference()
    roots = [build_outfit(effect, ref) for effect in BUILTIN if only is None or effect in only]
    for r in roots:
        r['geta_lift'] = GETA_LIFT if r.name == 'Outfit_last-call' else 0.0
    return ref, roots


def main(preview=None):
    preview = ('--preview' in ARGS) if preview is None else preview
    ref, roots = build_all()
    report = clearance_report(ref)
    tris = triangle_count()
    size = export_glb()
    if preview:
        render_previews(roots)
    print(f'FROG_OUTFITS_EXPORTED {OUTPUT} ({size:,} bytes, {tris:,} triangles)')
    print('VISOR_CLEARANCE', report)
    return {'bytes': size, 'triangles': tris, 'visor_clearance': report}


if __name__ == '__main__':
    main()
