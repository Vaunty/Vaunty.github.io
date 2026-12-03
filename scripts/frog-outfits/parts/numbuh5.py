"""A red six-panel baseball cap fitted to the frog, with Abby's braid, hoops and shoes."""

import math
from math import cos, pi, sin

import bmesh
from mathutils import Vector

# +1: bill toward the frog's LEFT (+X, viewer's right), braid on the right (-X).
CAP_SIDE = 1.0
# Bill direction, radians from straight ahead toward the bill side.
CAP_YAW = CAP_SIDE * math.radians(14.0)
AXIS = Vector((0.0, -0.02, 0.0))

# Hat line: z = LINE_MID + LINE_TILT * cos(azimuth - CAP_YAW), raised where the visor needs it.
LINE_MID, LINE_TILT = 1.06, 0.16
N_AZ = 72
CROWN_C = Vector((0.0, -0.02, 0.60))
CROWN_TOP = 1.88


def _az_dir(a):
    """Horizontal direction at azimuth a: 0 = front (-Y), +pi/2 = the frog's left (+X)."""
    return Vector((sin(a), -cos(a), 0.0))


def _head_hit(ref, origin, direction):
    hit, n, _i, _d = ref["head_bvh"].ray_cast(origin, direction)
    if hit is None:
        return None, None
    n = n.normalized()
    if n.dot(direction) > 0:
        n = -n
    return hit, n


def _line_profile(a):
    return LINE_MID + LINE_TILT * cos(a - CAP_YAW)


def hat_line(lib, ref, n=N_AZ, visor_clear=0.07):
    """Closed, tilted hat line on the head; each point is raised along the head until the
    hem it carries stays clear of the visor."""
    vb = ref["visor_bvh"]
    pts = []
    for i in range(n):
        a = i * 2.0 * pi / n
        d = _az_dir(a)
        z = _line_profile(a)
        for _ in range(60):
            hit, hn = _head_hit(ref, Vector((AXIS.x, AXIS.y, z)) + d * 3.0, -d)
            if hit is None:
                raise RuntimeError(f"Numbuh 5 cap hat line missed the head at {a:.3f}")
            worst = 9.0
            for up in (0.0, 0.05, 0.10):
                for off in (0.0, 0.04, 0.08):
                    loc, _vn, _vi, dd = vb.find_nearest(hit + hn * off + Vector((0.0, 0.0, up)))
                    if loc is not None:
                        worst = min(worst, dd)
            if worst >= visor_clear:
                break
            z += 0.01
        pts.append(hit)
    pts = lib.smooth_polyline(pts, 4, closed=True)
    out_p, out_n = [], []
    for p in pts:
        loc, hn, _i, _d = ref["head_bvh"].find_nearest(p)
        hn = hn.normalized()
        if hn.dot(Vector((p.x - AXIS.x, p.y - AXIS.y, 0.2))) < 0:
            hn = -hn
        out_p.append(loc)
        out_n.append(hn)
    return out_p, out_n


def build_hem(lib, group, red, line, apex):
    """A continuous folded band with the fabric-covered fastener at the crown."""
    bm = bmesh.new()
    up = Vector((0, 0, 1))
    band_profile = [(0.000, 0.008), (0.002, 0.032), (0.014, 0.040),
                    (0.067, 0.038), (0.075, 0.028), (0.073, 0.016)]
    rings = []
    for z, stand_off in band_profile:
        rings.append([bm.verts.new(p + _az_dir(2 * pi * i / len(line)) * stand_off + up * z)
                      for i, p in enumerate(line)])
    for i, lower in enumerate(rings):
        upper = rings[(i + 1) % len(rings)]
        for j in range(len(line)):
            k = (j + 1) % len(line)
            bm.faces.new((lower[j], lower[k], upper[k], upper[j]))
    lib.bm_append(bm, lib.bm_sphere(0.053, 12, 6, scale=(1, 1, 0.45),
                                    center=tuple(apex + up * 0.012)))
    lib.finish("HeadSquash__AbbyCapBand", bm, red, group)


def build_cap(lib, ref, group, red, dark_red):
    line, normals = hat_line(lib, ref)
    baseball = lib.load_part("baseball_cap")
    line = baseball.brim_seat(line, CAP_YAW)
    _, apex = baseball.build_crown(
        lib, group, red, "HeadSquash__AbbyCapCrown", line, CROWN_TOP, CAP_YAW, CROWN_C,
    )
    build_hem(lib, group, red, line, apex)
    bill = lib.mat("OutfitAbbyBillFabric", "#9E1B2A", roughness=0.78)
    baseball.build_bill(
        lib, group, "HeadSquash__AbbyCapBill", bill, dark_red, line, normals,
        CAP_YAW, math.radians(73), 0.76, 0.055,
    )


# The braid hangs opposite the bill, behind the gold hoop: on the frog's RIGHT (-X,
# viewer's left) with the bill on +X, as on the production model sheet. Its shape
# is unchanged from the shoe-motion pass, mirrored with the side.
BRAID_SIDE = -CAP_SIDE


def build_braid(lib, group, dark, red):
    sx = BRAID_SIDE
    knots = [
        ((0.80, 0.49, 1.01), 0.205),
        ((0.94, 0.43, 0.81), 0.215),
        ((1.00, 0.38, 0.59), 0.199),
        ((1.06, 0.36, 0.36), 0.177),
        ((1.12, 0.36, 0.14), 0.145),
        ((1.14, 0.37, -0.055), 0.114),
        ((1.13, 0.39, -0.214), 0.077),
    ]
    path = [Vector((sx * x, y, z)) for (x, y, z), _ in knots]
    radii = [radius for _, radius in knots]
    hair = lib.bm_tube(path, [0.76 * r for r in radii], segs=12, up=Vector((0, 1, 0)))
    for i, (point, radius) in enumerate(zip(path, radii)):
        side = 1.0 if i % 2 else -1.0
        crossing = Vector((0.52 * sx * side, 0.38 * side, -0.76))
        center = point + Vector((0.026 * sx * side, 0.014 * side, 0))
        shape = lib.bm_sphere(radius, 16, 10, scale=(0.90, 0.84, 1.16))
        rotation = crossing.to_track_quat("Z", "Y").to_matrix().to_4x4()
        rotation.translation = center
        lib.bm_append(hair, shape, rotation)
    tip = [path[-1], Vector((sx * 1.105, 0.391, -0.298)), Vector((sx * 1.045, 0.382, -0.394))]
    lib.bm_append(hair, lib.bm_tube(tip, [0.071, 0.084, 0.009], segs=14, up=Vector((0, 1, 0))))
    lib.finish("HeadSquash__AbbyBraid", hair, dark, group)

    tie_center = path[-1].lerp(tip[1], 0.38)
    tie_axis = (tip[-1] - tip[0]).normalized()
    tie = lib.bm_torus(0.073, 0.018, majs=20, mins=8)
    rotation = tie_axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
    rotation.translation = tie_center
    lib.finish("HeadSquash__AbbyBraidTie", lib.bm_append(bmesh.new(), tie, rotation), red, group)


def build_hoops(lib, ref, group, gold):
    for side, label in ((1, "Left"), (-1, "Right")):
        start = Vector((3.0 * side, -0.137, 0.475))
        cheek, normal, _, _ = ref["head_bvh"].ray_cast(start, Vector((-side, 0, 0)))
        if cheek is None:
            raise RuntimeError(f"Numbuh 5 {label.lower()} earring missed the cheek")
        top = cheek + normal * 0.016
        # Angle the hoop toward the corner of the face so the hole reads
        # both from the front and from the three-quarter view.
        wide = Vector((0.84 * side, 0.54, -0.10)).normalized()
        drop = Vector((0.18 * side, -0.03, -1.0)).normalized()
        path = [
            top + 0.104 * sin(a) * wide + 0.147 * (1.0 - cos(a)) * drop
            for a in (i * 2.0 * pi / 36 for i in range(36))
        ]
        lib.finish(
            f"HeadSquash__AbbyHoop{label}",
            lib.bm_tube(path, 0.029, segs=8, closed=True),
            gold,
            group,
        )


def shoe_rings(profiles, center_x, cap_bottom=False):
    """Loft the rounded sneaker footprint up to the smaller ankle opening."""
    bm = bmesh.new()
    count = 40
    rings = []
    for z, width, toe, heel, power in profiles:
        center_y = 0.5 * (heel + toe)
        depth = 0.5 * (heel - toe)
        ring = []
        for i in range(count):
            theta = i * 2.0 * pi / count
            x, y = cos(theta), sin(theta)
            ring.append(bm.verts.new((
                center_x + width * (1 if x >= 0 else -1) * abs(x) ** power,
                center_y + depth * (1 if y >= 0 else -1) * abs(y) ** power,
                z,
            )))
        rings.append(ring)
    for lower, upper in zip(rings, rings[1:]):
        for i in range(count):
            j = (i + 1) % count
            bm.faces.new((lower[i], lower[j], upper[j], upper[i]))
    if cap_bottom:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return bm


# December 2 shoe-motion pass: front of the upper ring at z -2.326. The runtime keeps the
# toes flat while the heel rises (toe-off up to 24 deg), so relative to the rigid shoe the
# toes rotate up into the toe cap; -0.735 keeps both full-body frogs' toes enclosed.
TOE_CAP_FRONT = -0.735


def build_shoes(lib, group, white, rubber):
    soles = [
        (lib.FLOOR_Z, 0.235, -0.779, 0.352, 0.64),
        (-2.533, 0.267, -0.822, 0.380, 0.64),
        (-2.487, 0.276, -0.833, 0.385, 0.64),
        (-2.467, 0.268, -0.823, 0.379, 0.64),
    ]
    uppers = [
        (-2.487, 0.265, -0.824, 0.380, 0.64),
        (-2.454, 0.273, -0.818, 0.377, 0.67),
        (-2.390, 0.269, -0.784, 0.366, 0.72),
        # Toe cap carried forward (was toe -0.673): at the runtime's 24 deg run toe-off
        # the wide frog's longer toes rose 0.0103 out of the top-front of the toe box.
        (-2.326, 0.245, TOE_CAP_FRONT, 0.340, 0.78),
        (-2.281, 0.218, -0.461, 0.301, 0.87),
        (-2.250, 0.214, -0.301, 0.254, 1.00),
        (-2.238, 0.205, -0.283, 0.241, 1.00),
        (-2.252, 0.181, -0.260, 0.217, 1.00),
        (-2.337, 0.170, -0.240, 0.202, 1.00),
    ]
    for x, bone in ((0.49, "FootL"), (-0.49, "FootR")):
        lib.finish(f"{bone}__AbbyShoeSole", shoe_rings(soles, x, cap_bottom=True), rubber, group)
        mesh = shoe_rings(uppers, x)
        upper = lib.finish(f"{bone}__AbbyShoeUpper", mesh, white, group)
        laces = bmesh.new()
        for row in range(2):
            path = []
            normals = []
            for i in range(13):
                u = i / 12
                y = -0.488 + 0.099 * row + 0.048 * (u - 0.5) * (1 - 2 * row)
                hit, normal = lib.ray_frame(upper, (x + 0.204 * (u - 0.5), y, -1.9), (0, 0, -1))
                path.append(hit + normal * (0.003 + 0.011 * sin(pi * u)))
                normals.append(normal)
            lib.bm_append(laces, lib.bm_tube(path, 0.016, segs=8, flat=normals, aspect=0.62))
        lib.finish(f"{bone}__AbbyShoeLaces", laces, rubber, group)


def build(lib, ref):
    group = lib.make_group("Outfit_tv-left-on")
    red = lib.mat("OutfitAbbyCap", "#C20E3E", roughness=0.66)
    dark_red = lib.mat("OutfitAbbyCapUnder", "#9D2835", roughness=0.78)
    dark = lib.mat("OutfitAbbyBraid", "#222222", roughness=0.67)
    gold = lib.mat("OutfitAbbyHoopGold", "#FFD960", roughness=0.32, metallic=0.45)
    white = lib.mat("OutfitAbbySneaker", "#F8F7F2", roughness=0.53)
    rubber = lib.mat("OutfitAbbySneakerRubber", "#DCDDE0", roughness=0.72)
    fabric = lib.mat("OutfitAbbyBaseballRed", "#BD2635", roughness=0.77)
    build_cap(lib, ref, group, fabric, dark_red)
    build_braid(lib, group, dark, red)
    build_hoops(lib, ref, group, gold)
    build_shoes(lib, group, white, rubber)
    return group
