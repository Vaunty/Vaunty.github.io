"""Build the 3D mascot in Blender from code (geometry, pivots, shape keys, materials, AO, cameras).

Run headless:
  blender -b --factory-startup -P tools/build_mascot.py -- stage=all
Stages: geo (model + .blend + quick front preview), all (adds AO bake, colors, stills).
Everything is deterministic and re-runnable; the .blend lands in out/mascot.blend.
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

T0 = time.time()
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import mascot_geo as mg  # noqa: E402

WORK = os.path.join(ROOT, "work")
OUT = os.path.join(ROOT, "out")
os.makedirs(OUT, exist_ok=True)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OPT = dict(stage="geo")
for a in argv:
    k, _, v = a.partition("=")
    OPT[k.lstrip("-")] = v if v else True
CONT = json.load(open(os.path.join(WORK, "contours.json")))
LITE = bool(OPT.get("lite"))   # half-resolution variant (for the 512 KB inline preview only)


def log(*a):
    print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return np.array([x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c])


PAL = {
    "skin": srgb("#3f9c38"), "skin_hi": srgb("#55b443"), "skin_lo": srgb("#2a7a30"),
    "blush": srgb("#ff7f7a"),
    "lip": srgb("#d26a16"), "lip_lo": srgb("#a24d10"),
    "visor": srgb("#f7f6f2"), "lens_top": srgb("#a8121e"), "lens_bot": srgb("#d92a38"),
    "base": srgb("#1d1c22"), "prompt": srgb("#f02b36"), "trim": srgb("#d8232f"),
    "choc": srgb("#5a2a0c"), "straw": srgb("#ffffff"),
}

# ----------------------------------------------------------------------------- layout (frog space)
PIVOT = np.array([0.0, 0.0, 0.03])          # head turns/tilts about the head-base contact
BOX = dict(w=0.52, d=0.33, h=0.52, r=0.020)  # width (x), depth (y), height (z), edge radius
BOX_POS = np.array([0.00, -0.94, -0.46])     # centered bottom of the box in front of the torso
BOX_ROT = (math.radians(5.0), math.radians(6.0), math.radians(4.0))  # natural jaunty tilt
STRAW_HOLE = np.array([0.125, -0.035])         # box-local (x, y) aligned with the top straw hole decal
MOUTH_X, MOUTH_Z = 0.16, 0.364                # where the straw enters the lip seam, front view
R_STRAW_OUT, R_STRAW_IN, R_LIQ = 0.038, 0.031, 0.0260


def box_matrix():
    return Matrix.Translation(Vector(BOX_POS)) @ Euler(BOX_ROT, "XYZ").to_matrix().to_4x4()


def xf(M, P):
    """Apply a 4x4 mathutils Matrix to (N,3) numpy points."""
    A = np.array(M)
    return P @ A[:3, :3].T + A[:3, 3]


# ----------------------------------------------------------------------------- blender helpers

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30
    return sc


def link(ob, parent=None):
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def empty(name, loc, parent=None, size=0.15):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = size
    ob.empty_display_type = "PLAIN_AXES"
    link(ob)
    if parent is not None:
        ob.parent = parent
        ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_world = Matrix.Translation(Vector(loc))
    return ob


def mesh_obj(name, V, F, origin_world, parent, smooth=True, world_rot=None):
    """Create a mesh whose object origin sits at origin_world; V are world (frog-space) coords."""
    M = Matrix.Translation(Vector(origin_world))
    if world_rot is not None:
        M = M @ world_rot.to_4x4()
    Minv = np.array(M.inverted())
    Vl = V @ Minv[:3, :3].T + Minv[:3, 3]
    me = bpy.data.meshes.new(name)
    me.from_pydata(Vl.tolist(), [], [tuple(int(i) for i in f) for f in F])
    me.validate(clean_customdata=False)
    me.update()
    if smooth:
        me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    link(ob)
    if parent is not None:
        ob.parent = parent
        ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_world = M
    return ob


def decimate(ob, ratio):
    m = ob.modifiers.new("Decimate", "DECIMATE")
    m.decimate_type = "COLLAPSE"; m.ratio = ratio; m.use_collapse_triangulate = False
    for x in bpy.context.selected_objects:
        x.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=m.name)
    ob.data.shade_smooth()
    log("decimated", ob.name, "->", len(ob.data.vertices), "verts")


def world_verts(ob):
    n = len(ob.data.vertices)
    co = np.empty(n * 3)
    ob.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    A = np.array(ob.matrix_world)
    return co @ A[:3, :3].T + A[:3, 3]


def add_shape_key(ob, name, Vworld, smin=0.0, smax=1.0):
    if ob.data.shape_keys is None:
        ob.shape_key_add(name="Basis", from_mix=False)
    kb = ob.shape_key_add(name=name, from_mix=False)
    Ainv = np.array(ob.matrix_world.inverted())
    Vl = Vworld @ Ainv[:3, :3].T + Ainv[:3, 3]
    kb.data.foreach_set("co", Vl.ravel())
    kb.slider_min = smin
    kb.slider_max = smax
    kb.value = 0.0
    return kb


def set_color_attr(ob, name, rgba, domain="POINT"):
    me = ob.data
    if name in me.color_attributes:
        me.color_attributes.remove(me.color_attributes[name])
    at = me.color_attributes.new(name=name, type="FLOAT_COLOR", domain=domain)
    at.data.foreach_set("color", np.asarray(rgba, np.float32).ravel())
    return at


def get_color_attr(ob, name):
    at = ob.data.color_attributes[name]
    n = len(at.data)
    buf = np.empty(n * 4, np.float32)
    at.data.foreach_get("color", buf)
    return buf.reshape(-1, 4)


# ----------------------------------------------------------------------------- parts

def build_head():
    P, Q, bad = mg.mesh_star(mg.head_sdf, mg.HEAD_CENTER, n=30 if LITE else 44, relax_iters=14)
    log("head", len(P), "verts", len(Q), "quads", "bad rays", bad)
    return P, Q


def build_base(n_phi=None):
    n_phi = n_phi or (96 if LITE else 144)
    B = mg.BASE
    z0, z1, rr = B["z0"], B["z1"], B["rr"]
    cx, cy = B["c"][0], B["c"][1]
    phi = np.linspace(0, 2 * np.pi, n_phi, endpoint=False)
    c_phi, s_phi = np.cos(phi), np.sin(phi)
    ring = lambda X, Y, Z: np.stack([X, Y, np.broadcast_to(Z, X.shape)], 1)
    rings = []

    def row_at(z, r_off=0.0, scale_in=1.0):
        rx, ry = mg.base_radii_at_z(z)
        ax, ay = rx - rr, ry - rr
        ex, ey = ax * c_phi, ay * s_phi
        nx, ny = c_phi / ax, s_phi / ay
        nn = np.hypot(nx, ny); nx /= nn; ny /= nn
        return ring(cx + scale_in * ex + r_off * nx, cy + scale_in * ey + r_off * ny, z)

    for t in [0.2, 0.42, 0.62, 0.78, 0.9, 0.97]:
        rings.append(row_at(z1, 0.0, t))
    for a in np.linspace(np.pi / 2, 0, 12):
        z = z1 - rr + rr * np.sin(a)
        rings.append(row_at(z, rr * np.cos(a), 1.0))
    for z in np.linspace(z1 - rr, z0 + rr, 9)[1:-1]:
        rings.append(row_at(z, rr, 1.0))
    for a in np.linspace(0, -np.pi / 2, 12):
        z = z0 + rr + rr * np.sin(a)
        rings.append(row_at(z, rr * np.cos(a), 1.0))
    for t in [0.97, 0.9, 0.78, 0.62, 0.42, 0.2]:
        rings.append(row_at(z0, 0.0, t))
    V = np.concatenate(rings + [np.array([[cx, cy, z1], [cx, cy, z0]])])
    R = len(rings); n = n_phi
    F = []
    for i in range(R - 1):
        for j in range(n):
            a = i * n + j; b = i * n + (j + 1) % n
            F.append((a, a + n, b + n, b))
    top, bot = R * n, R * n + 1
    for j in range(n):
        F.append((top, j, (j + 1) % n))
        last = (R - 1) * n
        F.append((bot, last + (j + 1) % n, last + j))
    return V, F

def box_axis(h, r, n_flat, n_bev=4):
    """1D sample positions on [-h, h] with tan-spaced bevel zones for an exact rounded mapping."""
    a = np.linspace(0, np.pi / 4, n_bev + 1)
    bev = (h - r) + r * np.tan(a)[1:]          # inner->edge (excluding h-r itself)
    flat = np.linspace(-(h - r), h - r, n_flat + 1)
    return np.concatenate([-bev[::-1], flat, bev])


def build_box():
    w, d, h, r = BOX["w"], BOX["d"], BOX["h"], BOX["r"]
    hx, hy, hz = w / 2, d / 2, h / 2
    ax = {0: box_axis(hx, r, 10 if LITE else 14), 1: box_axis(hy, r, 6 if LITE else 9), 2: box_axis(hz, r, 12 if LITE else 16)}
    half = np.array([hx, hy, hz])
    V, F, UV, FACE = [], [], [], []
    base = 0
    # atlas regions (u0, v0, u1, v1) in 0..1, texture is 1024 px; v up
    REG = {"front": (0.0, 0.46, 0.5, 1.0), "back": (0.0, 0.46, 0.5, 1.0),
           "left": (0.5, 0.46, 0.84, 1.0), "right": (0.5, 0.46, 0.84, 1.0),
           "top": (0.0, 0.12, 0.5, 0.46), "bottom": (0.5, 0.12, 0.84, 0.46)}
    # (name, normal axis, sign, u axis, u sign, v axis, v sign)
    faces = [("front", 1, -1, 0, 1, 2, 1), ("back", 1, 1, 0, -1, 2, 1),
             ("left", 0, -1, 1, -1, 2, 1), ("right", 0, 1, 1, 1, 2, 1),
             ("top", 2, 1, 0, -1, 1, 1), ("bottom", 2, -1, 0, 1, 1, -1)]
    for fi, (name, na, ns, ua, us, va, vs) in enumerate(faces):
        us_ = ax[ua][::us]; vs_ = ax[va][::vs]
        nu, nv = len(us_), len(vs_)
        G = np.zeros((nu, nv, 3))
        G[..., na] = ns * half[na]
        G[..., ua] = us_[:, None]
        G[..., va] = vs_[None, :]
        idx = np.arange(nu * nv).reshape(nu, nv) + base
        q = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
        e_u = np.zeros(3); e_u[ua] = us; e_v = np.zeros(3); e_v[va] = vs; e_n = np.zeros(3); e_n[na] = ns
        if np.dot(np.cross(e_u, e_v), e_n) < 0:
            q = q[:, ::-1]
        u0, v0, u1, v1 = REG[name]
        U = (G[..., ua] * us + half[ua]) / (2 * half[ua])
        Vv = (G[..., va] * vs + half[va]) / (2 * half[va])
        uv = np.stack([u0 + U * (u1 - u0), v0 + Vv * (v1 - v0)], -1).reshape(-1, 2)
        V.append(G.reshape(-1, 3)); UV.append(uv); F.append(q); FACE += [fi] * len(q)
        base += nu * nv
    V = np.concatenate(V); UV = np.concatenate(UV); F = np.concatenate(F)
    # merge coincident verts (keep per-loop UVs from the per-face copies)
    _, first, inv = np.unique(np.round(V, 6), axis=0, return_index=True, return_inverse=True)
    inv = np.asarray(inv).reshape(-1)
    loop_uv = UV[F]           # (F,4,2) per-corner UVs before merge
    F = inv[F]; Vm = V[first]
    # rounded mapping
    inner = np.clip(Vm, -(half - r), half - r)
    dv = Vm - inner
    Vr = inner + r * mg.unit(dv)
    Vr[:, 2] += hz            # origin at bottom centre
    return Vr, F, loop_uv, np.array(FACE), half


def box_local_fields(Vbox, half):
    """Per-vertex dominant face + normalised in-face coords (u, v in -1..1) for crumple keys."""
    p = Vbox - np.array([0, 0, half[2]])
    q = p / half
    face = np.argmax(np.abs(q), axis=1)  # 0=x,1=y,2=z
    sign = np.sign(q[np.arange(len(q)), face])
    return p, q, face, sign


def build_box_keys(Vbox, half):
    p, q, face, sign = box_local_fields(Vbox, half)
    hx, hy, hz = half
    n = np.zeros_like(p)
    n[np.arange(len(p)), face] = sign
    disp_sq = np.zeros(len(p))
    disp_sag = np.zeros(len(p))
    out = Vbox.copy()
    for ax_ in range(3):
        m = face == ax_
        others = [i for i in range(3) if i != ax_]
        u = np.clip(q[m, others[0]], -1, 1); v = np.clip(q[m, others[1]], -1, 1)
        fall = (1 - u ** 2) ** 0.9 * (1 - v ** 2) ** 0.9
        if ax_ == 1:      # the two big faces (front/back) cave the most, with fold lines
            crease = 0.55 + 0.38 * np.abs(np.cos(1.6 * np.pi * (0.62 * u - 0.48 * v + 0.10))) \
                + 0.18 * np.abs(np.cos(4.2 * np.pi * (0.35 * u + 0.62 * v + 0.05)))
            # Keep clearance around the internal straw shaft (x ~ STRAW_HOLE[0]) so front/back squeeze never clips the straw
            straw_clear = 1.0 - 0.45 * np.exp(-((p[m, 0] - STRAW_HOLE[0]) / 0.09) ** 2)
            amp = 0.092 * straw_clear
        elif ax_ == 0:    # narrow sides cave a little
            crease = 0.85 + 0.2 * np.cos(3.0 * np.pi * v)
            amp = 0.068
        else:             # top dips around the straw, bottom stays flat
            crease = np.where(sign[m] > 0, 1.0, 0.0)
            amp = 0.036
        disp_sq[m] = amp * fall * crease
        sag_amp = {0: 0.020, 1: 0.048, 2: 0.0}[ax_]
        disp_sag[m] = sag_amp * fall
    sq = Vbox - n * disp_sq[:, None]
    # the box gets slightly shorter when squeezed hard (paper buckles)
    sq[:, 2] -= 0.018 * np.clip(p[:, 2] / hz, 0, 1)
    sag = Vbox - n * disp_sag[:, None]
    tz = np.clip((p[:, 2] + hz) / (2 * hz), 0, 1)
    sag[:, 2] -= 0.026 * tz ** 1.5            # top slumps
    sag[:, 0] += 0.010 * tz ** 2              # and leans a touch
    return sq, sag


def hand_sdf_factory():
    """Mitten hand on the box's lower-left; the forearm runs back into the black base (the body)."""
    hx, hy, hz = BOX["w"] / 2, BOX["d"] / 2, BOX["h"] / 2
    Minv = np.array(box_matrix().inverted())

    def to_local(pw):
        return np.asarray(pw) @ Minv[:3, :3].T + Minv[:3, 3]

    elbow = to_local(np.array([0.36, -0.64, -0.24]))     # inside the base
    palm_c = np.array([-hx - 0.070, -0.050, 0.135])
    wrist = np.array([-hx - 0.190, 0.040, 0.115])
    thumb_a = np.array([-hx - 0.055, -0.095, 0.190])
    thumb_b = np.array([-hx - 0.010, -hy + 0.035, 0.272])
    fingers = []
    for z, rr in ((0.205, 0.050), (0.128, 0.052), (0.055, 0.047)):
        a = np.array([-hx - 0.030, hy - 0.060, z])
        b = np.array([-hx + 0.070, hy + 0.042, z])
        c = np.array([hx - 0.060, hy + 0.040, z - 0.008])
        d = np.array([hx + 0.034, hy - 0.070, z - 0.014])
        fingers.append(((a, b, c, d), rr))

    def sdf(p):
        d = mg.sd_ellipsoid(p, palm_c, (0.140, 0.165, 0.138))
        d = mg.smin(d, mg.sd_capsule(p, thumb_a, thumb_b, 0.062), 0.06)
        for (a, b, c, e), rr in fingers:
            f = mg.sd_capsule(p, a, b, rr)
            f = mg.smin(f, mg.sd_capsule(p, b, c, rr), 0.03)
            f = mg.smin(f, mg.sd_capsule(p, c, e, rr * 0.95), 0.03)
            d = mg.smin(d, f, 0.035)
        arm = mg.smin(mg.sd_capsule(p, palm_c, wrist, 0.118), mg.sd_capsule(p, wrist, elbow, 0.122), 0.06)
        return mg.smin(d, arm, 0.06)

    pts = np.array([palm_c, thumb_b, elbow, wrist] + [f[0][3] for f in fingers])
    bmin = pts.min(0) - 0.16; bmax = pts.max(0) + 0.16
    return sdf, bmin, bmax, dict(thumb=thumb_b, palm=palm_c, tips=[f[0][3] for f in fingers], elbow=elbow)


SLEEVE_CUFFS = []   # (cuff centre, outward axis) in box-local space, filled by build_sleeves()


def sleeve_trim_weight(Vlocal):
    """0..1 ringer-tee trim band around each sleeve opening (box-local verts)."""
    w = np.zeros(len(Vlocal))
    for c, t in SLEEVE_CUFFS:
        d = (Vlocal - c) @ t                      # signed distance along the sleeve axis
        r = np.linalg.norm((Vlocal - c) - np.outer(d, t), axis=1)
        band = np.clip((d + 0.060) / 0.014, 0, 1) * (r < 0.32)
        w = np.maximum(w, band * band * (3 - 2 * band))
    return w


def build_sleeves():
    """3D short t-shirt sleeves on the left and right shoulders with rolled cuff hems and inner sleeve cavities."""
    bm = bmesh.new()
    Minv = np.array(box_matrix().inverted())

    def to_local(pw):
        return np.asarray(pw, float) @ Minv[:3, :3].T + Minv[:3, 3]

    n_seg = 24
    SLEEVE_CUFFS.clear()

    def make_sleeve(side_sign):
        # Shoulder root embedded inside upper Base -> rounded deltoid cap -> bicep sleeve -> angled short-sleeve cuff opening above elbow
        ctrl = np.array([
            to_local([side_sign * 0.70, -0.05, -0.02]),
            to_local([side_sign * 0.94, -0.15, -0.08]),
            to_local([side_sign * 1.08, -0.34, -0.20]),
            to_local([side_sign * 1.12, -0.52, -0.32]),
            to_local([side_sign * 1.06, -0.66, -0.42]),
        ])
        n_curve = 18
        P = mg.catmull_rom(ctrl, n_curve)
        T, N, B = mg.transport_frames(P, [0, 0, 1])

        s = np.linspace(0.0, 1.0, n_curve)
        # Tailored cartoon short-sleeve: wraps arm (~0.11-0.12 radius) naturally without looking like a puffy donut
        cuff_bump = np.exp(-((s - 0.95) / 0.05) ** 2) * 0.010
        flare = 0.010 * np.clip((s - 0.50) / 0.50, 0.0, 1.0) ** 2
        rx_arr = 0.152 * (1.0 - 0.08 * s) + flare + cuff_bump
        rz_arr = 0.144 * (1.0 - 0.08 * s) + flare + cuff_bump

        rings = []
        for i in range(n_curve):
            pos = Vector(P[i])
            t_dir = Vector(T[i]).normalized()
            ref = Vector((0, 0, 1)) if abs(t_dir.z) < 0.9 else Vector((1, 0, 0))
            u = t_dir.cross(ref).normalized()
            v = u.cross(t_dir).normalized()
            rx, rz = float(rx_arr[i]), float(rz_arr[i])
            ring = []
            for j in range(n_seg):
                th = 2.0 * math.pi * j / n_seg
                p = pos + u * (rx * math.cos(th)) + v * (rz * math.sin(th))
                ring.append(bm.verts.new(p))
            rings.append((ring, pos, t_dir, u, v, rx, rz))

        # Rolled cuff lip turning inward into the sleeve cavity around the upper arm
        _, p_cuff, t_cuff, u_cuff, v_cuff, rx_c, rz_c = rings[-1]
        SLEEVE_CUFFS.append((np.array(p_cuff), np.array(t_cuff)))
        for fwd, scale_r in ((0.010, 0.95), (0.003, 0.82), (-0.060, 0.68)):
            pos = p_cuff + t_cuff * fwd
            rx, rz = rx_c * scale_r, rz_c * scale_r
            ring = []
            for j in range(n_seg):
                th = 2.0 * math.pi * j / n_seg
                p = pos + u_cuff * (rx * math.cos(th)) + v_cuff * (rz * math.sin(th))
                ring.append(bm.verts.new(p))
            rings.append((ring, pos, t_cuff, u_cuff, v_cuff, rx, rz))

        for i in range(len(rings) - 1):
            rA = rings[i][0]
            rB = rings[i + 1][0]
            for j in range(n_seg):
                bm.faces.new((rA[j], rA[(j + 1) % n_seg], rB[(j + 1) % n_seg], rB[j]))

        # Cap shoulder root inside Base and inner cavity end
        r0, p0, t0, _, _, _, _ = rings[0]
        c_start = bm.verts.new(p0 - t0 * 0.03)
        for j in range(n_seg):
            bm.faces.new((r0[(j + 1) % n_seg], r0[j], c_start))

        rL, pL, tL, _, _, _, _ = rings[-1]
        c_end = bm.verts.new(pL - tL * 0.02)
        for j in range(n_seg):
            bm.faces.new((rL[j], rL[(j + 1) % n_seg], c_end))

    make_sleeve(-1.0)
    make_sleeve(+1.0)

    me_temp = bpy.data.meshes.new("SleevesTempMesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)   # swept tubes were wound inside-out
    bm.to_mesh(me_temp)
    bm.free()

    ob_temp = bpy.data.objects.new("SleevesTemp", me_temp)
    bpy.context.scene.collection.objects.link(ob_temp)
    sub = ob_temp.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    dg = bpy.context.evaluated_depsgraph_get()
    me_eval = bpy.data.meshes.new_from_object(ob_temp.evaluated_get(dg))
    bpy.data.objects.remove(ob_temp)
    bpy.data.meshes.remove(me_temp)

    V = np.array([v.co[:] for v in me_eval.vertices])
    F = [tuple(p.vertices) for p in me_eval.polygons]
    bpy.data.meshes.remove(me_eval)
    log("3D short sleeves built:", len(V), "verts", len(F), "polys")
    return V, F


def build_hand():
    # Expressive Left and Right cartoon arms emerging from the 3D short sleeves with natural elbows, tapered forearms,
    # plump palms, upper thumbs, and 3 rounded cartoon fingers cradling the left and right sides of the centered Yoo-hoo box.
    bm = bmesh.new()
    Minv = np.array(box_matrix().inverted())

    def to_local(pw):
        return np.asarray(pw, float) @ Minv[:3, :3].T + Minv[:3, 3]

    hx, hy = BOX["w"] / 2, BOX["d"] / 2

    def add_swept_tube(ctrl_pts, rx_profile, rz_profile, n_curve=20, n_seg=18, dome_start=0.03, dome_end=0.055):
        P = mg.catmull_rom(np.asarray(ctrl_pts, float), n_curve)
        T, N, B = mg.transport_frames(P, [0, 0, 1])
        rings = []
        for i in range(n_curve):
            pos = Vector(P[i])
            t_dir = Vector(T[i]).normalized()
            ref = Vector((0, 0, 1)) if abs(t_dir.z) < 0.9 else Vector((1, 0, 0))
            u = t_dir.cross(ref).normalized()
            v = u.cross(t_dir).normalized()
            rx, rz = float(rx_profile[i]), float(rz_profile[i])
            ring = []
            for j in range(n_seg):
                th = 2.0 * math.pi * j / n_seg
                p = pos + u * (rx * math.cos(th)) + v * (rz * math.sin(th))
                ring.append(bm.verts.new(p))
            rings.append((ring, pos, t_dir, u, v, rx, rz))

        _, p_last, t_last, u_last, v_last, rx0, rz0 = rings[-1]
        for a in np.linspace(0.0, math.pi / 2.0, 6)[1:-1]:
            ca, sa = math.cos(a), math.sin(a)
            pos = p_last + t_last * (dome_end * sa)
            rx, rz = rx0 * ca, rz0 * ca
            ring = []
            for j in range(n_seg):
                th = 2.0 * math.pi * j / n_seg
                p = pos + u_last * (rx * math.cos(th)) + v_last * (rz * math.sin(th))
                ring.append(bm.verts.new(p))
            rings.append((ring, pos, t_last, u_last, v_last, rx, rz))

        for i in range(len(rings) - 1):
            rA = rings[i][0]
            rB = rings[i + 1][0]
            for j in range(n_seg):
                bm.faces.new((rA[j], rA[(j + 1) % n_seg], rB[(j + 1) % n_seg], rB[j]))

        r0, p0, t0, _, _, _, _ = rings[0]
        c_start = bm.verts.new(p0 - t0 * dome_start)
        for j in range(n_seg):
            bm.faces.new((r0[(j + 1) % n_seg], r0[j], c_start))

        rL = rings[-1][0]
        c_end = bm.verts.new(p_last + t_last * dome_end)
        for j in range(n_seg):
            bm.faces.new((rL[j], rL[(j + 1) % n_seg], c_end))

        return np.array(p_last), np.array(p_last + t_last * dome_end)

    def build_smooth_limb(side_sign):
        # Forearm emerging from the short sleeve cuff -> elbow -> wrist -> palm holding Yoo-hoo box
        ctrl = np.array([
            to_local([side_sign * 1.08, -0.52, -0.32]),
            to_local([side_sign * 1.06, -0.66, -0.42]),
            to_local([side_sign * 0.96, -0.78, -0.44]),
            to_local([side_sign * 0.72, -0.86, -0.40]),
            np.array([side_sign * (hx + 0.160), 0.035, 0.215]),
            np.array([side_sign * (hx + 0.088), 0.005, 0.222]),
            np.array([side_sign * (hx + 0.056), -0.032, 0.225]),
        ])
        n_curve = 24
        s = np.linspace(0.0, 1.0, n_curve)
        # Plump cartoon arm: emerging smoothly from cuff (0.116) -> forearm swell -> wrist -> palm
        r_arm = (0.116 - 0.024 * np.clip(s / 0.72, 0.0, 1.0)
                 + 0.008 * np.exp(-((s - 0.38) / 0.12) ** 2)      # forearm swell
                 - 0.006 * np.exp(-((s - 0.68) / 0.05) ** 2))     # wrist before palm
        w_paw = np.clip((s - 0.68) / 0.32, 0.0, 1.0)
        w_paw = w_paw * w_paw * (3.0 - 2.0 * w_paw)
        rx_arr = r_arm * (1.0 - w_paw) + 0.082 * w_paw
        rz_arr = r_arm * (1.0 - w_paw) + 0.110 * w_paw

        palm_p, tip_p = add_swept_tube(ctrl, rx_arr, rz_arr, n_curve=n_curve, n_seg=20, dome_start=0.035, dome_end=0.068)

        # 3 plump cartoon fingers wrapping around the outer side bevel of the box (never covering the yoo-hoo text)
        for z_f, r_f, x_tip in ((0.276, 0.031, hx - 0.004), (0.222, 0.033, hx - 0.010), (0.168, 0.030, hx - 0.002)):
            f_ctrl = [
                [side_sign * (hx + 0.072), -0.010, z_f],
                [side_sign * (hx + 0.048), -0.085, z_f],
                [side_sign * (hx + 0.018), -hy - 0.012, z_f],
                [side_sign * x_tip, -hy - 0.018, z_f],
            ]
            f_r = np.linspace(r_f * 1.06, r_f * 0.92, 10)
            add_swept_tube(f_ctrl, f_r, f_r, n_curve=10, n_seg=12, dome_start=0.015, dome_end=0.028)

        # Cute upper cartoon thumb resting on the upper side corner of the box
        th_ctrl = [
            [side_sign * (hx + 0.080), 0.015, 0.265],
            [side_sign * (hx + 0.064), -0.020, 0.305],
            [side_sign * (hx + 0.032), -0.058, 0.334],
        ]
        th_r = np.linspace(0.035, 0.030, 10)
        add_swept_tube(th_ctrl, th_r, th_r, n_curve=10, n_seg=12, dome_start=0.015, dome_end=0.028)

        return dict(
            palm=palm_p,
            tip=tip_p,
            elbow=ctrl[2],
        )

    left_info = build_smooth_limb(-1.0)
    right_info = build_smooth_limb(+1.0)

    me_temp = bpy.data.meshes.new("HandMeshTemp")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)   # swept tubes were wound inside-out
    bm.to_mesh(me_temp)
    bm.free()

    ob_temp = bpy.data.objects.new("HandTemp", me_temp)
    bpy.context.scene.collection.objects.link(ob_temp)
    sub = ob_temp.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    dg = bpy.context.evaluated_depsgraph_get()
    me_eval = bpy.data.meshes.new_from_object(ob_temp.evaluated_get(dg))
    bpy.data.objects.remove(ob_temp)
    bpy.data.meshes.remove(me_temp)

    V = np.array([v.co[:] for v in me_eval.vertices])
    F = [tuple(p.vertices) for p in me_eval.polygons]
    bpy.data.meshes.remove(me_eval)

    info = dict(
        thumb=left_info["palm"], palm=left_info["palm"],
        palm_r=right_info["palm"], cup_r=right_info["palm"],
        tips=[left_info["tip"], right_info["tip"]], elbow=left_info["elbow"]
    )
    log("distinct left & right cartoon arms + 3-finger hands built:", len(V), "verts", len(F), "polys")
    sdf, _, _, _ = hand_sdf_factory()
    return V, F, sdf, info

def mouth_point(sdf, x, z):
    th = mg.azimuth_for_x(sdf, [x], [z])[0]
    return mg.surface_point_azimuth(sdf, [th], [z])[0]


def lip_paths():
    # Symmetrical frog mouth shelf across X=0 with mouth opening around straw
    xs = np.linspace(-0.76, 0.76, 21)
    z_mid = 0.36 + 0.04 * (xs / 0.76)**2
    # Pucker elevation aligned directly with the straw entry (MOUTH_X)
    puck = np.exp(-((xs - MOUTH_X)**2) / 0.035)
    up = np.stack([xs, z_mid + 0.038 + 0.018 * puck], 1)
    lo = np.stack([xs, z_mid - 0.038 - 0.018 * puck], 1)
    return up, lo


def place_on_head(xz, n, offset):
    """Turn a front-view polyline into a surface curve (+offset along the outward normal)."""
    c = mg.catmull_rom(xz, n)
    th = mg.azimuth_for_x(mg.head_sdf, c[:, 0], c[:, 1])
    th = np.convolve(np.pad(th, 3, mode="edge"), np.ones(7) / 7, "valid")
    P = mg.surface_point_azimuth(mg.head_sdf, th, c[:, 1])
    N = mg.unit(mg.grad(mg.head_sdf, P))
    return P + N * offset[:, None] if np.ndim(offset) else P + N * offset, N


def lip_chains():
    """Upper/lower lip centre chains on the face + radii (thick at the straw, tapering to the corners)."""
    up, lo = lip_paths()
    out = []
    for ctrl, r0, sink in ((up, 0.070, 0.30), (lo, 0.064, 0.22)):
        n = 34
        xz = mg.catmull_rom(ctrl, n)
        t = np.linspace(0, 1, n)
        th = mg.azimuth_for_x(mg.head_sdf, xz[:, 0], xz[:, 1])
        th = np.convolve(np.pad(th, 3, mode="edge"), np.ones(7) / 7, "valid")
        P = mg.surface_point_azimuth(mg.head_sdf, th, xz[:, 1])
        N = mg.unit(mg.grad(mg.head_sdf, P))
        prof = 0.72 + 0.28 * np.sin(np.pi * np.clip(t * 1.15, 0, 1)) ** 0.7
        R = r0 * prof * mg.capsule_profile(t, 1.0, 0.035, 0.03) ** 0.35
        P = P + N * (R * sink)[:, None]
        out.append((P, R))
    return out


def lips_sdf(p):
    (Cu, Ru), (Cl, Rl) = LIPS_CHAINS
    return mg.smin(mg.sd_chain(p, Cu, Ru), mg.sd_chain(p, Cl, Rl), 0.018)


LIPS_CHAINS = None


def build_lips():
    global LIPS_CHAINS
    LIPS_CHAINS = lip_chains()
    allp = np.concatenate([LIPS_CHAINS[0][0], LIPS_CHAINS[1][0]])
    V, Q = mg.surface_nets(lips_sdf, allp.min(0) - 0.09, allp.max(0) + 0.09, 0.0078, relax_iters=6)
    log("lips", len(V), "verts")
    return V, Q


def lips_pucker(V):
    """Gather toward the straw, push forward and swell: a pucker that works on any topology."""
    M = mouth_point(mg.head_sdf, MOUTH_X, MOUTH_Z)
    Nm = mg.unit(mg.grad(mg.head_sdf, M[None]))[0]
    d2 = np.sum((V - M) ** 2, 1)
    w1 = np.exp(-d2 / (2 * 0.30 ** 2))
    w2 = np.exp(-d2 / (2 * 0.16 ** 2))
    n = mg.unit(mg.grad(lips_sdf, V))
    return V + (M - V) * (0.24 * w1)[:, None] + Nm * (0.040 * w1)[:, None] + n * (0.016 * w2)[:, None]


def straw_path(bend_r=0.072):
    """Deep box interior stem -> top socket -> jaunty outward stem -> visible 3D elbow bend -> collinear entry into mouth."""
    M = mouth_point(mg.head_sdf, MOUTH_X, MOUTH_Z)
    Bm = box_matrix()
    hole_top = xf(Bm, np.array([[STRAW_HOLE[0], STRAW_HOLE[1], BOX["h"]]]))[0]
    # Extend 16.5 cm deep into the box center (y_local=0.0) so even under full Squeeze + Sag the straw never pulls out of the box
    hole_mid = xf(Bm, np.array([[STRAW_HOLE[0], -0.015, BOX["h"] - 0.055]]))[0]
    hole_bot = xf(Bm, np.array([[STRAW_HOLE[0], 0.000, BOX["h"] - 0.165]]))[0]
    # Angle the upper stem slightly right (+X) to a clearly visible flex-straw elbow at X ~ 0.35, Z ~ 0.382
    corner = np.array([hole_top[0] + 0.175, hole_top[1] + 0.032, M[2] + 0.018])
    up = mg.unit(corner - hole_top)
    hdir = mg.unit(corner - M)
    # Collinear continuation into the oral cavity between the lips so the straw tip is 100% enclosed inside the mouth
    inner = M - hdir * 0.085
    b0 = corner - hdir * bend_r
    b2 = corner - up * bend_r
    seg = lambda a, b, n: a + (b - a) * np.linspace(0, 1, n)[:, None]
    tq = np.linspace(0, 1, 28)[:, None]
    bend = (1 - tq) ** 2 * b0 + 2 * (1 - tq) * tq * corner + tq ** 2 * b2
    # Smooth quadratic curve inside the box from hole_bot -> hole_mid -> hole_top
    ti = np.linspace(0, 1, 22)[:, None]
    in_box = (1 - ti) ** 2 * hole_bot + 2 * (1 - ti) * ti * hole_mid + ti ** 2 * hole_top
    path = np.vstack([in_box[:-1], seg(hole_top, b2, 42)[:-1], bend[::-1][:-1],
                      seg(b0, M, 28)[:-1], seg(M, inner, 12)])
    s_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    t = np.linspace(0, s_[-1], 96 if LITE else 160)
    P = np.stack([np.interp(t, s_, path[:, i]) for i in range(3)], 1)
    sP = t / t[-1]
    i_top = np.argmin(np.linalg.norm(P - hole_top, axis=1))
    i_mouth = np.argmin(np.linalg.norm(P - M, axis=1))
    return P, sP, dict(mouth=M, hole_top=hole_top, hole_bot=hole_bot, corner=corner,
                       t_box=float(sP[i_top]), t_mouth=float(sP[i_mouth]))


def build_straw():
    P, s, info = straw_path()          # P runs top-socket -> mouth
    # Use [1, 0, 0] up_hint (perpendicular to the Y-Z plane of the straw) so frames never twist
    T, N, B = mg.transport_frames(P, [1, 0, 0])
    n = len(P)
    # Single-wall outer cylinder eliminates inner-vs-outer transparency sorting glitches
    V, F = mg.sweep(P, np.full(n, R_STRAW_OUT), np.full(n, R_STRAW_OUT), 24, N, B, caps=False)
    # Liquid column comfortably inside the straw wall (R_LIQ = 0.026 vs R_STRAW_OUT = 0.038)
    Vl, Fl = mg.sweep(P, np.full(n, R_LIQ), np.full(n, R_LIQ), 18, N, B, caps=True)
    sl = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); sl /= sl[-1]
    uv_t = np.concatenate([np.repeat(sl, 18), [0.0, 1.0]])
    ctr = np.concatenate([np.repeat(P, 18, axis=0), P[[0, -1]]])
    swell = ctr + (Vl - ctr) * 1.02
    return V, F, Vl, Fl, uv_t, swell, info, P


# ----------------------------------------------------------------------------- visor

def poly_curve(name, loops, extrude, bevel, bevel_res=4):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = bevel_res
    for loop in loops:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for i, (x, y) in enumerate(loop):
            sp.points[i].co = (x, y, 0.0, 1.0)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name + "_curve", cu)
    link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    V = np.array([v.co[:] for v in me.vertices])
    F = [tuple(p.vertices) for p in me.polygons]
    bpy.data.meshes.remove(me)
    return V, F


VISOR = dict(R=1.30, cy=None, rake=math.radians(7.0), vert_R=3.0)


def visor_wrap(X, Z, depth, yc):
    """Front-view (X, Z) + local depth (toward camera = +) -> frog space, wrapped on a cylinder."""
    R = VISOR["R"]
    th = np.arcsin(np.clip(X / R, -0.96, 0.96))
    rad = R + depth
    x = rad * np.sin(th)
    y = yc - rad * np.cos(th) + R
    zc = 0.90
    y = y + (Z - zc) ** 2 / (2 * VISOR["vert_R"])
    # rake: tilt the top toward the head
    ry = (Z - zc) * math.sin(VISOR["rake"])
    return np.stack([x, y + ry, Z], 1)


def build_visor():
    lift = np.array([0.0, 0.028])
    st = 3 if LITE else 2
    # Level and center the visor across the symmetrical cranial eye lobes
    center = np.array([0.1802, 0.9005])
    theta = np.radians(-7.69)
    R_mat = np.array([[np.cos(theta), -np.sin(theta)], [np.sin(theta), np.cos(theta)]])
    def align_c(c):
        return (c - center) @ R_mat.T + np.array([0.0, 0.9005])
        
    outer = align_c(np.array(CONT["visor_outer"])[::st]) + lift
    L = align_c(np.array(CONT["lens_left"])[::st]) + lift
    Rl = align_c(np.array(CONT["lens_right"])[::st]) + lift
    thick = 0.024
    Vc, Fc = poly_curve("visor", [outer, L, Rl], extrude=thick, bevel=0.010, bevel_res=4)
    # curve local: x=X, y=Z, z=depth (+ toward viewer)
    lenses = []
    def ccw(C):
        a = 0.5 * np.sum(C[:, 0] * np.roll(C[:, 1], -1) - np.roll(C[:, 0], -1) * C[:, 1])
        return C if a > 0 else C[::-1].copy()
    L = ccw(L); Rl = ccw(Rl)
    from mathutils.geometry import delaunay_2d_cdt
    for C in (L, Rl):
        # grow the outline a hair so the lens edge tucks inside the frame wall
        tng = np.roll(C, -1, 0) - np.roll(C, 1, 0)
        nrm = np.stack([tng[:, 1], -tng[:, 0]], 1)
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
        Cg = C + nrm * 0.005
        h = 0.026 if LITE else 0.016
        lo_, hi_ = Cg.min(0), Cg.max(0)
        rows = []
        for j, y in enumerate(np.arange(lo_[1] + h / 2, hi_[1], h * 0.866)):
            xs = np.arange(lo_[0] + (h / 2 if j % 2 else 0), hi_[0], h)
            rows.append(np.stack([xs, np.full_like(xs, y)], 1))
        G = np.concatenate(rows)
        G = G[mg.point_in_polygon(G, Cg) & (mg.dist_to_polygon(G, Cg) > 0.6 * h)]
        pts = np.vstack([Cg, G])
        out = delaunay_2d_cdt([Vector((float(x), float(y))) for x, y in pts], [], [list(range(len(Cg)))], 1, 1e-7)
        V2 = np.array([v[:] for v in out[0]])
        F = [tuple(f) for f in out[2]]
        used = sorted({i for f in F for i in f})
        remap = {o: i for i, o in enumerate(used)}
        V2 = V2[used]
        F = [tuple(remap[i] for i in f) for f in F]
        def area2(f):
            a, b_, c = V2[f[0]], V2[f[1]], V2[f[2]]
            return (b_[0] - a[0]) * (c[1] - a[1]) - (b_[1] - a[1]) * (c[0] - a[0])
        F = [f if area2(f) > 0 else f[::-1] for f in F]      # CCW -> normals face the viewer
        hn = mg.poisson_bubble(Cg, V2)
        P = np.column_stack([V2, 0.024 * hn ** 0.9])
        log("lens", len(P), "verts", len(F), "tris", "xy range", np.round(V2.min(0), 3), np.round(V2.max(0), 3),
            "bubble", round(float(np.nanmax(hn)), 3), "nan", int(np.isnan(P).sum()), "interior", len(G))
        lenses.append((P, F))
    # find depth placement: visor back face just touching the head
    def place(yc):
        return visor_wrap(Vc[:, 0], Vc[:, 1], Vc[:, 2], yc)
    lo_, hi_ = -2.0, 0.5
    for _ in range(40):
        m = 0.5 * (lo_ + hi_)
        d = mg.head_sdf(place(m)).min()
        if d < 0.015:
            hi_ = m
        else:
            lo_ = m
    yc = lo_
    VISOR["cy"] = yc
    Vf = place(yc)
    lens_out = []
    for P, F in lenses:
        lens_out.append((visor_wrap(P[:, 0], P[:, 1], P[:, 2], yc), F))
    log("visor placed at yc", round(yc, 3), "min clearance", round(float(mg.head_sdf(Vf).min()), 4))
    # exact surface normals of the wrapped caps (kills sliver-triangle shading streaks)
    zmax = np.abs(Vc[:, 2]).max()
    cap = np.abs(np.abs(Vc[:, 2]) - zmax) < 1e-5
    e = 1e-4
    dX = visor_wrap(Vc[:, 0] + e, Vc[:, 1], Vc[:, 2], yc) - visor_wrap(Vc[:, 0] - e, Vc[:, 1], Vc[:, 2], yc)
    dZ = visor_wrap(Vc[:, 0], Vc[:, 1] + e, Vc[:, 2], yc) - visor_wrap(Vc[:, 0], Vc[:, 1] - e, Vc[:, 2], yc)
    n = mg.unit(np.cross(dX, dZ))          # points toward the viewer (-Y) for the front cap
    n = np.where((Vc[:, 2] > 0)[:, None], n, -n)
    VISOR["cap_normals"] = (cap, n)
    return Vf, Fc, lens_out


# ----------------------------------------------------------------------------- 3D cartoon chat bubble

BUBBLE_CENTER = np.array([-4.10, -0.46, 0.38])
BUBBLE_ROT = (0.0, math.radians(-1.5), math.radians(-5.0))


def bubble_xf(P_uvw):
    """Map bubble-local (u=right, v=up, w=outward toward viewer) to frog space (det=+1)."""
    P_frog = np.column_stack([P_uvw[:, 0], -P_uvw[:, 2], P_uvw[:, 1]])
    R = np.array(Euler(BUBBLE_ROT, "XYZ").to_matrix())
    return P_frog @ R.T + BUBBLE_CENTER


def bubble_contour(hu, hv, rc, L_tail, y_top=-0.10, y_bot=-0.38, y_tip=-0.24, r_tip=0.024, has_tail=True):
    pts = []
    # 1. Right edge above tail (from y_top up to hv - rc)
    y_start = y_top if has_tail else -hv + rc
    for y in np.linspace(y_start, hv - rc, 8):
        pts.append((hu, y))
    # 2. Top-right corner (0 to pi/2)
    for a in np.linspace(0.0, math.pi / 2, 12)[1:]:
        pts.append((hu - rc + rc * math.cos(a), hv - rc + rc * math.sin(a)))
    # 3. Top edge (right to left)
    for x in np.linspace(hu - rc, -hu + rc, 20)[1:-1]:
        pts.append((x, hv))
    # 4. Top-left corner (pi/2 to pi)
    for a in np.linspace(math.pi / 2, math.pi, 12):
        pts.append((-hu + rc + rc * math.cos(a), hv - rc + rc * math.sin(a)))
    # 5. Left edge (top to bot)
    for y in np.linspace(hv - rc, -hv + rc, 14)[1:-1]:
        pts.append((-hu, y))
    # 6. Bottom-left corner (pi to 1.5*pi)
    for a in np.linspace(math.pi, 1.5 * math.pi, 12):
        pts.append((-hu + rc + rc * math.cos(a), -hv + rc + rc * math.sin(a)))
    # 7. Bottom edge (left to right)
    for x in np.linspace(-hu + rc, hu - rc, 20)[1:-1]:
        pts.append((x, -hv))
    # 8. Bottom-right corner (1.5*pi to 2*pi)
    for a in np.linspace(1.5 * math.pi, 2.0 * math.pi, 12):
        pts.append((hu - rc + rc * math.cos(a), -hv + rc + rc * math.sin(a)))
    
    if has_tail:
        # 9. Right edge below tail (from -hv + rc up to y_bot)
        for y in np.linspace(-hv + rc, y_bot, 8)[1:]:
            pts.append((hu, y))
        # 10. Tail lower edge (from (hu, y_bot) sweeping to (hu + L_tail, y_tip))
        for t in np.linspace(0.0, 1.0, 14)[1:-1]:
            xt = hu + L_tail * t
            yt = y_bot + (y_tip - y_bot) * (t ** 1.15)
            pts.append((xt, yt))
        # 11. Rounded tail tip
        for a in np.linspace(-0.48 * math.pi, 0.48 * math.pi, 9):
            pts.append((hu + L_tail + r_tip * math.cos(a), y_tip + r_tip * math.sin(a)))
        # 12. Tail upper edge (from tip back to (hu, y_top))
        for t in np.linspace(1.0, 0.0, 14)[1:-1]:
            xt = hu + L_tail * t
            yt = y_top + (y_tip - y_top) * (t ** 1.15)
            pts.append((xt, yt))
            
    return pts


def build_chat_bubble():
    """Build the 3D cartoon speech bubble model: ChatBubbleFrame (sleek 3D comic border) & ChatBubbleFace (quad-grid pillowed card + white tail wedge)."""
    hu, hv, rc = 2.65, 0.82, 0.22
    L_tail = 0.70

    pts_frame = bubble_contour(hu, hv, rc, L_tail, y_top=-0.10, y_bot=-0.38, y_tip=-0.24, r_tip=0.024)
    Vf_uvw, Ff = poly_curve("ChatBubbleFrame", [np.array(pts_frame)], extrude=0.024, bevel=0.012, bevel_res=4)
    Vf_w = bubble_xf(Vf_uvw)

    # 3D pillowed rounded-rectangle front face with exact quad topology and UVMap (no diagonal seams or UV fan distortion)
    hu_in, hv_in, rc_in = 2.58, 0.75, 0.16
    nu, nv = (36, 18) if LITE else (48, 24)
    us = np.linspace(-hu_in, hu_in, nu)
    vs = np.linspace(-hv_in, hv_in, nv)
    U_g, V_g = np.meshgrid(us, vs, indexing="ij")
    u_flat = U_g.ravel()
    v_flat = V_g.ravel()
    in_u = np.clip(u_flat, -(hu_in - rc_in), hu_in - rc_in)
    in_v = np.clip(v_flat, -(hv_in - rc_in), hv_in - rc_in)
    du = u_flat - in_u
    dv = v_flat - in_v
    m_cheb = np.maximum(np.abs(du) / rc_in, np.abs(dv) / rc_in)
    r_euc = np.hypot(du, dv)
    scale_c = np.where(r_euc > 1e-8, (m_cheb * rc_in) / np.maximum(r_euc, 1e-8), 1.0)
    ur = in_u + du * scale_c
    vr = in_v + dv * scale_c
    dome = np.clip(1.0 - (ur / hu_in) ** 2, 0.0, 1.0) * np.clip(1.0 - (vr / hv_in) ** 2, 0.0, 1.0)
    wr = 0.046 + 0.008 * dome
    V_card = np.column_stack([ur, vr, wr])
    UV_card = np.column_stack([(ur + hu_in) / (2.0 * hu_in), (vr + hv_in) / (2.0 * hv_in)])

    idx = np.arange(nu * nv).reshape(nu, nv)
    F_card = []
    UV_loops = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            q = (int(idx[i, j]), int(idx[i + 1, j]), int(idx[i + 1, j + 1]), int(idx[i, j + 1]))
            F_card.append(q)
            UV_loops.append(UV_card[list(q)])

    # Inner white 3D tail wedge seamlessly flowing into the card face
    tail_in = np.array([
        (hu - 0.12, -0.34),
        (hu + 0.30 * L_tail, -0.31),
        (hu + 0.70 * L_tail, -0.27),
        (hu + L_tail - 0.03, -0.24),
        (hu + 0.70 * L_tail, -0.21),
        (hu + 0.30 * L_tail, -0.17),
        (hu - 0.12, -0.14),
    ])
    Vt_uvw, Ft = poly_curve("ChatBubbleTailIn", [tail_in], extrude=0.014, bevel=0.005, bevel_res=3)
    Vt_uvw[:, 2] += 0.044
    offset = len(V_card)
    V_all_uvw = np.vstack([V_card, Vt_uvw])
    F_all = list(F_card) + [tuple(int(k + offset) for k in f) for f in Ft]
    UV_flat = [uv for q_uv in UV_loops for uv in q_uv]
    for f in Ft:
        for _ in f:
            UV_flat.append(np.array([0.985, 0.50]))
    UV_flat = np.array(UV_flat, dtype=np.float32)

    Vface_w = bubble_xf(V_all_uvw)
    pivot_w = bubble_xf(np.array([[hu + L_tail, -0.24, 0.0]]))[0]
    log("3D chat bubble built: frame", len(Vf_w), "verts, face", len(Vface_w), "verts")
    return Vf_w, Ff, Vface_w, F_all, UV_flat, pivot_w


# ----------------------------------------------------------------------------- shape-key fields

def cheek_centres():
    L = mouth_point(mg.head_sdf, -0.82, 0.38)
    R = mouth_point(mg.head_sdf, 0.82, 0.38)
    return L, R


def blush_centres():
    """Upper-cheek blush ovals positioned visibly between the upper lip corners and the lower visor rim."""
    L = mouth_point(mg.head_sdf, -0.66, 0.505)
    R = mouth_point(mg.head_sdf, 0.66, 0.505)
    return L, R


def field_cheek(P):
    L, R = cheek_centres()
    N = mg.unit(mg.grad(mg.head_sdf, P))
    w = 0.132 * np.exp(-np.sum((P - L) ** 2, 1) / (2 * 0.24 ** 2)) \
        + 0.132 * np.exp(-np.sum((P - R) ** 2, 1) / (2 * 0.24 ** 2))
    # Strictly zero cheek expansion above Z=0.58 (below visor rim at Z>=0.62) so face never phases through glasses
    w *= np.clip((0.58 - P[:, 2]) / 0.14, 0, 1) * np.clip((P[:, 2] - 0.02) / 0.2, 0, 1)
    return P + N * w[:, None]


def field_pucker(P):
    M = mouth_point(mg.head_sdf, MOUTH_X, MOUTH_Z)
    Nm = mg.unit(mg.grad(mg.head_sdf, M[None]))[0]
    w = np.exp(-np.sum((P - M) ** 2, 1) / (2 * 0.16 ** 2))
    pull = (M - P) * 0.10 * w[:, None]  # gather in toward the mouth
    return P + Nm * (0.035 * w)[:, None] + pull


def field_swallow(P, z0):
    c = mouth_point(mg.head_sdf, 0.20, z0)
    N = mg.unit(mg.grad(mg.head_sdf, P))
    w = 0.06 * np.exp(-np.sum((P - c) ** 2 * np.array([1.0, 1.0, 1.8]), 1) / (2 * 0.12 ** 2))
    return P + N * w[:, None]


# ----------------------------------------------------------------------------- materials

def principled(name, color=None, rough=0.5, spec=0.4, coat=0.0, coat_rough=0.05, alpha=1.0,
               use_attr=None, image=None, emission=None, emission_strength=0.0, sss=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    if color is not None:
        b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.25, 0.5, 0.15)
        b.inputs["Subsurface Scale"].default_value = 0.05
    if sheen:
        b.inputs["Sheen Weight"].default_value = sheen
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
        try:
            m.blend_method = "BLEND"
        except Exception:
            pass
    if emission is not None:
        b.inputs["Emission Color"].default_value = (*emission, 1.0)
        b.inputs["Emission Strength"].default_value = emission_strength
    src = None
    if use_attr:
        ca = nt.nodes.new("ShaderNodeVertexColor")
        ca.layer_name = use_attr
        src = ca.outputs["Color"]
    if image:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = image
        tex.interpolation = "Cubic"
        if src is not None:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
            sock = lambda coll, name: [x for x in coll if x.name == name and x.type == "RGBA"][0]
            [x for x in mix.inputs if x.name == "Factor"][0].default_value = 1.0
            nt.links.new(tex.outputs["Color"], sock(mix.inputs, "A"))
            nt.links.new(src, sock(mix.inputs, "B"))
            src = sock(mix.outputs, "Result")
        else:
            src = tex.outputs["Color"]
    if src is not None:
        nt.links.new(src, b.inputs["Base Color"])
    return m


# ----------------------------------------------------------------------------- scene assembly

def build():
    sc = reset()
    log("building")
    root = empty("Mascot", (0, 0, 0), size=0.3)
    head_track = empty("HeadTrack", PIVOT, root)
    head_squash = empty("HeadSquash", PIVOT, head_track)

    # base (static)
    Vb, Fb = build_base()
    base = mesh_obj("Base", Vb, Fb, (0, 0, 0), root)

    # head
    Vh, Qh = build_head()
    head = mesh_obj("Head", Vh, Qh, PIVOT, head_squash)

    # lips
    Vl, Fl = build_lips()
    lips = mesh_obj("Lips", Vl, Fl, PIVOT, head_squash)
    decimate(lips, 0.16 if LITE else 0.32)

    # visor
    Vf, Ff, lens = build_visor()
    bridge = np.array([0.00, VISOR["cy"] - 0.0, 0.78])
    bridge[1] = Vf[np.argmin(Vf[:, 0]**2 + (Vf[:, 2] - 0.78)**2), 1]
    visor = empty("Visor", bridge, head_squash, size=0.08)
    frame = mesh_obj("VisorFrame", Vf, Ff, bridge, visor)
    cap, capn = VISOR["cap_normals"]
    vn = np.empty(len(frame.data.vertices) * 3)
    frame.data.vertices.foreach_get("normal", vn)
    vn = vn.reshape(-1, 3)
    if len(vn) == len(cap):
        vn[cap] = capn[cap]
        frame.data.normals_split_custom_set_from_vertices([tuple(v) for v in mg.unit(vn)])
    else:
        log("WARN visor vertex count changed; custom normals skipped")
    VL = np.concatenate([lens[0][0], lens[1][0]])
    FL = list(lens[0][1]) + [tuple(i + len(lens[0][0]) for i in f) for f in lens[1][1]]
    lenses = mesh_obj("VisorLenses", VL, FL, bridge, visor)

    # drink rig: box + sleeves + hand + straw + liquid share the box transform
    Bm = box_matrix()
    rig = empty("DrinkRig", (0, 0, 0), head_squash, size=0.1)
    rig.matrix_world = Bm
    Vbox, Fbox, loop_uv, face_id, half = build_box()
    box = mesh_obj("Box", xf(Bm, Vbox), Fbox, BOX_POS, rig, world_rot=Euler(BOX_ROT, "XYZ").to_matrix())
    uvl = box.data.uv_layers.new(name="UVMap")
    uvl.data.foreach_set("uv", loop_uv.reshape(-1, 2).ravel())
    Vslv, Fslv = build_sleeves()
    sleeves = mesh_obj("Sleeves", xf(Bm, Vslv), Fslv, BOX_POS, rig, world_rot=Euler(BOX_ROT, "XYZ").to_matrix())
    Vhand, Qhand, hand_sdf, hinfo = build_hand()
    hand = mesh_obj("Hand", xf(Bm, Vhand), Qhand, BOX_POS, rig, world_rot=Euler(BOX_ROT, "XYZ").to_matrix())
    # Hand has clean topology already
    Vs, Fs, Vliq, Fliq, uv_t, swell, sinfo, spath = build_straw()
    straw = mesh_obj("Straw", Vs, Fs, BOX_POS, rig, world_rot=Euler(BOX_ROT, "XYZ").to_matrix())
    liquid = mesh_obj("Liquid", Vliq, Fliq, BOX_POS, rig, world_rot=Euler(BOX_ROT, "XYZ").to_matrix())
    # liquid UV: u = fill parameter along the straw (0 box bottom -> 1 mouth)
    me = liquid.data
    uvq = me.uv_layers.new(name="UVMap")
    loops_v = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", loops_v)
    uvq.data.foreach_set("uv", np.column_stack([uv_t[loops_v], np.zeros(len(loops_v))]).ravel())
    liquid["t_box"] = float(sinfo["t_box"]); liquid["t_mouth"] = float(sinfo["t_mouth"])

    # 3D cartoon chat bubble rig (sibling of Mascot so it stays readable while the frog turns)
    Vbf, Fbf, Vbface, Fbface, uv_bface, bubble_piv = build_chat_bubble()
    bubble_rig = empty("BubbleRig", bubble_piv, None, size=0.12)
    bubble_frame = mesh_obj("ChatBubbleFrame", Vbf, Fbf, bubble_piv, bubble_rig)
    bubble_face = mesh_obj("ChatBubbleFace", Vbface, Fbface, bubble_piv, bubble_rig)
    uv_bf = bubble_face.data.uv_layers.new(name="UVMap")
    uv_bf.data.foreach_set("uv", uv_bface.ravel())

    # ---------------- shape keys (computed in frog space)
    bpy.context.view_layer.update()
    Ph = world_verts(head)
    add_shape_key(head, "CheekPuff", field_cheek(Ph))
    add_shape_key(head, "Pucker", field_pucker(Ph))
    add_shape_key(head, "SwallowHigh", field_swallow(Ph, 0.17))
    add_shape_key(head, "SwallowLow", field_swallow(Ph, 0.04))
    Plip = world_verts(lips)
    add_shape_key(lips, "CheekPuff", field_cheek(Plip))
    add_shape_key(lips, "Pucker", lips_pucker(world_verts(lips)))
    sq, sag = build_box_keys(Vbox, half)
    add_shape_key(box, "Squeeze", xf(Bm, sq), smin=-1.0, smax=1.0)
    add_shape_key(box, "Sag", xf(Bm, sag))
    # Cartoon hands grip: left hand compresses +X, right hand compresses -X onto the box (never backward into Base)
    nh = len(hand.data.vertices)
    _co = np.empty(nh * 3); hand.data.vertices.foreach_get("co", _co)
    Ph_loc = _co.reshape(-1, 3)
    pull = np.zeros_like(Ph_loc)
    w_palm_l = np.exp(-np.sum((Ph_loc - hinfo["palm"]) ** 2, 1) / (2 * 0.11 ** 2))
    pull[:, 0] += 0.028 * w_palm_l
    pull[:, 1] -= 0.008 * w_palm_l
    if "palm_r" in hinfo:
        w_palm_r = np.exp(-np.sum((Ph_loc - hinfo["palm_r"]) ** 2, 1) / (2 * 0.11 ** 2))
        pull[:, 0] -= 0.028 * w_palm_r
        pull[:, 1] -= 0.008 * w_palm_r
    add_shape_key(hand, "Grip", xf(Bm, Ph_loc + pull))
    add_shape_key(liquid, "Fill", xf(Bm, swell) if False else swell)

    objs = dict(root=root, head_track=head_track, head_squash=head_squash, base=base,
                head=head, lips=lips, visor=visor, frame=frame, lenses=lenses, rig=rig, box=box, sleeves=sleeves, hand=hand,
                straw=straw, liquid=liquid, bubble_rig=bubble_rig, bubble_frame=bubble_frame, bubble_face=bubble_face)
    report_clearance(objs, hand_sdf)
    return objs, sinfo


def report_clearance(o, hand_sdf):
    """Check that box/hand/straw never cut into the static base over the tracking range."""
    worst = 1e9
    hv = world_verts(o["hand"])
    hv = hv[mg.base_sdf(hv) > -0.5]
    pts = world_verts(o["box"])
    piv = PIVOT
    for yaw in np.radians([-34, -20, 0, 20, 34]):
        for pitch in np.radians([-10, 0, 10]):
            R = np.array(Euler((pitch, 0, yaw), "ZXY").to_matrix())
            q = (pts - piv) @ R.T + piv
            worst = min(worst, float(mg.base_sdf(q).min()))
    log("min clearance (box vs base) over tracking range:", round(worst, 4))


def setup_look(o, sinfo):
    sc = bpy.context.scene
    # label & default 3D chat bubble texture
    label_path = os.path.join(WORK, "yoohoo_label.png")
    img = bpy.data.images.load(label_path) if os.path.exists(label_path) else None
    bubble_path = os.path.join(WORK, "bubble_default.png")
    bubble_img = bpy.data.images.load(bubble_path) if os.path.exists(bubble_path) else None
    mats = {
        "skin": principled("Skin", rough=0.52, spec=0.32, use_attr="Col", sss=0.06, sheen=0.12),
        "lip": principled("Lip", rough=0.55, spec=0.25, use_attr="Col", sheen=0.15),
        "visor": principled("VisorWhite", rough=0.20, spec=0.5, coat=0.6, coat_rough=0.08, use_attr="Col"),
        "lens": principled("LensRed", rough=0.10, spec=0.6, coat=1.0, coat_rough=0.02, use_attr="Col"),
        "base": principled("BaseBlack", rough=0.48, spec=0.35, use_attr="Col"),
        "box": principled("BoxPaper", rough=0.74, spec=0.22, use_attr="Col", image=img),
        "straw": principled("StrawClear", color=(0.95, 0.96, 0.97), rough=0.12, spec=0.6, alpha=0.38),
        "liquid": principled("ChocLiquid", color=PAL["choc"], rough=0.16, spec=0.55),
        "bubble_face": principled("BubbleFace", rough=0.32, spec=0.35, coat=0.25, coat_rough=0.12, use_attr="Col", image=bubble_img),
    }
    assign = dict(head="skin", hand="skin", lips="lip", frame="visor", lenses="lens", base="base", sleeves="base",
                  box="box", straw="straw", liquid="liquid",
                  bubble_frame="base", bubble_face="bubble_face")
    for k, mk in assign.items():
        o[k].data.materials.clear()
        o[k].data.materials.append(mats[mk])
    return mats


def paint_base_colors(o):
    """Albedo colour attributes before AO (RGB) + blush mask in alpha for the head."""
    def ramp(P, lo, mid, hi, z0=-0.1, z1=1.45):
        t = np.clip((P[:, 2] - z0) / (z1 - z0), 0, 1)
        a = np.clip(t / 0.45, 0, 1); a = a * a * (3 - 2 * a)
        b = np.clip((t - 0.5) / 0.5, 0, 1); b = b * b * (3 - 2 * b)
        c = lo * (1 - a)[:, None] + mid * a[:, None]
        return c * (1 - b)[:, None] + hi * b[:, None]

    P = world_verts(o["head"])
    col = ramp(P, PAL["skin_lo"], PAL["skin"], PAL["skin_hi"], z0=-0.26, z1=1.42)
    BL, BR = blush_centres()
    ell = np.array([0.23, 0.24, 0.078])
    blush = np.exp(-0.5 * np.sum(((P - BL) / ell) ** 2, 1)) + np.exp(-0.5 * np.sum(((P - BR) / ell) ** 2, 1))
    # Smooth cubic window between the lips (Z>0.39) and visor rim (Z<0.65) so the oval feathers organically
    wz_lo = np.clip((P[:, 2] - 0.39) / 0.08, 0.0, 1.0); wz_lo = wz_lo * wz_lo * (3.0 - 2.0 * wz_lo)
    wz_hi = np.clip((0.65 - P[:, 2]) / 0.08, 0.0, 1.0); wz_hi = wz_hi * wz_hi * (3.0 - 2.0 * wz_hi)
    blush = np.clip(blush * wz_lo * wz_hi, 0, 1)
    # Soft rosy cheek warmth at rest (attenuating green so it stays pink, never orange) + full alpha mask for sip blush bloom
    warm_blush = srgb("#ff4d88")
    b_rest = 0.20 * blush
    col_rest = col.copy()
    col_rest[:, 1] *= (1.0 - 0.52 * b_rest)
    col = col_rest * (1.0 - b_rest)[:, None] + warm_blush * b_rest[:, None]
    set_color_attr(o["head"], "Col", np.column_stack([col, blush]))
    set_color_attr(o["head"], "Albedo", np.column_stack([col, blush]))

    P = world_verts(o["hand"])
    col = ramp(P, PAL["skin_lo"], PAL["skin"], PAL["skin_hi"], z0=-0.5, z1=0.6)
    set_color_attr(o["hand"], "Col", np.column_stack([col, np.zeros(len(P))]))
    set_color_attr(o["hand"], "Albedo", np.column_stack([col, np.zeros(len(P))]))

    P = world_verts(o["lips"])
    nrm = mg.unit(mg.grad(lips_sdf, P))
    up = np.clip(0.55 + 0.6 * nrm[:, 2], 0, 1)
    (Cu, Ru), (Cl, Rl) = LIPS_CHAINS
    seam = np.exp(-((mg.sd_chain(P, Cu, Ru) - mg.sd_chain(P, Cl, Rl)) / 0.010) ** 2)
    col = PAL["lip_lo"] * (1 - up)[:, None] + PAL["lip"] * up[:, None]
    col = col * (1 - 0.62 * seam)[:, None]
    set_color_attr(o["lips"], "Col", np.column_stack([col, np.ones(len(P))]))
    set_color_attr(o["lips"], "Albedo", np.column_stack([col, np.ones(len(P))]))

    # sleeves: solid black tee matching Base torso
    nS = len(o["sleeves"].data.vertices)
    col = np.tile(PAL["base"], (nS, 1))
    set_color_attr(o["sleeves"], "Col", np.column_stack([col, np.ones(nS)]))
    set_color_attr(o["sleeves"], "Albedo", np.column_stack([col, np.ones(nS)]))
    for k, c in (("frame", PAL["visor"]), ("base", PAL["base"]), ("bubble_frame", PAL["base"])):
        n = len(o[k].data.vertices)
        set_color_attr(o[k], "Col", np.column_stack([np.tile(c, (n, 1)), np.ones(n)]))
        set_color_attr(o[k], "Albedo", np.column_stack([np.tile(c, (n, 1)), np.ones(n)]))
    P = world_verts(o["lenses"])
    t = np.clip((P[:, 2] - 0.62) / 0.75, 0, 1)
    col = PAL["lens_bot"] * (1 - t)[:, None] + PAL["lens_top"] * t[:, None]
    set_color_attr(o["lenses"], "Col", np.column_stack([col, np.ones(len(P))]))
    set_color_attr(o["lenses"], "Albedo", np.column_stack([col, np.ones(len(P))]))
    for k in ("box", "bubble_face"):
        n = len(o[k].data.vertices)
        set_color_attr(o[k], "Col", np.ones((n, 4)))
        set_color_attr(o[k], "Albedo", np.ones((n, 4)))


def bake_ao(o):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 192
    sc.render.bake.target = "VERTEX_COLORS"
    sc.world.light_settings.distance = 0.35
    for k in ("head", "hand", "lips", "frame", "base", "sleeves", "box", "lenses", "bubble_frame", "bubble_face"):
        ob = o[k]
        me = ob.data
        if "AO" in me.color_attributes:
            me.color_attributes.remove(me.color_attributes["AO"])
        at = me.color_attributes.new(name="AO", type="FLOAT_COLOR", domain="POINT")
        me.color_attributes.active_color = at
        for x in bpy.context.selected_objects:
            x.select_set(False)
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        t = time.time()
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        ao = np.clip(get_color_attr(ob, "AO")[:, 0], 0, 1)
        if k == "head":
            # Smooth out harsh collar contact occlusion around the neck/jawline (Z < 0.24)
            Ph_w = world_verts(ob)
            w_neck = np.clip((0.24 - Ph_w[:, 2]) / 0.22, 0, 1)
            w_neck = w_neck * w_neck * (3 - 2 * w_neck)
            ao = np.maximum(ao, 0.76 * w_neck)
            # 4-pass vertex neighbor Laplacian smoothing on AO to eliminate any polygon stair-stepping
            polys = [tuple(p.vertices) for p in me.polygons]
            E = mg.edges_from_faces(polys)
            deg = np.bincount(E.ravel(), minlength=len(ao)).astype(float)
            deg[deg == 0] = 1.0
            for _ in range(4):
                nb = np.bincount(E[:, 0], ao[E[:, 1]], len(ao)) + np.bincount(E[:, 1], ao[E[:, 0]], len(ao))
                ao = 0.5 * ao + 0.5 * (nb / deg)
        elif k in ("hand", "base", "sleeves"):
            polys = [tuple(p.vertices) for p in me.polygons]
            E = mg.edges_from_faces(polys)
            deg = np.bincount(E.ravel(), minlength=len(ao)).astype(float)
            deg[deg == 0] = 1.0
            if k == "hand":
                ao = np.maximum(ao, 0.55)
            for _ in range(3):
                nb = np.bincount(E[:, 0], ao[E[:, 1]], len(ao)) + np.bincount(E[:, 1], ao[E[:, 0]], len(ao))
                ao = 0.5 * ao + 0.5 * (nb / deg)
        alb = get_color_attr(ob, "Albedo")
        strength = {"head": 0.54, "hand": 0.48, "lips": 0.5, "frame": 0.35, "base": 0.50, "sleeves": 0.45,
                    "box": 0.45, "lenses": 0.3, "bubble_frame": 0.30, "bubble_face": 0.08}[k]
        a = (1 - strength) + strength * ao ** 0.85
        out = alb.copy(); out[:, :3] *= a[:, None]
        set_color_attr(ob, "Col", out)
        me.color_attributes.active_color = me.color_attributes["Col"]
        try:
            me.color_attributes.render_color_index = list(me.color_attributes.keys()).index("Col")
        except Exception:
            pass
        log(f"AO baked {k} in {time.time() - t:.1f}s (mean {ao.mean():.2f})")


def setup_world_lights_cams():
    sc = bpy.context.scene
    w = bpy.data.worlds.new("World") if not sc.world else sc.world
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.86, 0.90, 0.87, 1)
    bg.inputs["Strength"].default_value = 0.22

    def area(name, loc, size, energy, color, target=(-0.5, -0.35, 0.45), size_y=None):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy; ld.color = color
        ld.shape = "ELLIPSE" if size_y else "DISK"
        ld.size = size
        if size_y:
            ld.size_y = size_y
        ob = bpy.data.objects.new(name, ld); link(ob)
        ob.location = loc
        d = Vector(target) - Vector(loc)
        ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        return ob

    area("Key", (-3.8, -5.4, 4.6), 3.4, 340, (1.0, 0.965, 0.92))
    area("Fill", (5.2, -4.6, 1.3), 5.0, 125, (0.87, 0.93, 1.0))
    area("Rim", (2.8, 4.6, 3.6), 2.6, 900, (1.0, 1.0, 1.0), size_y=1.2)
    area("RimL", (-3.8, 3.8, 2.6), 2.2, 420, (0.95, 1.0, 0.95))
    area("Front", (-0.4, -7.5, 0.9), 4.5, 95, (1.0, 1.0, 1.0))

    def cam(name, yaw_deg, elev_deg=7.0, dist=8.7, lens=100, target=(0.11, -0.60, 0.48)):
        cd = bpy.data.cameras.new(name)
        cd.lens = lens; cd.sensor_width = 36; cd.sensor_fit = "AUTO"
        cd.clip_start = 0.5; cd.clip_end = 40
        ob = bpy.data.objects.new(name, cd); link(ob)
        y, e = math.radians(yaw_deg), math.radians(elev_deg)
        tgt = Vector(target)
        ob.location = tgt + Vector((math.sin(y) * math.cos(e), -math.cos(y) * math.cos(e), math.sin(e))) * dist
        ob.rotation_euler = (tgt - ob.location).to_track_quat("-Z", "Y").to_euler()
        return ob

    hero = cam("HeroCam", 0, elev_deg=7.0, dist=12.6, lens=85, target=(-0.92, -0.55, 0.32))
    cam("ThreeQuarterRight", 32)
    cam("ThreeQuarterLeft", -32)
    for nm, yw in (("StillFront", 0), ("Still34Right", 24), ("Still34Left", -24)):
        cam(nm, yw, elev_deg=7.5, dist=12.6, lens=85, target=(-0.92, -0.55, 0.32))
    cam("ArmsFront", 0, elev_deg=9.0, dist=7.2, lens=85, target=(0.0, -0.55, -0.12))
    cam("Arms34", 34, elev_deg=12.0, dist=7.2, lens=85, target=(0.0, -0.55, -0.12))
    sc.camera = hero
    sc.view_settings.view_transform = "Khronos PBR Neutral" if "Khronos PBR Neutral" in [
        i.identifier for i in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"
    sc.view_settings.look = "None"


def render(cam_name, path, res=(768, 768), samples=48, engine="CYCLES", transparent=True):
    sc = bpy.context.scene
    sc.camera = bpy.data.objects[cam_name]
    sc.render.engine = engine
    if engine == "CYCLES":
        sc.cycles.device = "CPU"
        sc.cycles.samples = samples
        sc.cycles.use_denoising = True
        try:
            sc.cycles.denoiser = "OPENIMAGEDENOISE"
        except Exception:
            pass
        sc.cycles.max_bounces = 6
        sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = transparent
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    log("rendered", os.path.basename(path), f"{time.time() - t:.1f}s")


def main():
    o, sinfo = build()
    setup_world_lights_cams()
    mats = setup_look(o, sinfo)
    paint_base_colors(o)
    stage = OPT["stage"]
    if stage in ("all", "look", "export"):
        bake_ao(o)
    else:
        for k in ("head", "hand", "lips", "frame", "base", "sleeves", "box", "lenses", "bubble_frame", "bubble_face"):
            me = o[k].data
            me.color_attributes.active_color = me.color_attributes["Col"]
    blend = os.path.join(OUT, "mascot_lite.blend" if LITE else "mascot.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    log("saved", blend)
    if stage == "geo":
        render("HeroCam", os.path.join(WORK, "geo_front.png"), samples=int(OPT.get("samples", 24)))
    if OPT.get("closeup"):
        for cam in ("ArmsFront", "Arms34"):
            render(cam, os.path.join(WORK, f"closeup_{cam}.png"), samples=int(OPT.get("samples", 24)))
    if stage in ("all", "look"):
        res = (1600, 1000)
        for cam in ("StillFront", "Still34Right", "Still34Left"):
            render(cam, os.path.join(OUT, f"still_{cam}.png"), res=res, samples=int(OPT.get("samples", 128)))
        render("HeroCam", os.path.join(WORK, "look_front_768.png"), samples=64)


main()
