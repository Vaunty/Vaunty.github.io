"""Gintoki outfit for the last-call world."""
import math

import bmesh
from mathutils import Vector


UP = Vector((0, 0, 1))


def build(lib, ref):
    grp = lib.make_group('Outfit_last-call')
    build_hair(lib, ref, grp)
    build_waist(lib, ref, grp)
    build_geta(lib, ref, grp)
    return grp


def build_geta(lib, ref, grp):
    wood = lib.textured_mat('OutfitGetaWood', lib.pattern_image('GetaCypress', 128, cypress), 0.58)
    teeth_m = lib.mat('OutfitGetaTeeth', '#a87c4b', roughness=0.7)
    hanao = lib.mat('OutfitGetaHanao', '#c0202b', roughness=0.55)
    knot = lib.mat('OutfitGetaKnot', '#1d1416', roughness=0.5)
    legs = ref['legs_bvh']
    top = lib.FLOOR_Z
    for side, bone in ((1, 'FootL'), (-1, 'FootR')):
        xc = side * 0.49
        y_heel, y_toe = 0.31, -0.79
        plat = lib.bm_box((0.58, y_heel - y_toe, 0.065), center=(xc, (y_heel + y_toe) / 2, top - 0.0325), bevel=0.022, segs=3)
        deck = lib.finish(f'{bone}__GetaPlatform', plat, wood, grp)
        lib.set_uvs(deck, lambda p: ((p.x - xc) / 0.60 + 0.5, (p.y + 0.79) / 1.10))
        teeth = bmesh.new()
        for ty in (0.08, -0.52):
            lib.bm_append(teeth, lib.bm_box((0.52, 0.08, lib.GETA_LIFT - 0.065), center=(xc, ty, top - 0.065 - (lib.GETA_LIFT - 0.065) / 2), bevel=0.012))
        lib.finish(f'{bone}__GetaTeeth', teeth, teeth_m, grp)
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
            path = lib.smooth_polyline(lib.resample(ctrl, 0.040), 3)
            lifted = []
            for p in path:
                loc, n, _i, d = legs.find_nearest(p)
                if loc is not None and p.z > top + 0.02:
                    inside = (p - loc).dot(n) < 0
                    if inside or d < 0.045:
                        p = loc + n.normalized() * 0.045
                lifted.append(p)
            lifted = lib.smooth_polyline(lifted, 2)
            lib.bm_append(straps, lib.bm_tube(lifted, 0.029, segs=8, aspect=0.75, flat=[UP] * len(lifted)))
        lib.finish(f'{bone}__GetaHanao', straps, hanao, grp)
        lib.finish(f'{bone}__GetaKnot', lib.bm_sphere(0.043, 12, 7, scale=(1.0, 1.2, 0.8), center=(front.x, front.y, front.z + 0.02)), knot, grp)


def cypress(u, v):
    # Quiet end-to-end grain on the sanded geta deck.
    line = math.sin(38 * u + 1.6 * math.sin(6 * v + 9 * u) + 0.6 * math.sin(17 * u - 3 * v))
    tone = round(4 * line - 6 * max(0, line) ** 6)
    return '#%02x%02x%02x' % (216 + tone, 180 + tone, 127 + tone)


HAIR_C = Vector((0.0, -0.03, 0.62))   # head centre used for directions
WHORL = (150.0, 72.0)                  # crown whorl (azimuth, elevation in degrees), top-back


def _dir(az, el):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def _head_hit(ref, d):
    hit = ref['head_bvh'].ray_cast(HAIR_C + d * 4.0, -d)[0]
    if hit is None:
        raise RuntimeError('Gintoki hair ray missed the head')
    return hit


def _slerp(a, b, t):
    dot = max(-1.0, min(1.0, a.dot(b)))
    om = math.acos(dot)
    if om < 1e-6:
        return a.copy()
    return (a * math.sin((1 - t) * om) + b * math.sin(t * om)) / math.sin(om)


def _keep_clear(obj, ref, minimum=0.035):
    """Push any hair vertex out of the cat-eye visor's neighbourhood."""
    bvh = ref['visor_bvh']
    for vert in obj.data.vertices:
        hit, normal, _, _d = bvh.find_nearest(vert.co, minimum)
        if hit is None:
            continue
        delta = vert.co - hit
        out = delta.normalized() if delta.dot(normal) > 0.0 else normal
        vert.co = hit + out * minimum
    obj.data.update()


def _lens_lock(bm, centers, normals, widths, relief=0.60, under=0.20):
    """A soft, flattened lock: lens section (domed top, flat underside) lofted along a
    wavy curve, finishing in one rounded point. Broad and overlapping, not a spike."""
    # Two soft ridges with a strand groove between them, so each clump reads as hair.
    profile = ((-1.0, 0.0), (-0.50, relief), (0.0, relief * 0.68), (0.50, relief), (1.0, 0.0),
               (0.45, -under), (-0.45, -under))
    n = len(profile)
    rings = []
    count = len(centers)
    for i in range(count - 1):
        tangent = (centers[min(i + 1, count - 1)] - centers[max(i - 1, 0)]).normalized()
        side = tangent.cross(normals[i]).normalized()
        up = side.cross(tangent).normalized()
        w = widths[i]
        rings.append([bm.verts.new(centers[i] + side * (lat * w) + up * (rel * w)) for lat, rel in profile])
    tip = bm.verts.new(centers[-1])
    bm.faces.new(list(reversed(rings[0])))
    for a, b in zip(rings, rings[1:]):
        for j in range(n):
            k = (j + 1) % n
            bm.faces.new((a[j], a[k], b[k], b[j]))
    for j in range(n):
        bm.faces.new((rings[-1][j], rings[-1][(j + 1) % n], tip))


def wavy_lock(lib, ref, bm, end, width, *, start=0.18, lift=(0.10, 0.12, 0.12), wave=0.045,
              waves=1.0, phase=0.0, curl=0.10, flick=0.06, sweep=0.0, samples=9):
    """A lock that grows from near the crown whorl to `end` (azimuth, elevation),
    hugging the head at a tier-dependent lift. Natural perm: it swings in a lateral
    S-wave, bends sideways (`sweep`) as it goes, and its tip curls (`curl`, sideways)
    and flicks off the mass (`flick`, outward)."""
    d0 = _dir(*WHORL)
    d1 = _dir(*end)
    centers, normals, widths = [], [], []
    base = []
    for i in range(samples):
        u = start + (1.0 - start) * i / (samples - 1)
        d = _slerp(d0, d1, u)
        base.append((u, d))
    pts = []
    for i, (u, d) in enumerate(base):
        hit = _head_hit(ref, d)
        t = i / (samples - 1)
        k = min(len(lift) - 2, int(t * (len(lift) - 1)))
        f = t * (len(lift) - 1) - k
        h = lift[k] + (lift[k + 1] - lift[k]) * f + flick * t ** 2.4
        pts.append((t, hit, d, h))
    for i, (t, hit, d, h) in enumerate(pts):
        nxt = pts[min(i + 1, samples - 1)][1]
        prv = pts[max(i - 1, 0)][1]
        tangent = (nxt - prv).normalized()
        side = tangent.cross(d).normalized()
        lateral = wave * math.sin(math.tau * waves * t + phase) * math.sin(math.pi * min(1.0, t * 1.3))
        lateral += sweep * t ** 1.6 + curl * t ** 3.2
        p = hit + d * h + side * lateral
        centers.append(p)
        normals.append(d)
        # Broad clump that stays full, then rounds off into a soft curled point.
        if t < 0.35:
            shape = 0.84 + 0.16 * math.sin(0.5 * math.pi * t / 0.35)
        else:
            shape = max(0.07, (1.0 - ((t - 0.35) / 0.65) ** 2.6) ** 0.75)
        widths.append(width * shape)
    _lens_lock(bm, centers, normals, widths)


def _shell(lib, ref, grp, material, cols=34, rows=9):
    """A fluffy undercoat over the scalp (grid radiating from the whorl), so no skin
    shows between the locks; it ends at a soft hairline above the visor and the nape."""
    head = ref['head_bvh']
    pole = _dir(*WHORL)
    e1 = Vector((0.0, -1.0, 0.0))
    e1 = (e1 - pole * e1.dot(pole)).normalized()
    e2 = pole.cross(e1).normalized()

    def direction(phi, s):
        return pole * math.cos(s) + (e1 * math.cos(phi) + e2 * math.sin(phi)) * math.sin(s)

    def inside(p):
        front = lib.visor_line(p.x) + 0.035
        back = lib.smoothstep(-0.25, 0.40, p.y)
        floor = front * (1.0 - back) + 0.76 * back
        floor = max(floor, 0.92 * lib.smoothstep(0.55, 0.95, abs(p.x)) * (1.0 - back))
        return p.z > floor

    bm = bmesh.new()
    centre = bm.verts.new(_head_hit(ref, pole) + pole * 0.10)
    grid = []
    for j in range(cols):
        phi = math.tau * j / cols
        lo, hi = 0.05, 2.6
        for _ in range(26):
            mid = 0.5 * (lo + hi)
            p = head.ray_cast(HAIR_C + direction(phi, mid) * 4.0, -direction(phi, mid))[0]
            if p is not None and inside(p):
                lo = mid
            else:
                hi = mid
        column = []
        for k in range(1, rows + 1):
            t = k / rows
            d = direction(phi, lo * t ** 0.9)
            hit = _head_hit(ref, d)
            loc, n, _i, _d = head.find_nearest(hit)
            column.append(bm.verts.new(hit + n.normalized() * (0.025 + 0.105 * (1.0 - t ** 2.2))))
        grid.append(column)
    for j in range(cols):
        a, b = grid[j], grid[(j + 1) % cols]
        bm.faces.new((centre, a[0], b[0]))
        for k in range(rows - 1):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    shell = lib.shell_object('HeadSquash__GintokiHairShell', bm, 0.028, material, grp)
    _keep_clear(shell, ref)
    return shell


# Lock layout. Ends are (azimuth, elevation) seen from the head's centre; azimuth 0
# is the face, +90 the frog's left. Each tier rides higher than the one below it.
#            end            width  start  wave   waves phase  curl   flick  sweep
FRINGE = [((-64.0, 38.0), 0.162, 0.34, 0.070, 1.6, 0.4, 0.17, 0.10, 0.05),
          ((-48.0, 40.0), 0.200, 0.30, 0.070, 1.6, 2.1, 0.19, 0.08, 0.07),
          ((-32.0, 37.0), 0.189, 0.28, 0.070, 1.6, 4.0, -0.11, 0.09, 0.05),
          ((-17.0, 34.0), 0.166, 0.26, 0.070, 1.6, 1.0, 0.17, 0.08, 0.07),
          ((-3.0, 31.0), 0.185, 0.26, 0.070, 1.6, 3.3, 0.19, 0.09, 0.05),
          ((12.0, 35.0), 0.180, 0.26, 0.070, 1.6, 5.1, 0.21, 0.09, 0.07),
          ((27.0, 38.0), 0.174, 0.28, 0.070, 1.6, 0.7, -0.11, 0.08, 0.05),
          ((43.0, 40.0), 0.200, 0.30, 0.070, 1.6, 2.6, 0.19, 0.09, 0.07),
          ((59.0, 38.0), 0.176, 0.34, 0.070, 1.6, 4.8, 0.21, 0.10, 0.05)]
FRINGE_TOP = [((-55.0, 47.0), 0.170, 0.32, 0.060, 1.5, 1.7, 0.15, 0.11, 0.05),
              ((-24.0, 45.0), 0.175, 0.30, 0.060, 1.5, 3.9, -0.10, 0.12, 0.05),
              ((8.0, 44.0), 0.170, 0.30, 0.060, 1.5, 0.2, 0.15, 0.12, 0.05),
              ((37.0, 46.0), 0.175, 0.32, 0.060, 1.5, 5.4, 0.15, 0.11, 0.05)]
SIDES = [((-78.0, 33.0), 0.193, 0.30, 0.075, 1.5, 1.5, 0.20, 0.21, 0.05),
         ((-96.0, 26.0), 0.198, 0.32, 0.075, 1.5, 3.7, 0.20, 0.22, 0.05),
         ((-115.0, 20.0), 0.193, 0.34, 0.075, 1.5, 0.2, -0.13, 0.21, 0.05),
         ((-133.0, 15.0), 0.189, 0.36, 0.075, 1.5, 2.9, 0.20, 0.20, 0.05),
         ((72.0, 34.0), 0.193, 0.30, 0.075, 1.5, 4.4, -0.20, 0.21, -0.05),
         ((90.0, 27.0), 0.198, 0.32, 0.075, 1.5, 1.2, -0.20, 0.22, -0.05),
         ((109.0, 21.0), 0.193, 0.34, 0.075, 1.5, 3.0, 0.13, 0.21, -0.05),
         ((127.0, 16.0), 0.189, 0.36, 0.075, 1.5, 5.6, -0.20, 0.20, -0.05)]
BACK = [((146.0, 6.0), 0.208, 0.44, 0.070, 1.4, 0.9, -0.15, 0.12, 0.04),
        ((163.0, 2.0), 0.212, 0.46, 0.070, 1.4, 2.4, -0.15, 0.13, 0.01),
        ((-178.0, 2.0), 0.212, 0.46, 0.070, 1.4, 4.2, 0.15, 0.13, -0.01),
        ((-160.0, 4.0), 0.208, 0.44, 0.070, 1.4, 5.5, 0.15, 0.12, -0.03),
        ((-143.0, 8.0), 0.202, 0.44, 0.070, 1.4, 1.6, 0.15, 0.12, -0.04),
        ((155.0, 22.0), 0.188, 0.50, 0.070, 1.4, 3.1, -0.15, 0.10, 0.02),
        ((-170.0, 24.0), 0.188, 0.50, 0.070, 1.4, 0.3, 0.15, 0.10, -0.02)]
CROWN = [((-42.0, 60.0), 0.184, 0.10, 0.060, 1.3, 1.9, 0.14, 0.15, 0.07),
         ((-5.0, 63.0), 0.189, 0.08, 0.060, 1.3, 4.6, 0.14, 0.16, 0.07),
         ((32.0, 61.0), 0.184, 0.10, 0.060, 1.3, 0.8, 0.14, 0.15, 0.07),
         ((72.0, 57.0), 0.178, 0.12, 0.060, 1.3, 3.5, 0.14, 0.15, 0.07),
         ((112.0, 50.0), 0.173, 0.14, 0.060, 1.3, 2.0, 0.14, 0.14, 0.07),
         ((-80.0, 56.0), 0.178, 0.12, 0.060, 1.3, 5.2, 0.14, 0.15, 0.07),
         ((-120.0, 50.0), 0.173, 0.14, 0.060, 1.3, 2.2, 0.14, 0.14, 0.07),
         ((178.0, 44.0), 0.173, 0.16, 0.060, 1.3, 1.1, 0.14, 0.13, 0.07)]
TUFTS = [((-25.0, 63.0), 0.130, 0.00, 0.030, 1.0, 0.6, 0.12, 0.24, 0.00),
         ((70.0, 63.0), 0.125, 0.00, 0.030, 1.0, 2.2, -0.12, 0.25, 0.00),
         ((-150.0, 60.0), 0.125, 0.00, 0.030, 1.0, 4.1, 0.11, 0.23, 0.00)]


def build_hair(lib, ref, grp):
    base = lib.mat('GintokiSilverUndercoat', '#a9b5cd', roughness=0.78)
    porcelain = lib.mat('GintokiSilverWhite', '#e4e9f2', roughness=0.66)
    cool = lib.mat('GintokiCoolSilver', '#adb9d4', roughness=0.72)
    light = lib.mat('GintokiPearlSilver', '#eef2f6', roughness=0.67)
    _shell(lib, ref, grp, base)

    tiers = {'LowLights': (cool, BACK + SIDES[::2], (0.12, 0.14, 0.12)),
             'Locks': (porcelain, FRINGE + SIDES[1::2], (0.17, 0.20, 0.16)),
             'CrownLights': (light, CROWN + FRINGE_TOP + TUFTS, (0.23, 0.26, 0.21))}
    for name, (material, layout, lift) in tiers.items():
        bm = bmesh.new()
        for end, width, start, wave, waves, phase, curl, flick, sweep in layout:
            wavy_lock(lib, ref, bm, end, width, start=start, lift=lift, wave=wave, waves=waves,
                      phase=phase, curl=curl, flick=flick, sweep=sweep)
        obj = lib.finish('HeadSquash__Gintoki' + name, bm, material, grp)
        _keep_clear(obj, ref)


def yukata_print(lib):
    """Paint one repeating length of the ivory curling-wave border."""
    size = 256
    mask = bytearray(size * size)
    curls = [
        ((0.30, 0.50), (0.37, 0.65), (0.46, 0.45), (0.37, 0.36)),
        ((0.37, 0.36), (0.17, 0.17), (0.10, 0.63), (0.28, 0.79)),
        ((0.28, 0.79), (0.54, 1.02), (0.60, 0.54), (0.69, 0.32)),
        ((0.69, 0.32), (0.80, 0.03), (1.03, 0.08), (1.17, 0.36)),
        ((-0.27, 0.67), (-0.08, 1.01), (0.11, 0.98), (0.20, 0.83)),
        ((0.20, 0.83), (0.04, 0.52), (0.09, 0.23), (0.23, 0.12)),
        ((0.23, 0.12), (0.49, -0.09), (0.59, 0.30), (0.69, 0.61)),
        ((0.69, 0.61), (0.79, 0.91), (0.97, 0.77), (0.91, 0.54)),
        ((0.91, 0.54), (0.86, 0.37), (0.75, 0.52), (0.80, 0.59)),
    ]
    for control in curls:
        p0, p1, p2, p3 = map(Vector, control)
        for i in range(65):
            u = i / 64
            p = (1-u)**3 * p0 + 3*u*(1-u)**2 * p1 + 3*u*u*(1-u) * p2 + u**3 * p3
            cx, cy = p.x * size, p.y * 69 + 3
            for y in range(max(0, int(cy) - 4), min(75, int(cy) + 5)):
                for x in range(int(cx) - 6, int(cx) + 7):
                    if ((x - cx) / 5.3) ** 2 + ((y - cy) / 3.4) ** 2 < 1:
                        mask[y * size + x % size] = 1

    def pixel(u, v):
        boundary = 0.287 + 0.014 * math.cos(math.tau * u)
        if v > boundary or mask[int(v * size) * size + int(u * size)]:
            return '#f1eee6'
        return '#466fc1'

    return lib.textured_mat('GintokiWaveSilk', lib.pattern_image('GintokiYukataBorder', size, pixel), 0.86)


def waist_radius(lib, body, a, z):
    return lib.body_radius(body, a, z, half=0, center=(0, 0))


# The vertical Lake Tōya engraving (洞爺湖), stored as three 24-pixel masks
# so rebuilding the GLB never requires a Japanese font installed on the host.
TOYA_GLYPHS = tuple(bytes.fromhex(glyph) for glyph in (
    '000000000000080000047ff0004010004010105fd0084010004010004010004f90044890044890044890084f900840100840101040101040101040f0000000000000000000000000',
    '0000000000000042000081000342c00c243000180001e7801e00780000001ffbf004221007e22004224007e22004221004e2101f2260002200002200000000000000000000000000',
    '0000000000000820000421f002211000211011fd100821f004211000211000f9100089100289f002891004891004891008f910080210100210100470000000000000000000000000',
))


def engraved_grip(u, v):
    x = math.floor((u - 0.08) / 0.34 * 24)
    y = math.floor((0.89 - v) / 0.78 * 72)
    if 0 <= x < 24 and 0 <= y < 72:
        bits = TOYA_GLYPHS[y // 24][(y % 24) * 3 + x // 8]
        if bits & (0x80 >> (x % 8)):
            return '#cfb899'
    grain = round(2.5 * math.sin(math.tau * (9*u + 0.14*math.sin(7*v + 5*u))))
    return '#%02x%02x%02x' % (59 + grain, 38 + grain, 24 + grain)


def yukata_panel(lib, body, grp, material):
    # Cloth hangs from the obi over the left thigh. Only this free skirt needs
    # mesh geometry; the upper yukata and sleeve are the playlist's fabric shader.
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    grid, coords = [], {}
    surfaces = [body[key] for key in ('base_bvh', 'shorts_bvh', 'legs_bvh')]
    steps = 28
    for v in (0, 0.09, 0.22, 0.40, 0.62, 0.83, 1):
        row = []
        for j in range(steps + 1):
            u = j / steps
            a = math.radians(-102 + 21 * v + (230 - 12 * v) * u)
            direction = Vector((math.cos(a), math.sin(a), 0))
            hem = -2.22 + 0.12 * u + 0.07 * math.sin(2 * a - 0.5)
            z = -0.968 + (hem + 0.968) * v
            start = waist_radius(lib, body, a, -1.02)
            # Soft vertical folds open below the obi. The side is close to the
            # leg so the outside face of the bokuto stays readable in profile.
            lower = 1 / math.sqrt((direction.x / 0.825)**2 + (direction.y / 0.58)**2)
            r = (1-v) * start + v * lower + 0.018
            cover = lib.radius_at(surfaces, a, z, z, samples=1)
            r = max(r, cover + 0.012) + v * (0.016 + 0.018 * math.cos(7 * a + 0.65 * v))
            point = direction * r + UP * z
            vert = bm.verts.new(point)
            coords[vert] = (2.72 * u + 0.16, 0.012 + 0.97 * (1 - v))
            row.append(vert)
        grid.append(row)
    for top, bottom in zip(grid, grid[1:]):
        for j in range(steps):
            face = bm.faces.new((top[j], bottom[j], bottom[j + 1], top[j + 1]))
            for loop in face.loops:
                loop[uv].uv = coords[loop.vert]
    lib.shell_object('Pelvis__GintokiYukata', bm, 0.009, material, grp)


def build_waist(lib, ref, grp):
    silk = yukata_print(lib)
    obi = lib.mat('GintokiObiSilk', '#5b5872', roughness=0.83)
    belt = lib.mat('GintokiBlackBelt', '#1b1b20', roughness=0.53)
    metal = lib.mat('GintokiBuckle', '#b6b9c1', roughness=0.36, metallic=0.70)
    oak = lib.mat('GintokiBokutoOak', '#b0814f', roughness=0.48, coat=0.16)
    grip = lib.textured_mat('GintokiBokutoGrip', lib.pattern_image('LakeToyaInscription', 256, engraved_grip), 0.51)
    guard = lib.mat('GintokiBokutoTsuba', '#534137', roughness=0.50)
    waist_z = -0.967

    def fit(body, tag):
        yukata_panel(lib, body, grp, silk)
        x0 = waist_radius(lib, body, 0, waist_z) + 0.122
        anchor = Vector((x0, 0.035, waist_z))
        axis = Vector((0.105, -0.49, 0.865)).normalized()
        bokuto(lib, grp, anchor, axis, tag, oak, grip, guard)

        def surface(a, z):
            out = Vector((math.cos(a), math.sin(a), 0))
            radius = waist_radius(lib, body, a, z) + 0.025
            # Give the cloth a pocket at the sword, moving the bulge around
            # the waist with the blade's diagonal at each course of the weave.
            if out.x > 0.83:
                sword = anchor + axis * ((z - waist_z) / axis.z)
                offset_y = radius * out.y - sword.y
                crest = (sword.x + 0.048) / out.x
                radius += max(0, crest - radius) * math.exp(-(offset_y / 0.213) ** 2)
            return out * radius + UP * z

        def band(name, half, height, profile, material):
            rings = []
            angles = [math.tau * i / 40 for i in range(40)]
            # More samples where the cloth bends over the sword.
            angles += [math.tau * (i + 0.5) / 40 for i in (0, 1, 2, 37, 38, 39)]
            for a in sorted(angles):
                normal = Vector((math.cos(a), math.sin(a), 0))
                zm = waist_z + height + 0.014 * math.sin(a + 0.6)
                rings.append([surface(a, zm + h * half) + normal * depth for depth, h in profile])
            return lib.finish('Pelvis__Gintoki' + name, lib.loft(rings), material, grp)

        # A flat woven wrap with a close-rolled top and bottom, and a narrow
        # belt just below the midpoint, like the standing costume drawing.
        band('Obi', 0.115, 0, ((0, 0.94), (0.009, 1), (0.021, 0.86),
             (0.022, -0.18), (0.024, -0.87), (0.012, -1), (0, -0.94)), obi)
        band('Belt', 0.032, -0.024, ((0.022, 0.90), (0.032, 1), (0.039, 0.74),
             (0.039, -0.74), (0.032, -1), (0.022, -0.90)), belt)

        a = -math.pi / 2
        z = waist_z - 0.024 + 0.014 * math.sin(a + 0.6)
        origin = surface(a, z) + Vector((0, -0.045, 0))
        bezel = []
        for w, h, depth in ((0.092, 0.050, 0), (0.090, 0.049, -0.013),
                            (0.075, 0.034, -0.013), (0.074, 0.033, 0)):
            bevel = 0.009
            corners = ((-w + bevel, h), (w - bevel, h), (w, h - bevel), (w, -h + bevel),
                       (w - bevel, -h), (-w + bevel, -h), (-w, -h + bevel), (-w, h - bevel))
            bezel.append([origin + Vector((x, depth, z)) for x, z in corners])
        buckle = lib.loft(bezel)
        lib.bm_append(buckle, lib.bm_box((0.085, 0.014, 0.012), origin + Vector((0.04, -0.009, 0))))
        trail = []
        for u in (0, 0.15, 0.36, 0.6, 0.83, 1):
            p = origin + Vector((-0.14 - 0.095 * u + 0.04 * u*u, -0.008, -0.45 * u))
            # The bell jacket flares below the waist. Drop the strap in front
            # of the actual hem, then let the free metal tip swing back in.
            p.y -= 0.037 * math.sin(math.pi * u) - 0.066 * u*u
            trail.append(p)
        front = [Vector((0, -1, 0))] * len(trail)
        lib.finish('Pelvis__GintokiBeltEnd', lib.bm_tube(trail, 0.027, segs=8, aspect=0.27, flat=front), belt, grp)
        lib.bm_append(buckle, lib.bm_tube([trail[-2].lerp(trail[-1], 0.73), trail[-1]], 0.028, segs=8,
                     aspect=0.30, flat=front[:2]))
        lib.finish('Pelvis__GintokiBuckle', buckle, metal, grp)

    lib.per_body(grp, ref, fit)


def bokuto(lib, grp, anchor, axis, tag, oak, grip, guard):
    # The broad face is visible from the frog's side. Across the blade, the
    # convex mune and blunt edge have different radii, like carved wood.
    across = Vector((0, axis.z, -axis.y)).normalized()
    outward = across.cross(axis).normalized()
    guard_center = anchor + axis * 0.171
    section = ((-1, 0), (-0.88, 0.55), (-0.52, 0.91), (0.48, 1), (0.90, 0.74),
               (1, 0.36), (1, -0.36), (0.90, -0.74), (0.48, -1), (-0.52, -0.91), (-0.88, -0.55))
    blade = []
    for t, width in ((0, 1), (0.20, 1), (0.43, 0.98), (0.67, 0.90),
                     (0.84, 0.82), (0.94, 0.73), (0.981, 0.45), (1, 0.115)):
        p = guard_center - axis * (1.46 * t) + across * (0.085 * t*t)
        p.x += (0.015 if tag == 'wide' else 0.118) * t*t
        blade.append([p + width * (across * (a * 0.079) + outward * (b * 0.046)) for a, b in section])
    lib.finish('Pelvis__BokutoBlade', lib.loft(blade, False, True), oak, grp)

    def turned(name, profile, oval, n, material):
        rings = []
        for distance, radius in profile:
            center = guard_center + axis * distance
            rings.append([center + radius * (across * math.cos(math.tau * i / n)
                         + outward * (oval * math.sin(math.tau * i / n))) for i in range(n)])
        obj = lib.finish('Pelvis__Bokuto' + name, lib.loft(rings, False, True), material, grp)
        if name == 'Grip':
            def grip_uv(p):
                local = p - guard_center
                angle = math.atan2(local.dot(outward) / oval, local.dot(across))
                return (0.5 - angle / math.tau) % 1, local.dot(axis) / profile[-1][0]
            lib.PERIOD_U[obj.name] = 1.0
            lib.set_uvs(obj, grip_uv)

    turned('Tsuba', ((-0.018, 0.106), (-0.014, 0.121), (-0.009, 0.126),
           (0.009, 0.126), (0.014, 0.121), (0.018, 0.106)), 1, 20, guard)
    turned('Grip', ((0.011, 0.068), (0.029, 0.075), (0.108, 0.072),
           (0.245, 0.070), (0.319, 0.073), (0.342, 0.068), (0.353, 0.049)), 0.71, 16, grip)
