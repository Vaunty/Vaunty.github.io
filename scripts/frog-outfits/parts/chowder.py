"""Chowder (Cartoon Network) for the 'chowder-swirl' world: his purple two-peaked hat.

build(lib, ref) -> Outfit_chowder-swirl. Head-only, so it is built once.

References (scratchpad refs/chowder-more/, sources.md): 05-utensils-front.png (drawn
front), 12-episode-hat-fit.png (fit on the brow), 01/02 (Youtooz vinyl rear and
profile), 04 (rear band), 11 (scalloped peaks and a tuft cluster).

Shape, from those references:
* A hat line that sits LOW: just over the visor in front, lower on the temples and
  well down the back of the skull (bare head below it, high above the collar).
* One narrow, flattened band hugging the skull along that line.
* The crown follows the skull (no mushroom overhang) and rises, about head width,
  into two tall, tapering lobes in a V with a deep rounded valley between them.
* Each lobe is a smooth tapering core with soft scallop arcs displaced round it
  (deepest on the front-view outline, staggered outer vs inner like a drawn cloud);
  each ends in three distinct rounded finger tufts.
Pieces: HeadSquash__ChowderHatBand (the band) and HeadSquash__ChowderHat (crown,
lobes and tufts as one metaball surface, decimated to HAT_TRIS). Both are pushed
off the head and >= VISOR_MARGIN off the visor after decimation.
The material is named ChowderDamaskMat: at runtime src/hero.js swaps it for the
screen-locked damask that also dresses his tunic.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

META_SURFACE = 0.574      # visible radius / element radius (stiffness 2, threshold 0.6)

# ----------------------------------------------------------------------------- tuning
BAND_R = 0.09             # band roll radius (across the band)
BAND_ASPECT = 0.72        # flattened against the skull
BAND_SINK = 1.0           # band centre this many short radii off the skin
VISOR_MARGIN = 0.04       # final clearance to the visor
LINE_FRONT = 1.08         # hat line height, front centre (raised automatically near the visor)
LINE_SIDE = 1.05          # on the temples
LINE_BACK = 0.97          # at the back of the skull
LOBE_A = (0.36, 0.08, 1.30)   # lobe axis start (x mirrored)
LOBE_B = (0.74, 0.17, 2.16)   # lobe axis end (top of the last roll)
LOBE_R0, LOBE_R1 = 0.40, 0.29   # lobe core radius across the lobe, base -> tip
LOBE_DEPTH = 0.78               # core radius front-to-back / across
SCALLOP_STEP = 0.235            # scallop period along the lobe
SCALLOP_EDGE = 0.066            # scallop height on the front-view outline (outer/inner edge)
SCALLOP_FACE = 0.016            # ... on the front and back faces
SCALLOP_TILT = 0.06             # staggers outer vs inner scallops by half a period
FINGER_SPREAD = 58.0            # degrees between the side fingers and the middle one
FINGER_LEN = 0.21
FINGER_R = 0.096
HAT_TRIS = 9400


def smoothstep(e0, e1, x):
    t = min(max((x - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def azimuth(p):
    """0 = straight ahead (-y), +90 deg = the frog's left (+x)."""
    return math.atan2(p.x, -p.y)


# ----------------------------------------------------------------------------- hat line
def head_point(ref, az, z):
    d = Vector((math.sin(az), -math.cos(az), 0.0))
    loc, _n, _i, _d = ref['head_bvh'].ray_cast(Vector((0.0, 0.0, z)) + d * 3.0, -d)
    if loc is None:
        return None, None
    loc2, n, _i, _d = ref['head_bvh'].find_nearest(loc)
    return loc2, n.normalized()


def target_z(az):
    c = math.cos(az)
    front = max(c, 0.0)
    back = max(-c, 0.0)
    return LINE_SIDE + (LINE_FRONT - LINE_SIDE) * front ** 1.5 - (LINE_SIDE - LINE_BACK) * back ** 1.2


def hat_line(ref, n=120):
    """Per-azimuth hat-line heights, raised where the band would come near the visor."""
    visor = ref['visor_bvh']
    off = BAND_R * BAND_ASPECT * BAND_SINK
    need = BAND_R + VISOR_MARGIN + 0.035
    zs = []
    for k in range(n):
        az = k / n * math.tau
        z = target_z(az)
        for _ in range(40):
            p, nn = head_point(ref, az, z)
            c = p + nn * off
            loc, _vn, _i, d = visor.find_nearest(c)
            if loc is None or d >= need:
                break
            z += 0.01
        zs.append(z)
    req = zs[:]
    # dilate the visor raise a little, then smooth, never dropping below the requirement
    zs = [max(req[(k + j) % n] for j in range(-1, 2)) for k in range(n)]
    for _ in range(6):
        zs = [0.25 * zs[k - 1] + 0.5 * zs[k] + 0.25 * zs[(k + 1) % n] for k in range(n)]
        zs = [max(a, b) for a, b in zip(zs, req)]
    return zs


def line_at(zs, az):
    n = len(zs)
    f = (az % math.tau) / math.tau * n
    i = int(f) % n
    t = f - int(f)
    return zs[i] * (1 - t) + zs[(i + 1) % n] * t


# ----------------------------------------------------------------------------- metaballs
def meta_bmesh(elements, res):
    """elements: (kind, centre, radius, size(xyz) or None, rotation quaternion or None)."""
    mb = bpy.data.metaballs.new('ChowderMeta')
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = 0.6
    for kind, centre, radius, size, rot in elements:
        el = mb.elements.new(type=kind)
        el.co = Vector(centre)
        el.radius = radius / META_SURFACE
        if size is not None:
            el.size_x, el.size_y, el.size_z = size
        if rot is not None:
            el.rotation = rot
    obj = bpy.data.objects.new('ChowderMetaObj', mb)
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


def ball(c, r):
    return ('BALL', tuple(c), r, None, None)


def ellipsoid(c, r, size, axis_z):
    """Ellipsoid whose local z axis points along axis_z."""
    q = Vector(axis_z).normalized().to_track_quat('Z', 'Y')
    return ('ELLIPSOID', tuple(c), r, size, q)


def crown_elements(ref, zs):
    """Small balls sitting ON the skull above the hat line: a skin-tight crown."""
    verts, _faces = ref['Head']
    picked = []
    for v in verts:
        p = Vector(v)
        if p.z < 0.6:
            continue
        if p.z < line_at(zs, azimuth(p)) + 0.07:
            continue
        if all((p - q).length > 0.09 for q in picked):
            picked.append(p)
    out = []
    for p in picked:
        loc, n, _i, _d = ref['head_bvh'].find_nearest(p)
        out.append(ball(loc, 0.115))
    return out


def lobe_elements(side):
    """A fat, smooth, tapering lobe core plus three finger tufts (scallops are
    displaced onto it afterwards by scallop())."""
    a = Vector((side * LOBE_A[0], LOBE_A[1], LOBE_A[2]))
    b = Vector((side * LOBE_B[0], LOBE_B[1], LOBE_B[2]))
    axis = (b - a).normalized()
    outward = Vector((side, 0.0, 0.0))
    perp = (outward - axis * outward.dot(axis)).normalized()      # across the lobe, outward
    depth = axis.cross(perp).normalized()                          # front-back
    if depth.y > 0:
        depth = -depth                                             # points to the front (-y)
    # smooth tapering core: ellipsoids flattened front-to-back (local x=perp, y=depth, z=axis)
    frame = Matrix((perp, depth, axis)).transposed().to_quaternion()
    out = []
    steps = 12
    for k in range(steps + 1):
        t = k / steps
        r = (LOBE_R0 + (LOBE_R1 - LOBE_R0) * t) * 0.86
        out.append(('ELLIPSOID', tuple(a.lerp(b, t)), r, (1.0, LOBE_DEPTH, 1.0), frame))
    # three finger tufts on the top, fanned in the lobe's (front-facing) plane
    tip = b + axis * (LOBE_R1 * 0.64)
    tips = []
    for spread in (-FINGER_SPREAD, 0.0, FINGER_SPREAD):
        s = math.radians(spread)
        d = (axis * math.cos(s) + perp * math.sin(s)).normalized()
        length = FINGER_LEN * (1.15 if spread == 0.0 else 1.0)
        base = tip + d * 0.02
        out.append(ball(base, FINGER_R * 0.85))
        out.append(ball(base + d * length * 0.5, FINGER_R * 0.82))
        end = base + d * length
        out.append(ball(end, FINGER_R * 1.05))
        tips.append(end)
    return out, a, b, tips, perp, depth


def scallop(obj, lobes):
    """Clean drawn scallops on the lobes: soft arcs meeting in creases, running round
    each lobe, tilted so the outer and inner outlines alternate like a drawn cloud.
    Strongest on the front-view outline, gentler on the front and back faces."""
    me = obj.data
    moves = []
    for v in me.vertices:
        side = 1 if v.co.x >= 0 else -1
        _s, a, b, perp, depth = lobes[0] if lobes[0][0] == side else lobes[1]
        axis = b - a
        L = axis.length
        axis = axis / L
        rel = v.co - a
        t = rel.dot(axis) / L
        if t < -0.05 or t > 1.0:
            continue
        radial = rel - axis * rel.dot(axis)
        if radial.length < 1e-6:
            continue
        radial.normalize()
        c_out = radial.dot(perp)              # +1 outer edge, -1 inner edge
        u = (t * L + SCALLOP_TILT * c_out) / SCALLOP_STEP
        f = u - math.floor(u)
        arc = math.sqrt(max(0.0, 1.0 - (2.0 * f - 1.0) ** 2))
        h = SCALLOP_FACE + (SCALLOP_EDGE - SCALLOP_FACE) * abs(c_out) ** 1.5
        # fade in above the crown, out under the finger tufts, and in the valley between lobes
        w = smoothstep(-0.05, 0.12, t) * (1.0 - smoothstep(0.88, 1.0, t))
        if c_out < 0:
            w *= smoothstep(1.55, 1.75, v.co.z)
        moves.append((v, Vector(v.normal) * (h * (arc - 0.55) * w)))
    for v, m in moves:
        v.co += m
    me.update()


# ----------------------------------------------------------------------------- clean-up passes
def push_off_head(ref, verts, gap):
    hb = ref['head_bvh']
    for v in verts:
        loc, n, _i, d = hb.find_nearest(v.co)
        if loc is None:
            continue
        n = n.normalized()
        if (v.co - loc).dot(n) < gap:
            v.co = loc + n * gap


def push_off_visor(ref, verts, margin, iters=4):
    vb = ref['visor_bvh']
    for _ in range(iters):
        moved = 0
        for v in verts:
            loc, n, _i, d = vb.find_nearest(v.co)
            if loc is None or d >= margin:
                continue
            away = v.co - loc
            if away.length < 1e-6 or away.dot(n) < 0 and d < 0.02:
                away = Vector((0.0, 0.3, 1.0))
            away.normalize()
            # bias the push upward/back so the hat lifts off the frame instead of denting sideways
            away = (away + Vector((0.0, 0.25, 0.8))).normalized()
            v.co += away * (margin - d + 0.004)
            moved += 1
        if not moved:
            break


def build(lib, ref):
    grp = lib.make_group('Outfit_chowder-swirl')
    felt = lib.mat('ChowderDamaskMat', '#521060', roughness=0.9)
    zs = hat_line(ref, 96)
    head_bvh = ref['head_bvh']

    # --- band: a narrow flattened roll on the hat line
    pts, nrm = [], []
    off = BAND_R * BAND_ASPECT * BAND_SINK
    n = len(zs)
    for k in range(n):
        az = k / n * math.tau
        p, nn = head_point(ref, az, zs[k])
        pts.append(p + nn * off)
        nrm.append(nn)
    pts = lib.smooth_polyline(pts, 3, closed=True)
    band = lib.bm_tube(pts, BAND_R, segs=10, closed=True, aspect=BAND_ASPECT, flat=nrm)
    push_off_head(ref, band.verts, 0.006)
    band_obj = lib.finish('HeadSquash__ChowderHatBand', band, felt, grp)
    push_off_visor(ref, band_obj.data.vertices, VISOR_MARGIN)
    band_obj.data.update()

    # --- crown + lobes + finger tufts as one soft metaball body
    elements = crown_elements(ref, zs)
    lobes = []
    # a central mass that fills the crown up to the valley floor between the lobes
    elements.append(ellipsoid((0.0, 0.02, 1.40), 0.40, (1.40, 1.15, 0.90), (0, 0, 1)))
    # round the bottom of the valley into a soft U
    elements.append(ball((0.0, 0.10, 1.60), 0.22))
    for side in (-1, 1):
        els, a, b, tips, perp, depth = lobe_elements(side)
        elements += els
        lobes.append((side, a, b, perp, depth))
    hat = meta_bmesh(elements, res=0.028)

    # drop the hidden inner skin (deep inside the head)
    dead = []
    for v in hat.verts:
        loc, nn, _i, d = head_bvh.find_nearest(v.co)
        if loc is not None and (v.co - loc).dot(nn) < -0.03:
            dead.append(v)
    bmesh.ops.delete(hat, geom=dead, context='VERTS')
    # anything that sags below the hat line is pulled tight onto the skull, under the band
    for v in hat.verts:
        if v.co.z < line_at(zs, azimuth(v.co)) + 0.01:
            loc, nn, _i, d = head_bvh.find_nearest(v.co)
            if loc is not None and d < 0.35:
                v.co = loc + nn.normalized() * 0.012
    obj = lib.finish('HeadSquash__ChowderHat', hat, felt, grp)
    sm = obj.modifiers.new('Smooth', 'SMOOTH')
    sm.factor, sm.iterations = 0.6, 4
    lib.apply_modifiers(obj)
    scallop(obj, lobes)
    sm = obj.modifiers.new('Smooth', 'SMOOTH')
    sm.factor, sm.iterations = 0.5, 1
    lib.apply_modifiers(obj)
    obj.data.calc_loop_triangles()
    tris = len(obj.data.loop_triangles)
    if tris > HAT_TRIS:
        lib.decimated(obj, HAT_TRIS / tris)
    # final fit, after decimation: off the head, clear of the visor
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    push_off_head(ref, bm.verts, 0.008)
    push_off_visor(ref, bm.verts, VISOR_MARGIN)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    obj.data.shade_smooth()
    return grp
