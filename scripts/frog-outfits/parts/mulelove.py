"""Mule Love (Tower of God) accessories for the 'flat-sunshine' world.

Part module for scripts/build-frog-outfits.py: build(lib, ref) -> Outfit_flat-sunshine.

The six sewn blue checked panels share the red cap's domed construction.
A short, slightly lower crown, navy band and forward-facing ochre bill give
Mule his own silhouette. The matching scarf uses the same palette as before.
"""
import math

import bmesh
from mathutils import Vector

BILL_OCHRE = '#e4a335'   # anime/webtoon bill (refs 03, 04, turnaround); the old #f0c169 read pale
BILL_UNDER = '#b77b29'   # ochre underside and stitching
SCARF_BLUE, SCARF_NAVY = '#6da0ef', '#1b2c4e'   # turnaround samples (notes.md)

# Mule's gingham (turnaround.jpg, notes.md samples: pale check #C5DEF4, light blue
# #B5CEED, intersecting blue #6091EE), each a step deeper so the page's bright key
# light does not wash the checks out: pale squares, blue stripes both ways, and the
# darkest blue where the stripes cross.
CHECK_PALE, CHECK_STRIPE, CHECK_CROSS = '#b9d0ea', '#789dd3', '#416bb0'
CHECK_STRIPE_W = 0.48  # stripe width as a fraction of the period
# One fabric check is roughly 0.19 frog units across. Each panel has its own
# planar warp and a meridional weft, keeping the front checks legible in profile.
CHECK_PERIOD = 0.38

AXIS = Vector((0.0, -0.02, 0.0))   # vertical axis the hat line and crown are measured around


def cap_check(u, v):
    """One period of Mule's gingham (u, v in [0, 1)): a blue stripe centred in the
    period both ways, darkest where the two cross, pale squares between."""
    a = abs(u % 1.0 - 0.5) < CHECK_STRIPE_W * 0.5
    b = abs(v % 1.0 - 0.5) < CHECK_STRIPE_W * 0.5
    return CHECK_CROSS if a and b else CHECK_STRIPE if a or b else CHECK_PALE


def scarf_blocks(u, v):
    """Large angular diagonal blocks with straight edges (turnaround.jpg back view,
    03-anime-cap-and-scarf.png): navy wedges across sky blue."""
    w = (u + 0.9 * v) % 1.0
    return SCARF_NAVY if w < 0.44 else SCARF_BLUE


# ----------------------------------------------------------------------------- cap
def _az_dir(a):
    """Horizontal direction at azimuth a: 0 = front (-Y), +pi/2 = the frog's left (+X)."""
    return Vector((math.sin(a), -math.cos(a), 0.0))


def _head_hit(ref, origin, direction):
    hit, n, _i, _d = ref['head_bvh'].ray_cast(origin, direction)
    if hit is None:
        return None, None
    n = n.normalized()
    if n.dot(direction) > 0:
        n = -n
    return hit, n


def _line_profile(a):
    """Sit a little higher over both visor wings and lower at the nape."""
    return 1.04 + 0.17 * math.cos(a)


def hat_line(lib, ref, n=72, visor_clear=0.075):
    """Closed hat line on the head (point, outward normal) per azimuth. Each point is
    raised along the head until the band it carries stays clear of the visor."""
    pts = []
    vb = ref['visor_bvh']
    for i in range(n):
        a = i * math.tau / n
        d = _az_dir(a)
        z = _line_profile(a)
        for _ in range(60):
            hit, hn = _head_hit(ref, Vector((AXIS.x, AXIS.y, z)) + d * 3.0, -d)
            if hit is None:
                raise RuntimeError(f'Mule cap hat line missed the head at {a:.3f}')
            # The band rises ~0.09 above the line and stands ~0.07 off the head.
            worst = 9.0
            for up in (0.0, 0.05, 0.10):
                for off in (0.0, 0.04, 0.08):
                    q = hit + hn * off + Vector((0.0, 0.0, up))
                    loc, _vn, _vi, dd = vb.find_nearest(q)
                    if loc is not None:
                        worst = min(worst, dd)
            if worst >= visor_clear:
                break
            z += 0.01
        pts.append(hit)
    # Smooth the line along the head (keeps the clearance: tiny moves).
    pts = lib.smooth_polyline(pts, 4, closed=True)
    out_p, out_n = [], []
    for p in pts:
        loc, hn, _i, _d = ref['head_bvh'].find_nearest(p)
        hn = hn.normalized()
        if hn.dot(Vector((p.x - AXIS.x, p.y - AXIS.y, 0.2))) < 0:
            hn = -hn
        out_p.append(loc)
        out_n.append(hn)
    return out_p, out_n


def build_crown(lib, group, check, line):
    crown, _ = lib.load_part("baseball_cap").build_crown(
        lib, group, check, "HeadSquash__MuleCap", line, 1.80, 0.0, Vector((0.0, -0.02, 0.60)),
    )
    mesh = crown.data
    layer = mesh.uv_layers.new(name="Gingham")
    for face in mesh.polygons:
        azimuth = math.atan2(face.center.x, -(face.center.y + 0.02))
        panel = (math.floor(azimuth / (math.pi / 3)) + 0.5) * math.pi / 3
        across = Vector((math.cos(panel), math.sin(panel), 0.0))
        for loop_index in face.loop_indices:
            vertex = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            radial = math.hypot(vertex.x, vertex.y + 0.02)
            elevation = math.atan2(vertex.z - 0.65, radial)
            layer.data[loop_index].uv = (
                vertex.dot(across) / CHECK_PERIOD + 0.25,
                elevation / CHECK_PERIOD + 0.25,
            )
    return crown


def crown_surface_frames(ref, line, normals):
    """Per hat-line point: the crown's outer hem point, its outward normal and the crown's
    upward tangent there (for the band and the bill root)."""
    frames = []
    up = Vector((0.0, 0.0, 1.0))
    for p0, hn in zip(line, normals):
        tangent = (up - hn * hn.dot(up)).normalized()
        frames.append((p0 + hn * 0.012, hn, tangent))
    return frames


BAND_H, BAND_D, BAND_K = 0.075, 0.022, 8


def band_frames(crown, frames):
    """The band's own frame per hat-line point, taken from the crown's real (solidified)
    outer surface: inner centre line, outward normal, up tangent, and the hem point."""
    from mathutils.bvhtree import BVHTree
    me = crown.data
    bvh = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    out = []
    for p, hn, tg in frames:
        mid = p + tg * (BAND_H * 0.5)
        hit, cn, _i, _d = bvh.ray_cast(mid + hn * 0.6, -hn)
        if hit is None:
            hit, cn = mid + hn * 0.04, hn
        cn = cn.normalized()
        if cn.dot(hn) < 0:
            cn = -cn
        up = (tg - cn * cn.dot(tg)).normalized()
        out.append((hit, cn, up, p))
    return out


def build_band(lib, grp, fabric, crown, frames):
    """A narrow denim band fitted along the bottom edge of the panels.
    Cross-section: a rounded rectangle BAND_H tall standing ~0.022 proud of the crown,
    its lower edge reaching the hem so the crown's cut edge never shows."""
    height, depth = BAND_H, BAND_D
    bf = band_frames(crown, frames)
    rings = []
    for hit, cn, up, _hem in bf:
        centre = hit + cn * (depth * 0.5 - 0.006)
        rings.append(lib.section_ring(centre, cn, up, depth * 0.5, height * 0.5, k=BAND_K, squish=0.42))
    band = lib.finish('HeadSquash__MuleCapBand', lib.loft(rings, closed_loop=True), fabric, grp)
    band.data.shade_smooth()
    return band


def build_cap(lib, ref, grp, check, denim, gold, gold_under):
    line, normals = hat_line(lib, ref)
    baseball = lib.load_part("baseball_cap")
    line = baseball.brim_seat(line, 0.0)
    crown = build_crown(lib, grp, check, line)
    frames = crown_surface_frames(ref, line, normals)
    build_band(lib, grp, denim, crown, frames)
    baseball.build_bill(
        lib, grp, "HeadSquash__MuleCapBill", gold, gold_under, line, normals,
        0.0, math.radians(71), 0.73, 0.052,
    )


# ----------------------------------------------------------------------------- scarf (unchanged)
def _surface_radius(bvhs, a, z):
    """Distance from the z axis to the outermost of the given surfaces at azimuth a, height z."""
    d = Vector((math.cos(a), math.sin(a), 0.0))
    best = 0.0
    for bvh in bvhs:
        loc, _n, _i, _d = bvh.ray_cast(Vector((0.0, 0.0, z)) + d * 3.0, -d)
        if loc is not None:
            best = max(best, Vector((loc.x, loc.y, 0.0)).length)
    return best


def build_scarf(lib, ref, grp, blocks):
    head = ref['head_bvh']
    drink = ref['drink_bvh']

    def build(body, tag):
        n, m = 56, 8
        rings = []
        for k in range(n):
            a = -math.pi / 2 + (k / n) * math.tau
            a_rel = ((a + math.pi / 2 + math.pi) % math.tau) - math.pi
            front_v = math.exp(-((a_rel / 0.46) ** 2))      # behind the held carton
            back = 0.5 - 0.5 * math.cos(a_rel)                # 0 front .. 1 back
            ease = back * back * (3 - 2 * back)
            # Pulled up under the chin: the top edge tucks into the jaw all round,
            # a little lower behind the carton and higher at the nape.
            sides = math.sin(a_rel) ** 2                      # over the shoulder caps
            z_lo = -0.20 + 0.05 * ease + 0.05 * sides
            z_hi = 0.15 + 0.13 * ease - 0.10 * front_v
            thick = 0.125 + 0.035 * ease - 0.085 * front_v
            d = Vector((math.cos(a), math.sin(a), 0.0))
            inner, outer = [], []
            for i in range(m):
                f = i / (m - 1)
                z = z_lo + (z_hi - z_lo) * f
                r_in = max(_surface_radius([head], a, z), _surface_radius([body['base_bvh']], a, z)) + 0.012
                bulge = math.sin(math.pi * (0.06 + 0.88 * f)) ** 0.55
                # A soft wrap crease across the outside (the scarf is wound twice).
                crease = 0.022 * math.exp(-(((f - (0.50 + 0.16 * math.sin(a))) / 0.10) ** 2))
                r_out = r_in + max(0.016, thick * bulge - crease)
                inner.append(Vector((0.0, 0.0, z)) + d * r_in)
                outer.append(Vector((0.0, 0.0, z)) + d * r_out)
            # Rounded top and bottom lips.
            top = Vector((0.0, 0.0, z_hi + 0.018)) + d * ((inner[-1].xy.length + outer[-1].xy.length) * 0.5)
            bot = Vector((0.0, 0.0, z_lo - 0.022)) + d * ((inner[0].xy.length + outer[0].xy.length) * 0.5)
            ring = inner + [top] + list(reversed(outer)) + [bot]
            # Never touch the held carton or straw: slide offending points back.
            for p in ring:
                for _ in range(8):
                    loc, nn, _i, dd = drink.find_nearest(p)
                    if loc is None or (dd > 0.03 and (p - loc).dot(nn) > 0):
                        break
                    p.y += 0.02
            rings.append(ring)
        wrap = lib.finish('Chest__MuleScarf', lib.loft(rings, closed_loop=True), blocks, grp)
        wrap.data.shade_smooth()
        lib.PERIOD_U[wrap.name] = 3.0
        lib.set_uvs(wrap, lambda co: (math.atan2(co.y, co.x) / math.tau * 3.0, co.z * 1.1))

        # Two long broad tails hanging down the back from beneath the wrap.
        tails = bmesh.new()
        for side in (-1, 1):
            a0 = math.pi / 2 - side * 0.42
            rows_t, cols_t = 18, 5
            grid = []
            for j in range(rows_t + 1):
                t = j / rows_t
                z = 0.08 - 1.46 * t
                width = 0.40 + 0.12 * t
                row = []
                for i in range(cols_t + 1):
                    s_ = (i / cols_t - 0.5) * width
                    a = a0 + s_ / 0.95
                    r = lib.radius_at([body['base_bvh'], body['shorts_bvh']], a, z - 0.05, z + 0.05, samples=3)
                    if z > -0.25:
                        r = max(r, _surface_radius([head], a, z) + 0.02)
                    r = max(r, 0.55) + 0.06 + 0.08 * t * t
                    zz = z - (0.18 * (i / cols_t if side > 0 else 1 - i / cols_t)) * lib.smoothstep(0.85, 1.0, t)
                    row.append(Vector((math.cos(a) * r, math.sin(a) * r, zz)))
                grid.append(row)
            bt = bmesh.new()
            gv = [[bt.verts.new(p) for p in row] for row in grid]
            for j in range(rows_t):
                for i in range(cols_t):
                    bt.faces.new((gv[j][i], gv[j][i + 1], gv[j + 1][i + 1], gv[j + 1][i]))
            lib.bm_append(tails, bt)
        tail_obj = lib.finish('Chest__MuleScarfTails', tails, blocks, grp)
        mod = tail_obj.modifiers.new('Solidify', 'SOLIDIFY')
        mod.thickness, mod.offset = 0.038, 1.0
        lib.apply_modifiers(tail_obj)
        tail_obj.data.shade_smooth()
        lib.PERIOD_U[tail_obj.name] = 3.0
        lib.set_uvs(tail_obj, lambda co: (math.atan2(co.y, co.x) / math.tau * 3.0, co.z * 0.55))

    lib.per_body(grp, ref, build)


def build(lib, ref):
    grp = lib.make_group('Outfit_flat-sunshine')
    check = lib.textured_mat('OutfitMuleCapGingham', lib.pattern_image('MuleGingham', 64, cap_check), roughness=0.84)
    gold = lib.mat('OutfitMuleCapBill', BILL_OCHRE, roughness=0.55)
    gold_under = lib.mat('OutfitMuleCapBillUnder', BILL_UNDER, roughness=0.7)
    blocks = lib.textured_mat('OutfitMuleScarf', lib.pattern_image('MuleScarfBlocks', 256, scarf_blocks), roughness=0.88)
    denim = lib.mat('OutfitMuleCapBand', '#6689b9', roughness=0.82)
    build_cap(lib, ref, grp, check, denim, gold, gold_under)
    build_scarf(lib, ref, grp, blocks)
    return grp
