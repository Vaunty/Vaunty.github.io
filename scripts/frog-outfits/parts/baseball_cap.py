"""A structured six-panel cloth crown, lofted from the hat line fitted to the frog."""
from math import cos, pi, sin

import bmesh
from mathutils import Vector

ROWS, SEAMS = 13, 6


def _outward(obj, centre):
    me = obj.data
    if sum((p.center - centre).dot(p.normal) * p.area for p in me.polygons) < 0:
        me.flip_normals()


def brim_seat(line, yaw):
    """Level the front of the sewn hat line above the glasses, keeping the nape fitted."""
    right = Vector((cos(yaw), sin(yaw), 0))
    seat = []
    for i, point in enumerate(line):
        p = point.copy()
        front = cos(2*pi*i/len(line) - yaw)
        t = min(1.0, max(0.0, (front + 0.33) / 0.48))
        blend = t*t*(3 - 2*t)
        height = 1.28 - 0.038*p.dot(right)**2
        p.z += max(0.0, height-p.z)*blend
        seat.append(p)
    return seat


def build_crown(lib, group, material, name, line, top_height, seam_yaw, centre):
    """Loft a single domed shell from the fitted hat line.

    Its profile is independent of the two eye mounds. The first few rows stay
    nearly upright, like a structured baseball cap front. Six shallow seam
    channels meet at the crown.
    """
    n = len(line)
    bm = bmesh.new()
    apex = Vector((0.0, -0.005, top_height))
    seam_phase = seam_yaw
    grid = []
    for k in range(ROWS):
        t = k / ROWS
        angle = t * pi / 2
        radial = cos(angle) ** 0.87
        row = []
        for i, base in enumerate(line):
            meridian = 2 * pi * i / n
            direction = Vector((sin(meridian), -cos(meridian), 0.0))
            inset = (0.5 + 0.5 * cos(SEAMS * (meridian - seam_phase))) ** 12
            inset *= 0.018 * sin(pi * t)
            edge = base + direction * (0.026 - inset)
            xyz = apex.lerp(edge, radial)
            xyz.z = base.z + (apex.z - base.z) * sin(angle)
            row.append(bm.verts.new(xyz))
        grid.append(row)
    top = bm.verts.new(apex)
    for lower, upper in zip(grid, grid[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((lower[i], lower[j], upper[j], upper[i]))
    for i in range(n):
        bm.faces.new((grid[-1][i], grid[-1][(i + 1) % n], top))
    crown = lib.finish(name, bm, material, group)
    _outward(crown, centre)
    crown.data.shade_smooth()
    return crown, apex

def build_bill(lib, group, name, top_material, under_material, line, normals,
               yaw, half_angle, reach, camber, stitch_material=None):
    """A sewn crescent. The free edge returns tangentially into the band.

    Both cloth faces, the rolled leading edge and the recessed mounting edge
    share a single point at each return. No squared, full-thickness end caps.
    """
    up = Vector((0, 0, 1))
    forward = Vector((sin(yaw), -cos(yaw), 0))
    right = Vector((cos(yaw), sin(yaw), 0))
    cols, rows = 48, 9

    def attachment(u):
        sample = ((yaw + u * half_angle) % (2 * pi)) * len(line) / (2 * pi)
        index = int(sample)
        mix = sample - index
        after = (index + 1) % len(line)
        pos = line[index].lerp(line[after], mix)
        normal = normals[index].lerp(normals[after], mix).normalized()
        # The tip ends below the band's upper fold and within its padded lip.
        return pos + normal * 0.011 + up * 0.031

    def smooth(t):
        t = min(max(t, 0.0), 1.0)
        return t * t * (3 - 2 * t)

    mid = attachment(0)
    tip = mid + forward * reach
    side_anchors = [attachment(-1), attachment(1)]
    anchors, outer, depths, thick = [], [], [], []
    for i in range(cols + 1):
        u = 2 * i / cols - 1
        side = -1 if u < 0 else 1
        end = side_anchors[0 if side < 0 else 1]
        t = 1 - abs(u)
        # From the attachment the free edge bends forward, then turns inward
        # over the lenses. Its tangent at the center is horizontal.
        outer_side = end + forward * (0.51 * reach) + right * side * 0.08
        inner_side = tip + right * side * 0.67
        curve = (end * (1 - t)**3 + outer_side * (3 * (1 - t)**2 * t)
                 + inner_side * (3 * (1 - t) * t*t) + tip * t**3)
        base = attachment(u)
        anchors.append(base)
        outer.append(curve)
        dist = Vector((curve.x-base.x, curve.y-base.y, 0)).length
        depths.append(dist)
        thick.append(0.022 * smooth(dist / 0.28))

    bm = bmesh.new()
    ends = [bm.verts.new(anchors[i]) for i in (0, cols)]
    top, bottom = [], []
    for j in range(rows + 1):
        r = j / rows
        roof, lining = [ends[0]], [ends[0]]
        for i in range(1, cols):
            base = anchors[i]
            xyz = base.lerp(outer[i], r)
            # The brim pitches gently down from the band across its entire
            # depth, with a shallow arch from temple to temple.
            lateral = (outer[i] - mid).dot(right)
            edge_z = mid.z - camber * lateral*lateral - 0.043*depths[i]
            xyz.z = (1-r)*base.z + r*edge_z
            h = thick[i] * (1.0 - 0.15 * r)
            roof.append(bm.verts.new(xyz + up*h))
            lining.append(bm.verts.new(xyz - up*h))
        top.append(roof + [ends[1]])
        bottom.append(lining + [ends[1]])

    def span(a, b, material):
        for i in range(cols):
            face = list(dict.fromkeys((a[i], a[i+1], b[i+1], b[i])))
            if len(face) > 2:
                bm.faces.new(face).material_index = material

    for j in range(rows):
        span(top[j], top[j+1], 0)
        span(bottom[j+1], bottom[j], 1)
    span(bottom[0], top[0], 1)
    previous = top[-1]
    for theta in (pi/4, pi/2, pi*3/4):
        edge = [ends[0]]
        for i in range(1, cols):
            centre = top[-1][i].co.lerp(bottom[-1][i].co, 0.5)
            tangent = outer[i+1] - outer[i-1]
            outward = tangent.cross(up).normalized()
            radius = 0.85 * thick[i]
            edge.append(bm.verts.new(centre + (outward*sin(theta) + up*cos(theta))*radius))
        edge.append(ends[1])
        span(previous, edge, int(theta > pi/2))
        previous = edge
    span(previous, bottom[-1], 1)

    # A fine continuous topstitch follows the rounded nose and fades beneath
    # the temple folds. Its endpoints never protrude beyond the shell.
    path, widths = [], []
    for i in range(2, cols-1):
        path.append(top[-2][i].co.lerp(top[-1][i].co, 0.42) + up * 0.0013)
        widths.append(0.004 * smooth(min(i-1, cols-1-i) / 4))
    seam = lib.bm_tube(path, widths, segs=5, flat=[up]*len(path), aspect=0.45)
    shell = set(bm.faces)
    lib.bm_append(bm, seam)
    for face in bm.faces:
        if face not in shell:
            face.material_index = 2 if stitch_material else 1
    obj = lib.finish(name, bm, top_material, group)
    obj.data.materials.append(under_material)
    if stitch_material:
        obj.data.materials.append(stitch_material)
    obj.data.shade_smooth()
    return obj
