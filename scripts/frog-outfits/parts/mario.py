"""Super Mario 64 cap and bushy 6-scallop mustache for the 'castle-baile' world.

Part module for scripts/build-frog-outfits.py:
  build(lib, ref) -> Outfit_castle-baile group (all children under HeadSquash__).

Design grounded in 15 official SM64 / SMO / Nintendo plush references:
- Tall, rounded, puffy baker-boy/plumber cap crown (no baseball top button):
  fuller than the hatband at the lower-mid sides and rear pouch, curving up
  into a generous, proud rounded Mario dome arch above the white emblem.
- Smooth, wide, semi-circular plush curved bill constructed in clean polar
  coordinates with a softly rolled outer rim welt — zero ripples, zero duck-bill
  taper, cleanly clearing the frog's eye-mounds and cat-eye visor.
- Pillowed white circular/oval emblem patch conformed directly to the crown's
  smooth curved surface (zero sinking, zero gaps, zero z-fighting).
- Official Nintendo Mario 'M' letterform (splayed legs, sharp pointed peaks,
  diagonal-cut feet from Emblem-Mario.svg) built from 4 stitched curved quad
  strokes conformed to the badge surface with split-normal crisp edges and
  smooth curved front shading.
- Sculpted, bushy two-lobe 6-scallop dark mustache between the upper lip and
  the visor, unified cleanly at the center bridge with plump upturned cheek curls.
"""
import math

import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


# Official Nintendo Mario 'M' outline (normalized to white emblem disc radius = 1,
# +Y up; derived from Emblem-Mario.svg, center (99.21, 99.21), R = 91.29, with a
# subtle ~8% stroke weight boost so it reads boldly at 3 m like SM64/SMO renders).
M_PTS = {
    'TC': (0.0000, 0.2950),     # top-center V notch
    'BC': (0.0000, -0.1750),    # bottom-center V apex
    'LP': (-0.3880, 0.7250),    # left peak (sharp)
    'RP': (0.3880, 0.7250),     # right peak (sharp)
    'ILA': (-0.2880, 0.2050),   # inner-left armpit
    'IRA': (0.2880, 0.2050),    # inner-right armpit
    'OLF': (-0.8650, -0.2850),  # outer-left foot tip (splayed)
    'ILF': (-0.5350, -0.5400),  # inner-left foot tip (diagonal cut)
    'ORF': (0.8650, -0.2850),   # outer-right foot tip (splayed)
    'IRF': (0.5350, -0.5400),   # inner-right foot tip (diagonal cut)
}


def _smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def _clamp_from_bvh(p, bvh, min_dist, prefer_dir=None):
    """Push point p outside bvh to at least min_dist along outward normal."""
    loc, n, _i, d = bvh.find_nearest(p)
    if loc is None:
        return p
    n = n.normalized()
    v = p - loc
    inside = v.dot(n) < 0.0
    if inside or d < min_dist:
        push = n if (prefer_dir is None or n.dot(prefer_dir) > -0.1) else prefer_dir.normalized()
        return loc + push * min_dist
    return p


def _head_rim_loop(lib, ref, n_seg=60):
    """Smooth, strictly symmetric hat-line loop cast radially onto the frog's head."""
    hbvh = ref['head_bvh']
    core = Vector((0.0, 0.05, 0.56))
    rim = []
    for i in range(n_seg):
        a = (i / n_seg) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        front_w = 0.5 * (1.0 - sa)
        side_w = ca * ca
        elev_deg = 22.0 + 34.0 * (front_w ** 1.08) + 6.5 * side_w * _smoothstep(-0.7, 0.1, -sa)
        elev = math.radians(elev_deg)
        ce, se = math.cos(elev), math.sin(elev)
        ray_dir = Vector((ca * ce, sa * ce, se)).normalized()
        loc, _n, _idx, _d = hbvh.ray_cast(core + ray_dir * 2.6, -ray_dir)
        if loc is None:
            loc, _n, _idx, _d = hbvh.find_nearest(core + ray_dir * 0.9)
        rim.append(loc)

    # Enforce exact left-right symmetry and smooth along the head surface.
    sym = []
    for i in range(n_seg):
        j = (n_seg // 2 - i) % n_seg
        p, q = rim[i], rim[j]
        sym.append(Vector((0.5 * (p.x - q.x), 0.5 * (p.y + q.y), 0.5 * (p.z + q.z))))
    sym = lib.smooth_polyline(sym, iters=6, closed=True)

    out_pts, out_nrm = [], []
    for p in sym:
        loc, n, _i, _d = hbvh.find_nearest(p)
        n = n.normalized()
        if n.dot(loc - core) < 0.0:
            n = -n
        out_pts.append(loc)
        out_nrm.append(n)
    return out_pts, out_nrm


def _build_puffy_crown(lib, ref, rim, rim_normals, mat_red, grp):
    """Build Mario's classic tall, rounded, puffy baker-boy dome crown (no top button)."""
    hbvh = ref['head_bvh']
    vbvh = ref['visor_bvh']
    n = len(rim)
    cx = sum(p.x for p in rim) / n
    cy = sum(p.y for p in rim) / n
    # Tall, proud, rounded Mario dome summit with generous red arch above the emblem.
    apex = Vector((0.0, 0.00, 2.04))

    rows = 20
    bm = bmesh.new()
    rings = []

    # Ring 0: tucked cleanly inside the head under the hatband (zero gap).
    tuck_ring = []
    for p, hn in zip(rim, rim_normals):
        tuck_ring.append(bm.verts.new(p - hn * 0.025 + Vector((0.0, 0.0, -0.015))))
    rings.append(tuck_ring)

    # Smooth parametric dome rings from rim (k=0) up to near-apex.
    for k in range(rows):
        t = k / rows
        th = t * (math.pi * 0.5 * 0.955)
        s = math.sin(th)
        c = math.cos(th)
        axis_x = cx * (1.0 - s) + apex.x * s
        axis_y = cy * (1.0 - s) + apex.y * s
        row = []
        for p, hn in zip(rim, rim_normals):
            rx = p.x - cx
            ry = p.y - cy
            r_len = math.hypot(rx, ry)
            ux, uy = (rx / r_len, ry / r_len) if r_len > 1e-6 else (1.0, 0.0)

            front_w = max(0.0, -uy) ** 1.35
            back_w = max(0.0, uy) ** 1.25
            side_w = abs(ux) ** 1.4

            # Low-mid baker-boy puff: billows warmly above the hatband and bill,
            # then tapers smoothly as cos^1.7 into a tall, clean rounded dome arch!
            puff_env = math.sin(th) * (c ** 1.70) * 2.55

            bulge_r = (
                0.180 * side_w * puff_env
                + 0.195 * front_w * puff_env
                + 0.245 * back_w * puff_env
            )

            rad = r_len * c + bulge_r

            # Pure sine vertical dome profile for a classic rounded Mario arch.
            z = p.z + (apex.z - p.z) * s + 0.028 * front_w * math.sin(th * 2.0) * (c ** 1.3)
            z -= 0.028 * back_w * math.sin(th * 1.6) * (c ** 1.4)

            q = Vector((axis_x + ux * rad, axis_y + uy * rad, z))
            if k == 0:
                q = p + hn * 0.028
            else:
                q = _clamp_from_bvh(q, hbvh, 0.048)
                vloc, _vn, _vi, vd = vbvh.find_nearest(q)
                if vloc is not None and vd < 0.055:
                    q.z += (0.060 - vd)
            row.append(bm.verts.new(q))
        rings.append(row)

    # Smooth concentric apex cap ring (zero shading pinch or dimple).
    last_row = rings[-1]
    cap_ring = []
    for v in last_row:
        cap_ring.append(bm.verts.new(Vector((
            apex.x + (v.co.x - apex.x) * 0.42,
            apex.y + (v.co.y - apex.y) * 0.42,
            apex.z - 0.004,
        ))))
    rings.append(cap_ring)

    for r0, r1 in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    top_v = bm.verts.new(apex)
    top_ring = rings[-1]
    for i in range(n):
        bm.faces.new((top_ring[i], top_ring[(i + 1) % n], top_v))

    interior = [v for row in rings[2:-2] for v in row]
    for _ in range(2):
        moves = {}
        for v in interior:
            nb = [e.other_vert(v).co for e in v.link_edges]
            avg = sum(nb, Vector()) / len(nb)
            cand = _clamp_from_bvh(v.co.lerp(avg, 0.28), hbvh, 0.048)
            moves[v] = cand
        for v, co in moves.items():
            v.co = co

    return lib.finish('HeadSquash__MarioCapCrown', bm, mat_red, grp, smooth=True)


def _build_hatband(lib, ref, rim, rim_normals, mat_band, grp):
    """Smooth rolled fabric hatband sealing the cap cleanly against the frog's head."""
    vbvh = ref['visor_bvh']
    pts = []
    flat = []
    for p, hn in zip(rim, rim_normals):
        q = p + hn * 0.026
        vloc, _vn, _vi, vd = vbvh.find_nearest(q)
        if vloc is not None and vd < 0.050:
            q.z += (0.054 - vd)
        pts.append(q)
        flat.append(hn)
    bm = lib.bm_tube(pts, 0.036, segs=10, closed=True, aspect=0.68, flat=flat)
    return lib.finish('HeadSquash__MarioCapBand', bm, mat_band, grp, smooth=True)


def _build_bill(lib, ref, mat_bill, grp):
    """Wide, semi-circular, plush arched Mario cap bill built in clean polar rings.

    Constructed as an analytic elliptical-arc sweep from an inner crown-tucked root
    arc to a wide, bluntly rounded semi-circular front lip (matching SMO & SM64 top,
    front, and side views with zero duck-bill taper and zero eye-mound ripples).
    """
    hbvh = ref['head_bvh']
    vbvh = ref['visor_bvh']

    cols = 32   # angular segments along the front ~152 deg arc
    rows = 10   # radial steps from inner tucked root (t=0) to outer lip (t=1)
    max_ang = math.radians(76.0)
    y_center = -0.02

    # Inner root arc tucked safely inside the front lower crown/hatband.
    rx_in, ry_in = 0.68, 0.30
    # Outer front lip: wide, generous, bluntly rounded semi-ellipse (no pointy beak!).
    # Dec 2: a smaller brim (SMO side view 09): narrower and shorter than before.
    rx_out, ry_out = 0.71, 0.78

    surf = []
    thick = []
    out_dirs = []
    for j in range(rows + 1):
        t = j / rows
        srow, trow, drow = [], [], []
        for i in range(cols + 1):
            u = (i / cols) * 2.0 - 1.0  # -1 (right) .. +1 (left)
            ang = u * max_ang
            sa, ca = math.sin(ang), math.cos(ang)

            # Smooth fuller nose shape: superellipse exponent 0.90 rounds out the front
            # shoulders nicely like SMO's wide plush visor bill (07/08/09).
            sx = math.copysign(abs(sa) ** 0.92, sa)
            cy_unit = ca ** 0.92

            x_in = rx_in * sx
            y_in = y_center - ry_in * cy_unit
            # Blend outer radius slightly inward only right at the far temple ends (|u| -> 1)
            # so the bill merges smoothly into the sides of the crown.
            temple_fade = 1.0 - 0.14 * (abs(u) ** 3.5)
            x_out = rx_out * sx * temple_fade
            y_out = y_center - ry_out * cy_unit * (1.0 - 0.08 * (abs(u) ** 3.0))

            x = x_in * (1.0 - t) + x_out * t
            y = y_in * (1.0 - t) + y_out * t

            # Clean, naturally high-enough vertical brow arch (clears frog's eye-mounds
            # peak z=1.331 at y=-0.25 and visor top z=1.14..1.18 WITHOUT hitting clamps!).
            # Gently arched higher at center, curving gracefully down toward the sides,
            # with a warm downward-forward pitch toward the front lip.
            # Dec 2: a gentle DOWNWARD slope toward the front lip (the old bill was
            # lifted at its outer rows by the visor guard and read as upturned);
            # the corners droop less so they stay above the cat-eye wings.
            z_root = 1.405 - 0.060 * (sa * sa)
            z_drop = -0.190 * (t ** 1.3) * (1.0 - 0.65 * (sa * sa))
            z = z_root + z_drop

            # Plump fabric thickness + soft stitched welt ridge near the front lip (t ~ 0.90).
            welt = 0.008 * math.exp(-((t - 0.90) / 0.09) ** 2)
            half_th = (0.047 - 0.006 * t + welt) * (1.0 - 0.14 * (abs(u) ** 3.0))

            # Outward unit direction along the bill surface for clean rounded lip bevel.
            d_out = Vector((x_out - x_in, y_out - y_in, -0.14)).normalized()

            srow.append(Vector((x, y, z)))
            trow.append(half_th)
            drow.append(d_out)
        surf.append(srow)
        thick.append(trow)
        out_dirs.append(drow)

    # Verify clearance globally: if any exposed bottom point comes too close to the head
    # or visor, apply a smooth uniform lift (never a choppy local spike!).
    max_lift = 0.0
    for j in range(2, rows + 1):
        for i in range(cols + 1):
            p = surf[j][i]
            h = thick[j][i]
            p_bot = Vector((p.x, p.y, p.z - h))
            hloc, _hn, _hi, _hd = hbvh.ray_cast(Vector((p.x, p.y, 2.5)), Vector((0.0, 0.0, -1.0)))
            if hloc is not None and p_bot.z < hloc.z + 0.022:
                max_lift = max(max_lift, (hloc.z + 0.022) - p_bot.z)
            vloc, vn, _vi, vd = vbvh.find_nearest(p_bot)
            if vloc is not None and ((p_bot - vloc).dot(vn) < 0 or vd < 0.052):
                max_lift = max(max_lift, 0.055 - vd)
    if max_lift > 0.0:
        # Lift the whole bill rigidly (root included, hidden in the crown) so the
        # downward slope survives; a row-weighted lift tipped the brim up.
        for j in range(rows + 1):
            for i in range(cols + 1):
                surf[j][i].z += max_lift

    # Build solid plush bill with a softly rolled front/side welt lip.
    bm = bmesh.new()
    top_g = [[None] * (cols + 1) for _ in range(rows + 1)]
    bot_g = [[None] * (cols + 1) for _ in range(rows + 1)]
    mid_front = [None] * (cols + 1)
    mid_left = [None] * (rows + 1)
    mid_right = [None] * (rows + 1)

    for j in range(rows + 1):
        for i in range(cols + 1):
            p = surf[j][i]
            h = thick[j][i]
            d = out_dirs[j][i]
            pull = d * (-0.015) if j == rows else Vector((0.0, 0.0, 0.0))
            h_edge = h * (0.86 if j == rows else 1.0)
            tp = p + pull + Vector((0.0, 0.0, h_edge))
            bp = p + pull - Vector((0.0, 0.0, h_edge))
            if i == 0:
                tp.x += 0.010
                bp.x += 0.010
            elif i == cols:
                tp.x -= 0.010
                bp.x -= 0.010
            top_g[j][i] = bm.verts.new(tp)
            bot_g[j][i] = bm.verts.new(bp)
            if j == rows:
                mid_front[i] = bm.verts.new(p + d * 0.012)
            if i == 0:
                mid_left[j] = bm.verts.new(Vector((p.x - 0.008, p.y, p.z)))
            if i == cols:
                mid_right[j] = bm.verts.new(Vector((p.x + 0.008, p.y, p.z)))

    for j in range(rows):
        for i in range(cols):
            bm.faces.new((top_g[j][i], top_g[j][i + 1], top_g[j + 1][i + 1], top_g[j + 1][i]))
            bm.faces.new((bot_g[j + 1][i], bot_g[j + 1][i + 1], bot_g[j][i + 1], bot_g[j][i]))

    for i in range(cols):
        bm.faces.new((top_g[rows][i], top_g[rows][i + 1], mid_front[i + 1], mid_front[i]))
        bm.faces.new((mid_front[i], mid_front[i + 1], bot_g[rows][i + 1], bot_g[rows][i]))
        bm.faces.new((bot_g[0][i], bot_g[0][i + 1], top_g[0][i + 1], top_g[0][i]))

    for j in range(rows):
        bm.faces.new((top_g[j][0], top_g[j + 1][0], mid_left[j + 1], mid_left[j]))
        bm.faces.new((mid_left[j], mid_left[j + 1], bot_g[j + 1][0], bot_g[j][0]))
        bm.faces.new((top_g[j + 1][cols], top_g[j][cols], mid_right[j], mid_right[j + 1]))
        bm.faces.new((mid_right[j + 1], mid_right[j], bot_g[j][cols], bot_g[j + 1][cols]))

    bm.faces.new((top_g[rows][0], mid_front[0], mid_left[rows]))
    bm.faces.new((mid_left[rows], mid_front[0], bot_g[rows][0]))
    bm.faces.new((top_g[rows][cols], mid_right[rows], mid_front[cols]))
    bm.faces.new((mid_front[cols], mid_right[rows], bot_g[rows][cols]))

    return lib.finish('HeadSquash__MarioCapBill', bm, mat_bill, grp, smooth=True)


def _crown_projector(crown_obj, z_center):
    """Smooth ray-projector onto the front of the crown mesh using interpolated vertex normals."""
    me = crown_obj.data
    verts = [v.co.copy() for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    vnorms = [Vector((0.0, 0.0, 0.0)) for _ in verts]
    for poly in polys:
        p0, p1, p2 = verts[poly[0]], verts[poly[1]], verts[poly[2]]
        fn = (p1 - p0).cross(p2 - p0)
        for vi in poly:
            vnorms[vi] += fn
    vnorms = [n.normalized() if n.length > 1e-8 else Vector((0.0, -1.0, 0.0)) for n in vnorms]
    cbvh = BVHTree.FromPolygons(verts, polys)

    loc0, fn0, idx0, _d0 = cbvh.ray_cast(Vector((0.0, -3.0, z_center)), Vector((0.0, 1.0, 0.0)))
    if loc0 is None:
        raise RuntimeError('Emblem center ray missed crown')

    def smooth_normal(hit, poly_idx, fallback_n):
        poly = polys[poly_idx]
        acc = Vector((0.0, 0.0, 0.0))
        for vi in poly:
            w = 1.0 / ((hit - verts[vi]).length + 1e-4)
            acc += vnorms[vi] * w
        n = acc.normalized() if acc.length > 1e-8 else fallback_n.normalized()
        if n.y > 0.35:
            n = -n
        return n

    n0 = smooth_normal(loc0, idx0, fn0)
    n0 = Vector((0.0, n0.y, n0.z)).normalized()
    tx = Vector((1.0, 0.0, 0.0))
    tz = n0.cross(tx).normalized()
    if tz.z < 0:
        tz = -tz

    focus = loc0 - n0 * 0.92

    def project(u, v):
        target = loc0 + tx * u + tz * v
        direction = (focus - target).normalized()
        origin = target - direction * 0.85
        hit, fn, idx, _d = cbvh.ray_cast(origin, direction)
        if hit is None:
            hit, fn, idx, _d = cbvh.find_nearest(target)
        hn = smooth_normal(hit, idx, fn)
        if hn.dot(-direction) < 0:
            hn = -hn
        return hit, hn

    return project


def _badge_lift(r_norm):
    """Pillowed height profile of the white embroidered emblem patch above the crown."""
    r = min(1.0, max(0.0, r_norm))
    return 0.017 + 0.014 * (1.0 - (r ** 3.2))


def _build_emblem_and_letter(lib, crown_obj, z_emblem, mat_white, mat_letter, grp):
    """Build the curved pillowed white badge and the curved raised Nintendo red 'M'."""
    project = _crown_projector(crown_obj, z_emblem)

    # Classic slightly horizontal oval / full circle matching SMO & SM64 renders,
    # leaving a generous red domed arch proudly above it.
    rx = 0.270
    rz = 0.244

    # ---- 1. Curved Pillowed White Emblem Badge ----
    segs = 44
    rings = 6
    bm_badge = bmesh.new()

    c_hit, c_n = project(0.0, 0.0)
    center_v = bm_badge.verts.new(c_hit + c_n * _badge_lift(0.0))

    grid = []
    for r_idx in range(1, rings + 1):
        t = r_idx / rings
        rn = 1.0 - (1.0 - t) ** 1.35
        lift = _badge_lift(rn)
        row = []
        for s_idx in range(segs):
            a = (s_idx / segs) * math.tau
            hit, hn = project(rx * rn * math.cos(a), rz * rn * math.sin(a))
            row.append(bm_badge.verts.new(hit + hn * lift))
        grid.append(row)

    bevel_row = []
    skirt_row = []
    for s_idx in range(segs):
        a = (s_idx / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        hb, nb = project(rx * 1.022 * ca, rz * 1.022 * sa)
        bevel_row.append(bm_badge.verts.new(hb + nb * 0.008))
        hs, ns = project(rx * 1.005 * ca, rz * 1.005 * sa)
        skirt_row.append(bm_badge.verts.new(hs - ns * 0.016))

    first_row = grid[0]
    for s_idx in range(segs):
        bm_badge.faces.new((center_v, first_row[s_idx], first_row[(s_idx + 1) % segs]))
    all_rings = grid + [bevel_row, skirt_row]
    for r0, r1 in zip(all_rings, all_rings[1:]):
        for s_idx in range(segs):
            sn = (s_idx + 1) % segs
            bm_badge.faces.new((r0[s_idx], r1[s_idx], r1[sn], r0[sn]))

    emblem_obj = lib.finish('HeadSquash__MarioCapEmblem', bm_badge, mat_white, grp, smooth=True)

    # ---- 2. Curved Raised Red 'M' (4 stitched quad strokes, split crisp side walls!) ----
    scale_x = rx * 0.84
    scale_z = rz * 0.84
    y_shift = -0.068

    def to_uv(pt_key):
        px, py = M_PTS[pt_key]
        return (px * scale_x, (py + y_shift) * scale_z)

    strokes = [
        (to_uv('OLF'), to_uv('ILF'), to_uv('ILA'), to_uv('LP'), 3, 7),
        (to_uv('LP'), to_uv('ILA'), to_uv('BC'), to_uv('TC'), 4, 3),
        (to_uv('TC'), to_uv('BC'), to_uv('IRA'), to_uv('RP'), 4, 3),
        (to_uv('RP'), to_uv('IRA'), to_uv('IRF'), to_uv('ORF'), 3, 7),
    ]

    bm_m = bmesh.new()
    front_vmap = {}
    coord_of = {}

    def uv_key(u, v):
        return (round(u, 5), round(v, 5))

    def get_front(u, v):
        k = uv_key(u, v)
        if k in front_vmap:
            return front_vmap[k]
        rn = math.hypot(u / rx, v / rz)
        base_h = _badge_lift(rn)
        hit, hn = project(u, v)
        p_front = hit + hn * (base_h + 0.0115)
        p_back = hit + hn * (base_h - 0.0055)
        vf = bm_m.verts.new(p_front)
        front_vmap[k] = vf
        coord_of[vf] = (p_front, p_back)
        return vf

    front_faces = []
    for p00, p10, p11, p01, nu, nv in strokes:
        fgrid = []
        for j in range(nv + 1):
            tv = j / nv
            frow = []
            for i in range(nu + 1):
                tu = i / nu
                u = (
                    (1 - tu) * (1 - tv) * p00[0]
                    + tu * (1 - tv) * p10[0]
                    + tu * tv * p11[0]
                    + (1 - tu) * tv * p01[0]
                )
                v = (
                    (1 - tu) * (1 - tv) * p00[1]
                    + tu * (1 - tv) * p10[1]
                    + tu * tv * p11[1]
                    + (1 - tu) * tv * p01[1]
                )
                frow.append(get_front(u, v))
            fgrid.append(frow)
        for j in range(nv):
            for i in range(nu):
                try:
                    front_faces.append(
                        bm_m.faces.new((fgrid[j][i], fgrid[j][i + 1], fgrid[j + 1][i + 1], fgrid[j + 1][i]))
                    )
                except ValueError:
                    pass

    # Build split-vertex perimeter side walls: keeps the curved front face 100% smooth
    # while preserving razor-sharp edges along the M outline with zero Gouraud bleed
    # and zero miter spikes!
    front_set = set(front_faces)
    bm_m.edges.ensure_lookup_table()
    boundary_edges = [e for e in bm_m.edges if sum(1 for f in e.link_faces if f in front_set) == 1]
    for e in boundary_edges:
        v0, v1 = e.verts
        p0_f, p0_b = coord_of[v0]
        p1_f, p1_b = coord_of[v1]
        # Dedicated split vertices per wall quad -> razor crisp crease at front rim.
        s0 = bm_m.verts.new(p0_f)
        s1 = bm_m.verts.new(p1_f)
        b1 = bm_m.verts.new(p1_b)
        b0 = bm_m.verts.new(p0_b)
        try:
            bm_m.faces.new((s0, s1, b1, b0))
        except ValueError:
            pass

    letter_obj = lib.finish('HeadSquash__MarioCapLetter', bm_m, mat_letter, grp, smooth=True)
    return emblem_obj, letter_obj


def _build_mustache(lib, ref, mat_hair, grp):
    """Sculpt Mario's iconic bushy, two-lobe 6-scallop mustache on the upper lip area.

    Two plump, symmetric, bushy halves meeting warmly at a sculpted center bridge,
    each carved into 3 juicy rounded bottom scallops and finishing in plump, friendly
    upturned Mario cheek curls (strictly clear of the cat-eye visor and straw).
    """
    hbvh = ref['head_bvh']
    vbvh = ref['visor_bvh']
    dbvh = ref['drink_bvh']

    bm = bmesh.new()
    u_steps = 30
    v_steps = 14

    for side in (-1, 1):
        rings = []
        for i in range(u_steps + 1):
            u = i / u_steps  # 0 at center bridge, 1 at plump upturned cheek curl

            # Overlap/kiss gently at center bridge (x=0.0) and sweep wide across cheeks (0.81).
            x_abs = 0.660 * (u ** 0.96)   # Dec 2: shorter span (was 0.81, the full lip width)
            x = side * x_abs

            # Smooth concave upturned top edge, strictly below the cat-eye visor.
            z_top = 0.646 - 0.010 * math.exp(-((u / 0.12) ** 2)) + 0.012 * (u ** 1.5) + 0.008 * _smoothstep(0.65, 1.0, u)
            # The real frame dips to z 0.658 near |x| 0.7 (below the 0.665 table), so
            # the upturned cheek tips keep a wider margin there.
            z_top = min(z_top, lib.visor_low(x_abs) - 0.030 - 0.030 * _smoothstep(0.55, 0.95, u))

            # Bottom edge: 3 big, juicy, rounded Mario scallops per half (6 total!).
            # Dec 2: the lowest scallop now stops ~0.04 above the upper lip (z 0.490)
            # instead of resting on it; rounder (near-semicircular) lobes.
            base_bot = 0.552 + 0.008 * u + 0.036 * (u ** 2.4)
            scallop_wave = abs(math.sin(u * math.pi * 3.0)) ** 0.55
            scallop_amp = (0.031 - 0.006 * u) * (1.0 - _smoothstep(0.92, 1.0, u))
            z_bot = base_bot - scallop_amp * scallop_wave

            # Fuller center bridge (so the two big lobes unite organically like Nintendo's
            # Mario mustache while keeping the crisp bottom center scallop divide) and
            # plump rounded upturned outer cheek curls (never thin spikes!).
            center_pinch = 0.58 + 0.42 * _smoothstep(0.0, 0.08, u)
            tip_round = math.sqrt(max(0.24, 1.0 - (max(0.0, (u - 0.78) / 0.22)) ** 2))
            z_mid = 0.5 * (z_top + z_bot)
            half_h = max(0.022, 0.5 * (z_top - z_bot) * center_pinch * tip_round)
            z_center = z_mid + (z_top - z_mid) * 0.30 * _smoothstep(0.70, 1.0, u)

            # Lush 3D bushiness proud of the upper lip & cheeks.
            lobe_puff = 0.82 + 0.18 * scallop_wave
            depth_front = 0.200 * lobe_puff * (0.62 + 0.38 * _smoothstep(0.0, 0.10, u)) * (0.48 + 0.52 * tip_round)
            depth_back = 0.034

            hloc, hn, _hi, _hd = hbvh.ray_cast(Vector((x, -2.5, z_center)), Vector((0.0, 1.0, 0.0)))
            if hloc is None:
                ang = math.atan2(-0.82, x * 1.1)
                rad_dir = Vector((math.cos(ang), math.sin(ang), 0.0)).normalized()
                hloc, hn, _hi, _hd = hbvh.ray_cast(Vector((0.0, -0.05, z_center)) + rad_dir * 2.5, -rad_dir)
            if hloc is None:
                hloc, hn, _hi, _hd = hbvh.find_nearest(Vector((x, -0.65, z_center)))
            face_n = hn.normalized()
            if face_n.y > 0.0:
                face_n = -face_n

            out_n = (face_n * 0.72 + Vector((0.0, -1.0, 0.0)) * 0.28).normalized()
            up_v = Vector((0.0, 0.0, 1.0))

            ring = []
            for j in range(v_steps):
                phi = (j / v_steps) * math.tau
                cp, sp = math.cos(phi), math.sin(phi)
                proj = depth_front * (cp ** 0.82) if cp >= 0.0 else -depth_back * ((-cp) ** 0.9)
                belly = 1.0 + 0.16 * max(0.0, -sp) * max(0.0, cp)
                q = hloc + out_n * proj + up_v * (sp * half_h * belly)
                # Tuck the top-back edge down and away from the visor's lower frame;
                # the bushy front keeps the silhouette.
                q.z -= 0.030 * max(0.0, -cp) * max(0.0, sp)

                # Strict visor and Yoo-hoo straw clearance.
                vloc, vn, _vi, vd = vbvh.find_nearest(q)
                if vloc is not None and ((q - vloc).dot(vn) < 0 or vd < 0.030):
                    q.z -= (0.034 - vd)
                dloc, dn, _di, dd = dbvh.find_nearest(q)
                if dloc is not None and ((q - dloc).dot(dn) < 0 or dd < 0.035):
                    q.z += (0.038 - dd)

                ring.append(bm.verts.new(q))
            rings.append(ring)

        for r0, r1 in zip(rings, rings[1:]):
            for j in range(v_steps):
                jn = (j + 1) % v_steps
                if side > 0:
                    bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
                else:
                    bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

        # Plump, rounded cheek-curl end caps (2-step dome cap on outer tip so it reads
        # as a soft rounded Mario curl instead of a sharp cone!).
        # Center bridge cap:
        c0 = sum((v.co for v in rings[0]), Vector()) / len(rings[0])
        c0.x -= side * 0.006
        cv0 = bm.verts.new(c0)
        for j in range(v_steps):
            jn = (j + 1) % v_steps
            if side > 0:
                bm.faces.new((cv0, rings[0][jn], rings[0][j]))
            else:
                bm.faces.new((cv0, rings[0][j], rings[0][jn]))

        # Rounded 2-step outer tip dome:
        last_r = rings[-1]
        c_end = sum((v.co for v in last_r), Vector()) / len(last_r)
        mid_cap = []
        for v in last_r:
            q = c_end.lerp(v.co, 0.58) + Vector((side * 0.022, 0.010, 0.002))
            mid_cap.append(bm.verts.new(q))
        tip_v = bm.verts.new(c_end + Vector((side * 0.034, 0.018, 0.004)))
        for j in range(v_steps):
            jn = (j + 1) % v_steps
            if side > 0:
                bm.faces.new((last_r[j], mid_cap[j], mid_cap[jn], last_r[jn]))
                bm.faces.new((mid_cap[j], tip_v, mid_cap[jn]))
            else:
                bm.faces.new((last_r[j], last_r[jn], mid_cap[jn], mid_cap[j]))
                bm.faces.new((mid_cap[j], mid_cap[jn], tip_v))

    return lib.finish('HeadSquash__MarioMustache', bm, mat_hair, grp, smooth=True)


def build(lib, ref):
    """Build Outfit_castle-baile: Mario's puffy red M cap and bushy 6-scallop mustache."""
    grp = lib.make_group('Outfit_castle-baile')

    # Rich, pure matte-velvet Nintendo Mario crimson (low G/B stays vividly Mario red
    # under both EEVEE AgX and Three.js without washing out to coral/pink).
    mat_crown = lib.mat('OutfitMarioCapCrown', '#bf070c', roughness=0.78, coat=0.0)
    mat_band = lib.mat('OutfitMarioCapBand', '#a40509', roughness=0.80, coat=0.0)
    mat_bill = lib.mat('OutfitMarioCapBill', '#b3060b', roughness=0.72, coat=0.0)
    mat_emblem = lib.mat('OutfitMarioCapEmblem', '#f7f6f2', roughness=0.68, coat=0.0)
    mat_letter = lib.mat('OutfitMarioCapLetter', '#d4000c', roughness=0.54, coat=0.04)
    mat_mustache = lib.mat('OutfitMarioMustache', '#1a0f0a', roughness=0.68, coat=0.02)

    rim, rim_normals = _head_rim_loop(lib, ref, n_seg=60)
    crown = _build_puffy_crown(lib, ref, rim, rim_normals, mat_crown, grp)
    _build_hatband(lib, ref, rim, rim_normals, mat_band, grp)
    _build_bill(lib, ref, mat_bill, grp)

    # Center the white emblem proudly on the lower-front wall of the dome,
    # nestled cleanly above the arched bill with generous red dome arching over it.
    _build_emblem_and_letter(lib, crown, z_emblem=1.62, mat_white=mat_emblem, mat_letter=mat_letter, grp=grp)
    _build_mustache(lib, ref, mat_mustache, grp)

    return grp
