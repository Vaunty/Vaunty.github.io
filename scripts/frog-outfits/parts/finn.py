"""Finn the Human (Adventure Time) for the 'ooo-dusk' world: white bear hat + green backpack.

build(lib, ref) -> Outfit_ooo-dusk. The hat is head-only (built once); the backpack and
straps touch the torso, so they are built once per frog body with lib.per_body.

Hat (December 2 scene-fit pass): a one-piece white hood fitted to the real head. Every
hood point is ray-cast onto the frog's head from its centre and relaxed outward like
cloth (it bridges the eye mounds instead of copying them), so the rolled face rim lies
on the cheeks, temples and chin with no air pocket at any angle. The face opening is
sized from the actual features: it frames the whole cat-eye visor including the
wingtips, passes behind the cheek blush and the lip corners, and dips under the chin
behind the straw, so visor, lips, straw and expression stay fully visible. Above the
face the cloth puffs into Finn's soft rounded crown with two short ear nubs.
Backpack: a single soft egg-shaped volume with a light upper panel and darker body;
short padded straps turn under the arms.
References: refs/finn/sources.md (scratchpad).
"""
import math

import bmesh
from mathutils import Matrix, Vector


# ----------------------------------------------------------------------------- hat
# Directions are measured from the head's centre: azimuth 0 = straight ahead (-Y),
# +azimuth toward the frog's left (+X); elevation up from the horizontal.
HEAD_C = Vector((0.0, -0.03, 0.62))
SHELL_THICK, RIM_R = 0.040, 0.026
GAP_RIM, GAP_MIN = 0.014, 0.012
SEGS = 36

# Face opening, a superellipse in (azimuth, elevation) degrees. It is wider at the top
# so the visor wingtips stay framed by skin, narrows behind the cheek blush and lip
# corners, and closes under the chin (below the straw's path into the mouth).
WIN_EL_C, WIN_B = -1.5, 41.5         # spans elevation -43 .. 40: the top edge sits just above the glasses
WIN_A_TOP, WIN_A_BOT = 101.0, 79.0   # half-widths (azimuth) of the upper / lower halves
WIN_P_TOP, WIN_P_BOT = 6.0, 2.2      # a squared top keeps the wingtips framed, a rounded chin


def smoothstep(e0, e1, x):
    t = min(max((x - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def direction(az, el):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def head_radius(ref, az, el):
    d = direction(az, el)
    hit = ref['head_bvh'].ray_cast(HEAD_C + d * 4.0, -d)[0]
    if hit is None:
        raise RuntimeError(f'Finn hood ray missed the head at az {az:.1f} el {el:.1f}')
    return (hit - HEAD_C).length


def hem_z(az):
    # The hem follows the head's lower contour: at the collar behind, tucked under the
    # jaw in front (behind the held carton, which starts at y -0.76).
    return 0.02 - 0.07 * math.sqrt(max(0.0, math.cos(math.radians(az))))


def hem_elevation(ref, az):
    lo, hi = -85.0, 0.0
    for _ in range(32):
        mid = 0.5 * (lo + hi)
        z = HEAD_C.z + head_radius(ref, az, mid) * math.sin(math.radians(mid))
        lo, hi = (mid, hi) if z < hem_z(az) else (lo, mid)
    return 0.5 * (lo + hi)


def window_outline(steps):
    """(azimuth, elevation) of the opening's right edge from the bottom pole to the top pole."""
    out = []
    for k in range(steps + 1):
        t = -math.pi / 2 + math.pi * k / steps
        s, c = math.sin(t), math.cos(t)
        p = WIN_P_TOP if s > 0 else WIN_P_BOT
        el = WIN_EL_C + WIN_B * math.copysign(abs(s) ** (2.0 / p), s)
        sn = (el - WIN_EL_C) / WIN_B
        a = WIN_A_BOT + (WIN_A_TOP - WIN_A_BOT) * smoothstep(-0.15, 0.45, sn)
        az = a * abs(c) ** (2.0 / p)
        out.append((az, el))
    out[0] = (0.0, out[0][1])
    out[-1] = (0.0, out[-1][1])
    return out


STRAP_ROWS, TOP_ROWS, WIN_STEPS = 2, 5, 20


def _row_el_at(row, az):
    """Elevation of a row at azimuth az (linear in the row's own azimuth samples)."""
    if az <= row[0][0]:
        return row[0][1]
    for (a0, e0), (a1, e1) in zip(row, row[1:]):
        if a0 <= az <= a1:
            return e0 + (e1 - e0) * (az - a0) / max(1e-9, a1 - a0)
    return row[-1][1]


def hood_rows(ref):
    """Rows of (azimuth, elevation) samples, hem to crown. Window rows start and end on
    the opening's edge; full rows run all the way round. Every interior sample is kept
    at least a little above the row below it, so no quad can fold."""
    win = window_outline(WIN_STEPS)
    cols = SEGS
    hem_el = {}

    def el_hem(az):
        key = round(az % 360.0, 4)
        if key not in hem_el:
            hem_el[key] = hem_elevation(ref, az)
        return hem_el[key]

    def blend(e_front, e_back, az, a0):
        u = min(abs(az), abs(360.0 - az)) - a0
        u = max(0.0, u) / max(1e-6, 180.0 - a0)
        return e_front + (e_back - e_front) * smoothstep(0.0, 1.0, u)

    back_lo = el_hem(180.0) + 9.0
    back_hi = 44.0
    full = [360.0 * j / cols for j in range(cols + 1)]
    hem = [(az, el_hem(az)) for az in full]
    # The opening's bottom-pole row runs right round the head above the hem.
    bottom = [(az, max(blend(win[0][1], back_lo, az, 0.0), el_hem(az) + 4.0)) for az in full]
    rows = [hem]
    for r in range(1, STRAP_ROWS + 1):
        f = r / (STRAP_ROWS + 1)
        rows.append([(az, eh + (eb - eh) * f) for (az, eh), (_a, eb) in zip(hem, bottom)])
    rows.append(bottom)
    for k in range(1, WIN_STEPS + 1):
        a0, e0 = win[k]
        back = back_lo + (back_hi - back_lo) * k / WIN_STEPS
        prev = rows[-1]
        row = []
        for j in range(cols + 1):
            az = a0 + (360.0 - 2.0 * a0) * j / cols
            el = blend(e0, back, az, a0)
            if 0 < j < cols:
                el = max(el, _row_el_at(prev, az) + 1.0)
            row.append((az, el))
        rows.append(row)
    for r in range(1, TOP_ROWS + 1):
        f = r / (TOP_ROWS + 1)
        front = win[-1][1] + (88.0 - win[-1][1]) * f
        back = back_hi + (88.0 - back_hi) * f
        prev = rows[-1]
        rows.append([(az, max(blend(front, back, az, 0.0), _row_el_at(prev, az) + 1.0)) for az in full])
    return rows, win


def relax_outward(ref, bm, fixed, gap, iters, factor=0.5):
    """Laplacian smoothing that may only move a vertex outward of the head, so the cloth
    bridges the hollows between the eye mounds instead of copying them."""
    bvh = ref['head_bvh']
    free = [v for v in bm.verts if v not in fixed]
    for _ in range(iters):
        moves = {}
        for v in free:
            nb = [e.other_vert(v).co for e in v.link_edges]
            q = v.co.lerp(sum(nb, Vector()) / len(nb), factor)
            loc, n, _i, d = bvh.find_nearest(q)
            if loc is not None and ((q - loc).dot(n) < 0 or d < gap):
                q = loc + n.normalized() * gap
            moves[v] = q
        for v, q in moves.items():
            v.co = q


def puff(p, rim_pts):
    """Soft cloth volume above and behind the face; zero at the rolled face rim."""
    near = min((p - q).length for q in rim_pts)
    fade = smoothstep(0.05, 0.42, near)
    crown = 0.105 * smoothstep(0.95, 1.42, p.z)
    back = 0.035 * smoothstep(-0.2, 0.45, p.y) * smoothstep(0.15, 0.8, p.z)
    return (crown + back) * fade


def hood_bm(ref):
    rows, win = hood_rows(ref)
    first_win = 1 + STRAP_ROWS
    bm = bmesh.new()
    grid = []
    for r, row in enumerate(rows):
        verts = [bm.verts.new(HEAD_C + direction(az, el) * (head_radius(ref, az, el) + GAP_RIM))
                 for az, el in row[:-1]]
        # Full rows close on themselves (shared seam vertex at the front), so the cloth
        # relaxes as one piece; window rows end on the opening's two edges.
        is_window = first_win < r < first_win + WIN_STEPS
        last = (bm.verts.new(HEAD_C + direction(*row[-1]) * (head_radius(ref, *row[-1]) + GAP_RIM))
                if is_window else verts[0])
        grid.append(verts + [last])
    for a, b in zip(grid, grid[1:]):
        for j in range(SEGS):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    tip = bm.verts.new(HEAD_C + direction(0.0, 90.0) * (head_radius(ref, 0.0, 90.0) + GAP_RIM))
    for j in range(SEGS):
        bm.faces.new((grid[-1][j], grid[-1][j + 1], tip))
    # The face edge = first and last column of every window row; the hem = the first row.
    face_edge = [grid[first_win + k][0] for k in range(len(win))]
    face_edge += [grid[first_win + k][-1] for k in reversed(range(len(win)))]
    hem = grid[0][:-1]
    fixed = set(face_edge) | set(hem)
    # Rays graze the jaw at the hem; keep the fixed edges outside the head too.
    for v in fixed:
        loc, n, _i, d = ref['head_bvh'].find_nearest(v.co)
        if loc is not None and ((v.co - loc).dot(n) < 0 or d < GAP_MIN):
            v.co = loc + n.normalized() * GAP_MIN
    relax_outward(ref, bm, fixed, GAP_MIN, 14)
    rim_pts = [v.co.copy() for v in face_edge]
    for v in bm.verts:
        if v in fixed:
            continue
        d = (v.co - HEAD_C).normalized()
        v.co += d * puff(v.co, rim_pts)
    relax_outward(ref, bm, fixed, GAP_MIN, 4, factor=0.35)
    face_loop = [v.co.copy() for v in face_edge]
    hem_loop = [v.co.copy() for v in hem]
    return bm, face_loop, hem_loop


def build_ear(lib, side, base, tilt_out=8.0, lean_back=2.0, height=0.28, rx=0.22, ry=0.17, segs=20, rings=12,
              root=0.40):
    """Short squircle-capped cloth nub, with its cylindrical root buried in the hood."""
    bm = bmesh.new()
    ring_list = []
    levels = [(-root, 1.0)] + [
        (math.sin(i / rings * math.pi / 2) ** 0.5,
         math.cos(i / rings * math.pi / 2) ** 0.5)
        for i in range(rings)
    ] + [(1.0, 0.0)]
    for t, f in levels[:-1]:
        ring = []
        for j in range(segs):
            ang = j / segs * math.tau
            x = math.cos(ang) * rx * f
            y = math.sin(ang) * ry * f
            ring.append(bm.verts.new((x, y, t * height)))
        ring_list.append(ring)
    tip = bm.verts.new((0.0, 0.0, height))
    for k in range(len(ring_list) - 1):
        for j in range(segs):
            jn = (j + 1) % segs
            bm.faces.new((ring_list[k][j], ring_list[k][jn], ring_list[k + 1][jn], ring_list[k + 1][j]))
    for j in range(segs):
        bm.faces.new((ring_list[-1][j], ring_list[-1][(j + 1) % segs], tip))
    bottom = bm.verts.new((0.0, 0.0, levels[0][0] * height))
    for j in range(segs):
        bm.faces.new((bottom, ring_list[0][(j + 1) % segs], ring_list[0][j]))
    rot = Matrix.Rotation(math.radians(tilt_out * side), 4, 'Y') @ Matrix.Rotation(math.radians(lean_back), 4, 'X')
    bmesh.ops.transform(bm, matrix=Matrix.Translation(base) @ rot, verts=bm.verts)
    return bm


def _clean_loop(points, min_step=1e-4):
    out = []
    for p in points:
        if not out or (p - out[-1]).length > min_step:
            out.append(p)
    if (out[0] - out[-1]).length <= min_step:
        out.pop()
    return out


def rim_path(lib, ref, loop, step):
    """The rolled edge: on the shell's mid-thickness, smoothed, sitting on the head."""
    pts = lib.smooth_polyline(lib.resample(_clean_loop(loop), step, closed=True), 2, closed=True)
    out = []
    for p in pts:
        loc, n, _i, _d = ref['head_bvh'].find_nearest(p)
        n = n.normalized()
        if n.dot(p - HEAD_C) < 0:
            n = -n
        out.append(loc + n * (GAP_RIM + SHELL_THICK * 0.5))
    return out


def build_hat(lib, ref, grp):
    white = lib.mat('OutfitFinnHatWhite', '#f6f6f1', roughness=0.9)
    bm, face_loop, hem_loop = hood_bm(ref)
    hat = lib.shell_object('HeadSquash__FinnHat', bm, SHELL_THICK, white, grp)
    rims = bmesh.new()
    for loop, step in ((face_loop, 0.055), (hem_loop, 0.075)):
        lib.bm_append(rims, lib.bm_tube(rim_path(lib, ref, loop, step), RIM_R, segs=6, closed=True))
    lib.finish('HeadSquash__FinnHatRim', rims, white, grp)

    ears = bmesh.new()
    for side in (-1, 1):
        hit, normal = lib.ray_frame(hat, (side * 0.62, -0.06, 3.0), (0, 0, -1))
        tilt = math.degrees(math.atan2(normal.x, normal.z))
        base = hit - normal * 0.012
        lib.bm_append(ears, build_ear(lib, side, base, tilt_out=max(8.0, abs(tilt) * 0.8), root=0.22))
    lib.finish('HeadSquash__FinnHatEars', ears, white, grp)


# ----------------------------------------------------------------------------- backpack
class Pack:
    """One continuous soft bag, with a shared surface at the two colour panels.

    The front side is set into the shirt. Unlike a depth field sampled at the
    outline, this gives the side a smooth convex silhouette without a lid shelf.
    """

    def __init__(self, body, scale=1.0):
        self.a = 0.65 * scale
        self.b = 0.58 * (1 + 0.50 * (scale - 1))
        self.depth = 0.42 * (1 + 0.35 * (scale - 1))
        self.zc = -0.43
        loc, _n, _i, _d = body['base_bvh'].ray_cast(Vector((0, 3, self.zc)), Vector((0, -1, 0)))
        self.yc = loc.y + 0.035
        self.split = 0.13  # light panel occupies the upper 44% of the egg

    def point(self, theta, phi, off=0.0):
        t = math.sin(theta)
        radius = math.cos(theta)
        # Slightly fuller below the midpoint, as in Finn's soft green pack.
        x = self.a * radius * math.cos(phi) * (1 - 0.075 * t)
        y = self.yc + self.depth * radius * math.sin(phi)
        z = self.zc + self.b * t
        n = Vector((x / self.a ** 2, (y - self.yc) / self.depth ** 2,
                    (z - self.zc) / self.b ** 2)).normalized()
        return Vector((x, y, z)) + n * off


def pack_panel_bm(pk, lo, hi, rings, segs=40):
    """Latitude patch; the two material panels meet on precisely the same ring."""
    bm = bmesh.new()
    grid = []
    for k in range(rings + 1):
        theta = lo + (hi - lo) * k / rings
        if abs(abs(theta) - math.pi / 2) < 1e-6:
            grid.append([bm.verts.new(pk.point(theta, 0))])
        else:
            grid.append([bm.verts.new(pk.point(theta, j / segs * math.tau)) for j in range(segs)])
    for a, b in zip(grid, grid[1:]):
        for j in range(segs):
            jn = (j + 1) % segs
            if len(a) == 1:
                bm.faces.new((a[0], b[jn], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[j], a[jn], b[0]))
            else:
                bm.faces.new((a[j], a[jn], b[jn], b[j]))
    return bm


def torso_ray(body, omega_deg, z, lift):
    """Point on the shirt at azimuth omega (0 = straight ahead, 90 = frog's left side, 180 = back)."""
    w = math.radians(omega_deg)
    d = Vector((math.sin(w), -math.cos(w), 0.0))
    loc, n, _i, _d = body['base_bvh'].ray_cast(Vector((0, 0, z)) + d * 3.0, -d)
    if loc is None:
        return None, None
    n = n.normalized()
    if n.dot(d) < 0:
        n = -n
    return loc + n * lift, n


def half_width(body, z):
    loc, _n, _i, _d = body['base_bvh'].ray_cast(Vector((3.0, 0, z)), Vector((-1, 0, 0)))
    return loc.x if loc else 0.9


def catmull(points, per=4):
    out = []
    n = len(points)
    for i in range(n - 1):
        p0, p1, p2, p3 = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, n - 1)]
        for s in range(per):
            t = s / per
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2
                                    + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3) for c in range(2)))
    out.append(tuple(points[-1]))
    return out


def strap_path(body, side, spec, lift):
    """spec = [(omega_deg, z)] control points -> points + normals on the shirt for one side."""
    pts, nrm = [], []
    for om, z in catmull(spec):
        p, n = torso_ray(body, om * side, z, lift)
        if p is not None:
            pts.append(p)
            nrm.append(n)
    return pts, nrm


def omega_of(body, x, z):
    return math.degrees(math.asin(min(x / half_width(body, z), 0.98)))


def build_pack(lib, ref, grp, body, tag):
    body_m = lib.mat('OutfitFinnPackBody', '#47a24a', roughness=0.74)
    lid_m = lib.mat('OutfitFinnPackLid', '#8fd274', roughness=0.74)
    strap_m = lib.mat('OutfitFinnPackStrap', '#2f8b40', roughness=0.76)
    # Match the shoulder/back width of each real shirt, rather than copying a
    # fixed lunchbox onto the wide frog. A gentler height scale respects its waist.
    scale = half_width(body, -0.62) / half_width(ref['bodies']['tailored'], -0.62)
    pk = Pack(body, scale)
    lib.finish('Chest__FinnPackBody', pack_panel_bm(pk, -math.pi / 2, pk.split, 12), body_m, grp)
    lib.finish('Chest__FinnPackLid', pack_panel_bm(pk, pk.split, math.pi / 2, 10), lid_m, grp)
    # A fine sewn welt follows the shared surface; it never becomes an overhang.
    edge = [pk.point(pk.split, j / 56 * math.tau, 0.002) for j in range(56)]
    lib.finish('Chest__FinnPackLidSeam', lib.bm_tube(edge, 0.010, segs=6, closed=True), lid_m, grp)

    straps = bmesh.new()
    spec = [(omega_of(body, 0.50 * scale, 0.018), 0.018),
            (omega_of(body, 0.57 * scale, -0.10), -0.10),
            (omega_of(body, 0.68 * scale, -0.24), -0.24),
            (92.0, -0.40), (108.0, -0.52), (130.0, -0.62), (150.0, -0.84)]
    top_back = [(156.0, -0.27), (153.0, -0.11), (149.0, 0.018)]
    for side in (-1, 1):
        for path in (spec, top_back):
            pts, nrm = strap_path(body, side, path, lift=0.025)
            lib.bm_append(straps, lib.bm_tube(pts, 0.085 * scale, segs=8, aspect=0.24, flat=nrm))
    lib.finish('Chest__FinnPackStraps', straps, strap_m, grp)


def build(lib, ref):
    grp = lib.make_group('Outfit_ooo-dusk')
    build_hat(lib, ref, grp)
    lib.per_body(grp, ref, lambda body, tag: build_pack(lib, ref, grp, body, tag))
    return grp
