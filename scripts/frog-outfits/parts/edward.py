"""Edward Elric (Fullmetal Alchemist: Brotherhood) for the 'transmutation' world.

Iconic elements built in real 3D geometry fitted to both frog bodies:
  1. Open crimson hooded trench coat (Chest__EdCoat, Chest__EdCoatLapels,
     Chest__EdCoatHood): flared coattails, folded collar, and a printed black
     Flamel cross across the back.
  2. Belt & silver State Alchemist pocket-watch chain (Pelvis__EdBelt,
     Pelvis__EdChain) sweeping across the left hip.
  3. Sculpted 3D mechanical steel Automail right arm riding the real right-arm
     bones (UpperArmR__AutomailShoulder, UpperArmR__AutomailFrame,
     UpperArmR__AutomailElbow, ForearmR__AutomailGauntlet,
     ForearmR__AutomailDetail) — overlapping chrome-steel pauldron, dark
     gunmetal inner frame, twin hydraulic piston rods, mechanical elbow hinge,
     and segmented forearm gauntlet plates.
  4. Left coat sleeve cuff (UpperArmL__EdLeftCuff) contrasting with the bare
     automail right arm.
  5. Edward's golden-blond parted fringe, signature ahoge antenna, and back
     braid (HeadSquash__EdHair, HeadSquash__EdBraid, HeadSquash__EdBraidTie).

build(lib, ref) -> Outfit_transmutation.
"""
import math

import bmesh
from mathutils import Matrix, Vector


COAT_RED = '#b3161e'


# Arm bone rest endpoints in Blender coordinates (Z up, -Y front, -X right, +X left).
SHOULDER_R = Vector((-0.720, -0.100, -0.110))
ELBOW_R = Vector((-0.880, -0.580, -0.440))
WRIST_R = Vector((-0.395, -0.952, -0.200))
SHOULDER_L = Vector((0.720, -0.100, -0.110))
ELBOW_L = Vector((0.880, -0.580, -0.440))


def _orthonormal_frame(axis, hint=Vector((0.0, 0.0, 1.0))):
    """Return (axis, u, v) right-handed orthonormal basis."""
    d = axis.normalized()
    if abs(d.dot(hint)) > 0.92:
        hint = Vector((1.0, 0.0, 0.0))
    u = (hint - d * hint.dot(d)).normalized()
    v = d.cross(u).normalized()
    return d, u, v


def _sample_hand_points(lib, tag):
    """Return right-side vertices of the frog's Hand mesh for the given body."""
    meshes, _ = lib.import_rest_meshes(lib.BODIES[tag], {'Hand'})
    verts, _faces = meshes.get('Hand', ([], []))
    return [v for v in verts if v.x < -0.12]


def _forearm_profile(hand_pts, p0, p1, slices=9):
    """Measure the true forearm centerline & radius along p0 -> p1."""
    d = (p1 - p0).normalized()
    out = []
    for k in range(slices):
        t = k / (slices - 1)
        c0 = p0.lerp(p1, t)
        near = [v for v in hand_pts if abs((v - c0).dot(d)) < 0.065]
        if len(near) >= 6:
            cx = sum(v.x for v in near) / len(near)
            cy = sum(v.y for v in near) / len(near)
            cz = sum(v.z for v in near) / len(near)
            c = Vector((cx, cy, cz))
            # Project centroid back onto slice plane perpendicular to d.
            c = c0 + (c - c0) - d * (c - c0).dot(d)
            dists = sorted(((v - c) - d * (v - c).dot(d)).length for v in near)
            r = dists[int(len(dists) * 0.88)]
        else:
            c = c0
            r = 0.125 * (1.0 - 0.18 * t)
        out.append((t, c, max(r, 0.095)))
    # Gently smooth centers so armor cuffs align cleanly.
    for _ in range(2):
        nxt = [out[0]]
        for i in range(1, len(out) - 1):
            t, c, r = out[i]
            nxt.append((t, c * 0.5 + (out[i - 1][1] + out[i + 1][1]) * 0.25, r * 0.6 + (out[i - 1][2] + out[i + 1][2]) * 0.2))
        nxt.append(out[-1])
        out = nxt
    return out


def _cylinder_ring(bm, center, u, v, rx, ry, segs=16, rot_offset=0.0):
    ring = []
    for i in range(segs):
        a = i / segs * math.tau + rot_offset
        ring.append(bm.verts.new(center + u * (math.cos(a) * rx) + v * (math.sin(a) * ry)))
    return ring


def _connect_rings(bm, rings, cap_start=True, cap_end=True):
    segs = len(rings[0])
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(segs):
            inxt = (i + 1) % segs
            bm.faces.new((r0[i], r0[inxt], r1[inxt], r1[i]))
    if cap_start:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end:
        bm.faces.new(rings[-1])


def _beveled_cuff(center_a, center_b, d, u, v, r_a, r_b, thick=0.022, segs=18, arc_from=0.0, arc_to=math.tau):
    """Build a beveled hollow cylindrical armor cuff (or partial curved plate)."""
    full = abs((arc_to - arc_from) - math.tau) < 1e-4
    bm = bmesh.new()
    steps = segs if full else segs + 1
    # Slight chamfer rings at both ends so chrome specular catches crisp armor edges.
    L = (center_b - center_a).length
    ch = min(0.018, L * 0.16)
    pa0, pa1 = center_a, center_a + d * ch
    pb1, pb0 = center_b - d * ch, center_b
    profile_outer = [(pa0, r_a - 0.008), (pa1, r_a), (pb1, r_b), (pb0, r_b - 0.008)]
    profile_inner = [(pa0, r_a - thick), (pb0, r_b - thick)]
    outer_rings = []
    for c, rad in profile_outer:
        ring = []
        for i in range(steps):
            a = arc_from + (arc_to - arc_from) * (i / segs)
            ring.append(bm.verts.new(c + u * (math.cos(a) * rad) + v * (math.sin(a) * rad)))
        outer_rings.append(ring)
    inner_rings = []
    for c, rad in profile_inner:
        ring = []
        for i in range(steps):
            a = arc_from + (arc_to - arc_from) * (i / segs)
            ring.append(bm.verts.new(c + u * (math.cos(a) * rad) + v * (math.sin(a) * rad)))
        inner_rings.append(ring)

    for r0, r1 in zip(outer_rings, outer_rings[1:]):
        for i in range(segs):
            inxt = (i + 1) % steps
            bm.faces.new((r0[i], r0[inxt], r1[inxt], r1[i]))
    for i in range(segs):
        inxt = (i + 1) % steps
        bm.faces.new((inner_rings[0][inxt], inner_rings[0][i], inner_rings[1][i], inner_rings[1][inxt]))
        # Front/back rims
        bm.faces.new((inner_rings[0][i], inner_rings[0][inxt], outer_rings[0][inxt], outer_rings[0][i]))
        bm.faces.new((outer_rings[-1][i], outer_rings[-1][inxt], inner_rings[-1][inxt], inner_rings[-1][i]))
    if not full:
        # Side caps of partial armor shield
        for idx, flip in ((0, True), (steps - 1, False)):
            poly = [outer_rings[0][idx], outer_rings[1][idx], outer_rings[2][idx], outer_rings[3][idx],
                    inner_rings[1][idx], inner_rings[0][idx]]
            if flip:
                poly.reverse()
            bm.faces.new(poly)
    return bm


def _coat_print(lib):
    """Rasterize the Flamel onto the middle of the coat's back UVs."""
    strokes = [
        ([(0.0, -1.30), (0.0, -0.33)], 0.025),
        ([(-0.34, -0.62), (0.34, -0.62)], 0.023),
        ([(-0.15, -0.34), (-0.19, -0.22), (-0.07, -0.29), (0.0, -0.19),
          (0.07, -0.29), (0.19, -0.22), (0.15, -0.34), (-0.15, -0.34)], 0.019),
        ([(0.12 * math.sin(1.4 * math.tau * k / 18), -0.52 - 0.74 * k / 18)
          for k in range(19)], 0.019),
    ]
    for side in (-1, 1):
        for x, span, z, lift, weight in ((0.04, 0.34, -0.62, 0.16, 0.020),
                                         (0.10, 0.24, -0.70, 0.08, 0.016)):
            strokes.append(([(side * (x + span * k / 10),
                              z + lift * math.sin(0.85 * math.pi * k / 10))
                             for k in range(11)], weight))
    segments = []
    for points, weight in strokes:
        for (x, z), (x1, z1) in zip(points, points[1:]):
            dx, dz = x1 - x, z1 - z
            segments.append((x, z, dx, dz, 1.0 / (dx * dx + dz * dz), weight * weight))

    def pixel(u, v):
        x, z = 1.40 * (u - 0.5), 2.24 * v - 2.12
        if abs(x) > 0.42 or not -1.34 < z < -0.15:
            return COAT_RED
        for sx, sz, dx, dz, inverse_length_sq, weight_sq in segments:
            rx, rz = x - sx, z - sz
            t = max(0.0, min(1.0, (rx * dx + rz * dz) * inverse_length_sq))
            if (rx - t * dx) ** 2 + (rz - t * dz) ** 2 <= weight_sq:
                return '#151519'
        return COAT_RED

    image = lib.pattern_image('OutfitEdCoatFlamel', 256, pixel)
    return lib.textured_mat('OutfitEdCoatPrint', image, roughness=0.76)


def _coat_uv(p):
    # Back center is u=0.5. Clamp the side panels to blank texels.
    x = 0.82 * math.atan2(p.x, p.y)
    return max(0.004, min(0.996, 0.5 + x / 1.40)), (p.z + 2.12) / 2.24


def _sleeve_section(body, center, axis, u, v, segs):
    """Sample a sleeve cross-section from a point inside its actual outline."""
    verts, faces = body['Sleeves']
    offsets = [(p - center).dot(axis) for p in verts]
    section = []
    for face in faces:
        for i, j in zip(face, face[1:] + face[:1]):
            a, b = offsets[i], offsets[j]
            if (a < 0.0) != (b < 0.0):
                p = verts[i].lerp(verts[j], a / (a - b))
                if p.x > 0.5:
                    section.append(p - center)
    for direction in (u, v):
        span = [p.dot(direction) for p in section]
        center += direction * ((min(span) + max(span)) * 0.5)

    readings = []
    for k in range(segs):
        a = k * math.tau / segs
        direction = math.cos(a) * u + math.sin(a) * v
        hit, normal, _, _ = body['sleeves_bvh'].ray_cast(center + direction * 0.6, -direction, 0.6)
        if hit is None:
            raise ValueError(f"Cannot fit Edward's cuff to the {body['tag']} sleeve")
        readings.append((hit, normal))
    return readings


def _build_left_cuff(lib, body, grp, crimson):
    axis, u, v = _orthonormal_frame(ELBOW_L - SHOULDER_L)
    bm = bmesh.new()
    rings = []
    sections = [_sleeve_section(body, SHOULDER_L.lerp(ELBOW_L, t), axis, u, v, segs=24)
                for t in (0.755, 0.78, 0.87, 0.895)]
    for i, lift in ((0, 0.009), (1, 0.019), (2, 0.019), (3, 0.009),
                    (3, -0.020), (0, -0.020)):
        rings.append([bm.verts.new(p + n * lift) for p, n in sections[i]])
    _connect_rings(bm, rings + rings[:1], cap_start=False, cap_end=False)
    lib.finish('UpperArmL__EdLeftCuff', bm, crimson, grp)


def _build_trench_coat(lib, body, grp, crimson, dark_red, coat_print, belt_m, silver_m):
    """Edward's iconic open crimson hooded trench coat + lapels + Flamel back + belt & watch chain."""
    bvhs = [body['base_bvh'], body['shorts_bvh']]
    shoulder_room = 0.15 if body['tag'] == 'wide' else 0.0
    # Open front split: coat spans from front-left (angle = -pi/2 + open) around the back
    # to front-right (angle = 3*pi/2 - open). Angle 0 = +X (left), pi/2 = +Y (back), -pi/2 = -Y (front).
    rows, cols = 14, 24
    z_top, z_bot = 0.02, -1.96
    grid = []
    for j in range(rows + 1):
        t = j / rows
        z = z_top + (z_bot - z_top) * t
        # Front split opens gracefully wider below the chest so the black shirt & trousers read clearly.
        open_half = 0.56 + 0.30 * lib.smoothstep(0.32, 1.0, t)
        a_start = -math.pi / 2 + open_half
        a_end = 3 * math.pi / 2 - open_half
        # Dramatic trench-coat skirt flare below the waist (t > 0.45).
        skirt_flare = 0.264 * (lib.smoothstep(0.42, 1.0, t) ** 1.35)
        row = []
        for i in range(cols + 1):
            u = i / cols
            a = a_start + (a_end - a_start) * u
            # Measure body radius over a small z band so the coat drapes smoothly outside the shirt & shorts.
            r_body = lib.radius_at(bvhs, a, max(z - 0.06, -1.68), min(z + 0.06, 0.04), samples=3)
            # Below the shirt hem (z < -1.15), carry the waist width smoothly down into the trench skirt!
            r_waist = lib.radius_at([body['base_bvh']], a, -1.08, -0.82, samples=3)
            r_ref = max(r_body, r_waist * (0.94 + 0.08 * lib.smoothstep(0.55, 1.0, t)))
            # Subtle flowing vertical pleats along the lower coattails.
            pleat = 0.036 * math.sin(u * math.pi * 7.0) * (lib.smoothstep(0.48, 1.0, t) ** 1.4)
            # Clear armhole notch at the upper right shoulder (around a = pi, z > -0.50) so Automail shines!
            right_arm_dist = abs(math.atan2(math.sin(a - math.pi), math.cos(a - math.pi)))
            arm_tuck = -0.02 * math.exp(-(right_arm_dist / 0.35) ** 2) * (1.0 - lib.smoothstep(0.12, 0.32, t))
            r = r_ref + 0.055 + skirt_flare + pleat + arm_tuck
            # Slight swallowtail dip at the center back hem (iconic FMA coat hem silhouette).
            back_w = max(0.0, math.sin(a))
            z_hem = z - 0.065 * (back_w ** 2) * lib.smoothstep(0.75, 1.0, t)
            # The wider pauldron needs more room at the top of the right lapel.
            relief = shoulder_room * lib.smoothstep(0.76, 1.0, u) * (1.0 - lib.smoothstep(0.15, 0.36, t))
            row.append(Vector((math.cos(a) * r + relief, math.sin(a) * r + 0.28 * relief, z_hem)))
        grid.append(row)

    # Relax grid slightly so coat drapes like smooth wool cloth rather than hugging every torso crease.
    for _ in range(3):
        nxt = [[p.copy() for p in row] for row in grid]
        for j in range(1, rows):
            for i in range(1, cols):
                avg = (grid[j - 1][i] + grid[j + 1][i] + grid[j][i - 1] + grid[j][i + 1]) * 0.25
                cand = grid[j][i].lerp(avg, 0.35)
                if math.hypot(cand.x, cand.y) >= math.hypot(grid[j][i].x, grid[j][i].y) - 0.008:
                    nxt[j][i] = cand
        grid = nxt

    bm = bmesh.new()
    gv = [[bm.verts.new(p) for p in row] for row in grid]
    for j in range(rows):
        for i in range(cols):
            bm.faces.new((gv[j][i], gv[j][i + 1], gv[j + 1][i + 1], gv[j + 1][i]))
    coat = lib.shell_object('Chest__EdCoat', bm, 0.044, coat_print, grp)
    lib.set_uvs(coat, _coat_uv)

    # --- Crisp folded front trench lapels running down both open front edges + hem edge trim.
    lapels = bmesh.new()
    for edge_i in (0, cols):
        pts = [grid[j][edge_i].copy() for j in range(rows + 1)]
        # Push lapels gently outward & curl slightly back at the upper chest like popped trench lapels.
        radii = []
        ups = []
        for j, p in enumerate(pts):
            t = j / rows
            out = Vector((p.x, p.y, 0.0)).normalized()
            p += out * (0.042 + 0.015 * (1.0 - t))
            pts[j] = p
            radii.append(0.068 - 0.022 * t)
            ups.append(out)
        pts = lib.smooth_polyline(pts, 2)
        lib.bm_append(lapels, lib.bm_tube(pts, radii, segs=6, aspect=0.45, flat=ups))
    lib.finish('Chest__EdCoatLapels', lapels, dark_red, grp)

    # --- Iconic high popped crimson collar + folded draped hood behind the head!
    # Wraps behind and around the neck (clearing the lips and held Yoo-hoo carton cleanly).
    hood_n = 26
    rings = []
    a0, a1 = -math.pi / 2 + 0.62, 3 * math.pi / 2 - 0.62
    for k in range(hood_n):
        u = k / (hood_n - 1)
        a = a0 + (a1 - a0) * u
        back = 0.5 - 0.5 * math.cos(a + math.pi / 2)   # 0 front .. 1 back
        ease = back * back * (3 - 2 * back)
        z_lo = -0.06 + 0.02 * ease
        z_hi = 0.09 + 0.28 * ease + 0.020 * math.sin(u * math.pi * 5.0) * ease
        r = lib.radius_at([body['base_bvh']], a, -0.14, 0.04, samples=3) + 0.072 + 0.070 * ease
        d = Vector((math.cos(a), math.sin(a), 0.0))
        zc, half_h = (z_lo + z_hi) * 0.5, (z_hi - z_lo) * 0.5
        depth = 0.040 + 0.050 * ease
        flare = 0.040 + 0.062 * ease
        ring = []
        relief = shoulder_room * lib.smoothstep(0.76, 1.0, u)
        for i in range(8):
            th = i / 8 * math.tau
            c, s_ = math.cos(th), math.sin(th)
            h = math.copysign(abs(s_) ** 0.45, s_)
            w = math.copysign(abs(c) ** 0.55, c) * depth
            lean = flare * max(0.0, h)
            ring.append(d * (r + w + lean) + Vector((relief, 0.28 * relief, zc + h * half_h)))
        rings.append(ring)
    lib.finish('Chest__EdCoatHood', lib.loft(rings, closed_loop=False, cap_ends=True), crimson, grp)

    # --- Black leather belt & silver buckle (visible through the open coat front) + State Alchemist pocket-watch chain!
    z_belt = -1.04
    belt_pts, belt_n = [], []
    for k in range(17):
        a = -math.pi / 2 - 0.68 + (1.36 * k / 16)
        r = lib.body_radius(body, a, z_belt) + 0.030
        out = Vector((math.cos(a), math.sin(a), 0.0))
        belt_pts.append(out * r + Vector((0.0, 0.0, z_belt)))
        belt_n.append(out)
    belt_bm = lib.bm_tube(belt_pts, 0.055, segs=8, aspect=0.38, flat=belt_n)
    lib.finish('Pelvis__EdBelt', belt_bm, belt_m, grp)

    # Silver belt buckle centered on front waist + draped silver pocket-watch chain across his left hip
    r_front = lib.body_radius(body, -math.pi / 2, z_belt) + 0.048
    buckle = lib.bm_box((0.16, 0.045, 0.13), center=(0.0, -r_front, z_belt), bevel=0.012, segs=2)
    chain_pts = []
    for k in range(13):
        t = k / 12
        a = -math.pi / 2 + 0.12 + 0.68 * t
        r = lib.body_radius(body, a, z_belt - 0.18 * math.sin(t * math.pi)) + 0.055
        z = z_belt - 0.02 - 0.24 * math.sin(t * math.pi)
        chain_pts.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    lib.bm_append(buckle, lib.bm_tube(chain_pts, 0.016, segs=6))
    lib.finish('Pelvis__EdChain', buckle, silver_m, grp)

    _build_left_cuff(lib, body, grp, crimson)


def _add_slotted_bolt(lib, steel_bm, dark_bm, center, axis, radius, depth):
    """Build Winry's signature Automail slotted cylindrical pivot screw/bolt."""
    d, u, v = _orthonormal_frame(axis)
    rings = [_cylinder_ring(steel_bm, center + d * (depth * height), u, v,
                            radius * scale, radius * scale, segs=10)
             for height, scale in ((-0.5, 0.97), (0.25, 1.0), (0.5, 0.86))]
    _connect_rings(steel_bm, rings)
    pos = center + d * (depth * 0.52)
    rotation = Matrix((u, v, d)).transposed().to_4x4()
    rotation.translation = pos
    slot = lib.bm_box((radius * 1.45, radius * 0.24, depth * 0.24))
    lib.bm_append(dark_bm, slot, rotation)


def _build_automail_arm(lib, body, grp, steel_m, dark_m, joint_m):
    """Edward Elric's authentic Fullmetal Alchemist: Brotherhood Automail right arm!
    Crafted after Winry Rockbell's model sheet:
      - Contoured multi-layered domed shoulder pauldron + structural mounting rivets
      - Exposed dark-gunmetal internal bicep frame + twin chrome hydraulic pistons
      - Overlapping elbow plates + slotted lateral and medial pivot bolts
      - Dual-bone tapered forearm vambrace shells + iconic 5-slat horizontal exhaust GRILL
        + border rivets + machined wrist rotation collar
      - Sculpted Automail back-of-hand & knuckle guard riding HandR."""
    d_u, u_u, v_u = _orthonormal_frame(ELBOW_R - SHOULDER_R)
    r_arm = 0.256 if body['tag'] == 'tailored' else 0.428
    # Outward-upward vector for the contoured deltoid dome (-X, +Z)
    deltoid_dir = (u_u * 0.48 - v_u * 0.88).normalized()

    # --- 1. UpperArmR: Brotherhood layered domed deltoid pauldron + nested bicep shell!
    pauldron = bmesh.new()
    # Recessed inner shoulder collar ring anchoring into the torso socket
    lib.bm_append(pauldron, _beveled_cuff(SHOULDER_R - d_u * 0.03, SHOULDER_R + d_u * 0.12, d_u, u_u, v_u, r_arm + 0.044, r_arm + 0.052, thick=0.026, segs=12))
    # Contoured outer domed deltoid pauldron cap (shifted subtly up/out along deltoid_dir for heroic sculpted flare!)
    p_sh0 = SHOULDER_R + d_u * 0.05 + deltoid_dir * 0.026
    p_sh1 = SHOULDER_R.lerp(ELBOW_R, 0.50) + deltoid_dir * 0.012
    lib.bm_append(pauldron, _beveled_cuff(p_sh0, p_sh1, d_u, u_u, v_u, r_arm + 0.068, r_arm + 0.032, thick=0.028, segs=14))
    # Sculpted upper deltoid ridge crest running across the top of the shoulder armor
    ridge_pts = [SHOULDER_R.lerp(ELBOW_R, t) + deltoid_dir * (r_arm + 0.090 - 0.045 * t) for t in (0.04, 0.22, 0.44)]
    lib.bm_append(pauldron, lib.bm_tube(ridge_pts, [0.034, 0.044, 0.024], segs=6, aspect=0.48))
    # Nested lower bicep armor clamshell (two distinct outer/inner curved plates showing dark skeleton seam!)
    p_bi0 = SHOULDER_R.lerp(ELBOW_R, 0.50)
    p_bi1 = SHOULDER_R.lerp(ELBOW_R, 0.85)
    lib.bm_append(pauldron, _beveled_cuff(p_bi0, p_bi1, d_u, u_u, v_u, r_arm + 0.028, r_arm + 0.014, thick=0.024, segs=9, arc_from=-1.25, arc_to=1.35))
    lib.bm_append(pauldron, _beveled_cuff(p_bi0, p_bi1, d_u, u_u, v_u, r_arm + 0.024, r_arm + 0.012, thick=0.022, segs=7, arc_from=1.75, arc_to=math.tau - 1.65))
    # Two overlapping articulated plates cover the outer elbow bend.
    d_f, u_f, v_f = _orthonormal_frame(WRIST_R - ELBOW_R)
    hinge_axis = d_u.cross(d_f).normalized()
    elbow_out = (-d_u - d_f).normalized()
    for ang_deg in (-18, 18):
        rot = Matrix.Rotation(math.radians(ang_deg), 4, hinge_axis)
        p_dir = (rot.to_3x3() @ elbow_out).normalized()
        p_tan = hinge_axis.cross(p_dir).normalized()
        r_eb = 0.179 if body['tag'] == 'tailored' else 0.229
        pc = ELBOW_R + p_dir * (r_eb * 0.42)
        lib.bm_append(pauldron, _beveled_cuff(pc - p_tan * 0.055, pc + p_tan * 0.055, p_tan, p_dir, hinge_axis, r_eb * 0.78, r_eb * 0.78, thick=0.022, segs=7, arc_from=-1.15, arc_to=1.15))
    lib.finish('UpperArmR__AutomailShoulder', pauldron, steel_m, grp)

    # Dark mechanical inner skeleton sleeve + port gasket + piston barrels + slotted elbow bolt grooves!
    frame = bmesh.new()
    lib.bm_append(frame, _beveled_cuff(SHOULDER_R - d_u * 0.08, SHOULDER_R - d_u * 0.01, d_u, u_u, v_u, r_arm + 0.054, r_arm + 0.054, thick=0.032, segs=10))
    # Continuous recessed dark-gunmetal mechanical core under the bicep plates so dark seams shine crisply!
    lib.bm_append(frame, _beveled_cuff(SHOULDER_R.lerp(ELBOW_R, 0.40), SHOULDER_R.lerp(ELBOW_R, 0.90), d_u, u_u, v_u, r_arm + 0.008, r_arm + 0.002, thick=0.022, segs=10))
    # Dark mechanical elbow joint core sphere
    lib.bm_append(frame, lib.bm_sphere(0.165 if body['tag'] == 'tailored' else 0.215, 10, 6, center=ELBOW_R))
    # Twin external dark hydraulic piston cylinders along outer bicep into elbow
    for side_ang in (-0.42, 0.62):
        p_off = (u_u * math.cos(side_ang) - v_u * math.sin(side_ang)) * (r_arm + 0.050)
        a_pt = SHOULDER_R.lerp(ELBOW_R, 0.24) + p_off
        b_pt = SHOULDER_R.lerp(ELBOW_R, 0.90) + p_off * 0.84
        lib.bm_append(frame, lib.bm_tube([a_pt, a_pt.lerp(b_pt, 0.56)], 0.026, segs=6))

    # Brushed titanium piston rods + iconic large slotted elbow pivot bolts + structural shoulder rivets!
    elbow = bmesh.new()
    for side_ang in (-0.42, 0.62):
        p_off = (u_u * math.cos(side_ang) - v_u * math.sin(side_ang)) * (r_arm + 0.050)
        a_pt = SHOULDER_R.lerp(ELBOW_R, 0.24) + p_off
        b_pt = SHOULDER_R.lerp(ELBOW_R, 0.95) + p_off * 0.80
        lib.bm_append(elbow, lib.bm_tube([a_pt.lerp(b_pt, 0.46), b_pt], 0.016, segs=6))
    # Prominent lateral & medial slotted cylindrical elbow pivot screws (Winry's #1 Automail hallmark!)
    hinge_w = 0.205 if body['tag'] == 'tailored' else 0.265
    for sgn in (-1.0, 1.0):
        _add_slotted_bolt(lib, elbow, frame, ELBOW_R + hinge_axis * (sgn * hinge_w), hinge_axis * sgn, radius=0.078, depth=0.044)
    # Machined flat-head rivets ringing the shoulder port collar & deltoid edge
    for ang in (0.0, 1.57, 3.14, 4.71):
        bolt_p = SHOULDER_R + d_u * 0.09 + (u_u * math.cos(ang) + v_u * math.sin(ang)) * (r_arm + 0.072)
        lib.bm_append(elbow, lib.bm_sphere(0.022, 6, 4, center=bolt_p))
    lib.finish('UpperArmR__AutomailFrame', frame, dark_m, grp)
    lib.finish('UpperArmR__AutomailElbow', elbow, joint_m, grp)

    # --- 2. ForearmR: Brotherhood Dual-Shell Tapered Vambrace + ICONIC 5-SLAT FOREARM GRILL!
    hand_pts = _sample_hand_points(lib, body['tag'])
    prof = _forearm_profile(hand_pts, ELBOW_R, WRIST_R, slices=9)

    def prof_at(t):
        idx = min(len(prof) - 2, max(0, int(t * (len(prof) - 1))))
        t0, c0, r0 = prof[idx]
        t1, c1, r1 = prof[idx + 1]
        f = (t - t0) / max(t1 - t0, 1e-6)
        return c0.lerp(c1, f), r0 + (r1 - r0) * f

    gauntlet = bmesh.new()
    detail = bmesh.new()
    # Continuous recessed dark-gunmetal forearm under-skeleton so panel gaps read razor-sharp!
    ca, ra = prof_at(0.06)
    cb, rb = prof_at(0.96)
    lib.bm_append(detail, _beveled_cuff(ca, cb, d_f, u_f, v_f, ra + 0.012, rb + 0.010, thick=0.018, segs=10))

    # Sculpted outer-dorsal & inner-ventral tapered Brotherhood forearm clamshell plates (dual-bone silhouette!)
    # Split lengthwise by crisp dark side seams, plus an articulated upper elbow cuff & machined wrist collar!
    for ta, tb, pad_a, pad_b in ((0.08, 0.30, 0.036, 0.032), (0.33, 0.84, 0.035, 0.026)):
        ca, ra = prof_at(ta)
        cb, rb = prof_at(tb)
        lib.bm_append(gauntlet, _beveled_cuff(ca, cb, d_f, u_f, v_f, ra + pad_a, rb + pad_b, thick=0.022, segs=9, arc_from=-1.28, arc_to=1.32))
        lib.bm_append(gauntlet, _beveled_cuff(ca, cb, d_f, u_f, v_f, ra + pad_a - 0.004, rb + pad_b - 0.004, thick=0.020, segs=8, arc_from=1.68, arc_to=math.tau - 1.62))
    # Machined wrist rotation collar cuff right before the Automail hand
    cw0, rw0 = prof_at(0.86)
    cw1, rw1 = prof_at(0.97)
    lib.bm_append(gauntlet, _beveled_cuff(cw0, cw1, d_f, u_f, v_f, rw0 + 0.024, rw1 + 0.022, thick=0.020, segs=12))

    # ICONIC BROTHERHOOD FOREARM EXHAUST / VENT GRILL on the visible outer-front face of the vambrace!
    # Facing outward-forward (-X, -Y, +Z) so it reads unmistakably from Front & 3/4 views!
    grill_out = Vector((-0.68, -0.64, 0.35)).normalized()
    grill_out = (grill_out - d_f * grill_out.dot(d_f)).normalized()
    grill_side = d_f.cross(grill_out).normalized()
    # Beveled steel outer frame housing the grill slats
    cg_a, rg_a = prof_at(0.36)
    cg_b, rg_b = prof_at(0.76)
    cg_mid = cg_a.lerp(cg_b, 0.5)
    rg_mid = (rg_a + rg_b) * 0.5
    grill_L = (cg_b - cg_a).length
    g_rot = Matrix(((d_f.x, grill_side.x, grill_out.x, cg_mid.x + grill_out.x * (rg_mid + 0.036)),
                    (d_f.y, grill_side.y, grill_out.y, cg_mid.y + grill_out.y * (rg_mid + 0.036)),
                    (d_f.z, grill_side.z, grill_out.z, cg_mid.z + grill_out.z * (rg_mid + 0.036)),
                    (0.0, 0.0, 0.0, 1.0)))
    # Outer metallic bezel + recessed dark grill backing plate + 5 crisp dark horizontal exhaust vent slots!
    bezel = bmesh.new()
    bmesh.ops.create_cube(bezel, size=1.0)
    bmesh.ops.scale(bezel, vec=(grill_L * 1.02, 0.095, 0.018), verts=bezel.verts)
    bmesh.ops.bevel(bezel, geom=bezel.edges[:], offset=0.005, segments=1, affect='EDGES', clamp_overlap=True)
    lib.bm_append(gauntlet, bezel, g_rot)
    for k in range(5):
        frac = -0.36 + 0.72 * (k / 4.0)
        slat_pos = cg_mid + d_f * (frac * grill_L) + grill_out * (rg_mid + 0.046)
        s_rot = Matrix(((d_f.x, grill_side.x, grill_out.x, slat_pos.x),
                        (d_f.y, grill_side.y, grill_out.y, slat_pos.y),
                        (d_f.z, grill_side.z, grill_out.z, slat_pos.z),
                        (0.0, 0.0, 0.0, 1.0)))
        slat = bmesh.new()
        bmesh.ops.create_cube(slat, size=1.0)
        bmesh.ops.scale(slat, vec=(0.016, 0.072, 0.009), verts=slat.verts)
        lib.bm_append(detail, slat, s_rot)

    # Border rivets along the forearm vambrace & wrist collar + underside hydraulic tension rod!
    for t_riv in (0.35, 0.80):
        cr, rr = prof_at(t_riv)
        for sgn in (-1.0, 1.0):
            rp = cr + (grill_out * 0.78 + grill_side * (0.62 * sgn)).normalized() * (rr + 0.037)
            lib.bm_append(gauntlet, lib.bm_sphere(0.014, 5, 3, center=rp))
    c0, r0 = prof_at(0.12)
    c1, r1 = prof_at(0.88)
    rod_dir = (-u_f * 0.35 - v_f * 0.94).normalized()
    lib.bm_append(detail, lib.bm_tube([c0 + rod_dir * (r0 + 0.034), c1 + rod_dir * (r1 + 0.028)], 0.015, segs=6))
    # Dark mechanical wrist flex ring
    lib.bm_append(detail, _beveled_cuff(cw1 - d_f * 0.015, cw1 + d_f * 0.018, d_f, u_f, v_f, rw1 + 0.024, rw1 + 0.024, thick=0.018, segs=10))
    lib.finish('ForearmR__AutomailGauntlet', gauntlet, steel_m, grp)
    lib.finish('ForearmR__AutomailDetail', detail, dark_m, grp)

    # --- 3. HandR: Brotherhood Automail Back-of-Hand Plate & Knuckle Guard!
    # Hugs the outer dorsal side of Edward's right hand holding the Yoo-hoo carton (zero carton clip!).
    hand_bm = bmesh.new()
    h_d, h_u, h_v = _orthonormal_frame(Vector((0.72, -0.68, -0.10)))  # wrist -> knuckles direction
    h_out = Vector((-0.70, -0.68, 0.22)).normalized()
    h_out = (h_out - h_d * h_out.dot(h_d)).normalized()
    h_side = h_d.cross(h_out).normalized()
    h_center = WRIST_R + h_d * 0.11 + h_out * 0.095
    h_rot = Matrix(((h_d.x, h_side.x, h_out.x, h_center.x),
                    (h_d.y, h_side.y, h_out.y, h_center.y),
                    (h_d.z, h_side.z, h_out.z, h_center.z),
                    (0.0, 0.0, 0.0, 1.0)))
    plate = bmesh.new()
    bmesh.ops.create_cube(plate, size=1.0)
    bmesh.ops.scale(plate, vec=(0.15, 0.14, 0.032), verts=plate.verts)
    bmesh.ops.bevel(plate, geom=plate.edges[:], offset=0.010, segments=1, affect='EDGES', clamp_overlap=True)
    lib.bm_append(hand_bm, plate, h_rot)
    # 4 tiny articulated metallic knuckle studs along the distal edge of the backplate
    for k in range(4):
        ky = -0.048 + 0.096 * (k / 3.0)
        kp = h_center + h_d * 0.072 + h_side * ky + h_out * 0.012
        lib.bm_append(hand_bm, lib.bm_sphere(0.018, 6, 4, center=kp))
    lib.finish('HandR__AutomailHand', hand_bm, steel_m, grp)


def _build_automail_leg(lib, ref, grp, steel_m, dark_m, joint_m):
    """Edward Elric's canonical Fullmetal Alchemist: Brotherhood Automail LEFT LEG (+X)!
    Rides the real ThighL, ShinL, and FootL bones so it animates naturally through walking
    and standing, wrapping the frog's left leg cleanly from shorts hem to floor with ZERO
    green skin peeking through."""
    # Sample real left-leg mesh profile (x > 0.1) so armor hugs cleanly at every height!
    leg_pts = [v for v in ref['Legs'][0] if v.x > 0.10]

    def leg_slice(z, dz=0.06):
        # Exclude forward-jutting toe vertices (y < -0.37) when measuring the cylindrical leg shaft!
        sl = [p for p in leg_pts if abs(p.z - z) < dz and (z < -2.36 or p.y > -0.37)]
        if len(sl) >= 6:
            cx = sum(p.x for p in sl) / len(sl)
            cy = sum(p.y for p in sl) / len(sl)
            rx = max(abs(p.x - cx) for p in sl)
            ry = max(abs(p.y - cy) for p in sl)
            return Vector((cx, cy, z)), min(rx, 0.285), min(ry, 0.285)
        return Vector((0.475, -0.05, z)), 0.205, 0.220

    def oval_cuff(z0, z1, pad_x=0.028, pad_y=0.028, thick=0.024, segs=16, arc_from=0.0, arc_to=math.tau, front_flare=0.0):
        """Beveled anatomical elliptical armor shell fitted cleanly around the left leg."""
        c0, rx0, ry0 = leg_slice(z0)
        c1, rx1, ry1 = leg_slice(z1)
        full = abs((arc_to - arc_from) - math.tau) < 1e-4
        steps = segs if full else segs + 1
        bm = bmesh.new()
        ch = min(0.016, abs(z1 - z0) * 0.16)
        za0, za1 = z0, z0 + (ch if z1 > z0 else -ch)
        zb1, zb0 = z1 - (ch if z1 > z0 else -ch), z1
        outer_prof = [
            (c0, za0, rx0 + pad_x - 0.008, ry0 + pad_y - 0.008),
            (c0.lerp(c1, 0.12), za1, rx0 + pad_x, ry0 + pad_y),
            (c0.lerp(c1, 0.88), zb1, rx1 + pad_x, ry1 + pad_y),
            (c1, zb0, rx1 + pad_x - 0.008, ry1 + pad_y - 0.008),
        ]
        inner_prof = [
            (c0, za0, max(0.05, rx0 + pad_x - thick), max(0.05, ry0 + pad_y - thick)),
            (c1, zb0, max(0.05, rx1 + pad_x - thick), max(0.05, ry1 + pad_y - thick)),
        ]
        outer_rings, inner_rings = [], []
        for c, z, rx, ry in outer_prof:
            ring = []
            for i in range(steps):
                a = arc_from + (arc_to - arc_from) * (i / segs)
                # Subtle angular front shin crest when front_flare > 0 (faces -Y)
                crest = front_flare * max(0.0, -math.sin(a)) ** 2.2
                ring.append(bm.verts.new((c.x + math.cos(a) * rx, c.y + math.sin(a) * (ry + crest), z)))
            outer_rings.append(ring)
        for c, z, rx, ry in inner_prof:
            ring = []
            for i in range(steps):
                a = arc_from + (arc_to - arc_from) * (i / segs)
                ring.append(bm.verts.new((c.x + math.cos(a) * rx, c.y + math.sin(a) * ry, z)))
            inner_rings.append(ring)
        for r0, r1 in zip(outer_rings, outer_rings[1:]):
            for i in range(segs):
                inxt = (i + 1) % steps
                bm.faces.new((r0[i], r0[inxt], r1[inxt], r1[i]))
        for i in range(segs):
            inxt = (i + 1) % steps
            bm.faces.new((inner_rings[0][inxt], inner_rings[0][i], inner_rings[1][i], inner_rings[1][inxt]))
            bm.faces.new((inner_rings[0][i], inner_rings[0][inxt], outer_rings[0][inxt], outer_rings[0][i]))
            bm.faces.new((outer_rings[-1][i], outer_rings[-1][inxt], inner_rings[-1][inxt], inner_rings[-1][i]))
        if not full:
            for idx, flip in ((0, True), (steps - 1, False)):
                poly = [outer_rings[0][idx], outer_rings[1][idx], outer_rings[2][idx], outer_rings[3][idx],
                        inner_rings[1][idx], inner_rings[0][idx]]
                if flip:
                    poly.reverse()
                bm.faces.new(poly)
        return bm

    # --- 1. ThighL: Dark Automail thigh port + contoured steel upper-leg plates + mechanical knee!
    thigh_steel = bmesh.new()
    thigh_dark = bmesh.new()
    thigh_joint = bmesh.new()
    # Continuous dark-gunmetal internal thigh skeleton from under shorts hem down through knee (zero green!)
    lib.bm_append(thigh_dark, oval_cuff(-1.46, -1.94, pad_x=0.016, pad_y=0.016, thick=0.022, segs=12))
    # Heavy thigh port collar right where the Automail exits Edward's black shorts
    lib.bm_append(thigh_dark, oval_cuff(-1.48, -1.59, pad_x=0.044, pad_y=0.044, thick=0.030, segs=12))
    # Contoured chrome-steel front & back thigh casing shells
    lib.bm_append(thigh_steel, oval_cuff(-1.58, -1.87, pad_x=0.036, pad_y=0.038, thick=0.024, segs=12, arc_from=-math.pi + 0.16, arc_to=-0.16, front_flare=0.026))
    lib.bm_append(thigh_steel, oval_cuff(-1.58, -1.87, pad_x=0.032, pad_y=0.034, thick=0.022, segs=10, arc_from=0.18, arc_to=math.pi - 0.18))
    # Sculpted domed steel patella kneecap guard jutting cleanly forward over the knee joint!
    ck, rxk, ryk = leg_slice(-1.90)
    k_rot = Matrix.Translation((ck.x, ck.y - ryk - 0.035, -1.91)) @ Matrix.Rotation(math.radians(10), 4, 'X')
    kneecap = bmesh.new()
    bmesh.ops.create_cube(kneecap, size=1.0)
    bmesh.ops.scale(kneecap, vec=(rxk * 1.48, 0.085, 0.175), verts=kneecap.verts)
    bmesh.ops.bevel(kneecap, geom=kneecap.edges[:], offset=0.030, segments=2, affect='EDGES', clamp_overlap=True)
    lib.bm_append(thigh_steel, kneecap, k_rot)
    # Prominent lateral (+X) & medial (-X) slotted cylindrical knee pivot bolts (Winry's trademark!)
    for sgn in (-1.0, 1.0):
        _add_slotted_bolt(lib, thigh_joint, thigh_dark, Vector((ck.x + sgn * (rxk + 0.042), ck.y - 0.02, -1.92)), Vector((sgn, 0.0, 0.0)), radius=0.068, depth=0.042)
    # Thigh border rivets
    for sgn in (-1.0, 1.0):
        lib.bm_append(thigh_joint, lib.bm_sphere(0.018, 6, 5, center=(ck.x + sgn * (rxk + 0.038), ck.y - ryk * 0.55, -1.63)))
    lib.finish('ThighL__AutomailThigh', thigh_steel, steel_m, grp)
    lib.finish('ThighL__AutomailThighDetail', thigh_dark, dark_m, grp)
    lib.finish('ThighL__AutomailKneeJoint', thigh_joint, joint_m, grp)

    # --- 2. ShinL: Brotherhood tapered steel shin armor + 4-slat exhaust grill + rear Achilles pistons!
    shin_steel = bmesh.new()
    shin_dark = bmesh.new()
    # Continuous dark mechanical inner shin core down to ankle (stays cleanly inside the steel plates!)
    lib.bm_append(shin_dark, oval_cuff(-1.90, -2.35, pad_x=0.012, pad_y=0.012, thick=0.018, segs=12))
    # Prominent gleaming angular front shin armor plate + curved rear calf shell!
    lib.bm_append(shin_steel, oval_cuff(-1.95, -2.33, pad_x=0.040, pad_y=0.044, thick=0.024, segs=14, arc_from=-math.pi + 0.16, arc_to=-0.16, front_flare=0.042))
    lib.bm_append(shin_steel, oval_cuff(-1.96, -2.32, pad_x=0.034, pad_y=0.034, thick=0.022, segs=10, arc_from=0.22, arc_to=math.pi - 0.22))
    # 4-slat Brotherhood horizontal shin exhaust vent grill cleanly flush on the outer-front steel shin plate!
    cs, rxs, rys = leg_slice(-2.14)
    g_out = Vector((0.55, -0.835, 0.0)).normalized()
    g_side = Vector((0.835, 0.55, 0.0)).normalized()
    g_up = Vector((0.0, 0.0, 1.0))
    for k in range(4):
        gz = -2.04 - 0.18 * (k / 3.0)
        gp = Vector((cs.x + g_out.x * (rxs + 0.046), cs.y + g_out.y * (rys + 0.072), gz))
        s_rot = Matrix(((g_side.x, g_up.x, g_out.x, gp.x),
                        (g_side.y, g_up.y, g_out.y, gp.y),
                        (g_side.z, g_up.z, g_out.z, gp.z),
                        (0.0, 0.0, 0.0, 1.0)))
        slat = bmesh.new()
        bmesh.ops.create_cube(slat, size=1.0)
        bmesh.ops.scale(slat, vec=(0.095, 0.017, 0.014), verts=slat.verts)
        lib.bm_append(shin_dark, slat, s_rot)
    # Twin rear Achilles steel hydraulic pistons connecting knee to heel
    c_top, rx_t, ry_t = leg_slice(-1.96)
    c_bot, rx_b, ry_b = leg_slice(-2.32)
    for sgn in (-1.0, 1.0):
        pa = Vector((c_top.x + sgn * 0.095, c_top.y + ry_t + 0.038, -1.97))
        pb = Vector((c_bot.x + sgn * 0.085, c_bot.y + ry_b + 0.040, -2.35))
        lib.bm_append(shin_dark, lib.bm_tube([pa, pa.lerp(pb, 0.52)], 0.024, segs=8))
        lib.bm_append(shin_steel, lib.bm_tube([pa.lerp(pb, 0.45), pb], 0.016, segs=8))
    lib.finish('ShinL__AutomailShin', shin_steel, steel_m, grp)
    lib.finish('ShinL__AutomailShinDetail', shin_dark, dark_m, grp)

    # --- 3. FootL: Full articulated chrome-steel Automail left foot & ankle bolts resting on FLOOR_Z!
    foot_steel = bmesh.new()
    foot_dark = bmesh.new()
    fx = 0.49
    # Dark mechanical ankle collar & rubberized traction sole flush with FLOOR_Z = -2.55
    lib.bm_append(foot_dark, oval_cuff(-2.31, -2.38, pad_x=0.024, pad_y=0.024, thick=0.020, segs=14))
    sole_profiles = [
        (lib.FLOOR_Z, 0.244, -0.760, 0.330, 0.68),
        (-2.512, 0.264, -0.780, 0.342, 0.68),
        (-2.482, 0.258, -0.770, 0.336, 0.68),
    ]
    upper_profiles = [
        (-2.486, 0.264, -0.776, 0.342, 0.68),
        (-2.435, 0.272, -0.762, 0.335, 0.72),
        (-2.368, 0.258, -0.685, 0.315, 0.78),
        (-2.310, 0.236, -0.490, 0.280, 0.88),
        (-2.270, 0.222, -0.290, 0.248, 0.96),
    ]

    def loft_foot(profiles, cap=True):
        bm_f = bmesh.new()
        cnt = 24
        rings = []
        for z, w, toe, heel, pwr in profiles:
            cy = 0.5 * (heel + toe)
            dp = 0.5 * (heel - toe)
            ring = []
            for i in range(cnt):
                th = i * math.tau / cnt
                x, y = math.cos(th), math.sin(th)
                ring.append(bm_f.verts.new((
                    fx + w * (1 if x >= 0 else -1) * abs(x) ** pwr,
                    cy + dp * (1 if y >= 0 else -1) * abs(y) ** pwr,
                    z,
                )))
            rings.append(ring)
        for lo, hi in zip(rings, rings[1:]):
            for i in range(cnt):
                j = (i + 1) % cnt
                bm_f.faces.new((lo[i], lo[j], hi[j], hi[i]))
        if cap:
            bm_f.faces.new(list(reversed(rings[0])))
            bm_f.faces.new(rings[-1])
        return bm_f

    lib.bm_append(foot_dark, loft_foot(sole_profiles, cap=True))
    lib.bm_append(foot_steel, loft_foot(upper_profiles, cap=True))
    # Prominent lateral & medial slotted ankle pivot bolts!
    for sgn in (-1.0, 1.0):
        _add_slotted_bolt(lib, foot_steel, foot_dark, Vector((fx + sgn * 0.258, -0.04, -2.35)), Vector((sgn, 0.0, 0.0)), radius=0.056, depth=0.036)
    # Sleek crisp dark articulated toe-joint strips across the top of the chrome forefoot
    for ty, tz, tw in ((-0.46, -2.332, 0.36), (-0.61, -2.382, 0.38)):
        bar = bmesh.new()
        bmesh.ops.create_cube(bar, size=1.0)
        bmesh.ops.scale(bar, vec=(tw, 0.018, 0.022), verts=bar.verts)
        lib.bm_append(foot_dark, bar, Matrix.Translation((fx, ty, tz)))
    lib.finish('FootL__AutomailFoot', foot_steel, steel_m, grp)
    lib.finish('FootL__AutomailFootDetail', foot_dark, dark_m, grp)


HAIR_C = Vector((0.0, -0.03, 0.62))      # head centre used for strand directions
BRAID_ROOT = Vector((0.0, 0.80, 0.70))   # where the swept-back mass is gathered


def _keep_hair_clear(obj, visor_bvh, minimum=0.040):
    """Keep the finished hair outside the frame and both lenses."""
    for vert in obj.data.vertices:
        hit, normal, _, distance = visor_bvh.find_nearest(vert.co, minimum)
        if hit is None:
            continue
        delta = vert.co - hit
        out = delta.normalized() if delta.dot(normal) > 0.0 else normal
        vert.co = hit + out * minimum
    obj.data.update()


def _on_head(ref, p, lift):
    """Project a guide point onto the head and lift it along the surface normal."""
    loc, normal, _i, _d = ref['head_bvh'].find_nearest(p)
    normal = normal.normalized()
    if normal.dot(p - HAIR_C) < 0.0:
        normal = -normal
    return loc + normal * lift, normal


def _lock(bm, centers, normals, width, root=0.78, relief=0.52, under=0.18):
    """A sculpted lock: a lens-shaped section (domed top, flatter underside) lofted
    along a curve, broad at the root, fullest a third of the way, then tapering to a
    single soft point. Toy-figure hair, not a tube."""
    count = len(centers)
    profile = ((-1.0, 0.0), (-0.55, relief), (0.55, relief), (1.0, 0.0), (0.45, -under), (-0.45, -under))
    rings = []
    for i in range(count - 1):
        u = i / (count - 1)
        if u < 0.32:
            shape = root + (1.0 - root) * math.sin(0.5 * math.pi * u / 0.32)
        else:
            shape = max(0.06, (1.0 - ((u - 0.32) / 0.68) ** 1.7) ** 0.85)
        w = width * shape
        tangent = (centers[min(i + 1, count - 1)] - centers[max(i - 1, 0)]).normalized()
        side = tangent.cross(normals[i]).normalized()
        up = side.cross(tangent).normalized()
        rings.append([bm.verts.new(centers[i] + side * (lat * w) + up * (rel * w)) for lat, rel in profile])
    tip = bm.verts.new(centers[-1])
    bm.faces.new(list(reversed(rings[0])))
    for a, b in zip(rings, rings[1:]):
        for j in range(6):
            k = (j + 1) % 6
            bm.faces.new((a[j], a[k], b[k], b[j]))
    for j in range(6):
        bm.faces.new((rings[-1][j], rings[-1][(j + 1) % 6], tip))


def _resample_n(points, count):
    """count points evenly spaced along a polyline."""
    total = sum((b - a).length for a, b in zip(points, points[1:]))
    out = []
    for s in range(count):
        target = total * s / (count - 1)
        acc = 0.0
        p = points[-1]
        for a, b in zip(points, points[1:]):
            seg = (b - a).length
            if acc + seg >= target:
                p = a.lerp(b, (target - acc) / max(seg, 1e-9))
                break
            acc += seg
        out.append(p.copy())
    return out


def _guide_lock(lib, ref, bm, guide, width, lift=(0.05, 0.07, 0.06, 0.05), samples=9, **kw):
    """Guide points (near the head) -> smoothed curve hugging the head with a varying lift."""
    pts = lib.smooth_polyline(lib.resample([Vector(p) for p in guide], 0.05), 3)
    out, normals = [], []
    for s, p in enumerate(_resample_n(pts, samples)):
        u = s / (samples - 1)
        k = min(len(lift) - 2, int(u * (len(lift) - 1)))
        f = u * (len(lift) - 1) - k
        q, n = _on_head(ref, p, lift[k] + (lift[k + 1] - lift[k]) * f)
        out.append(q)
        normals.append(n)
    _lock(bm, out, normals, width, **kw)


def _strand_frame():
    axis = (BRAID_ROOT - HAIR_C).normalized()
    # Longitude 0 points at the front centre (the parting), so the strands of the
    # swept-back mass diverge from the part and converge on the braid.
    front = Vector((0.0, -1.0, 0.25))
    e1 = (front - axis * front.dot(axis)).normalized()
    e2 = axis.cross(e1).normalized()
    return axis, e1, e2


def _build_hair_cap(lib, ref, grp, blond_m, cols=36, rows=11, strands=12):
    """The swept-back mass: a grid whose columns run along the strands from the parting
    to the braid root. Every third column is a groove, so the sculpted strands read
    as clean tapering lobes gathered into the braid."""
    head = ref['head_bvh']
    axis, e1, e2 = _strand_frame()

    def direction(phi, s):
        return axis * math.cos(s) + (e1 * math.cos(phi) + e2 * math.sin(phi)) * math.sin(s)

    def head_point(d):
        hit = head.ray_cast(HAIR_C + d * 4.0, -d)[0]
        return hit

    def inside_hairline(p, phi):
        # Front: clear the visor with a small widow's-peak at the parting.
        front = lib.visor_line(p.x) + 0.050 + 0.045 * math.exp(-((p.x / 0.20) ** 2))
        back = lib.smoothstep(-0.25, 0.35, p.y)
        floor = front * (1.0 - back) + 0.52 * back
        # Above the ears at the sides (the long side locks cover the temples).
        floor = max(floor, (0.80 - 0.25 * back) * lib.smoothstep(0.55, 0.95, abs(p.x)) * (1.0 - back))
        return p.z > floor

    s_min = 0.16
    bm = bmesh.new()
    grid = []
    for j in range(cols):
        phi = math.tau * j / cols
        lo, hi = s_min, 2.6
        for _ in range(28):
            mid = 0.5 * (lo + hi)
            p = head_point(direction(phi, mid))
            if p is not None and inside_hairline(p, phi):
                lo = mid
            else:
                hi = mid
        s_max = lo
        groove = (j % (cols // strands)) == 0
        column = []
        for k in range(rows):
            t = k / (rows - 1)
            s = s_min + (s_max - s_min) * (t ** 0.85)
            d = direction(phi, s)
            p = head_point(d)
            loc, n, _i, _d = head.find_nearest(p)
            n = n.normalized()
            crown = math.sin(math.pi * min(1.0, t * 1.15)) ** 0.7
            volume = 0.045 + 0.105 * crown * (1.0 - 0.55 * t ** 3)
            if groove:
                volume -= 0.030 * math.sin(math.pi * min(1.0, t * 1.05)) ** 0.6
            # The parting: a crisp groove along the front centre.
            part = math.exp(-((math.atan2(math.sin(phi), math.cos(phi)) / 0.20) ** 2)) * lib.smoothstep(0.45, 0.95, t)
            volume -= 0.030 * part
            column.append(bm.verts.new(p + n * (0.012 + volume)))
        grid.append(column)
    for j in range(cols):
        a, b = grid[j], grid[(j + 1) % cols]
        for k in range(rows - 1):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    cap = lib.shell_object('HeadSquash__EdHairCap', bm, 0.030, blond_m, grp)
    _keep_hair_clear(cap, ref['visor_bvh'])
    return cap


def _build_ed_hair(lib, ref, grp, blond_m, tie_m):
    _build_hair_cap(lib, ref, grp, blond_m)

    locks = bmesh.new()
    for s in (-1.0, 1.0):
        # Layered centre-parted bangs: the long curtain lock sweeps from the part
        # out over the brow, a shorter lock lies over its root.
        _guide_lock(lib, ref, locks, [
            (s * 0.03, -0.24, 1.36), (s * 0.20, -0.40, 1.31), (s * 0.40, -0.47, 1.27),
            (s * 0.58, -0.45, 1.25), (s * 0.74, -0.38, 1.22)],
            0.160, lift=(0.09, 0.13, 0.12, 0.09, 0.06))
        _guide_lock(lib, ref, locks, [
            (s * 0.05, -0.20, 1.40), (s * 0.24, -0.33, 1.37), (s * 0.46, -0.40, 1.31),
            (s * 0.60, -0.38, 1.27)],
            0.125, lift=(0.13, 0.17, 0.15, 0.11))
        _guide_lock(lib, ref, locks, [
            (s * 0.02, -0.16, 1.39), (s * 0.15, -0.33, 1.36), (s * 0.27, -0.45, 1.30),
            (s * 0.33, -0.50, 1.26)],
            0.115, lift=(0.14, 0.18, 0.15, 0.11))
        # The long face-framing side lock falls past the temple behind the visor wing,
        # with a second lock layered behind it.
        _guide_lock(lib, ref, locks, [
            (s * 0.40, -0.28, 1.34), (s * 0.68, -0.32, 1.24), (s * 0.88, -0.27, 1.06),
            (s * 0.98, -0.23, 0.84), (s * 1.02, -0.22, 0.58), (s * 1.00, -0.24, 0.42)],
            0.150, lift=(0.07, 0.07, 0.06, 0.07, 0.10, 0.15))
        _guide_lock(lib, ref, locks, [
            (s * 0.50, -0.02, 1.36), (s * 0.80, 0.02, 1.18), (s * 0.96, 0.04, 0.94),
            (s * 1.02, 0.06, 0.70), (s * 1.02, 0.08, 0.52)],
            0.140, lift=(0.08, 0.09, 0.08, 0.09, 0.13))
        # Two broad swept-back locks over the crown give the mass its layers.
        _guide_lock(lib, ref, locks, [
            (s * 0.06, -0.28, 1.37), (s * 0.30, -0.02, 1.43), (s * 0.42, 0.32, 1.26),
            (s * 0.26, 0.62, 0.96)],
            0.140, lift=(0.08, 0.10, 0.09, 0.06))
    finished = lib.finish('HeadSquash__EdHair', locks, blond_m, grp)
    _keep_hair_clear(finished, ref['visor_bvh'])

    # The ahoge: one thick antenna lock rising from the parting and curling forward.
    pts = [Vector(p) for p in ((0.02, -0.14, 1.36), (0.04, -0.15, 1.52), (0.08, -0.19, 1.67),
                               (0.16, -0.27, 1.77), (0.26, -0.37, 1.78), (0.33, -0.44, 1.71),
                               (0.35, -0.47, 1.63))]
    pts = _resample_n(lib.smooth_polyline(lib.resample(pts, 0.04), 2), 10)
    antenna = bmesh.new()
    _lock(antenna, pts, [Vector((0.0, -0.75, 0.66)).normalized()] * len(pts), 0.082,
          root=0.95, relief=0.55, under=0.30)
    ahoge = lib.finish('HeadSquash__EdAhoge', antenna, blond_m, grp)
    _keep_hair_clear(ahoge, ref['visor_bvh'])

    # The braid: a gathered knot at the nape, then alternating plaited sections that
    # taper down the back, a dark tie and a short flared tuft.
    braid = bmesh.new()
    lib.bm_append(braid, lib.bm_sphere(0.150, 12, 7, scale=(1.10, 0.80, 1.00),
                                      center=(0.0, 0.80, 0.70)))
    lobes = 7
    for i in range(lobes):
        t = i / (lobes - 1)
        z = 0.61 - 0.74 * t
        y = 0.86 + 0.23 * math.sin(t * math.pi * 0.63) + 0.06 * t
        sign = 1 if i % 2 else -1
        radius = 0.128 - 0.040 * t
        lobe = lib.bm_sphere(radius, 10, 6, scale=(0.92, 0.70, 1.42))
        tilt = Matrix.Rotation(math.radians(sign * 36), 4, 'Y') @ Matrix.Rotation(math.radians(-8), 4, 'X')
        lib.bm_append(braid, lobe, Matrix.Translation((0.042 * sign, y, z)) @ tilt)
    tip_y = 0.86 + 0.23 * math.sin(0.63 * math.pi) + 0.06
    tuft = lib.bm_sphere(0.066, 10, 6, scale=(0.95, 0.75, 1.55), center=(0.0, tip_y + 0.005, -0.27))
    lib.bm_append(braid, tuft)
    lib.finish('HeadSquash__EdBraid', braid, blond_m, grp)
    tie = [Vector((0.066 * math.cos(a), tip_y + 0.050 * math.sin(a), -0.190))
           for a in (k * math.tau / 12 for k in range(12))]
    lib.finish('HeadSquash__EdBraidTie', lib.bm_tube(tie, 0.016, segs=6, closed=True), tie_m, grp)


def build(lib, ref):
    grp = lib.make_group('Outfit_transmutation')
    crimson = lib.mat('OutfitEdCoatCrimson', COAT_RED, roughness=0.76)
    dark_red = lib.mat('OutfitEdCoatLapel', '#8f1018', roughness=0.78)
    coat_print = _coat_print(lib)
    belt_m = lib.mat('OutfitEdBeltLeather', '#1a181c', roughness=0.58)
    silver_m = lib.mat('OutfitEdSilverChain', '#d6dce4', roughness=0.20, metallic=0.94)
    steel_m = lib.mat('OutfitAutomailSteel', '#bec7d2', roughness=0.22, metallic=0.95, coat=0.35)
    dark_m = lib.mat('OutfitAutomailDark', '#2e343d', roughness=0.36, metallic=0.86)
    joint_m = lib.mat('OutfitAutomailJoint', '#8e98a6', roughness=0.26, metallic=0.92)
    blond_m = lib.mat('OutfitEdHair', '#d39a1c', roughness=0.5)
    tie_m = lib.mat('OutfitEdHairTie', '#1a1a1f', roughness=0.52)

    _build_ed_hair(lib, ref, grp, blond_m, tie_m)
    _build_automail_leg(lib, ref, grp, steel_m, dark_m, joint_m)

    def build_torso(body, tag):
        _build_trench_coat(lib, body, grp, crimson, dark_red, coat_print, belt_m, silver_m)
        _build_automail_arm(lib, body, grp, steel_m, dark_m, joint_m)

    lib.per_body(grp, ref, build_torso)
    return grp
