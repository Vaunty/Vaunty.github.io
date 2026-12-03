"""MF DOOM's metal mask for the 'slap-vinyl' world.

build(lib, ref) -> Outfit_slap-vinyl. Every piece is head-only (HeadSquash__), built once.

Reference truth (scratchpad refs/doom/, sources.md): the original mask at The Strong
museum (mask_museum_strong_display.jpg), the Madvillainy cover, the CC line art and
live photos. The mask is ONE continuous steel plate:

* Plate (HeadSquash__DoomMask): a head-fitted shell that runs UNDER the frog's red
  cat-eye glasses, like DOOM wearing shades over his mask. It covers the whole crown
  well back over the head, the forehead, the gap between the lenses, the temples behind
  the visor wings and the cheeks, and leaves the mouth slot and chin open. The outer skin is
  sculpted: a gable keel rises to a peak over the forehead (the museum mask's pointed
  top), and two angry-brow ridges run from the temples down into a V between the lenses.
* Rim (HeadSquash__DoomMaskRim): a rolled bead along every visible cut edge
  (back edge, mouth slot, cheek edges), in darker worn steel.
* Nose guard (HeadSquash__DoomMaskNose): a raised pentagonal plate with a centre crease,
  from under the visor bridge down to a point just above the upper lip.
* Prongs (HeadSquash__DoomMaskProngs): the signature feature. A creased cheek ridge starts
  under each visor wing, sweeps down the cheek beside the mouth and becomes a long flat
  prong that hangs straight down past the jaw and ends in a chisel point.
* Spikes (HeadSquash__DoomMaskSpikes): short conical spikes at the outer ends of the
  brow, above the visor wing tips, each on a rivet washer, plus rivets on the prongs.
* Strap (HeadSquash__DoomMaskStrap): a leather strap low round the back of the head,
  tucked under the plate's side edges.
No gem: the museum original and the Madvillainy mask have none.
"""
import math

import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

# ----------------------------------------------------------------------------- tuning
GAP = 0.040            # clearance between skin and the plate's inner face
THICK = 0.060          # plate thickness (the sheet is the outer skin; the rolled bead shows the depth)
DECIMATE = 0.50
CENTER = Vector((0.0, 0.0, 0.62))

KEEL_H = 0.25          # extra height of the forehead peak
KEEL_W = 0.56          # half width of the gable keel
BROW_H = 0.055         # angry-brow ledge height
BROW_W_LO, BROW_W_HI = 0.050, 0.130   # ledge falloff below (toward the lenses) / above
# Brow ridge guide (x, y, z) near the head; mirrored. Starts at the V between the lenses.
BROW_GUIDE = [(0.0, -0.74, 0.90), (0.10, -0.72, 0.95), (0.20, -0.67, 1.03), (0.32, -0.60, 1.13),
              (0.45, -0.52, 1.21), (0.58, -0.40, 1.27), (0.68, -0.24, 1.30), (0.74, -0.06, 1.29)]

RIM_R = 0.034
EDGE_HUG = 0.062       # the sheet drops this much toward the skin at its back/lower edges
LIP_KEEP = 0.022
CHEEK_X = 0.80         # side cheek plates start outside the mouth corners (lips reach x 0.756)
STEEL = ('#8b8984', 0.34, 0.95)      # brushed gunmetal silver (museum mid tone #7d7771 lifted for the studio)
EDGE = ('#6a6862', 0.36, 0.95)       # rolled edges, a shade darker (spec.md worn edges #5a5e66)
RIVET = ('#4f545b', 0.30, 0.95)
LEATHER = ('#2a201b', 0.72, 0.0)


def smoothstep(e0, e1, x):
    t = min(max((x - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def head_frame(ref, co):
    """Nearest head point and outward normal."""
    loc, n, _i, _d = ref['head_bvh'].find_nearest(co)
    n = n.normalized()
    if n.dot(loc - CENTER) < 0:
        n = -n
    return loc, n


# ----------------------------------------------------------------------------- plate region
def y_back(z):
    """Back edge of the plate: well back over the crown, sweeping forward to the cheeks."""
    return -0.10 + 0.68 * smoothstep(0.30, 1.10, z)


def z_low(y):
    """Lowest edge of the side cheek plates (they leave into the prongs at the front)."""
    return 0.17 + 0.24 * smoothstep(-0.50, 0.0, y)


def plate_pred(lib, ref):
    visor = ref['visor_bvh']

    def pred(p):
        if p.y > y_back(p.z) or p.z < z_low(p.y):
            return False
        if abs(p.x) < CHEEK_X and p.z < lib.visor_low(p.x) + 0.02:
            return False  # the lower face belongs to the cheek band, nose guard and mouth
        _loc, n = head_frame(ref, p)
        hit, _n, _i, d = visor.find_nearest(p + n * (GAP + THICK))
        return not (hit is not None and d < 0.05)
    return pred


def nearest_on(p, pts):
    best, bq = 9.0, None
    for a, b in zip(pts, pts[1:]):
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
        q = a + ab * t
        d = (p - q).length
        if d < best:
            best, bq = d, q
    return best, bq


def sculpt_height(loc, brow_l, brow_r):
    """Extra outward height of the plate at head point loc."""
    ax = math.sqrt(loc.x * loc.x + 0.022 ** 2) - 0.022          # soft |x|: a crisp but clean crease
    g = max(0.0, 1.0 - ax / KEEL_W) ** 1.2
    a = KEEL_H * smoothstep(0.92, 1.22, loc.z) * (1.0 - smoothstep(-0.05, 0.50, loc.y))
    a += 0.03 * smoothstep(0.88, 1.02, loc.z) * (1.0 - smoothstep(0.0, 0.3, loc.y))
    h = a * g
    d, q = min(nearest_on(loc, brow_l), nearest_on(loc, brow_r), key=lambda r: r[0])
    w = BROW_W_LO if loc.z < q.z else BROW_W_HI
    if d < w:
        h += BROW_H * (1.0 - (d / w) ** 2) ** 2
    # Hug the skin along the back and lower cut edges: no overhang to see under.
    hug = max(smoothstep(0.22, 0.0, y_back(loc.z) - loc.y), smoothstep(0.14, 0.0, loc.z - z_low(loc.y)))
    return h - EDGE_HUG * hug


def brow_curves(lib, ref):
    guide = [head_frame(ref, Vector(p))[0] for p in BROW_GUIDE]
    brow_r = lib.smooth_polyline(lib.resample(guide, 0.03), 3)
    return [Vector((-p.x, p.y, p.z)) for p in brow_r], brow_r


def build_brow(lib, ref, grp, plate, edge_m):
    """Beaded angry-brow V riding the sculpted ridge: it dips to a point between the lenses."""
    brow_l, brow_r = brow_curves(lib, ref)
    line = list(reversed(brow_l)) + brow_r[1:]
    bvh = mesh_bvh(plate)
    pts = []
    for p in line:
        _loc, n = head_frame(ref, p)
        hit, hn, _i, _d = bvh.ray_cast(p + n * 0.6, -n)
        if hit is not None:
            pts.append(hit + n * 0.012)
    pts = lib.smooth_polyline(lib.resample(pts, 0.04), 3)
    n_pts = len(pts)
    radii = [0.030 - 0.012 * abs(2 * i / (n_pts - 1) - 1) ** 2 for i in range(n_pts)]
    return lib.finish('HeadSquash__DoomMaskBrow', lib.bm_tube(pts, radii, segs=7), edge_m, grp)


def build_plate(lib, ref, grp, steel):
    bm = lib.head_shell(ref, plate_pred(lib, ref), gap=GAP + THICK, smooth_iters=24, decimate=DECIMATE, keep_all=True)
    brow_l, brow_r = brow_curves(lib, ref)
    bm.verts.ensure_lookup_table()
    hs = {}
    for v in bm.verts:
        loc, _n = head_frame(ref, v.co)
        hs[v] = sculpt_height(loc, brow_l, brow_r)
    for _ in range(4):  # relax the height field so the decimated mesh stays smooth
        hs = {v: 0.5 * h + 0.5 * sum(hs[e.other_vert(v)] for e in v.link_edges) / max(len(v.link_edges), 1)
              for v, h in hs.items()}
    for v, h in hs.items():
        v.co = v.co + (v.co - CENTER).normalized() * h
    chains = lib.boundary_loops(bm)
    # Smoothing weights: the cut edge is pinned (an open sheet's edge would shrink), ramping
    # up over two rings so the edge stays where the region put it.
    edge0 = {v for v in bm.verts if v.is_boundary}
    edge1 = {e.other_vert(v) for v in edge0 for e in v.link_edges} - edge0
    edge2 = {e.other_vert(v) for v in edge1 for e in v.link_edges} - edge0 - edge1
    bm.verts.index_update()
    weights = [0.0 if v in edge0 else 0.35 if v in edge1 else 0.7 if v in edge2 else 1.0 for v in bm.verts]
    obj = lib.finish('HeadSquash__DoomMask', bm, steel, grp)
    vg = obj.vertex_groups.new(name='smooth')
    for i, w in enumerate(weights):
        vg.add([i], w, 'REPLACE')
    sm = obj.modifiers.new('Smooth', 'SMOOTH')
    sm.factor, sm.iterations = 0.6, 6
    sm.vertex_group = 'smooth'
    lib.apply_modifiers(obj)
    obj.vertex_groups.clear()
    me = obj.data
    me.shade_smooth()
    # Outward normals (the sheet is single sided; the material renders both faces).
    out = sum(((obj.matrix_world @ p.center) - CENTER).dot(p.normal) for p in me.polygons)
    if out < 0:
        me.flip_normals()
    return obj, chains


def hidden_by_visor(ref, p):
    hit, _n, _i, _d = ref['visor_bvh'].ray_cast(p, Vector((0, -1.0, 0)), 1.5)
    return hit is not None


def build_rim(lib, ref, grp, chains, edge_m, plate):
    """Rolled bead along the sheet's cut edges (its centre half a thickness inside the skin)."""
    bvh = mesh_bvh(plate)
    rim = bmesh.new()
    for pts, closed in chains:
        if len(pts) < 10:
            continue
        pts = lib.smooth_polyline(lib.resample(pts, 0.055, closed=closed), 4, closed=closed)
        if len(pts) < 4 or sum(hidden_by_visor(ref, p) for p in pts) > 0.6 * len(pts):
            continue
        out, radii = [], []
        for p in pts:
            q = bvh.find_nearest(p)[0]   # back onto the smoothed sheet
            loc, n = head_frame(ref, q)
            c = loc + n * max((q - loc).length - 0.024, RIM_R + 0.006)
            out.append(c)
            dv = ref['visor_bvh'].find_nearest(c)[3]
            radii.append(max(min(RIM_R, dv - 0.016), 0.010))   # thin out next to the glasses
        lib.bm_append(rim, lib.bm_tube(out, radii, segs=7, closed=closed))
    return lib.finish('HeadSquash__DoomMaskRim', rim, edge_m, grp)


# ----------------------------------------------------------------------------- solid slabs
def slab(front, normals, thick):
    """Closed solid from a grid of front points (rows x cols) pushed back along normals."""
    bm = bmesh.new()
    rows, cols = len(front), len(front[0])
    F = [[bm.verts.new(front[r][c]) for c in range(cols)] for r in range(rows)]
    B = [[bm.verts.new(front[r][c] - normals[r][c] * thick) for c in range(cols)] for r in range(rows)]
    for r in range(rows - 1):
        for c in range(cols - 1):
            bm.faces.new((F[r][c], F[r][c + 1], F[r + 1][c + 1], F[r + 1][c]))
            bm.faces.new((B[r][c], B[r + 1][c], B[r + 1][c + 1], B[r][c + 1]))
    ring = [(0, c) for c in range(cols)] + [(r, cols - 1) for r in range(1, rows)] + \
           [(rows - 1, c) for c in range(cols - 2, -1, -1)] + [(r, 0) for r in range(rows - 2, 0, -1)]
    for (r0, c0), (r1, c1) in zip(ring, ring[1:] + ring[:1]):
        try:
            bm.faces.new((F[r0][c0], B[r0][c0], B[r1][c1], F[r1][c1]))
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return bm


def sharpen(obj, degrees):
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(degrees))
    except (AttributeError, TypeError):
        pass


def build_nose(lib, ref, grp, steel):
    """Pentagonal nose guard with a centre crease (museum: ~1/6 of the mask width, V tip)."""
    rows, cols = 11, 9
    z_top, z_shoulder, z_tip, half = 0.668, 0.588, 0.505, 0.150
    front, normals = [], []
    for r in range(rows):
        t = r / (rows - 1)
        zc = z_top + (z_tip - z_top) * t
        row_f, row_n = [], []
        for c in range(cols):
            u = c / (cols - 1) * 2.0 - 1.0
            w = half if zc >= z_shoulder else max(half * (zc - z_tip) / (z_shoulder - z_tip), 0.004)
            # Top edge dips at the corners so it clears the arched visor bridge.
            z = zc - 0.035 * abs(u) * (1.0 - t)
            if zc < z_shoulder:
                z = zc  # the V tip
            x = u * w
            p, n = lib.face_point(ref, x, z, 0.0)
            lift = 0.098 + 0.034 * (1.0 - abs(u))
            row_f.append(p + n * lift)
            row_n.append(n)
        front.append(row_f)
        normals.append(row_n)
    obj = lib.finish('HeadSquash__DoomMaskNose', slab(front, normals, 0.05), steel, grp)
    sharpen(obj, 35)
    return obj


def build_bridge(lib, ref, grp, steel):
    """Nasal strip tucked behind the visor bridge: it carries the brow V down into the nose
    guard (museum original: the brow point flows straight into the nose guard)."""
    visor = ref['visor_bvh']
    rows, cols = 8, 7
    z_lo, z_hi = 0.835, 0.935
    front, normals = [], []
    for r in range(rows):
        t = r / (rows - 1)
        z = z_hi + (z_lo - z_hi) * t
        half = 0.035 + 0.075 * smoothstep(0.0, 1.0, t)    # V point at the top, nose width at the bridge
        row_f, row_n = [], []
        for c in range(cols):
            u = c / (cols - 1) * 2.0 - 1.0
            p, n = lib.face_point(ref, u * half, z, 0.0)
            lift = 0.095
            while lift > 0.026:
                q = p + n * lift
                if min(visor.find_nearest(q)[3], visor.find_nearest(q - n * 0.022)[3]) >= 0.022:
                    break
                lift -= 0.004
            row_f.append(p + n * lift)
            row_n.append(n)
        front.append(row_f)
        normals.append(row_n)
    # Smooth the adaptive depth down the strip so it reads as one bent plate.
    for _ in range(2):
        front = [[(front[max(r - 1, 0)][c] + front[r][c] * 2 + front[min(r + 1, rows - 1)][c]) / 4
                  if visor.find_nearest((front[max(r - 1, 0)][c] + front[r][c] * 2 + front[min(r + 1, rows - 1)][c]) / 4)[3] >= 0.02
                  else front[r][c] for c in range(cols)] for r in range(rows)]
    obj = lib.finish('HeadSquash__DoomMaskBridge', slab(front, normals, 0.022), steel, grp)
    return obj


def lips_top_fn(ref):
    """Top of the upper lip as a function of |x| (from the frog's Lips mesh)."""
    bins = {}
    for v in ref['Lips'][0]:
        b = round(abs(v.x) / 0.04)
        bins[b] = max(bins.get(b, -9.0), v.z)
    keys = sorted(bins)

    def top(x):
        f = min(abs(x), keys[-1] * 0.04) / 0.04
        i = min(int(f), keys[-1] - 1)
        t = f - i
        a, b = bins.get(i, bins[keys[0]]), bins.get(i + 1, bins[keys[-1]])
        return a + (b - a) * t
    return top


def build_band(lib, ref, grp, steel):
    """Cheek plates under the lenses: one band from cheek to cheek, between the visor's lower
    rim and the upper lip, with rolled top and bottom hems. The lenses sit in it like eye
    openings; the nose guard rides on its centre and the prong creases cover its ends."""
    lt = lips_top_fn(ref)
    lips = ref['lips_bvh']
    visor = ref['visor_bvh']
    cols, inner = 42, 5
    L, T = 0.085, 0.040
    front, normals = [], []
    rows = inner + 2
    for r in range(rows):
        row_f, row_n = [], []
        for c in range(cols):
            x = -0.845 + 1.69 * c / (cols - 1)
            ax = abs(x)
            zt = lib.visor_low(x) - 0.012 - 0.03 * smoothstep(0.70, 0.95, ax)
            zb = lt(min(ax, 0.72)) - 0.010
            zb += (0.50 - zb) * smoothstep(0.70, 0.84, ax)
            if r == 0:
                z, lift = zt - 0.012, L - 0.026
            elif r == rows - 1:
                z, lift = zb + 0.012, L + 0.012 - 0.026
            else:
                t = (r - 1) / (inner - 1)
                z, lift = zt + (zb - zt) * t, L + 0.012 * t * t
            p, n = lib.face_point(ref, x, z, 0.0)
            q = p + n * lift
            back = q - n * T
            out_k = down_k = 0
            for out_k in range(40):  # drape the hem over the upper lip, never onto it
                if min(lips.find_nearest(q + n * 0.004 * out_k)[3], lips.find_nearest(back + n * 0.004 * out_k)[3]) >= LIP_KEEP:
                    break
            dz = Vector((0.0, 0.0, -0.004))
            for down_k in range(30):  # and step the top hem down off the lens rim
                if min(visor.find_nearest(q + dz * down_k)[3], visor.find_nearest(back + dz * down_k)[3]) >= 0.024:
                    break
            row_f.append((q, n, out_k, down_k))
        front.append(row_f)
    # Smooth the push fields along each row (running max then average) so the hems stay clean.
    final_f, final_n = [], []
    for row in front:
        outs = [r[2] for r in row]
        downs = [r[3] for r in row]
        def soften(vals):
            mx = [max(vals[max(c - 2, 0):c + 3]) for c in range(len(vals))]
            return [sum(mx[max(c - 2, 0):c + 3]) / len(mx[max(c - 2, 0):c + 3]) for c in range(len(mx))]
        outs, downs = soften(outs), soften(downs)
        final_f.append([q + n * 0.004 * o + Vector((0.0, 0.0, -0.004 * d)) for (q, n, _o, _d), o, d in zip(row, outs, downs)])
        final_n.append([n for (_q, n, _o, _d) in row])
    front, normals = final_f, final_n
    obj = lib.finish('HeadSquash__DoomMaskCheeks', slab(front, normals, T), steel, grp)
    return obj


def section(u0, u1, thick, crease):
    """Prong cross-section (u across, w out): flat back, creased chevron front."""
    um = (u0 + u1) * 0.5
    e = (u1 - u0) * 0.08
    return [(u0 + e, 0.0), (u1 - e, 0.0), (u1, thick * 0.35), (u1 - e, thick * (1 - crease)),
            (um, thick), (u0 + e, thick * (1 - crease)), (u0, thick * 0.35)]


def loft(stations):
    """stations: list of (point, u_axis, w_axis, section points). Capped closed solid."""
    bm = bmesh.new()
    rings = []
    for p, ua, wa, sec in stations:
        rings.append([bm.verts.new(p + ua * u + wa * w) for u, w in sec])
    k = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(k):
            j = (i + 1) % k
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return bm


PRONG_GUIDE = [(0.93, 0.668), (0.918, 0.60), (0.895, 0.53), (0.868, 0.46), (0.848, 0.40), (0.834, 0.34)]
PRONG_BOTTOM = -0.20
PRONG_IN = 0.11        # the prongs converge slightly toward the chin as they hang (museum original)
PRONG_HALF = 0.095
PRONG_THICK = 0.060


def prong_stations(lib, ref, side):
    pts, nrm = [], []
    for x, z in PRONG_GUIDE:
        p, n = lib.face_point(ref, side * x, z, 0.0)
        loc, n2 = head_frame(ref, p)
        pts.append(loc + n2 * (GAP + THICK * 0.75))
        nrm.append(n2)
    pts = lib.smooth_polyline(lib.resample(pts, 0.035), 2)
    top_n = len(pts)
    # Facing of the hanging bar: the last cheek normal, levelled.
    face = (Vector((nrm[-1].x, nrm[-1].y, 0.0)).normalized() + Vector((0.0, -1.6, 0.0))).normalized()
    p_end = pts[-1]
    drop = p_end.z - PRONG_BOTTOM
    steps = max(int(drop / 0.045), 6)
    for i in range(1, steps + 1):
        t = i / steps
        pts.append(p_end + Vector((-side * PRONG_IN * t, -0.040 * t, -drop * t)))
    stations = []
    n_all = len(pts)
    for i, p in enumerate(pts):
        if i < top_n:
            _l, f = head_frame(ref, p)
            f = f.lerp(face, smoothstep(0.4, 1.0, i / max(top_n - 1, 1))).normalized()
        else:
            f = face
        a = pts[max(i - 1, 0)]
        b = pts[min(i + 1, n_all - 1)]
        tan = (b - a).normalized()
        ua = tan.cross(f).normalized()
        if ua.x * side > 0:
            ua = -ua  # +u points inward (toward the mouth)
        wa = ua.cross(tan).normalized()
        if wa.dot(f) < 0:
            wa = -wa
        # Width: a narrow cheek crease that widens into the full prong.
        s = i / max(top_n - 1, 1)
        half = PRONG_HALF * (0.45 + 0.55 * smoothstep(0.0, 1.0, s)) if i < top_n else PRONG_HALF
        u0, u1 = -half, half
        thick = PRONG_THICK
        # Chisel tip: the outer edge cuts in toward an inner point over the last stretch.
        tip = smoothstep(0.0, 1.0, (pts[top_n - 1].z - p.z - (drop - 0.14)) / 0.14) if i >= top_n else 0.0
        u0 = -half + (half * 1.55) * tip
        if tip > 0.999:
            u0 = u1 - 0.006
        thick *= 1.0 - 0.35 * tip
        stations.append((p - f * 0.0, ua, wa, section(u0, u1, thick, 0.22)))
    return stations, pts, top_n


def build_prongs(lib, ref, grp, steel):
    bm = bmesh.new()
    anchors = []
    for side in (-1, 1):
        stations, pts, top_n = prong_stations(lib, ref, side)
        lib.bm_append(bm, loft(stations))
        anchors.append((stations[top_n - 1], side))
        anchors.append((stations[min(top_n + 2, len(stations) - 1)], side))
    obj = lib.finish('HeadSquash__DoomMaskProngs', bm, steel, grp)
    sharpen(obj, 32)
    return obj, anchors


# ----------------------------------------------------------------------------- spikes, rivets, strap
def mesh_bvh(obj):
    me = obj.data
    return BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])


def build_spikes(lib, ref, grp, plate, anchors, rivet_m):
    bvh = mesh_bvh(plate)
    bm = bmesh.new()
    for side in (-1, 1):
        origin = Vector((side * 2.5, 0.02, 1.27))
        loc, n, _i, _d = bvh.ray_cast(origin, Vector((-side, 0.0, 0.0)))
        if loc is None:
            continue
        d = Vector((side, 0.10, 0.12)).normalized()
        base = loc - d * 0.03
        lib.bm_append(bm, lib.bm_tube([base, base + d * 0.07, base + d * 0.27],
                                      [0.058, 0.045, 0.004], segs=12))
        rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        lib.bm_append(bm, lib.bm_sphere(0.072, 12, 5, scale=(1, 1, 0.30)), Matrix.Translation(loc + d * 0.004) @ rot)
    # Rivets where each prong is welded to the cheek.
    for (p, ua, wa, sec), side in anchors:
        w = max(w for _u, w in sec)
        c = p + wa * (w * 0.80)
        for off in (-0.045, 0.045):
            q = c + ua * off
            rot = wa.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            lib.bm_append(bm, lib.bm_sphere(0.019, 8, 5, scale=(1, 1, 0.55)), Matrix.Translation(q) @ rot)
    return lib.finish('HeadSquash__DoomMaskSpikes', bm, rivet_m, grp)


def build_strap(lib, ref, grp, strap_m):
    strap = []
    for k in range(31):
        a = math.radians(-14 + k * (208 / 30))
        d = Vector((math.cos(a), math.sin(a), 0.0))
        loc, nrm, _i, _d = ref['head_bvh'].ray_cast(Vector((0, 0, 0.78)) + d * 3.0, -d)
        if loc is not None:
            strap.append(loc + nrm.normalized() * 0.032)
    strap = lib.smooth_polyline(strap, 2)
    flat = [head_frame(ref, p)[1] for p in strap]
    return lib.finish('HeadSquash__DoomMaskStrap', lib.bm_tube(strap, 0.060, segs=10, aspect=0.30, flat=flat), strap_m, grp)


# ----------------------------------------------------------------------------- entry point
def build(lib, ref):
    grp = lib.make_group('Outfit_slap-vinyl')
    steel = lib.mat('OutfitDoomMaskSteel', STEEL[0], roughness=STEEL[1], metallic=STEEL[2])
    edge_m = lib.mat('OutfitDoomMaskEdge', EDGE[0], roughness=EDGE[1], metallic=EDGE[2])
    rivet_m = lib.mat('OutfitDoomMaskRivet', RIVET[0], roughness=RIVET[1], metallic=RIVET[2])
    strap_m = lib.mat('OutfitDoomMaskStrap', LEATHER[0], roughness=LEATHER[1], metallic=LEATHER[2])
    plate, chains = build_plate(lib, ref, grp, steel)
    build_rim(lib, ref, grp, chains, edge_m, plate)
    build_brow(lib, ref, grp, plate, edge_m)
    build_band(lib, ref, grp, steel)
    build_bridge(lib, ref, grp, steel)
    build_nose(lib, ref, grp, steel)
    _prongs, anchors = build_prongs(lib, ref, grp, steel)
    build_spikes(lib, ref, grp, plate, anchors, rivet_m)
    build_strap(lib, ref, grp, strap_m)
    return grp
