"""Full-body rig derivative of the CURRENT frog mascot (Matthew Ngoy portfolio, 2026-11-12).

Starts from the verified source scene of assets/mascot.glb (scripts/frog/mascot-rigged.blend, a byte-for-byte
re-save of reference-original/mascot-source.blend) and adds, without touching the original upper-body meshes'
geometry, colours or morphs:

  * Shorts + Legs meshes (hips, frog thighs, short shins, three-toed feet) in the original swept-tube style,
  * one invisible armature (Root/Pelvis/Spine/Chest/Neck/HeadBone, clavicle-arm-forearm-hand x2,
    thigh-shin-foot-toes x2) with authored vertex weights on Base, Sleeves, Hand, Shorts and Legs,
  * bone-parented markers (soles, heels, toe tips, grips, held-drink socket, press pad, mouth, head top, ground),
  * ten clips on NLA tracks (Idle, WalkCycle, TurnLeft45/90, TurnRight45/90, Press, Pickup, Discard, SipLift)
    plus the original Sip morph/visor/squash tracks with the carton following the head lean,
  * a versioned rig contract in the Skeleton node extras and scripts/frog/mascot-rigged.rig.json.

Blender 5.2 (background or interactive).  Typical use through the MCP bridge:

    import types, sys; src = open(PATH).read(); m = types.ModuleType('build_frog_rig'); m.__file__ = PATH
    exec(compile(src, PATH, 'exec'), m.__dict__); sys.modules['build_frog_rig'] = m
    m.build_all()            # or stage by stage: prepare(), build_legs(), build_armature(), skin_meshes(), ...

Headless: blender -b scripts/frog/reference-original/mascot-source.blend --python scripts/frog/build_frog_rig.py -- --all
Blender-only preserve-volume is never enabled: every review render uses plain linear blend skinning, which is
what three.js (4 influences, linear matrix blend) will do.

2026-11-16 revision (frog-rig-1.1): toe-off now pivots on the Toes joint with the toes counter-rotated flat (no toe-pad
slide), chunkier frog thighs/calves and wider shorts, turns ease their lean in/out so every clip starts (and the action
clips end) exactly in the rest pose, the Visor rest offset really is normalised before export (the November 12 export
lost it to the NLA default-value evaluation), a Blender-evaluated pose snapshot is written for the validator's CPU
skinning cross-check, and build-only properties no longer leak into the glTF extras.
"""
import importlib.util
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.abspath(os.path.join(HERE, "..", ".."))
REF_DIR = os.path.join(HERE, "reference-original")
TEX_DIR = os.path.join(HERE, "textures")
CHECK_DIR = os.path.join(HERE, "checkpoints-2026-11-12")
PREVIEW_DIR = os.path.join(HERE, "previews")
BLEND_OUT = os.path.join(HERE, "mascot-rigged.blend")
GLB_OUT = os.path.join(PROJ, "assets", "mascot-rigged.glb")
RIG_JSON_OUT = os.path.join(HERE, "mascot-rigged.rig.json")
CABINET_GLB = os.path.join(PROJ, "assets", "vending-machine.glb")
ORIGINAL_GLB = os.path.join(PROJ, "assets", "mascot.glb")
SNAPSHOT_NPZ = os.path.join(CHECK_DIR, "original-world-snapshot.npz")
CHECK16_DIR = os.path.join(HERE, "checkpoints-2026-11-16")
POSE_NPZ = os.path.join(CHECK16_DIR, "pose-snapshot.npz")

_spec = importlib.util.spec_from_file_location("mascot_geo_ref", os.path.join(REF_DIR, "mascot_geo.reference.py"))
mg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mg)          # read-only use of the immutable reference helpers (catmull_rom, frames)

T0 = time.time()
FPS = 30
FLOOR_Z = -2.55                       # Blender world Z of the soles at rest (glTF y)
RIG_VERSION = "frog-rig-1.1"
ARM_NAME = "Skeleton"


def log(*a):
    print(f"[frog-rig {time.time() - T0:6.1f}s]", *a, flush=True)


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return np.array([x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c])


PAL = {"skin": srgb("#3f9c38"), "skin_hi": srgb("#55b443"), "skin_lo": srgb("#2a7a30"), "base": srgb("#1d1c22")}

# --------------------------------------------------------------------------------------- landmarks (Blender, Z up)
# Upper-body joints come from the original generator's arm control points (build_mascot.reference.py:
# sleeve root 0.70,-0.05,-0.02 ... cuff 1.06,-0.66,-0.42; forearm wrist/palm points in box space) measured in
# the live scene; the lower body is new.
LM = {
    "clav": (0.16, -0.03, -0.10),
    "shoulder": (0.74, -0.08, -0.05),
    "elbow": (1.03, -0.70, -0.43),
    "hip": (0.42, 0.03, -1.22),
    "knee": (0.47, -0.13, -1.93),
    "ankle": (0.49, 0.04, -2.42),
    "ball": (0.49, -0.36, FLOOR_Z),               # toe hinge ON the floor plane: toe-off pivots here, so neither the ball nor the toe pads slide
    "toe": (0.49, -0.70, FLOOR_Z),
}
WRIST = {"L": (0.4382, -0.8932, -0.2879), "R": (-0.3952, -0.9515, -0.2001)}       # box-local (hx+0.160, 0.035, 0.215)
HAND_TIP = {"L": (0.2835, -1.1223, -0.2821), "R": (-0.2126, -1.1570, -0.2298)}    # middle finger tip
PALM = {"L": (0.3694, -0.9286, -0.2760), "R": (-0.3211, -0.9769, -0.2032)}        # palm centre (grip)
SPINE = {"root": (0.0, 0.0, FLOOR_Z), "root_tail": (0.0, -0.45, FLOOR_Z), "pelvis": (0.0, 0.02, -1.20),
         "spine": (0.0, 0.02, -0.90), "chest": (0.0, 0.0, -0.50), "neck": (0.0, 0.0, -0.12),
         "head": (0.0, 0.0, 0.03), "head_tail": (0.0, 0.0, 0.95)}
MOUTH = {"MouthContact": (0.0, -0.985, 0.395), "StrawMouth": (0.16, -0.95, 0.364), "HeadTop": (0.0, 0.0, 1.37)}
SOLE_OFF = {"Sole": (0.0, -0.10, FLOOR_Z), "Heel": (0.0, 0.26, FLOOR_Z), "ToeTip": (0.0, -0.74, FLOOR_Z)}
HEEL_OFF, BALL_OFF = (0.22, -0.13), (-0.40, -0.13)   # (dy, dz) from the ankle: heel-strike pivot = heel floor point; toe-off pivot = the Toes
                                                     # joint, which lies on the floor plane (the toes counter-rotate flat: no toe-pad slide or lift)
WALK = dict(frames=32, stride=0.96, duty=0.6, lift=0.16)
WALK_START = dict(frames=13, lift=0.12)      # standing -> WalkCycle phase 0 (left heel strike)
WALK_STOP = dict(frames=19, lift=0.14)       # WalkCycle phase 0 -> standing
CLIP_START = {"Idle": 1, "WalkCycle": 101, "TurnLeft45": 201, "TurnRight45": 301, "TurnLeft90": 401,
              "TurnRight90": 501, "Press": 601, "Pickup": 701, "Discard": 801, "SipLift": 901, "Sip": 1001, "WalkStart": 1201, "WalkStop": 1301}
PRESS_KEY = {"contact": (-0.60, -1.30, 0.15), "normal": (0.0, 1.0, 0.0), "travel": 0.05, "dir": (0.08, -0.99, -0.05)}


def S(p, s):
    return (s * p[0], p[1], p[2])


def V3(p):
    return Vector((float(p[0]), float(p[1]), float(p[2])))


def gltf(p):
    """Blender (x, y, z) -> glTF (x, z, -y)."""
    return [round(float(p[0]), 5), round(float(p[2]), 5), round(float(-p[1]), 5)]


def ss(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def sss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3.0 - 2.0 * x)


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def scene():
    return bpy.context.scene


def obj(name):
    return bpy.data.objects[name]


def arm_obj():
    return bpy.data.objects[ARM_NAME]


def tree(o):
    out = [o]
    for c in o.children:
        out.extend(tree(c))
    return out


def update():
    bpy.context.view_layer.update()


# --------------------------------------------------------------------------------------- numpy mesh helpers
def mesh_world_verts(o, key=None):
    me = o.data
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    (me.shape_keys.key_blocks[key].data if key else me.vertices).foreach_get("co", co)
    co = co.reshape(-1, 3).astype(np.float64)
    M = np.array(o.matrix_world, dtype=np.float64)
    return co @ M[:3, :3].T + M[:3, 3]


def get_colors(o, name):
    me = o.data
    a = me.color_attributes[name]
    arr = np.empty(len(me.vertices) * 4, dtype=np.float32)
    a.data.foreach_get("color", arr)
    return arr.reshape(-1, 4)


def set_colors(o, name, rgba):
    me = o.data
    if name in me.color_attributes:
        me.color_attributes.remove(me.color_attributes[name])
    a = me.color_attributes.new(name=name, type="FLOAT_COLOR", domain="POINT")
    a.data.foreach_set("color", np.asarray(rgba, dtype=np.float32).ravel())
    return a


def polyline_param(P, pts):
    """Closest point of each P on the polyline pts -> (arc length s, distance d, segment index)."""
    pts = np.asarray(pts, float)
    best_d = np.full(len(P), np.inf)
    best_s = np.zeros(len(P))
    best_k = np.zeros(len(P), int)
    s0 = 0.0
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        ab = b - a
        L2 = float(ab @ ab)
        t = np.clip(((P - a) @ ab) / L2, 0.0, 1.0)
        d = np.linalg.norm(P - (a + t[:, None] * ab), axis=1)
        better = d < best_d
        best_d[better] = d[better]
        best_s[better] = s0 + t[better] * math.sqrt(L2)
        best_k[better] = k
        s0 += math.sqrt(L2)
    return best_s, best_d, best_k


def chain_weights(s, bounds, halfwidths):
    """Partition of unity over n = len(bounds)+1 bones along arc length s: smooth transitions at bounds."""
    n = len(bounds) + 1
    steps = [np.ones_like(s)]
    for b, h in zip(bounds, halfwidths):
        steps.append(ss((s - (b - h)) / (2.0 * h)))
    steps.append(np.zeros_like(s))
    W = np.stack([steps[k] - steps[k + 1] for k in range(n)], 1)
    return np.clip(W, 0.0, 1.0)


def assign_weights(o, names, W, idx=None):
    """W: (m, len(names)) weights for vertices idx (all if None). Max 4 influences, normalised."""
    W = np.asarray(W, float)
    if idx is None:
        idx = np.arange(len(W))
    if W.shape[1] > 4:
        order = np.argsort(-W, axis=1)[:, 4:]
        for row, cols in enumerate(order):
            W[row, cols] = 0.0
    W[W < 1e-4] = 0.0
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    for j, name in enumerate(names):
        vg = o.vertex_groups.get(name) or o.vertex_groups.new(name=name)
        col = W[:, j]
        for i in np.nonzero(col > 0)[0]:
            vg.add([int(idx[i])], float(col[i]), "REPLACE")


# --------------------------------------------------------------------------------------- swept-tube geometry
def ring_frame(t_dir):
    ref = Vector((0, 0, 1)) if abs(t_dir.z) < 0.9 else Vector((1, 0, 0))
    u = t_dir.cross(ref).normalized()
    v = u.cross(t_dir).normalized()
    return u, v


def swept_tube(bm, ctrl, ra, rb, n_curve, n_seg, dome_start, dome_end, cuff=None, path=None):
    """Closed tube with spherical domes (original build_hand style). ra along u (horizontal-ish for
    horizontal paths, front/back for vertical ones), rb along v. cuff=(fwd, scale) rings make a rolled hem.
    path: optional pre-sampled (n_curve, 3) centre line (used to keep soles exactly on the floor)."""
    P = mg.catmull_rom(np.asarray(ctrl, float), n_curve) if path is None else np.asarray(path, float)
    T, _, _ = mg.transport_frames(P, [0, 0, 1])
    rings = []
    for i in range(n_curve):
        pos = Vector(P[i])
        t = Vector(T[i]).normalized()
        u, v = ring_frame(t)
        rx, rz = float(ra[i]), float(rb[i])
        ring = [bm.verts.new(pos + u * (rx * math.cos(2 * math.pi * j / n_seg)) + v * (rz * math.sin(2 * math.pi * j / n_seg)))
                for j in range(n_seg)]
        rings.append((ring, pos, t, u, v, rx, rz))
    _, p_last, t_last, u_last, v_last, rx0, rz0 = rings[-1]
    if cuff:
        for fwd, sc in cuff:
            pos = p_last + t_last * fwd
            ring = [bm.verts.new(pos + u_last * (rx0 * sc * math.cos(2 * math.pi * j / n_seg)) + v_last * (rz0 * sc * math.sin(2 * math.pi * j / n_seg)))
                    for j in range(n_seg)]
            rings.append((ring, pos, t_last, u_last, v_last, rx0 * sc, rz0 * sc))
    else:
        for a in np.linspace(0.0, math.pi / 2.0, 6)[1:-1]:
            ca, sa = math.cos(a), math.sin(a)
            pos = p_last + t_last * (dome_end * sa)
            ring = [bm.verts.new(pos + u_last * (rx0 * ca * math.cos(2 * math.pi * j / n_seg)) + v_last * (rz0 * ca * math.sin(2 * math.pi * j / n_seg)))
                    for j in range(n_seg)]
            rings.append((ring, pos, t_last, u_last, v_last, rx0 * ca, rz0 * ca))
    for i in range(len(rings) - 1):
        rA, rB = rings[i][0], rings[i + 1][0]
        for j in range(n_seg):
            bm.faces.new((rA[j], rA[(j + 1) % n_seg], rB[(j + 1) % n_seg], rB[j]))
    r0, p0, t0 = rings[0][0], rings[0][1], rings[0][2]
    c0 = bm.verts.new(p0 - t0 * dome_start)
    for j in range(n_seg):
        bm.faces.new((r0[(j + 1) % n_seg], r0[j], c0))
    rL, pL, tL = rings[-1][0], rings[-1][1], rings[-1][2]
    c1 = bm.verts.new(pL + (tL * (-0.02) if cuff else tL * dome_end))
    for j in range(n_seg):
        bm.faces.new((rL[j], rL[(j + 1) % n_seg], c1))


def lofted_shell(bm, rows, n_seg, centre_xy=(0.0, 0.02)):
    """Rows of (z, rx, ry) ellipses (top to bottom) closed by centre vertices (pelvis block)."""
    cx, cy = centre_xy
    rings = []
    for z, rx, ry in rows:
        rings.append([bm.verts.new((cx + rx * math.cos(2 * math.pi * j / n_seg), cy + ry * math.sin(2 * math.pi * j / n_seg), z)) for j in range(n_seg)])
    for i in range(len(rings) - 1):
        for j in range(n_seg):
            bm.faces.new((rings[i][j], rings[i][(j + 1) % n_seg], rings[i + 1][(j + 1) % n_seg], rings[i + 1][j]))
    top = bm.verts.new((cx, cy, rows[0][0]))
    bot = bm.verts.new((cx, cy, rows[-1][0]))
    for j in range(n_seg):
        bm.faces.new((top, rings[0][j], rings[0][(j + 1) % n_seg]))
        bm.faces.new((bot, rings[-1][(j + 1) % n_seg], rings[-1][j]))


def finish_shell(bm, name, subsurf=1):
    """bmesh -> (V, F) after recalculated normals and one subdivision (matches the original hand/sleeves)."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name + "Tmp")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name + "Tmp", me)
    scene().collection.objects.link(ob)
    mod = ob.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = mod.render_levels = subsurf
    dg = bpy.context.evaluated_depsgraph_get()
    ev = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    V = np.array([v.co[:] for v in ev.vertices])
    F = [tuple(p.vertices) for p in ev.polygons]
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.meshes.remove(ev)
    return V, F


def join_shells(parts):
    Vs, Fs, Ws = [], [], []
    off = 0
    for V, F, W in parts:
        Vs.append(V)
        Fs.extend([tuple(i + off for i in f) for f in F])
        Ws.append(W)
        off += len(V)
    return np.vstack(Vs), Fs, np.vstack(Ws)


def make_mesh_object(name, V, F, material, parent=None):
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    if name in bpy.data.meshes:
        bpy.data.meshes.remove(bpy.data.meshes[name])
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in V], [], F)
    me.validate(verbose=False)
    me.update()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.materials.append(bpy.data.materials[material])
    ob = bpy.data.objects.new(name, me)
    scene().collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def ramp(z, lo, mid, hi, z0, z1):
    t = np.clip((z - z0) / (z1 - z0), 0, 1)
    a = ss(t / 0.45)
    b = ss((t - 0.5) / 0.5)
    c = lo * (1 - a)[:, None] + mid * a[:, None]
    return c * (1 - b)[:, None] + hi * b[:, None]


def paint(o, albedo, ao, strength):
    n = len(o.data.vertices)
    albedo = np.asarray(albedo, float).reshape(n, 3)
    ao = np.clip(np.asarray(ao, float).reshape(n), 0, 1)
    col = albedo * ((1 - strength) + strength * ao ** 0.85)[:, None]
    set_colors(o, "Albedo", np.column_stack([albedo, np.ones(n)]))
    set_colors(o, "AO", np.column_stack([ao, ao, ao, np.ones(n)]))
    a = set_colors(o, "Col", np.column_stack([col, np.ones(n)]))
    o.data.color_attributes.active_color = a
    o.data.color_attributes.render_color_index = list(o.data.color_attributes.keys()).index("Col")


# =========================================================================================== stage: prepare
def prepare():
    """Restore the two textures recovered from assets/mascot.glb, store the authored rest state, snapshot the
    untouched meshes (world space) for the preservation check, fix fps/engine."""
    sc = scene()
    sc.render.fps = FPS
    sc.render.engine = "BLENDER_EEVEE"
    sc.frame_set(1)
    for name in ("yoohoo_label.png", "bubble_default.png"):
        img = bpy.data.images[name]
        img.filepath = os.path.join(TEX_DIR, name)
        img.reload()
        w = img.size[0]                      # touching size forces the lazy load; has_data is False before that
        assert w > 0 and img.has_data, f"texture {name} failed to load"
    m = obj("Mascot")
    hs, vi = obj("HeadSquash"), obj("Visor")
    m["rest_transforms"] = {"HeadSquash": {"loc": list(hs.location), "rot": list(hs.rotation_euler), "scale": list(hs.scale)},
                            "Visor": {"loc": list(vi.location), "rot": list(vi.rotation_euler)},
                            "DrinkRig": [float(v) for r in obj("DrinkRig").matrix_world for v in r]}
    os.makedirs(CHECK_DIR, exist_ok=True)
    snap = {}
    for o in [x for x in bpy.data.objects if x.type == "MESH" and x.name not in ("Legs", "Shorts")]:
        snap[o.name + "|V"] = mesh_world_verts(o)
        if "Col" in o.data.color_attributes:
            snap[o.name + "|Col"] = get_colors(o, "Col")
        if o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks[1:]:
                snap[o.name + "|key|" + kb.name] = mesh_world_verts(o, kb.name) - snap[o.name + "|V"]
    if os.path.exists(SNAPSHOT_NPZ):
        old = np.load(SNAPSHOT_NPZ)
        missing = [k for k in snap if k not in old.files] + [k for k in old.files if k not in snap]
        worst = max(float(np.abs(old[k] - snap[k]).max()) for k in snap if k in old.files)
        assert not missing and worst < 1e-6, f"source scene differs from the saved original snapshot: {missing} {worst}"
        log("prepared; source scene matches the saved original snapshot", SNAPSHOT_NPZ, "(max diff %.2g over %d arrays)" % (worst, len(snap)))
    else:
        np.savez_compressed(SNAPSHOT_NPZ, **snap)
        log("prepared; snapshot", SNAPSHOT_NPZ, len(snap), "arrays")


def normalize_visor_rest():
    """Blender's NLA evaluates channels with no active strip to their DEFAULT values (location 0), not the
    authored rest. Visor is the only animated node whose rest differs from the default, so its rest offset
    moves into matrix_parent_inverse and its Sip location keys are shifted by the same amount: the glTF node
    transform and the exported Sip channel values stay exactly as in the original asset."""
    vi = obj("Visor")
    rt = obj("Mascot")["rest_transforms"]
    rest = V3(rt["Visor"]["loc"])
    if rest.length < 1e-9 and vi.matrix_parent_inverse.translation.length > 1e-9:
        return
    if rest.length < 1e-9:
        return
    vi.matrix_parent_inverse = Matrix.Translation(rest)
    vi.location = (0.0, 0.0, 0.0)
    acts = set()
    adt = vi.animation_data
    if adt:
        if adt.action:
            acts.add(adt.action)
        for t in adt.nla_tracks:
            for s in t.strips:
                if s.action:
                    acts.add(s.action)
    for act in acts:
        for fc in fcurves_of(act):
            if fc.data_path == "location":
                for kp in fc.keyframe_points:
                    kp.co.y -= rest[fc.array_index]
                    kp.handle_left.y -= rest[fc.array_index]
                    kp.handle_right.y -= rest[fc.array_index]
    rt["Visor"]["loc"] = [0.0, 0.0, 0.0]
    update()
    world = vi.matrix_world.translation
    assert (world - (obj("HeadSquash").matrix_world @ rest)).length < 1e-5, f"visor rest moved: {world}"
    log("visor rest moved into matrix_parent_inverse;", len(acts), "action(s) re-based")


# =========================================================================================== stage: legs
def build_legs():
    """Shorts (BaseBlack) and Legs (Skin) in the original overlapping-swept-tube style, with per-vertex
    weights computed while each shell is still separate."""
    for n in ("Legs", "Shorts"):
        if n in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
    sh_parts, lg_parts = [], []
    # ---- shorts: pelvis block (Pelvis) + two leg openings (Pelvis -> Thigh blend)
    bm = bmesh.new()
    rows = [(-1.00, 0.66, 0.50), (-1.08, 0.71, 0.53), (-1.18, 0.74, 0.55), (-1.30, 0.75, 0.56), (-1.40, 0.735, 0.55),
            (-1.48, 0.68, 0.51), (-1.53, 0.55, 0.42), (-1.555, 0.34, 0.27)]
    lofted_shell(bm, rows, 48)
    V, F = finish_shell(bm, "ShortsHip")
    W = np.zeros((len(V), 3))
    W[:, 0] = 1.0
    sh_parts.append((V, F, W))
    for sfx, s in (("L", 1), ("R", -1)):
        bm = bmesh.new()
        ctrl = [(s * 0.43, 0.03, -1.22), (s * 0.44, 0.03, -1.34), (s * 0.46, 0.00, -1.50), (s * 0.47, -0.02, -1.66)]
        n_curve = 12
        t = np.linspace(0, 1, n_curve)
        r = 0.385 + 0.012 * t + 0.010 * np.exp(-((t - 0.95) / 0.05) ** 2)
        swept_tube(bm, ctrl, r * 1.04, r, n_curve, 24, 0.04, 0.0, cuff=((0.010, 0.95), (0.003, 0.84), (-0.060, 0.71)))
        V, F = finish_shell(bm, f"ShortsLeg{sfx}")
        W = np.zeros((len(V), 3))
        w_th = ss((-1.24 - V[:, 2]) / 0.22)         # 0 at z>=-1.24 (pelvis) -> 1 at z<=-1.46 (thigh)
        W[:, 0] = 1 - w_th
        W[:, 1 if s == 1 else 2] = w_th
        sh_parts.append((V, F, W))
    V, F, W = join_shells(sh_parts)
    shorts = make_mesh_object("Shorts", V, F, "BaseBlack")
    assign_weights(shorts, ["Pelvis", "Thigh.L", "Thigh.R"], W)
    z = V[:, 2]
    ao = 1 - 0.30 * ss((z + 1.35) / 0.30)
    crotch = (np.abs(V[:, 0]) < 0.18) & (z > -1.60)
    ao[crotch] = np.minimum(ao[crotch], 0.78)
    paint(shorts, np.tile(PAL["base"], (len(V), 1)), ao, 0.50)
    # ---- legs: thigh+shin tube, foot shell, three toes per side (Thigh/Shin/Foot/Toes chain weights)
    for sfx, s in (("L", 1), ("R", -1)):
        hip, knee, ankle, ball, toe = (np.array(S(LM[k], s)) for k in ("hip", "knee", "ankle", "ball", "toe"))
        chain = [hip, knee, ankle, ball, toe]
        s_knee = np.linalg.norm(knee - hip)
        s_ankle = s_knee + np.linalg.norm(ankle - knee)
        s_ball = s_ankle + np.linalg.norm(ball - ankle)
        names = [f"Thigh.{sfx}", f"Shin.{sfx}", f"Foot.{sfx}", f"Toes.{sfx}"]

        def leg_weights(V):
            sp, _, _ = polyline_param(V, chain)
            return chain_weights(sp, [s_knee, s_ankle, s_ball], [0.15, 0.08, 0.05])

        bm = bmesh.new()
        ctrl = [(s * 0.42, 0.03, -1.16), tuple(hip), (s * 0.45, -0.05, -1.56), tuple(knee), (s * 0.49, -0.04, -2.19), tuple(ankle)]
        n_curve = 30
        t = np.linspace(0, 1, n_curve)
        r = (0.345 - 0.165 * ss(t / 0.80)            # frog thigh 0.345 -> ankle 0.18 taper
             + 0.014 * np.exp(-((t - 0.56) / 0.08) ** 2)   # knee cap
             + 0.028 * np.exp(-((t - 0.74) / 0.11) ** 2))  # calf
        swept_tube(bm, ctrl, r * 1.06, r, n_curve, 24, 0.06, 0.06)
        V, F = finish_shell(bm, f"LegTube{sfx}")
        lg_parts.append((V, F, leg_weights(V)))
        bm = bmesh.new()
        ax = LM["ankle"][0]
        ctrl = [(s * ax, 0.27, -2.44), (s * ax, 0.10, -2.445), (s * ax, -0.12, -2.455), (s * ax, -0.36, -2.47)]
        n_curve = 16
        t = np.linspace(0, 1, n_curve)
        rw = 0.19 + 0.03 * np.sin(math.pi * np.clip(t * 1.1, 0, 1))
        P = mg.catmull_rom(np.asarray(ctrl, float), n_curve)
        rh = P[:, 2] - FLOOR_Z                                   # flat sole exactly on the floor plane
        swept_tube(bm, ctrl, rw, rh, n_curve, 24, 0.07, 0.06, path=P)
        V, F = finish_shell(bm, f"Foot{sfx}")
        lg_parts.append((V, F, leg_weights(V)))
        for dx, dy_end, r0, r1 in ((0.0, -0.70, 0.066, 0.058), (0.10, -0.63, 0.058, 0.050), (-0.10, -0.63, 0.058, 0.050)):
            bm = bmesh.new()
            x0, x1 = s * (ax + 0.85 * dx), s * (ax + 1.75 * dx)
            ctrl = [(x0, -0.34, -2.492), ((x0 + x1) / 2, -0.50, -2.495), (x1, dy_end, -2.495)]
            n_curve = 10
            rr = np.linspace(r0, r1, n_curve)
            P = mg.catmull_rom(np.asarray(ctrl, float), n_curve)
            P[:, 2] = FLOOR_Z + rr * 0.92                         # toe pads on the floor
            swept_tube(bm, ctrl, rr, rr * 0.92, n_curve, 14, 0.02, 0.04, path=P)
            V, F = finish_shell(bm, f"Toe{sfx}")
            lg_parts.append((V, F, leg_weights(V)))
    # join both sides (weights are per-side columns -> 8 groups)
    parts = []
    for i, (V, F, W) in enumerate(lg_parts):
        W8 = np.zeros((len(V), 8))
        side = 0 if i < 5 else 4
        W8[:, side:side + 4] = W
        parts.append((V, F, W8))
    V, F, W = join_shells(parts)
    legs = make_mesh_object("Legs", V, F, "Skin")
    assign_weights(legs, ["Thigh.L", "Shin.L", "Foot.L", "Toes.L", "Thigh.R", "Shin.R", "Foot.R", "Toes.R"], W)
    z = V[:, 2]
    albedo = ramp(z, PAL["skin_lo"], PAL["skin"], PAL["skin_hi"], -2.60, -0.05)
    ao = np.ones(len(V))
    ao -= 0.35 * ss((z + 1.95) / 0.33)                       # under the shorts hem
    inner = (np.abs(V[:, 0]) < 0.34) & (z > -2.15)
    ao[inner] -= 0.12
    ao[z < -2.52] = np.minimum(ao[z < -2.52], 0.70)          # soles
    paint(legs, albedo, ao, 0.48)
    log("legs built:", len(legs.data.vertices), "verts,", len(legs.data.polygons), "polys; shorts:",
        len(shorts.data.vertices), "verts,", len(shorts.data.polygons), "polys")
    return legs, shorts


# =========================================================================================== stage: armature
def pole_position(a, b, c, dist=1.2):
    """Point beyond the middle joint b along the bend direction of chain a-b-c."""
    a, b, c = np.array(a), np.array(b), np.array(c)
    ax = unit(c - a)
    perp = (b - a) - ((b - a) @ ax) * ax
    return tuple(b + unit(perp) * dist)


def bone_defs():
    P = SPINE
    defs = [("Root", P["root"], P["root_tail"], None, True, (0, 0, 1)),
            ("Pelvis", P["pelvis"], P["spine"], "Root", True, (0, -1, 0)),
            ("Spine", P["spine"], P["chest"], "Pelvis", True, (0, -1, 0)),
            ("Chest", P["chest"], P["neck"], "Spine", True, (0, -1, 0)),
            ("Neck", P["neck"], P["head"], "Chest", True, (0, -1, 0)),
            ("HeadBone", P["head"], P["head_tail"], "Neck", True, (0, -1, 0))]
    drink = tuple(obj("DrinkRig").matrix_world.translation)
    defs.append(("CTRL_Drink", drink, (drink[0], drink[1], drink[2] + 0.3), "Chest", False, (0, -1, 0)))
    for sfx, s in (("L", 1), ("R", -1)):
        sh, el = S(LM["shoulder"], s), S(LM["elbow"], s)
        wr, tip = WRIST[sfx], HAND_TIP[sfx]
        hip, knee, ankle, ball, toe = (S(LM[k], s) for k in ("hip", "knee", "ankle", "ball", "toe"))
        ep = pole_position(sh, el, wr, 1.2)
        kp = (knee[0], knee[1] - 1.2, knee[2])
        defs += [(f"Clavicle.{sfx}", S(LM["clav"], s), sh, "Chest", True, (0, 0, 1)),
                 (f"UpperArm.{sfx}", sh, el, f"Clavicle.{sfx}", True, (0, 0, 1)),
                 (f"Forearm.{sfx}", el, wr, f"UpperArm.{sfx}", True, (0, 0, 1)),
                 (f"Hand.{sfx}", wr, tip, f"Forearm.{sfx}", True, (0, 0, 1)),
                 (f"Thigh.{sfx}", hip, knee, "Pelvis", True, (0, -1, 0)),
                 (f"Shin.{sfx}", knee, ankle, f"Thigh.{sfx}", True, (0, -1, 0)),
                 (f"Foot.{sfx}", ankle, ball, f"Shin.{sfx}", True, (0, 0, 1)),
                 (f"Toes.{sfx}", ball, toe, f"Foot.{sfx}", True, (0, 0, 1)),
                 (f"IK_Hand.{sfx}", wr, tip, "CTRL_Drink", False, (0, 0, 1)),
                 (f"IK_Elbow.{sfx}", ep, (ep[0], ep[1], ep[2] + 0.1), "Chest", False, (0, 0, 1)),
                 (f"IK_Foot.{sfx}", ankle, ball, None, False, (0, 0, 1)),
                 (f"IK_Knee.{sfx}", kp, (kp[0], kp[1], kp[2] + 0.1), f"IK_Foot.{sfx}", False, (0, 0, 1))]
    return defs


def calibrate_pole(arm, con, mid_name, end_name):
    mid, end = arm.pose.bones[mid_name], arm.pose.bones[end_name]
    rm, re = arm.data.bones[mid_name].tail_local.copy(), arm.data.bones[end_name].tail_local.copy()

    def err(a):
        con.pole_angle = a
        update()
        return (mid.tail - rm).length + (end.tail - re).length
    best = min((err(math.radians(d)), d) for d in range(-180, 180, 3))
    best = min((err(math.radians(d)), d) for d in np.arange(best[1] - 3, best[1] + 3.01, 0.2))
    con.pole_angle = math.radians(best[1])
    update()
    return round(float(best[0]), 5), round(float(best[1]), 2)


def build_armature():
    if ARM_NAME in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects[ARM_NAME], do_unlink=True)
    if ARM_NAME in bpy.data.armatures:
        bpy.data.armatures.remove(bpy.data.armatures[ARM_NAME])
    data = bpy.data.armatures.new(ARM_NAME)
    arm = bpy.data.objects.new(ARM_NAME, data)
    scene().collection.objects.link(arm)
    arm.parent = obj("Mascot")
    arm.show_in_front = True
    data.display_type = "STICK"
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    ebs = data.edit_bones
    for name, head, tail, parent, deform, rollv in bone_defs():
        eb = ebs.new(name)
        eb.head, eb.tail = V3(head), V3(tail)
        eb.use_connect = False
        eb.use_deform = deform
        if parent:
            eb.parent = ebs[parent]
        eb.align_roll(V3(rollv))
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    cal = {}
    for sfx in ("L", "R"):
        con = arm.pose.bones[f"Forearm.{sfx}"].constraints.new("IK")
        con.name, con.target, con.subtarget = "IK", arm, f"IK_Hand.{sfx}"
        con.pole_target, con.pole_subtarget, con.chain_count, con.use_tail, con.iterations = arm, f"IK_Elbow.{sfx}", 2, True, 200
        cal[f"arm.{sfx}"] = calibrate_pole(arm, con, f"UpperArm.{sfx}", f"Forearm.{sfx}")
        cr = arm.pose.bones[f"Hand.{sfx}"].constraints.new("COPY_ROTATION")
        cr.name, cr.target, cr.subtarget, cr.target_space, cr.owner_space = "FollowTarget", arm, f"IK_Hand.{sfx}", "POSE", "POSE"
        con = arm.pose.bones[f"Shin.{sfx}"].constraints.new("IK")
        con.name, con.target, con.subtarget = "IK", arm, f"IK_Foot.{sfx}"
        con.pole_target, con.pole_subtarget, con.chain_count, con.use_tail, con.iterations = arm, f"IK_Knee.{sfx}", 2, True, 200
        cal[f"leg.{sfx}"] = calibrate_pole(arm, con, f"Thigh.{sfx}", f"Shin.{sfx}")
        cr = arm.pose.bones[f"Foot.{sfx}"].constraints.new("COPY_ROTATION")
        cr.name, cr.target, cr.subtarget, cr.target_space, cr.owner_space = "FollowTarget", arm, f"IK_Foot.{sfx}", "POSE", "POSE"
    arm["ik_calibration"] = {k: list(v) for k, v in cal.items()}
    log("armature built; IK pole calibration (error, angle deg):", cal)
    return arm


# =========================================================================================== stage: skin + markers
def bone_parent(o, arm, bone_name):
    """Parent o to a bone keeping its world transform (identity matrix_parent_inverse for a clean glTF export)."""
    world = o.matrix_world.copy()
    o.parent = arm
    o.parent_type = "BONE"
    o.parent_bone = bone_name
    bone = arm.data.bones[bone_name]
    parent_mat = arm.matrix_world @ bone.matrix_local @ Matrix.Translation((0.0, bone.length, 0.0))
    o.matrix_parent_inverse = Matrix.Identity(4)
    o.matrix_basis = parent_mat.inverted() @ world
    update()
    err = max(abs(a - b) for ra, rb in zip(o.matrix_world, world) for a, b in zip(ra, rb))
    assert err < 1e-4, f"bone parenting moved {o.name} by {err}"


def marker(name, pos, arm, bone_name, size=0.05):
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    e = bpy.data.objects.new(name, None)
    e.empty_display_type, e.empty_display_size = "PLAIN_AXES", size
    scene().collection.objects.link(e)
    e.matrix_world = Matrix.Translation(V3(pos))
    update()
    bone_parent(e, arm, bone_name)
    return e


def skin_meshes():
    arm = arm_obj()
    mascot = obj("Mascot")
    rig = obj("DrinkRig")
    Bm = rig.matrix_world.copy()
    # --- Hand + Sleeves: bake the DrinkRig transform into the mesh data (shape keys too) and hang them on the armature
    for name in ("Hand", "Sleeves"):
        o = obj(name)
        if o.parent is rig:
            o.data.transform(Bm, shape_keys=True)
            o.parent = arm
            o.matrix_parent_inverse = Matrix.Identity(4)
            o.matrix_basis = Matrix.Identity(4)
    base = obj("Base")
    base.parent = arm
    base.matrix_parent_inverse = Matrix.Identity(4)
    base.matrix_basis = Matrix.Identity(4)
    for name in ("Legs", "Shorts"):
        o = obj(name)
        o.parent = arm
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_basis = Matrix.Identity(4)
    update()
    # --- weights on the original meshes
    hand = obj("Hand")
    V = mesh_world_verts(hand)
    for o in (hand, obj("Sleeves"), base):
        for vg in list(o.vertex_groups):
            o.vertex_groups.remove(vg)
    for sfx, s in (("L", 1), ("R", -1)):
        m = V[:, 0] > 0 if s == 1 else V[:, 0] <= 0
        P = V[m]
        sh, el = np.array(S(LM["shoulder"], s)), np.array(S(LM["elbow"], s))
        wr, tip = np.array(WRIST[sfx]), np.array(HAND_TIP[sfx])
        sp, _, _ = polyline_param(P, [sh, el, wr, tip])
        s_e, s_w = np.linalg.norm(el - sh), np.linalg.norm(el - sh) + np.linalg.norm(wr - el)
        W = chain_weights(sp, [s_e, s_w], [0.11, 0.045])
        rigid = (P - wr) @ unit(tip - wr) > -0.02          # rigid palm, fingers and thumb
        W[rigid] = [0.0, 0.0, 1.0]
        assign_weights(hand, [f"UpperArm.{sfx}", f"Forearm.{sfx}", f"Hand.{sfx}"], W, np.nonzero(m)[0])
    sl = obj("Sleeves")
    V = mesh_world_verts(sl)
    for sfx, s in (("L", 1), ("R", -1)):
        m = V[:, 0] > 0 if s == 1 else V[:, 0] <= 0
        P = V[m]
        sh, el = np.array(S(LM["shoulder"], s)), np.array(S(LM["elbow"], s))
        sp, _, _ = polyline_param(P, [sh, el])
        W = chain_weights(sp, [0.16], [0.09])
        assign_weights(sl, [f"Clavicle.{sfx}", f"UpperArm.{sfx}"], W, np.nonzero(m)[0])
    V = mesh_world_verts(base)
    z = V[:, 2]
    w_pel = 1 - ss((z + 0.95) / 0.40)
    w_chest = ss((z + 0.65) / 0.40)
    w_spine = np.clip(1 - w_pel - w_chest, 0, 1)
    assign_weights(base, ["Pelvis", "Spine", "Chest"], np.stack([w_pel, w_spine, w_chest], 1))
    for name in ("Hand", "Sleeves", "Base", "Legs", "Shorts"):
        o = obj(name)
        for mod in [m for m in o.modifiers if m.type == "ARMATURE"]:
            o.modifiers.remove(mod)
        mod = o.modifiers.new("Armature", "ARMATURE")
        mod.object, mod.use_vertex_groups, mod.use_bone_envelopes, mod.use_deform_preserve_volume = arm, True, False, False
    # --- head hierarchy rides the HeadBone (no deformation: face, lips, visor and their morphs untouched)
    ht = obj("HeadTrack")
    bone_parent(ht, arm, "HeadBone")
    # --- held drink: socket on the +X hand carrying the original DrinkRig (Box, Straw, Liquid) in its authored hold
    sock = bpy.data.objects.get("HeldDrinkSocket") or bpy.data.objects.new("HeldDrinkSocket", None)
    if sock.name not in scene().collection.objects:
        scene().collection.objects.link(sock)
    sock.empty_display_type, sock.empty_display_size = "ARROWS", 0.12
    sock.parent = None
    sock.matrix_world = Bm
    update()
    bone_parent(sock, arm, "Hand.L")
    rig.parent = sock
    rig.parent_type = "OBJECT"
    rig.matrix_parent_inverse = Matrix.Identity(4)
    rig.matrix_basis = Matrix.Identity(4)
    update()
    err = max(abs(a - b) for ra, rb in zip(rig.matrix_world, Bm) for a, b in zip(ra, rb))
    assert err < 1e-4, f"DrinkRig moved by {err}"
    # --- markers
    for sfx, s in (("L", 1), ("R", -1)):
        ax = S(LM["ankle"], s)
        for k, off in SOLE_OFF.items():
            marker(f"{k}.{sfx}", (ax[0] + off[0], off[1], off[2]), arm, f"Toes.{sfx}" if k == "ToeTip" else f"Foot.{sfx}")
        marker(f"Grip.{sfx}", PALM[sfx], arm, f"Hand.{sfx}")
    pad = press_pad_point()
    marker("PressContact", pad, arm, "Hand.R", 0.04)
    arm["press_pad_rest"] = [float(v) for v in pad]
    for k, p in MOUTH.items():
        marker(k, p, arm, "HeadBone", 0.04)
    marker("HipCenter", SPINE["pelvis"], arm, "Pelvis", 0.06)
    g = bpy.data.objects.get("Ground") or bpy.data.objects.new("Ground", None)
    if g.name not in scene().collection.objects:
        scene().collection.objects.link(g)
    g.empty_display_type, g.empty_display_size = "PLAIN_AXES", 0.3
    g.parent = mascot
    g.matrix_parent_inverse = Matrix.Identity(4)
    g.location = (0.0, 0.0, FLOOR_Z)
    update()
    log("skinning + markers done")


def press_pad_point():
    """The actual outermost finger-pad vertex of the -X hand's middle finger (rigid Hand.R region)."""
    hand = obj("Hand")
    V = mesh_world_verts(hand)
    wr, tip = np.array(WRIST["R"]), np.array(HAND_TIP["R"])
    d = unit(tip - wr)
    m = (V[:, 0] <= 0) & (np.abs(V[:, 2] - tip[2]) < 0.045)
    P = V[m]
    along = (P - wr) @ d
    return tuple(P[np.argmax(along)])


# =========================================================================================== posing helpers
def rest_mat(arm, name):
    return arm.data.bones[name].matrix_local.copy()


def set_pose_abs(pb, M):
    update()
    pb.matrix = M


def set_local(pb, rest, d_world=None, q_world=None):
    """Bone-local location/rotation from a world-space offset / rotation about the bone head."""
    R = rest.to_3x3()
    Ri = R.inverted()
    if d_world is not None:
        pb.location = Ri @ V3(d_world)
    if q_world is not None:
        pb.rotation_quaternion = (Ri.to_quaternion() @ q_world @ R.to_quaternion()).normalized()


def key_pb(pb, f, loc=True, rot=True):
    if loc:
        pb.keyframe_insert("location", frame=f)
    if rot:
        pb.keyframe_insert("rotation_quaternion", frame=f)


def q_zyx(yaw=0.0, roll=0.0, pitch=0.0):
    return (Quaternion((0, 0, 1), yaw) @ Quaternion((0, 1, 0), roll) @ Quaternion((1, 0, 0), pitch)).normalized()


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    update()


def ensure_slot(adt, act, id_obj):
    if adt.action_slot is None:
        slot = act.slots[0] if len(act.slots) else act.slots.new(id_type=id_obj.id_type, name=id_obj.name)
        adt.action_slot = slot
    return adt.action_slot


def begin_clip(arm, name):
    adt = arm.animation_data or arm.animation_data_create()
    for t in [t for t in adt.nla_tracks if t.name == name]:
        adt.nla_tracks.remove(t)
    if name in bpy.data.actions and bpy.data.actions[name].users == 0:
        bpy.data.actions.remove(bpy.data.actions[name])
    act = bpy.data.actions.new(name)
    adt.action = act
    ensure_slot(adt, act, arm)
    reset_pose(arm)
    return act


def end_clip(arm, act, name, start):
    adt = arm.animation_data
    slot = adt.action_slot
    for fc in fcurves_of(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
    adt.action = None
    track = adt.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, int(start), act)
    try:
        strip.action_slot = slot
    except Exception:
        pass
    strip.extrapolation, strip.blend_type = "NOTHING", "REPLACE"
    reset_pose(arm)
    return strip


def fcurves_of(act):
    out = []
    for layer in act.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                out.extend(cb.fcurves)
    return out


def ik_foot_matrix(arm, sfx, ankle_pos, yaw=0.0, pitch=0.0):
    rest = rest_mat(arm, f"IK_Foot.{sfx}")
    R = rest.to_3x3().to_4x4()
    return Matrix.Translation(V3(ankle_pos)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(pitch, 4, "X") @ R


def ik_hand_matrix(arm, sfx, wrist_pos, extra_q=None):
    rest = rest_mat(arm, f"IK_Hand.{sfx}")
    R = rest.to_3x3().to_4x4()
    M = Matrix.Translation(V3(wrist_pos))
    if extra_q is not None:
        M = M @ extra_q.to_matrix().to_4x4()
    return M @ R


def stance_pitch(v):
    """Foot pitch through the stance (v = 0 heel strike .. 1 toe-off): heel roll, flat sole, toe-off roll."""
    if v < 0.12:
        return math.radians(-10.0) * (1.0 - sss(v / 0.12))
    if v < 0.70:
        return 0.0
    return math.radians(26.0) * sss((v - 0.70) / 0.30)


def pivot_pose(y_ref, p, lift=0.0):
    """Ankle (dy, dz, pitch) for a foot whose floor contact point sits at offset y_ref from the rest ankle: p > 0 rolls about
    the floor-level Toes joint, p < 0 about the heel floor point, so the contact point itself never slides."""
    if p > 0:
        oy, oz = BALL_OFF
    elif p < 0:
        oy, oz = HEEL_OFF
    else:
        return y_ref, lift, 0.0
    piv_y = y_ref + oy
    ay = piv_y - (oy * math.cos(p) - oz * math.sin(p))
    az = 0.0 - (oy * math.sin(p) + oz * math.cos(p)) + oz
    return ay, az + lift, p


def hermite(u, p0, m0, p1, m1):
    """Cubic Hermite on [0, 1]: end values p0 / p1, end slopes m0 / m1 per unit u."""
    u2, u3 = u * u, u * u * u
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1


def walk_speed():
    return WALK["stride"] / (WALK["frames"] / FPS)


def quintic(w, p0, m0, p1, m1):
    """Quintic Hermite on [0, 1]: end values p0 / p1, end slopes m0 / m1 per unit w and ZERO end accelerations, so a foot
    leaves and lands with the floor's velocity and no velocity kink while its markers are still within the floor band."""
    w3, w4, w5 = w ** 3, w ** 4, w ** 5
    return (p0 * (1 - 10 * w3 + 15 * w4 - 6 * w5) + m0 * (w - 6 * w3 + 8 * w4 - 3 * w5)
            + p1 * (10 * w3 - 15 * w4 + 6 * w5) + m1 * (-4 * w3 + 7 * w4 - 3 * w5))


def swing_lift(H, u):
    """Swing lift: brisk take-off (sin, the toe leaves the floor band within one frame) blending C1 at the apex into a soft
    landing (sin^2: zero vertical speed at touchdown, no stamp)."""
    s_ = math.sin(math.pi * u)
    return H * (s_ if u < 0.5 else s_ * s_)


def foot_cycle(phi, S_len, D, H):
    """In-place walk: (ankle y offset, ankle z offset, pitch) relative to the flat rest ankle; -y is forward.
    Stance: the foot moves backward at exactly the floor speed, rolling heel (pivot = heel floor point) -> flat -> toes
    (pivot = the floor-level Toes joint).  Swing: a quintic whose end slopes equal the stance slope (the foot leaves and
    lands at floor speed: no stamp-and-drag), a brisk-take-off / soft-landing lift (swing_lift) and a smooth
    26 -> -10 deg pitch blend."""
    stance = S_len * D
    k = (1.0 - D) / D
    if phi < D:
        v = phi / D
        return pivot_pose(-stance / 2 + stance * v, stance_pitch(v), 0.0)
    u = (phi - D) / (1 - D)
    e = (1.0 + k) * (10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5) - k * u
    pe = sss(u)
    p = math.radians(26.0) * (1.0 - pe) + math.radians(-10.0) * pe
    return pivot_pose(stance / 2 - stance * e, p, swing_lift(H, u))


def walk_body_pose(phi):
    """Pelvis / Chest motion of the walk at cycle phase phi."""
    bob = -0.025 * math.cos(4 * math.pi * (phi - 0.05))
    sway = 0.03 * math.cos(2 * math.pi * (phi - 0.30))
    yaw = math.radians(-5.0) * math.cos(2 * math.pi * phi)
    roll = math.radians(-2.5) * math.sin(2 * math.pi * (phi - 0.05))
    return {"pelvis_loc": (sway, 0.0, bob), "pelvis_rot": (yaw, roll, math.radians(2.0)),
            "chest_rot": (math.radians(3.5) * math.cos(2 * math.pi * phi), -0.6 * roll, math.radians(3.0))}


def apply_body_pose(arm, pose, k=1.0):
    """Apply a walk body pose scaled by k (1 = exact cycle pose, 0 = rest)."""
    pel, chest = arm.pose.bones["Pelvis"], arm.pose.bones["Chest"]
    y, r, p = pose["pelvis_rot"]
    set_local(pel, rest_mat(arm, "Pelvis"), tuple(k * v for v in pose["pelvis_loc"]), q_zyx(yaw=k * y, roll=k * r, pitch=k * p))
    y, r, p = pose["chest_rot"]
    set_local(chest, rest_mat(arm, "Chest"), None, q_zyx(yaw=k * y, roll=k * r, pitch=k * p))
    return pel, chest


def key_foot(arm, sfx, ay, az, p, f):
    """Key the foot IK target (ankle offset ay / az from rest, pitch p) and the flat-toes counter-rotation at frame f."""
    ankle = S(LM["ankle"], 1 if sfx == "L" else -1)
    pb = arm.pose.bones[f"IK_Foot.{sfx}"]
    set_pose_abs(pb, ik_foot_matrix(arm, sfx, (ankle[0], ankle[1] + ay, ankle[2] + az), 0.0, p))
    key_pb(pb, f)
    toes = arm.pose.bones[f"Toes.{sfx}"]
    set_local(toes, rest_mat(arm, f"Toes.{sfx}"), None, q_zyx(pitch=-p if p > 0 else 0.0))
    key_pb(toes, f, loc=False)


def walk_start_curve():
    """WalkStart placement advance d(u): standing (speed 0) -> the cycle's phase-0 pose at the walking speed."""
    T = WALK_START["frames"] / FPS
    stance = WALK["stride"] * WALK["duty"]
    D0 = -stance / 2 + stance * (0.5 / WALK["duty"])          # right-foot offset at cycle phase 0 (its stance v = 0.5 / duty)
    return T, D0, (lambda u: hermite(u, 0.0, 0.0, D0, walk_speed() * T))


def walk_stop_curve():
    """WalkStop placement advance d(u): the cycle's phase-0 pose at the walking speed -> standing (speed 0)."""
    T = WALK_STOP["frames"] / FPS
    D1 = WALK["stride"] * WALK["duty"] / 2                      # left foot: heel-strike offset -stance/2 -> 0
    return T, D1, (lambda u: hermite(u, 0.0, walk_speed() * T, D1, 0.0))


def walk_stop_liftoff():
    """(u_off, body speed at u_off): the moment the right foot's stance reaches v = 1 during WalkStop."""
    T, D1, dist = walk_stop_curve()
    stance = WALK["stride"] * WALK["duty"]
    y0_R = -stance / 2 + stance * (0.5 / WALK["duty"])
    adv = stance / 2 - y0_R
    lo, hi = 0.0, 1.0
    for _ in range(60):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if dist(mid) < adv else (lo, mid)
    u_off = (lo + hi) / 2
    v_off = (dist(min(1.0, u_off + 1e-4)) - dist(max(0.0, u_off - 1e-4))) / (2e-4 * T)
    return u_off, v_off


# =========================================================================================== stage: clips
def author_idle(arm, start, T=72):
    act = begin_clip(arm, "Idle")
    pel, chest = arm.pose.bones["Pelvis"], arm.pose.bones["Chest"]
    rp, rc = rest_mat(arm, "Pelvis"), rest_mat(arm, "Chest")
    for i in range(0, T + 1, 2):
        f = start + i
        u = i / T
        scene().frame_set(f)
        set_local(pel, rp, (0.012 * math.sin(2 * math.pi * u), 0.0, -0.004 * (1 - math.cos(2 * math.pi * u))),
                  q_zyx(roll=math.radians(0.5) * math.sin(2 * math.pi * u)))
        set_local(chest, rc, None, q_zyx(pitch=math.radians(0.9) * (1 - math.cos(2 * math.pi * u)) / 2,
                                         yaw=math.radians(0.6) * math.sin(2 * math.pi * u)))
        key_pb(pel, f)
        key_pb(chest, f, loc=False)
    for sfx in ("L", "R"):
        pb = arm.pose.bones[f"IK_Foot.{sfx}"]
        set_pose_abs(pb, ik_foot_matrix(arm, sfx, S(LM["ankle"], 1 if sfx == "L" else -1)))
        key_pb(pb, start)
        key_pb(pb, start + T)
    return end_clip(arm, act, "Idle", start)


def author_walk(arm, start):
    T, S_len, D, H = WALK["frames"], WALK["stride"], WALK["duty"], WALK["lift"]
    act = begin_clip(arm, "WalkCycle")
    pel, chest = arm.pose.bones["Pelvis"], arm.pose.bones["Chest"]
    rp, rc = rest_mat(arm, "Pelvis"), rest_mat(arm, "Chest")
    for i in range(T + 1):
        f = start + i
        phi = (i % T) / T
        scene().frame_set(f)
        pel, chest = apply_body_pose(arm, walk_body_pose(phi))
        key_pb(pel, f)
        key_pb(chest, f, loc=False)
        for sfx, off in (("L", 0.0), ("R", 0.5)):
            key_foot(arm, sfx, *foot_cycle((phi + off) % 1.0, S_len, D, H), f)
    strip = end_clip(arm, act, "WalkCycle", start)
    for fc in fcurves_of(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    return strip


def author_walk_start(arm, start):
    """Standing -> WalkCycle phase 0 (left heel strike). The right foot stays planted while the placement node advances
    d(u) (contract rootDistanceByFrame); the left foot takes a first, shorter step and lands moving at floor speed."""
    N = WALK_START["frames"]
    T, D0, dist = walk_start_curve()
    stance = WALK["stride"] * WALK["duty"]
    act = begin_clip(arm, "WalkStart")
    body0 = walk_body_pose(0.0)
    for i in range(N + 1):
        f = start + i
        u = i / N
        scene().frame_set(f)
        pel, chest = apply_body_pose(arm, body0, sss(u))
        key_pb(pel, f)
        key_pb(chest, f, loc=False)
        d = dist(u)
        key_foot(arm, "R", *pivot_pose(d, stance_pitch((d + stance / 2) / stance), 0.0), f)          # planted, rolling into toe-off
        y = quintic(u, 0.0, 0.0, -stance / 2, walk_speed() * T)                                      # first step, lands at floor speed
        key_foot(arm, "L", *pivot_pose(y, math.radians(-10.0) * sss(u), swing_lift(WALK_START["lift"], u)), f)
    strip = end_clip(arm, act, "WalkStart", start)
    for fc in fcurves_of(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    return strip


def author_walk_stop(arm, start):
    """WalkCycle phase 0 -> standing. The left foot (just landed) stays planted while the placement node decelerates along
    d(u); the right foot finishes its toe-off roll, swings forward and settles flat beside the left foot as the body stops."""
    N = WALK_STOP["frames"]
    T, D1, dist = walk_stop_curve()
    stance = WALK["stride"] * WALK["duty"]
    y0_R = -stance / 2 + stance * (0.5 / WALK["duty"])
    u_off, v_off = walk_stop_liftoff()
    act = begin_clip(arm, "WalkStop")
    body0 = walk_body_pose(0.0)
    for i in range(N + 1):
        f = start + i
        u = i / N
        scene().frame_set(f)
        pel, chest = apply_body_pose(arm, body0, 1.0 - sss(u))
        key_pb(pel, f)
        key_pb(chest, f, loc=False)
        d = dist(u)
        y = -stance / 2 + d                                                                          # left foot: heel strike -> flat, planted
        key_foot(arm, "L", *pivot_pose(y, stance_pitch((y + stance / 2) / stance), 0.0), f)
        if u <= u_off:                                                                               # right foot: finish the toe-off roll
            y = y0_R + d
            key_foot(arm, "R", *pivot_pose(y, stance_pitch((y + stance / 2) / stance), 0.0), f)
        else:                                                                                        # then swing up beside the left foot
            w = (u - u_off) / (1.0 - u_off)
            y = quintic(w, stance / 2, v_off * T * (1.0 - u_off), 0.0, 0.0)
            key_foot(arm, "R", *pivot_pose(y, math.radians(26.0) * (1.0 - sss(w)), swing_lift(WALK_STOP["lift"], w)), f)
    strip = end_clip(arm, act, "WalkStop", start)
    for fc in fcurves_of(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    return strip


def author_turn(arm, name, start, angle_deg, T=32):
    A = math.radians(angle_deg)
    act = begin_clip(arm, name)
    root, pel, chest = arm.pose.bones["Root"], arm.pose.bones["Pelvis"], arm.pose.bones["Chest"]
    rr, rp, rc = rest_mat(arm, "Root"), rest_mat(arm, "Pelvis"), rest_mat(arm, "Chest")
    inner = "L" if A > 0 else "R"
    windows = {inner: (0.05, 0.50), ("R" if inner == "L" else "L"): (0.52, 0.95)}
    centre = Vector((0.0, 0.0, 0.0))            # Root joint yaw axis (x = 0, y = 0)
    for i in range(T + 1):
        f = start + i
        u = i / T
        scene().frame_set(f)
        yaw = A * sss((u - 0.06) / 0.84)
        set_local(root, rr, None, Quaternion((0, 0, 1), yaw))
        key_pb(root, f, loc=False)
        w0, w1 = windows[inner]
        w2, w3 = windows["R" if inner == "L" else "L"]
        sway = 0.0
        if w0 <= u <= w1:
            sway = -(1 if inner == "L" else -1) * 0.035 * math.sin(math.pi * (u - w0) / (w1 - w0))
        elif w2 <= u <= w3:
            sway = (1 if inner == "L" else -1) * 0.035 * math.sin(math.pi * (u - w2) / (w3 - w2))
        lean = math.radians(2.0) * math.sin(math.pi * u)          # eased in/out: the clip starts and ends in the (yawed) rest pose
        set_local(pel, rp, (sway, 0.0, -0.02 * math.sin(math.pi * u)), q_zyx(pitch=lean))
        set_local(chest, rc, None, q_zyx(yaw=0.12 * A * math.sin(math.pi * u), pitch=lean))
        key_pb(pel, f)
        key_pb(chest, f, loc=False)
        for sfx, s in (("L", 1), ("R", -1)):
            a0, a1 = windows[sfx]
            ankle = V3(S(LM["ankle"], s))
            if u < a0:
                e, lift = 0.0, 0.0
            elif u > a1:
                e, lift = 1.0, 0.0
            else:
                ul = (u - a0) / (a1 - a0)
                e = sss(ul)
                lift = 0.10 * math.sin(math.pi * ul)
            ang = A * e
            pitch = math.radians(6.0) * math.sin(math.pi * e) if lift > 0 else 0.0
            pos = centre + Matrix.Rotation(ang, 3, "Z") @ (ankle - centre)
            pos.z += lift + max(0.0, 0.80 * math.sin(pitch))          # the toe tip (0.74 ahead of the ankle) clears the floor
            pb = arm.pose.bones[f"IK_Foot.{sfx}"]
            set_pose_abs(pb, ik_foot_matrix(arm, sfx, pos, ang, pitch))
            key_pb(pb, f)
    strip = end_clip(arm, act, name, start)
    for fc in fcurves_of(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    return strip


PALM_REST = {"L": (-1.0, 0.0, 0.0), "R": (1.0, 0.0, 0.0)}      # palm normals at rest (facing the carton)
PALM_PRESS = (0.0, -0.35, -0.94)                                # palm down, slightly toward the key


def frame_rotation(d_from, n_from, d_to, n_to):
    """Rotation taking direction d_from->d_to and (orthogonalised) normal n_from->n_to."""
    def frame(d, n):
        d = unit(d)
        n = unit(np.asarray(n, float) - (np.asarray(n, float) @ d) * d)
        return np.stack([d, n, np.cross(d, n)], 1)
    R = frame(d_to, n_to) @ frame(d_from, n_from).T
    return Matrix(R.tolist()).to_quaternion()


def hand_pose_for_contact(arm, sfx, contact, finger_dir, palm_normal, pad=None):
    """IK target matrix placing `pad` (a point rigid with the hand, rest world coordinates; default = the fingertip, i.e. the
    hand bone tail) exactly at `contact`, with the given finger direction and palm normal."""
    wr, tip = np.array(WRIST[sfx]), np.array(HAND_TIP[sfx])
    pad = tip if pad is None else np.asarray(pad, float)
    d = unit(finger_dir)
    q = frame_rotation(tip - wr, PALM_REST[sfx], d, palm_normal)
    R = np.array(q.to_matrix())
    return ik_hand_matrix(arm, sfx, np.asarray(contact, float) - R @ (pad - wr), q)


def press_pad_rest(arm):
    """Rest position of the PressContact marker (the real outermost finger-pad vertex), stored by skin_meshes()."""
    return np.array(arm["press_pad_rest"], float)


def press_target(arm, point):
    return hand_pose_for_contact(arm, "R", point, PRESS_KEY["dir"], PALM_PRESS, press_pad_rest(arm))


def author_press(arm, start, T=48):
    act = begin_clip(arm, "Press")
    chest, hand = arm.pose.bones["Chest"], arm.pose.bones["IK_Hand.R"]
    rc = rest_mat(arm, "Chest")
    P = np.array(PRESS_KEY["contact"])
    n = unit(PRESS_KEY["normal"])
    rest_hand = rest_mat(arm, "IK_Hand.R")
    keys = [(0, None, 0.0), (16, P + 0.06 * n, -8.0), (19, P, -8.0), (22, P - PRESS_KEY["travel"] * n, -8.5), (26, P - PRESS_KEY["travel"] * n, -8.5),
            (29, P, -8.0), (34, P + 0.06 * n, -5.0), (48, None, 0.0)]
    for i, point, cyaw in keys:
        f = start + i
        scene().frame_set(f)
        set_local(chest, rc, None, q_zyx(yaw=math.radians(cyaw)))
        key_pb(chest, f, loc=False)
        set_pose_abs(hand, rest_hand if point is None else press_target(arm, point))
        key_pb(hand, f)
    return end_clip(arm, act, "Press", start)


def author_pickup(arm, start, T=48):
    act = begin_clip(arm, "Pickup")
    pel, chest, drink = arm.pose.bones["Pelvis"], arm.pose.bones["Chest"], arm.pose.bones["CTRL_Drink"]
    rp, rc, rd = rest_mat(arm, "Pelvis"), rest_mat(arm, "Chest"), rest_mat(arm, "CTRL_Drink")
    d0 = rd.translation.copy()
    keys = [(0, (0, 0, 0), 0.0, d0, 0.0), (12, (0, -0.02, -0.10), 12.0, Vector((0.05, -1.10, -0.95)), 8.0),
            (20, (0, -0.05, -0.30), 26.0, Vector((-0.08, -1.32, -1.62)), 15.0), (24, (0, -0.05, -0.30), 26.0, Vector((-0.08, -1.32, -1.62)), 15.0),
            (34, (0, -0.02, -0.12), 10.0, Vector((0.0, -1.05, -0.95)), 6.0), (48, (0, 0, 0), 0.0, d0, 0.0)]
    for i, poff, cpitch, dpos, dpitch in keys:
        f = start + i
        scene().frame_set(f)
        set_local(pel, rp, poff, q_zyx(pitch=math.radians(cpitch * 0.3)))
        key_pb(pel, f)
        set_local(chest, rc, None, q_zyx(pitch=math.radians(cpitch)))
        key_pb(chest, f, loc=False)
        M = Matrix.Translation(dpos) @ Matrix.Rotation(math.radians(dpitch), 4, "X") @ rd.to_3x3().to_4x4()
        set_pose_abs(drink, M)
        key_pb(drink, f)
    for sfx, s in (("L", 1), ("R", -1)):
        pb = arm.pose.bones[f"IK_Foot.{sfx}"]
        set_pose_abs(pb, ik_foot_matrix(arm, sfx, S(LM["ankle"], s)))
        key_pb(pb, start)
        key_pb(pb, start + T)
    return end_clip(arm, act, "Pickup", start)


RELEASED_WRIST_R = (-0.56, -0.80, -0.30)      # relaxed empty right hand near the chest while the left hand tosses the carton


def author_discard(arm, start, T=36):
    """One-handed toss: the +X (left) hand carries the carton out and away, the -X (right) hand releases it at the
    wind-up, rests near the chest and only returns to the carton when it is back in the hold pose."""
    act = begin_clip(arm, "Discard")
    pel, chest, drink = arm.pose.bones["Pelvis"], arm.pose.bones["Chest"], arm.pose.bones["CTRL_Drink"]
    rp, rc, rd = rest_mat(arm, "Pelvis"), rest_mat(arm, "Chest"), rest_mat(arm, "CTRL_Drink")
    d0 = rd.translation.copy()
    keys = [(0, Vector((0, 0, 0)), 0.0, 0.0, 0.0), (8, Vector((0.25, 0.10, 0.25)), 20.0, 12.0, -0.02),
            (14, Vector((0.75, -0.55, 0.35)), -10.0, -14.0, 0.03), (20, Vector((0.95, -0.70, 0.20)), -18.0, -10.0, 0.03),
            (36, Vector((0, 0, 0)), 0.0, 0.0, 0.0)]
    for i, doff, dyaw, cyaw, sway in keys:
        f = start + i
        scene().frame_set(f)
        set_local(pel, rp, (sway, 0.0, 0.0), q_zyx(yaw=math.radians(cyaw * 0.3)))
        key_pb(pel, f)
        set_local(chest, rc, None, q_zyx(yaw=math.radians(cyaw)))
        key_pb(chest, f, loc=False)
        M = Matrix.Translation(d0 + doff) @ Matrix.Rotation(math.radians(dyaw), 4, "Z") @ rd.to_3x3().to_4x4()
        set_pose_abs(drink, M)
        key_pb(drink, f)
    # the right hand's IK target is a child of CTRL_Drink: key it EVERY frame in world space so it stays released
    hand = arm.pose.bones["IK_Hand.R"]
    hold, rel = np.array(WRIST["R"], float), np.array(RELEASED_WRIST_R, float)
    for i in range(T + 1):
        f = start + i
        scene().frame_set(f)                      # evaluates the drink's interpolated pose for this frame
        w = sss(i / 7.0) if i <= 28 else 1.0 - sss((i - 28) / 8.0)
        set_pose_abs(hand, ik_hand_matrix(arm, "R", hold * (1.0 - w) + rel * w, Quaternion((0, 0, 1), math.radians(-25.0) * w)))
        key_pb(hand, f)
    for sfx, s in (("L", 1), ("R", -1)):
        pb = arm.pose.bones[f"IK_Foot.{sfx}"]
        set_pose_abs(pb, ik_foot_matrix(arm, sfx, S(LM["ankle"], s)))
        key_pb(pb, start)
        key_pb(pb, start + T)
    return end_clip(arm, act, "Discard", start)


def author_siplift(arm, start, T=40):
    act = begin_clip(arm, "SipLift")
    drink = arm.pose.bones["CTRL_Drink"]
    rd = rest_mat(arm, "CTRL_Drink")
    d0 = rd.translation.copy()
    keys = [(0, Vector((0, 0, 0)), 0.0), (14, Vector((0.0, -0.03, 0.30)), -22.0), (26, Vector((0.0, -0.03, 0.30)), -22.0), (40, Vector((0, 0, 0)), 0.0)]
    for i, doff, pitch in keys:
        f = start + i
        scene().frame_set(f)
        M = Matrix.Translation(d0 + doff) @ Matrix.Rotation(math.radians(pitch), 4, "X") @ rd.to_3x3().to_4x4()
        set_pose_abs(drink, M)
        key_pb(drink, f)
    return end_clip(arm, act, "SipLift", start)


def move_sip_tracks(start):
    """Original Sip actions (HeadSquash, Visor, Head/Lips/Box/Hand/Liquid shape keys) -> NLA tracks named Sip."""
    ids = [obj("HeadSquash"), obj("Visor")] + [obj(n).data.shape_keys for n in ("Head", "Lips", "Box", "Hand", "Liquid")]
    moved = []
    for idb in ids:
        adt = idb.animation_data
        if adt is None:
            continue
        existing = [(s.action, s.action_slot) for t in adt.nla_tracks if t.name == "Sip" for s in t.strips if s.action]
        for t in [t for t in adt.nla_tracks if t.name == "Sip"]:
            adt.nla_tracks.remove(t)
        if adt.action is not None:                 # first run: the original action is still the active one
            act, slot = adt.action, adt.action_slot
            adt.action = None
        elif existing:                             # rerun in the same session: re-create the track from the moved action
            act, slot = existing[0]
        else:
            continue
        track = adt.nla_tracks.new()
        track.name = "Sip"
        strip = track.strips.new("Sip", int(start), act)
        try:
            strip.action_slot = slot
        except Exception:
            pass
        strip.extrapolation, strip.blend_type = "NOTHING", "REPLACE"
        moved.append((idb.name, act.name, [strip.frame_start, strip.frame_end]))
    return moved


def author_sip(arm, start, T=104):
    """Carton follows the original head lean exactly as it did when DrinkRig lived under HeadSquash."""
    act = begin_clip(arm, "Sip")
    drink = arm.pose.bones["CTRL_Drink"]
    hs = obj("HeadSquash")
    rd = rest_mat(arm, "CTRL_Drink")
    inv_mascot = obj("Mascot").matrix_world.inverted()
    scene().frame_set(0)                       # no strip active: HeadSquash at its authored rest, bones at rest
    reset_rest_state()
    hs_rest = inv_mascot @ hs.matrix_world     # HeadTrack world (pivot 0,0,0.03) with HeadSquash rest = identity
    for i in range(T):
        f = start + i
        scene().frame_set(f)
        hs_now = inv_mascot @ hs.matrix_world
        # the carton used to be a child of HeadSquash: apply the same head delta to the socket control
        set_pose_abs(drink, (hs_now @ hs_rest.inverted()) @ rd)
        key_pb(drink, f)
    return end_clip(arm, act, "Sip", start)


def author_clips():
    arm = arm_obj()
    for o in ("Hand", "Sleeves", "Base", "Legs", "Shorts"):
        for m in obj(o).modifiers:
            m.show_viewport = False            # faster depsgraph while keying
    out = {}
    out["Idle"] = author_idle(arm, CLIP_START["Idle"])
    out["WalkCycle"] = author_walk(arm, CLIP_START["WalkCycle"])
    out["WalkStart"] = author_walk_start(arm, CLIP_START["WalkStart"])
    out["WalkStop"] = author_walk_stop(arm, CLIP_START["WalkStop"])
    out["TurnLeft45"] = author_turn(arm, "TurnLeft45", CLIP_START["TurnLeft45"], 45)
    out["TurnRight45"] = author_turn(arm, "TurnRight45", CLIP_START["TurnRight45"], -45)
    out["TurnLeft90"] = author_turn(arm, "TurnLeft90", CLIP_START["TurnLeft90"], 90)
    out["TurnRight90"] = author_turn(arm, "TurnRight90", CLIP_START["TurnRight90"], -90)
    out["Press"] = author_press(arm, CLIP_START["Press"])
    out["Pickup"] = author_pickup(arm, CLIP_START["Pickup"])
    out["Discard"] = author_discard(arm, CLIP_START["Discard"])
    out["SipLift"] = author_siplift(arm, CLIP_START["SipLift"])
    moved = move_sip_tracks(CLIP_START["Sip"])
    out["Sip"] = author_sip(arm, CLIP_START["Sip"])
    for o in ("Hand", "Sleeves", "Base", "Legs", "Shorts"):
        for m in obj(o).modifiers:
            m.show_viewport = True
    reset_rest_state()
    log("clips authored:", {k: [v.frame_start, v.frame_end] for k, v in out.items()}, "sip tracks:", moved)
    return out


# =========================================================================================== pose snapshot
POSE_FRAMES = [("Idle", 36), ("WalkCycle", 8), ("WalkCycle", 22), ("WalkStart", 7), ("WalkStop", 10), ("TurnRight90", 16), ("TurnLeft45", 24), ("Press", 22), ("Pickup", 22),
               ("Discard", 14), ("SipLift", 20), ("Sip", 52)]


def evaluated_world_verts(o, dg):
    """Vertices of the evaluated (shape keys + armature) object in world space."""
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3).astype(np.float64)
    M = np.array(ev.matrix_world, dtype=np.float64)
    ev.to_mesh_clear()
    return co @ M[:3, :3].T + M[:3, 3]


def snapshot_poses(frames=POSE_FRAMES):
    """Blender-evaluated world-space vertices of every mesh under Mascot at a few clip frames (plus the rest positions).
    validate_frog_rig.py re-skins the exported GLB on the CPU (glTF linear blend skinning) and must reproduce these."""
    os.makedirs(CHECK16_DIR, exist_ok=True)
    meshes = [o for o in tree(obj("Mascot")) if o.type == "MESH"]
    out = {"fps": np.array([FPS], float)}
    reset_rest_state()
    for o in meshes:
        out["rest|" + o.name] = mesh_world_verts(o)
    for clip, i in frames:
        scene().frame_set(CLIP_START[clip] + i)
        dg = bpy.context.evaluated_depsgraph_get()
        for o in meshes:
            out[f"{clip}|{i}|{o.name}"] = evaluated_world_verts(o, dg)
    reset_rest_state()
    np.savez_compressed(POSE_NPZ, **out)
    log("pose snapshot", POSE_NPZ, len(out), "arrays")
    return POSE_NPZ


# =========================================================================================== rest state / metadata
def reset_rest_state():
    sc = scene()
    sc.frame_set(0)
    arm = bpy.data.objects.get(ARM_NAME)
    if arm:
        reset_pose(arm)
    rt = obj("Mascot").get("rest_transforms")
    if rt:
        hs, vi = obj("HeadSquash"), obj("Visor")
        hs.location, hs.rotation_euler, hs.scale = rt["HeadSquash"]["loc"], rt["HeadSquash"]["rot"], rt["HeadSquash"]["scale"]
        vi.location, vi.rotation_euler = rt["Visor"]["loc"], rt["Visor"]["rot"]
    for o in bpy.data.objects:
        if o.type == "MESH" and o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks[1:]:
                kb.value = 0.0
    update()


def clip_meta():
    T = WALK["frames"]
    D = WALK["duty"]
    cyc = T / FPS
    return {
        "Idle": {"loop": True, "frames": 72, "durationSeconds": 72 / FPS, "owns": ["Pelvis", "Chest", "feet IK (planted)"],
                 "events": {}},
        "WalkCycle": {"loop": True, "frames": T, "durationSeconds": cyc, "inPlace": True,
                      "strideLength": WALK["stride"], "speed": WALK["stride"] / cyc,
                      "contacts": {"L": [[0.0, D * cyc]], "R": [[0.5 * cyc, cyc], [0.0, (D - 0.5) * cyc]]},
                      "contactNote": "some part of the foot is on the ground during each contact interval; the pivot rolls heel -> flat sole -> toes",
                      "contactPivots": {"heelStrike": "Heel.* (floor point behind the ankle)", "flat": "Sole.* (whole sole)",
                                        "toeOff": "Toes.* joint with the toes counter-rotated flat: ToeTip.* stays planted until footUp"},
                      "noSlip": "every Sole/Heel/ToeTip marker that touches the floor moves at exactly -speed along +Z (validated at 60 Hz)",
                      "rollPhases": {"heelStrike": [0.0, 0.12], "flat": [0.12, 0.70], "toeOff": [0.70, 1.0], "unit": "fraction of the stance interval"},
                      "swingLift": WALK["lift"], "rootDistanceByFrame": [round(i * WALK["stride"] / T, 5) for i in range(T + 1)],
                      "events": {"footDown.L": 0.0, "footUp.L": D * cyc, "footDown.R": 0.5 * cyc, "footUp.R": (D - 0.5) * cyc},
                      "owns": ["Pelvis", "Chest", "Thigh/Shin/Foot/Toes x2 (via feet IK)"],
                      "runtime": "translate the placement node forward (local +Z glTF) by speed*dt while playing; Root joint stays at rest"},
        "WalkStart": {"loop": False, "frames": WALK_START["frames"], "durationSeconds": WALK_START["frames"] / FPS, "inPlace": True,
                      "rootDistanceByFrame": [round(walk_start_curve()[2](i / WALK_START["frames"]), 5) for i in range(WALK_START["frames"] + 1)],
                      "speedStart": 0.0, "speedEnd": WALK["stride"] / cyc, "endsAtCyclePhase": 0.0,
                      "contacts": {"R": [[0.0, WALK_START["frames"] / FPS]], "L": []},
                      "events": {"footUp.L": 0.0, "footDown.L": WALK_START["frames"] / FPS},
                      "owns": ["Pelvis", "Chest", "both legs via feet IK"],
                      "runtime": "advance the placement node by rootDistanceByFrame (interpolate by clip time) along local +Z; on the last frame switch to WalkCycle at phase 0 (identical pose) and continue at speed*t"},
        "WalkStop": {"loop": False, "frames": WALK_STOP["frames"], "durationSeconds": WALK_STOP["frames"] / FPS, "inPlace": True,
                     "rootDistanceByFrame": [round(walk_stop_curve()[2](i / WALK_STOP["frames"]), 5) for i in range(WALK_STOP["frames"] + 1)],
                     "speedStart": WALK["stride"] / cyc, "speedEnd": 0.0, "startsAtCyclePhase": 0.0,
                     "contacts": {"L": [[0.0, WALK_STOP["frames"] / FPS]], "R": [[0.0, round(walk_stop_liftoff()[0] * WALK_STOP["frames"] / FPS, 4)]]},
                     "events": {"footUp.R": round(walk_stop_liftoff()[0] * WALK_STOP["frames"] / FPS, 4), "footDown.R": WALK_STOP["frames"] / FPS},
                     "owns": ["Pelvis", "Chest", "both legs via feet IK"],
                     "runtime": "enter from WalkCycle exactly at phase 0 (identical pose); advance the placement node by rootDistanceByFrame; ends standing in the rest pose"},
        "Press": {"loop": False, "frames": 48, "durationSeconds": 48 / FPS, "events": {"reachStart": 0.0, "preContact": 16 / FPS, "contact": 19 / FPS, "pressed": 22 / FPS, "release": 29 / FPS, "retracted": 48 / FPS},
                  "nominalKey": {"contact": gltf(PRESS_KEY["contact"]), "faceNormal": gltf(PRESS_KEY["normal"]), "travel": PRESS_KEY["travel"], "fingerDirection": gltf(PRESS_KEY["dir"])},
                  "owns": ["Chest (yaw)", "UpperArm.R/Forearm.R/Hand.R (via hand IK)"],
                  "runtime": "reference only for a nominal key; retarget Hand.R with IK (UpperArm.R/Forearm.R, elbow pole) so PressContact meets the real key face"},
        "Pickup": {"loop": False, "frames": 48, "durationSeconds": 48 / FPS, "events": {"bendStart": 0.0, "atTray": 20 / FPS, "catch": 22 / FPS, "liftStart": 24 / FPS, "settled": 48 / FPS},
                   "owns": ["Pelvis (drop)", "Chest (pitch)", "both arms via CTRL_Drink", "knees via planted feet IK"], "trayPoint": gltf((-0.08, -1.32, -1.62))},
        "Discard": {"loop": False, "frames": 36, "durationSeconds": 36 / FPS, "events": {"windup": 8 / FPS, "release": 16 / FPS, "followThrough": 20 / FPS, "settled": 36 / FPS},
                    "owns": ["Pelvis", "Chest", "both arms via CTRL_Drink"], "releaseVelocityHint": gltf((0.9, -0.7, 0.3))},
        "SipLift": {"loop": False, "frames": 40, "durationSeconds": 40 / FPS, "events": {"atMouth": 14 / FPS, "leave": 26 / FPS, "settled": 40 / FPS},
                    "owns": ["both arms via CTRL_Drink"], "socketLift": gltf((0.0, -0.03, 0.30)), "socketTiltDeg": -22,
                    "runtime": "reference for cans/bottles; solve both hands so the drink spout/strawTip meets MouthContact"},
        "Sip": {"loop": False, "frames": 104, "durationSeconds": 104 / FPS,
                "owns": ["HeadSquash rotation/scale", "Visor translation/rotation", "Head/Lips/Box/Hand/Liquid morph weights", "CTRL_Drink follows the head lean (both arms)"],
                "events": {}, "note": "original Sip tracks; the carton follows the authored HeadSquash lean exactly as before"},
    } | {name: {"loop": False, "frames": 32, "durationSeconds": 32 / FPS, "rootYawDeltaDeg": ang,
                "events": {"innerFootUp": 0.05 * 32 / FPS, "innerFootDown": 0.50 * 32 / FPS, "outerFootUp": 0.52 * 32 / FPS, "outerFootDown": 0.95 * 32 / FPS},
                "owns": ["Root (yaw)", "Pelvis", "Chest", "both legs via feet IK"],
                "runtime": "Root joint ends yawed by rootYawDeltaDeg; on completion add that yaw to the placement node and return Root to rest"}
         for name, ang in (("TurnLeft45", 45), ("TurnRight45", -45), ("TurnLeft90", 90), ("TurnRight90", -90))}


def rig_metadata():
    arm = arm_obj()
    bones = {}
    for b in arm.data.bones:
        if not b.use_deform:
            continue
        bones[b.name] = {"parent": b.parent.name if b.parent else "", "head": gltf(b.head_local), "tail": gltf(b.tail_local),
                         "length": round(float(b.length), 5)}
    roles = {"Root": "motion root (turn yaw only)", "Pelvis": "hip centre / gait", "Spine": "lower torso", "Chest": "upper torso, arm parent",
             "Neck": "neck", "HeadBone": "head controller parent (HeadTrack/HeadSquash/Head/Lips/Visor are rigid children)"}
    for sfx, side in (("L", "+X (character left, viewer right; holds the carton)"), ("R", "-X (character right, viewer left; presses keys)")):
        roles.update({f"Clavicle.{sfx}": f"clavicle {side}", f"UpperArm.{sfx}": f"upper arm {side}", f"Forearm.{sfx}": f"forearm {side}",
                      f"Hand.{sfx}": f"hand (rigid palm/fingers) {side}", f"Thigh.{sfx}": f"thigh {side}", f"Shin.{sfx}": f"shin {side}",
                      f"Foot.{sfx}": f"foot (ankle -> floor-level toe hinge) {side}", f"Toes.{sfx}": f"toes (hinge on the floor plane) {side}"})
    for k, v in roles.items():
        if k in bones:
            bones[k]["role"] = v
    markers = {}
    for o in bpy.data.objects:
        if o.type == "EMPTY" and o.parent_type == "BONE" and o.parent is arm and not o.name.startswith("DrinkRig"):
            markers[o.name] = {"parent": o.parent_bone, "rest": gltf(o.matrix_world.translation)}
    markers["Ground"] = {"parent": "Mascot", "rest": gltf((0, 0, FLOOR_Z))}
    markers["PressContact"]["normal"] = gltf(unit(np.array(HAND_TIP["R"]) - np.array(WRIST["R"])))
    markers["MouthContact"]["normal"] = gltf((0, -1, 0))
    markers["StrawMouth"]["normal"] = gltf((0, -1, 0))
    for sfx in ("L", "R"):
        markers[f"Sole.{sfx}"]["normal"] = gltf((0, 0, -1))
    poles = {}
    for sfx, s in (("L", 1), ("R", -1)):
        sh, el, wr = np.array(S(LM["shoulder"], s)), np.array(S(LM["elbow"], s)), np.array(WRIST[sfx])
        hip, knee, ankle = (np.array(S(LM[k], s)) for k in ("hip", "knee", "ankle"))
        poles[f"elbow.{sfx}"] = {"direction": gltf(unit(np.array(pole_position(sh, el, wr, 1.0)) - el)), "position": gltf(pole_position(sh, el, wr, 1.2)), "frame": "Mascot (rest); rotate with Chest"}
        poles[f"knee.{sfx}"] = {"direction": gltf((0, -1, 0)), "position": gltf((knee[0], knee[1] - 1.2, knee[2])), "frame": "foot forward axis; rotate with the foot yaw"}
    chains = {"armL": ["Clavicle.L", "UpperArm.L", "Forearm.L", "Hand.L"], "armR": ["Clavicle.R", "UpperArm.R", "Forearm.R", "Hand.R"],
              "legL": ["Thigh.L", "Shin.L", "Foot.L", "Toes.L"], "legR": ["Thigh.R", "Shin.R", "Foot.R", "Toes.R"],
              "spine": ["Root", "Pelvis", "Spine", "Chest", "Neck", "HeadBone"]}
    seg = {"armL": ("UpperArm.L", "Forearm.L"), "armR": ("UpperArm.R", "Forearm.R"), "legL": ("Thigh.L", "Shin.L"), "legR": ("Thigh.R", "Shin.R")}
    lengths = {k: round(sum(bones[n]["length"] for n in v), 5) for k, v in seg.items()}      # two-bone IK reach: shoulder->wrist, hip->ankle
    limits = {"elbow": [10, 140], "knee": [5, 125], "hipPitch": [-45, 75], "hipYaw": [-30, 30], "shoulderPitch": [-80, 160], "shoulderAbduct": [-20, 110],
              "wrist": [-40, 40], "anklePitch": [-30, 35], "toes": [-10, 45], "spineTotalBend": [-15, 30], "note": "practical ranges used in review (degrees), not enforced"}
    lo, hi = body_bounds(rest=True)
    mlo, mhi = motion_bounds()
    # Blender y -> glTF -z flips the ordering of that axis: take the elementwise min/max of the converted corners
    rlo, rhi = np.minimum(gltf(lo), gltf(hi)).tolist(), np.maximum(gltf(lo), gltf(hi)).tolist()
    mlo_g, mhi_g = np.minimum(gltf(mlo), gltf(mhi)).tolist(), np.maximum(gltf(mlo), gltf(mhi)).tolist()
    meta = {"version": RIG_VERSION, "generator": "scripts/frog/build_frog_rig.py", "sourceGlb": "assets/mascot.glb (b48f3455...)",
            "units": "original mascot units (upper body identical to assets/mascot.glb)", "fps": FPS,
            "axes": {"up": "+Y", "forward": "+Z (face)", "left": "+X", "note": "glTF; authored in Blender Z-up with the frog facing -Y"},
            "ground": {"y": FLOOR_Z, "node": "Ground", "soleTolerance": 0.01},
            "restBounds": {"min": rlo, "max": rhi, "note": "every mesh vertex of the frog at rest (glTF axes)"},
            "motionBounds": {"min": mlo_g, "max": mhi_g, "note": "rest bounds + all joints/markers over every clip, padded 0.45 (glTF axes)"},
            "skeleton": {"node": ARM_NAME, "joints": bones, "chains": chains, "chainLengths": lengths, "poles": poles, "limits": limits},
            "markers": markers,
            "meshes": {"skinned": ["Base", "Sleeves", "Hand", "Legs", "Shorts"], "rigid": {"Head": "HeadSquash", "Lips": "HeadSquash", "VisorFrame": "Visor", "VisorLenses": "Visor",
                       "Box": "DrinkRig", "Straw": "DrinkRig", "Liquid": "DrinkRig"},
                       "materialMap": {"Legs": "skin (same as Head/Hand)", "Shorts": "base (same as Base/Sleeves)"},
                       "maxInfluences": 4, "preserveVolume": False},
            "heldDrink": {"socket": "HeldDrinkSocket", "parentJoint": "Hand.L", "drinkRigLocal": "identity (DrinkRig is the socket's child in its authored rest hold)"},
            "clips": clip_meta(),
            "transitions": {"loops": ["Idle", "WalkCycle"], "startAtRest": ["Idle", "WalkStart", "Press", "Pickup", "Discard", "SipLift", "Sip", "TurnLeft45", "TurnRight45", "TurnLeft90", "TurnRight90"],
                            "endAtRest": ["WalkStop", "Press", "Pickup", "Discard", "SipLift", "Sip"],
                            "turnsEndAtYawedRest": "pose(end) == rest pose rotated by rootYawDeltaDeg about the Root axis (Ground x/z); on the last frame add that yaw to the placement node and drop the clip",
                            "walkEntry": "WalkStart (standing -> WalkCycle phase 0, identical poses at the switch) and WalkStop (WalkCycle phase 0 -> standing) keep every step planted; a plain ~0.2 s crossfade from Idle into WalkCycle (phase 0 = left heel strike, feet apart) remains a valid fallback",
                            "recommendedCrossfadeSeconds": 0.2},
            "locomotion": {"inPlace": True, "speed": WALK["stride"] / (WALK["frames"] / FPS), "strideLength": WALK["stride"],
                           "distanceModel": "placement advance = rootDistanceByFrame interpolated by clip time (every gait clip; for WalkCycle it equals speed*t)",
                           "sequence": "Idle -> WalkStart -> n x WalkCycle -> WalkStop -> Idle; total travel = 0.192 + n*0.96 + 0.288 (fit the remainder by scaling the cycle count/time)",
                           "headingResidual": "turn clips cover +/-45 and +/-90 deg; absorb a residual of up to 22.5 deg by yawing the placement node during the first half of the approach walk",
                           "floor": "all clips keep the soles on Ground.y; the placement node keeps y = 0 and only moves in x/z + yaw"},
            "runtimeOwned": ["Mascot placement (position/yaw)", "HeadTrack cursor look", "HeadSquash squash/lean outside Sip", "morph weights outside Sip", "BubbleRig", "drink swapping on HeldDrinkSocket", "IK retargeting of hands to real keys/drinks"]}
    return meta


def body_bounds(rest=True):
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)
    for o in tree(obj("Mascot")):
        if o.type == "MESH":
            V = mesh_world_verts(o)
            lo, hi = np.minimum(lo, V.min(0)), np.maximum(hi, V.max(0))
    return lo, hi


def motion_bounds():
    arm = arm_obj()
    sc = scene()
    lo, hi = body_bounds()
    pts = []
    for name, start in CLIP_START.items():
        frames = clip_meta()[name]["frames"]
        for f in range(start, start + frames + 1, 3):
            sc.frame_set(f)
            for pb in arm.pose.bones:
                if arm.data.bones[pb.name].use_deform:
                    pts.append(np.array(arm.matrix_world @ pb.head))
                    pts.append(np.array(arm.matrix_world @ pb.tail))
            for o in bpy.data.objects:
                if o.type == "EMPTY" and o.parent_type == "BONE":
                    pts.append(np.array(o.matrix_world.translation))
    reset_rest_state()
    P = np.array(pts)
    return np.minimum(lo, P.min(0) - 0.45), np.maximum(hi, P.max(0) + 0.45)


def write_metadata():
    meta = rig_metadata()
    arm = arm_obj()
    # ID properties cannot hold None or nested arrays, so the contract travels as one JSON string in the
    # Skeleton node extras (extras.rig_json) plus a version tag; the same JSON is written next to the .blend.
    arm["rig_version"] = RIG_VERSION
    arm["rig_json"] = json.dumps(meta, separators=(",", ":"))
    with open(RIG_JSON_OUT, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, indent=1)
    log("metadata written", RIG_JSON_OUT)
    return meta


# =========================================================================================== save / export
def remove_review_scene():
    """Drop the review-only imports (cabinet, original frog, floor, suns, camera) so the saved checkpoint only
    holds the authored asset; review_scene() rebuilds them in a few seconds."""
    coll = bpy.data.collections.get("Review")
    if coll is None:
        return
    for o in list(coll.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for o in list(bpy.data.objects):
        if o.name.startswith(("CabinetRig", "OriginalRig")):
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(coll)
    bpy.data.orphans_purge(do_recursive=True)
    REVIEW.clear()
    if "StillFront" in bpy.data.objects:
        scene().camera = bpy.data.objects["StillFront"]


def save_blend(path=BLEND_OUT):
    remove_review_scene()
    reset_rest_state()
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=False)
    log("saved", path, os.path.getsize(path), "bytes")


def export_selection():
    sel = tree(obj("Mascot")) + tree(obj("BubbleRig")) + [obj("HeroCam")]
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in sel:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = obj("Mascot")
    return sel


def replace_with_retries(tmp, path, tries=12, wait=2.5):
    """os.replace that survives a transient OneDrive / antivirus lock on the destination."""
    for n in range(tries):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if n == tries - 1:
                raise
            time.sleep(wait)


def export_glb(path=GLB_OUT):
    """Export to <path>.tmp first (the destination may be locked briefly by the OneDrive sync), then replace atomically.
    Build-only ID properties and the render resolution are restored even when the exporter raises."""
    reset_rest_state()
    sel = export_selection()
    m = obj("Mascot")
    saved = m["rest_transforms"].to_dict() if "rest_transforms" in m else None       # build-only; restored after the export
    if saved is not None:
        del m["rest_transforms"]
    arm = arm_obj()
    stash = {}
    for k in ("ik_calibration", "press_pad_rest"):
        if k in arm:
            v = arm[k]
            stash[k] = v.to_dict() if hasattr(v, "to_dict") else list(v)
            del arm[k]
    sc = scene()
    res = (sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage)
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1920, 1080, 100   # HeroCam yfov/aspect exactly as in assets/mascot.glb
    tmp = path[:-4] + ".export-tmp.glb" if path.lower().endswith(".glb") else path + ".tmp"   # the exporter forces a .glb suffix
    try:
        bpy.ops.export_scene.gltf(
        filepath=tmp, export_format="GLB", use_selection=True, export_apply=False, export_yup=True,
            export_texcoords=True, export_normals=True, export_materials="EXPORT", export_vertex_color="MATERIAL",
            export_image_format="AUTO", export_cameras=True, export_lights=False, export_extras=True,
            export_skins=True, export_all_influences=False, export_influence_nb=4, export_def_bones=True,
            export_armature_object_remove=False, export_rest_position_armature=True,
            export_morph=True, export_morph_normal=True, export_animations=True, export_animation_mode="NLA_TRACKS",
            export_force_sampling=True, export_frame_step=1, export_anim_slide_to_zero=True,
            export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=True,
            export_optimize_animation_keep_anim_object=False, export_try_sparse_sk=True, export_hierarchy_full_collections=False,
            export_all_vertex_colors=False)
        replace_with_retries(tmp, path)
    finally:
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = res
        if saved is not None:
            m["rest_transforms"] = saved
        for k, v in stash.items():
            arm[k] = v
        if os.path.exists(tmp):
            os.remove(tmp)
    reset_rest_state()
    log("exported", path, os.path.getsize(path), "bytes;", len(sel), "objects selected")
    return path


# =========================================================================================== review scene + renders
REVIEW = {}


def review_collection():
    coll = bpy.data.collections.get("Review")
    if coll is None:
        coll = bpy.data.collections.new("Review")
        scene().collection.children.link(coll)
    return coll


def review_scene():
    """Floor, suns, a review camera, the real cabinet (assets/vending-machine.glb, scaled 1.05, feet on the
    frog's floor) and the ORIGINAL frog (assets/mascot.glb) for A/B renders; everything in the Review collection,
    hidden by default and never exported."""
    coll = review_collection()
    sc = scene()
    for o in list(coll.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    me = bpy.data.meshes.new("ReviewFloor")
    me.from_pydata([(-40, -40, FLOOR_Z), (40, -40, FLOOR_Z), (40, 40, FLOOR_Z), (-40, 40, FLOOR_Z)], [], [(0, 1, 2, 3)])
    mat = bpy.data.materials.get("ReviewFloor") or bpy.data.materials.new("ReviewFloor")
    mat.use_nodes = True
    b = mat.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.42, 0.42, 0.44, 1)
    b.inputs["Roughness"].default_value = 0.92
    me.materials.append(mat)
    floor = bpy.data.objects.new("ReviewFloor", me)
    coll.objects.link(floor)
    cam = bpy.data.objects.new("ReviewCam", bpy.data.cameras.new("ReviewCam"))
    coll.objects.link(cam)
    cam.data.lens, cam.data.clip_end = 60, 200
    REVIEW["cam"] = cam
    for name, direction, energy, color, angle in (("RvKey", (-3.6, -4.6, 5.2), 2.4, (1.0, 0.953, 0.90), 8.0),
                                                  ("RvFill", (5.2, -1.3, 4.6), 0.8, (0.867, 0.91, 1.0), 25.0),
                                                  ("RvRim", (2.8, 4.6, 3.6), 1.2, (1, 1, 1), 10.0)):
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy, ld.color, ld.angle = energy, color, math.radians(angle)
        lo = bpy.data.objects.new(name, ld)
        coll.objects.link(lo)
        lo.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()
    # cabinet
    before = {o.name for o in bpy.data.objects}
    bpy.ops.import_scene.gltf(filepath=CABINET_GLB)
    new = [o for o in bpy.data.objects if o.name not in before]
    root = [o for o in new if o.parent is None]
    cab = bpy.data.objects.new("CabinetRig", None)
    coll.objects.link(cab)
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
        if o.parent is None:
            o.parent = cab
    for name in ("DrinkLibrary", "DispensedDrink"):
        o = bpy.data.objects.get(name)
        if o:
            for x in tree(o):
                x.hide_render = True
                x.hide_viewport = True
    cab.scale = (1.05, 1.05, 1.05)
    cab.location = (0.0, 0.0, FLOOR_Z + 2.80 * 1.05)
    REVIEW["cabinet"] = cab
    REVIEW["cabinet_objs"] = new
    # original frog (read-only import) for A/B
    before = {o.name for o in bpy.data.objects}
    bpy.ops.import_scene.gltf(filepath=ORIGINAL_GLB)
    new = [o for o in bpy.data.objects if o.name not in before]
    orig = bpy.data.objects.new("OriginalRig", None)
    coll.objects.link(orig)
    kept = []
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        if o.name.startswith(("ChatBubble", "BubbleRig", "HeroCam")):
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        coll.objects.link(o)
        if o.parent is None:
            o.parent = orig
        kept.append(o)
    REVIEW["original"] = orig
    REVIEW["original_objs"] = kept
    show_cabinet(False)
    show_original(False)
    sc.camera = cam
    update()
    log("review scene ready")


def verify_original_import():
    """Evidence that the imported assets/mascot.glb (review OriginalRig at the origin) matches the pre-rig source snapshot:
    per-mesh max nearest-vertex distance (quantised positions in the original GLB, so ~1e-4 is exact)."""
    from mathutils.kdtree import KDTree
    snap = np.load(SNAPSHOT_NPZ)
    orig = REVIEW["original"]
    orig.location = (0.0, 0.0, 0.0)
    update()
    out = {}
    for o in REVIEW["original_objs"]:
        if o.type != "MESH":
            continue
        base = o.name.split(".")[0]
        if base + "|V" not in snap.files:
            continue
        S = snap[base + "|V"]
        kd = KDTree(len(S))
        for i, v in enumerate(S):
            kd.insert(Vector(v), i)
        kd.balance()
        P = mesh_world_verts(o)
        d = max(kd.find(Vector(v))[2] for v in P)
        out[base] = {"importedVerts": int(len(P)), "snapshotVerts": int(len(S)), "maxNearestDist": round(float(d), 6)}
    log("original import vs snapshot:", out)
    return out


def render_sequence(clip, frames, views, res=(800, 1000), lens=60, samples=20, target=(0.0, 0.0, -0.75), dist=9.5, prefix=None):
    """Frames of one clip from several orbit views (name, azimuth, elevation); feet, hands and face stay in frame."""
    out = []
    show_cabinet(False)
    show_original(False)
    show_bubble(False)
    place_mascot()
    for i in frames:
        set_clip_frame(clip, i)
        for vname, az, el in views:
            out.append(render(f"{prefix or clip.lower()}-f{i:02d}-{vname}", orbit(target, dist, az, el), target, res, lens, samples))
    reset_rest_state()
    show_bubble(True)
    return out


def render_turn_at_cabinet(samples=24):
    """Turn toward the real cabinet in context: the frog starts facing the viewer, TurnRight90 brings it to face the cabinet
    standing on its right; the press scene then shows the settled press at the same cabinet."""
    out = []
    show_original(False)
    show_bubble(False)
    cab = REVIEW["cabinet"]
    show_cabinet(True)
    cab.location = (-3.0, 0.55, FLOOR_Z + 2.80 * 1.05)
    cab.rotation_euler = (0, 0, 0.62)
    place_mascot((2.2, -0.9, 0.0), 0.0)
    target = (-0.4, -0.2, -0.8)
    for i in (0, 8, 16, 24, 32):
        set_clip_frame("TurnRight90", i)
        out.append(render(f"turn-cabinet-f{i:02d}", orbit(target, 12.5, -20, 10), target, (1400, 1000), 50, samples))
    reset_rest_state()
    place_mascot()
    show_cabinet(False)
    show_bubble(True)
    return out


def render_review_set():
    """Everything a reviewer needs: A/B neutral, walk phases, turns, press/pickup/discard/sip sequences, skin stress,
    the settled press against the real cabinet and the desktop/phone compositions."""
    out = {"original_import": verify_original_import()}
    out["neutral"] = render_neutral_ab()
    out["walk"] = render_walk_frames()
    out["walkstart"] = render_sequence("WalkStart", [0, 4, 8, 13], [("profile", 90, 3), ("threequarter", -42, 9)])
    out["walkstop"] = render_sequence("WalkStop", [0, 4, 8, 12, 16, 19], [("profile", 90, 3), ("threequarter", -42, 9)])
    out["turn"] = render_turn_frames()
    out["turnLeft90"] = render_sequence("TurnLeft90", [0, 6, 12, 18, 24, 30, 32], [("top34", -25, 22)], res=(900, 900), lens=55)
    out["poses"] = render_pose_frames()
    out["press"] = render_sequence("Press", [0, 10, 16, 19, 22, 29, 34, 48], [("side", -90, 4), ("threequarter", -40, 10)], target=(0.0, 0.0, -0.4))
    out["pickup"] = render_sequence("Pickup", [0, 12, 20, 24, 34, 48], [("threequarter", -40, 10), ("profile", 90, 3)])
    out["discard"] = render_sequence("Discard", [0, 8, 14, 20, 28, 36], [("threequarter", -40, 10)], target=(0.0, 0.0, -0.4))
    out["siplift"] = render_sequence("SipLift", [0, 14, 26, 40], [("threequarter", -40, 10)], target=(0.0, 0.0, -0.2))
    out["sip"] = render_sequence("Sip", [0, 26, 52, 78, 103], [("threequarter", -40, 10)], target=(0.0, 0.0, -0.2))
    out["stress"] = render_skin_stress()
    out["press_scene"] = render_press_scene()
    out["turn_cabinet"] = render_turn_at_cabinet()
    out["compositions"] = render_compositions()
    log("review set rendered")
    return out


def show_cabinet(flag):
    """Show/hide the review cabinet; DrinkLibrary and DispensedDrink stay hidden as the runtime hides them."""
    for o in [REVIEW["cabinet"]] + REVIEW["cabinet_objs"]:
        hidden = (not flag) or o.name in ("DrinkLibrary", "DispensedDrink") or any(p.name in ("DrinkLibrary", "DispensedDrink") for p in parents_of(o))
        o.hide_render = hidden
        o.hide_viewport = hidden


def parents_of(o):
    out = []
    while o.parent:
        o = o.parent
        out.append(o)
    return out


def show_original(flag):
    for o in [REVIEW["original"]] + REVIEW["original_objs"]:
        o.hide_render = not flag
        o.hide_viewport = not flag


def show_bubble(flag):
    for o in tree(obj("BubbleRig")):
        o.hide_render = not flag


def look_at(cam, pos, target):
    cam.location = V3(pos)
    cam.rotation_euler = (V3(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def render(name, pos, target, res=(1000, 1000), lens=60, samples=32, out_dir=None):
    sc = scene()
    cam = REVIEW["cam"]
    cam.data.lens = lens
    look_at(cam, pos, target)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.eevee.taa_render_samples = samples
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = res[0], res[1], 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    out_dir = out_dir or PREVIEW_DIR
    os.makedirs(out_dir, exist_ok=True)
    sc.render.filepath = os.path.join(out_dir, name + ".png")
    update()
    bpy.ops.render.render(write_still=True)
    return sc.render.filepath


def orbit(target, dist, az_deg, elev_deg):
    a, e = math.radians(az_deg), math.radians(elev_deg)
    return (target[0] + dist * math.sin(a) * math.cos(e), target[1] - dist * math.cos(a) * math.cos(e), target[2] + dist * math.sin(e))


def place_mascot(loc=(0, 0, 0), yaw_deg=0.0):
    m = obj("Mascot")
    m.location = V3(loc)
    m.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    update()


def set_clip_frame(name, i):
    scene().frame_set(CLIP_START[name] + i)


def render_neutral_ab(samples=32):
    """Original (left) vs rigged (right) at rest from four angles + the authored StillFront camera for both."""
    out = []
    show_cabinet(False)
    show_original(True)
    show_bubble(False)
    reset_rest_state()
    orig = REVIEW["original"]
    orig.location = (-2.9, 0.0, 0.0)
    place_mascot((2.0, 0.0, 0.0))
    target = (-0.45, 0.0, -0.6)
    for name, az, el, dist in (("front", 0, 4, 11.5), ("profile", 90, 2, 11.5), ("rear", 180, 4, 11.5), ("three-quarter", -38, 8, 11.5)):
        out.append(render(f"ab-neutral-{name}", orbit(target, dist, az, el), target, (1400, 1000), 55, samples))
    # exact same authored camera on each: StillFront
    still = obj("StillFront")
    scene().camera = still
    sc = scene()
    sc.render.resolution_x, sc.render.resolution_y = 1000, 1000
    sc.eevee.taa_render_samples = samples
    orig.location = (0.0, 0.0, 0.0)
    place_mascot((0.0, 0.0, 0.0))
    for o in tree(obj("Mascot")):
        o.hide_render = True
    sc.render.filepath = os.path.join(PREVIEW_DIR, "stillfront-original.png")
    bpy.ops.render.render(write_still=True)
    out.append(sc.render.filepath)
    for o in tree(obj("Mascot")):
        o.hide_render = False
    show_original(False)
    sc.render.filepath = os.path.join(PREVIEW_DIR, "stillfront-rigged.png")
    bpy.ops.render.render(write_still=True)
    out.append(sc.render.filepath)
    show_bubble(True)
    scene().camera = REVIEW["cam"]
    return out


def render_walk_frames(samples=24):
    out = []
    show_cabinet(False)
    show_original(False)
    show_bubble(False)
    place_mascot()
    T = WALK["frames"]
    target = (0.0, 0.0, -0.75)
    for i in (0, 4, 8, 13, 19, 23, 27):
        set_clip_frame("WalkCycle", i)
        out.append(render(f"walk-f{i:02d}-threequarter", orbit(target, 9.0, -42, 9), target, (800, 1000), 60, samples))
        out.append(render(f"walk-f{i:02d}-profile", orbit(target, 9.0, 90, 3), target, (800, 1000), 60, samples))
    set_clip_frame("WalkCycle", 8)
    out.append(render("walk-f08-rear", orbit(target, 9.0, 180, 8), target, (800, 1000), 60, samples))
    out.append(render("walk-f08-front", orbit(target, 9.0, 0, 8), target, (800, 1000), 60, samples))
    reset_rest_state()
    show_bubble(True)
    return out


def render_turn_frames(samples=24):
    out = []
    show_cabinet(False)
    show_original(False)
    show_bubble(False)
    place_mascot()
    target = (0.0, 0.0, -0.75)
    for i in (0, 8, 16, 24, 32):
        set_clip_frame("TurnRight90", i)
        out.append(render(f"turnright90-f{i:02d}", orbit(target, 9.5, -25, 22), target, (900, 900), 55, samples))
    for i in (8, 24):
        set_clip_frame("TurnLeft45", i)
        out.append(render(f"turnleft45-f{i:02d}", orbit(target, 9.5, -25, 22), target, (900, 900), 55, samples))
    reset_rest_state()
    show_bubble(True)
    return out


def render_pose_frames(samples=24):
    out = []
    show_cabinet(False)
    show_original(False)
    show_bubble(False)
    place_mascot()
    target = (0.0, 0.0, -0.6)
    for clip, i, tag in (("Idle", 36, "idle"), ("Sip", 52, "sip-mid"), ("SipLift", 20, "siplift-top"), ("Pickup", 22, "pickup-catch"),
                         ("Discard", 14, "discard-throw"), ("Discard", 20, "discard-follow"), ("Press", 22, "press-pressed")):
        set_clip_frame(clip, i)
        out.append(render(f"pose-{tag}-threequarter", orbit(target, 10.0, -35, 10), target, (900, 1000), 60, samples))
        out.append(render(f"pose-{tag}-front", orbit(target, 10.0, 0, 6), target, (900, 1000), 60, samples))
    reset_rest_state()
    show_bubble(True)
    return out


def render_skin_stress(samples=24):
    """Hard poses rendered with plain linear blend skinning: elbow 125 deg, deep knee bend, arm raised."""
    out = []
    arm = arm_obj()
    show_cabinet(False)
    show_original(False)
    show_bubble(False)
    place_mascot()
    reset_rest_state()
    # bent elbows: both hands up near the shoulders
    for sfx, s in (("L", 1), ("R", -1)):
        wr = (s * 0.60, -0.62, 0.30)
        set_pose_abs(arm.pose.bones[f"IK_Hand.{sfx}"], ik_hand_matrix(arm, sfx, wr, Quaternion((1, 0, 0), math.radians(-60))))
    update()
    target = (0.0, 0.0, -0.3)
    out.append(render("stress-elbows-front", orbit(target, 9.0, 0, 5), target, (900, 900), 60, samples))
    out.append(render("stress-elbows-threequarter", orbit(target, 9.0, -45, 8), target, (900, 900), 60, samples))
    reset_rest_state()
    # deep crouch: pelvis down 0.5, feet planted
    set_local(arm.pose.bones["Pelvis"], rest_mat(arm, "Pelvis"), (0, -0.04, -0.50), q_zyx(pitch=math.radians(8)))
    for sfx, s in (("L", 1), ("R", -1)):
        set_pose_abs(arm.pose.bones[f"IK_Foot.{sfx}"], ik_foot_matrix(arm, sfx, S(LM["ankle"], s)))
    update()
    target = (0.0, 0.0, -1.0)
    out.append(render("stress-crouch-threequarter", orbit(target, 9.5, -40, 8), target, (900, 900), 60, samples))
    out.append(render("stress-crouch-profile", orbit(target, 9.5, 90, 4), target, (900, 900), 60, samples))
    reset_rest_state()
    show_bubble(True)
    return out


def cabinet_key_world(key_index=2):
    """World position + outward normal of a Selection_<key> face centre of the review cabinet (row-major, 0..7)."""
    names = [o.name for o in REVIEW["cabinet_objs"] if o.name.startswith("Selection_") and o.name in bpy.data.objects]
    # keep KEYS order as exported (translation rows): sort by y desc then x asc in cabinet space
    sels = [bpy.data.objects[n] for n in names]
    sels.sort(key=lambda o: (-round(o.matrix_local.translation.z, 3), o.matrix_local.translation.x))
    o = sels[key_index]
    update()
    face_local = Vector((0.0, -0.0715, 0.0))   # Blender: key travel axis +Z glTF -> -Y
    p = o.matrix_world @ face_local
    n = (o.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    return p, n, o.name


def pose_press_at_cabinet(cab_loc=(-3.0, 0.55), cab_yaw=0.62, key_index=2, standoff=1.18):
    """Turn the whole frog to face the real cabinet, settle, and put the actual PressContact pad on the actual key."""
    arm = arm_obj()
    cab = REVIEW["cabinet"]
    show_cabinet(True)
    cab.location = (cab_loc[0], cab_loc[1], FLOOR_Z + 2.80 * 1.05)
    cab.rotation_euler = (0, 0, cab_yaw)
    update()
    P, n, kname = cabinet_key_world(key_index)
    f = -n                                            # frog faces the key face
    yaw = math.atan2(-f.x, f.y) + math.pi             # R_z(yaw) @ (0,-1,0) == f
    R = Matrix.Rotation(yaw, 3, "Z")
    shoulder_local = Vector((-0.74, 0.0, 0.0))
    dz = (P.z - FLOOR_Z) - (SPINE["chest"][2] + 0.45 - FLOOR_Z)
    d = min(standoff, max(0.75, math.sqrt(max(0.1, 1.30 ** 2 - dz * dz))))
    loc = P + n * d - R @ shoulder_local
    place_mascot((loc.x, loc.y, 0.0), math.degrees(yaw))
    set_clip_frame("Press", 22)
    inv = obj("Mascot").matrix_world.inverted()
    Pl = inv @ P
    nl = (inv.to_3x3() @ n).normalized()
    hand = arm.pose.bones["IK_Hand.R"]
    set_pose_abs(hand, hand_pose_for_contact(arm, "R", Pl, -nl, PALM_PRESS, press_pad_rest(arm)))
    update()
    pad = obj("PressContact").matrix_world.translation
    return {"key": kname, "key_world": [round(v, 4) for v in P], "pad_world": [round(v, 4) for v in pad], "pad_to_key": round((pad - P).length, 4),
            "frog_yaw_deg": round(math.degrees(yaw), 2), "frog_loc": [round(v, 4) for v in loc], "standoff": round(d, 3)}


def render_press_scene(samples=32):
    out = []
    show_original(False)
    show_bubble(False)
    info = pose_press_at_cabinet()
    m = obj("Mascot").location
    cab = REVIEW["cabinet"].location
    target = ((m.x + cab.x) / 2, (m.y + cab.y) / 2, -0.8)
    out.append(render("press-cabinet-hero", orbit(target, 12.5, -20, 10), target, (1400, 1000), 50, samples))
    out.append(render("press-cabinet-reverse", orbit(target, 11.0, 150, 14), target, (1400, 1000), 50, samples))
    hand_t = (obj("PressContact").matrix_world.translation.x, obj("PressContact").matrix_world.translation.y, obj("PressContact").matrix_world.translation.z)
    out.append(render("press-cabinet-hand-closeup", orbit(hand_t, 4.0, 120, 18), hand_t, (1000, 800), 70, samples))
    # approach: mid stride facing the cabinet, two strides away
    reset_rest_state()
    set_clip_frame("WalkCycle", 6)
    yaw = info["frog_yaw_deg"]
    R = Matrix.Rotation(math.radians(yaw), 3, "Z")
    back = R @ Vector((0, 2.4, 0))
    place_mascot((info["frog_loc"][0] + back.x, info["frog_loc"][1] + back.y, 0.0), yaw)
    out.append(render("approach-walk-hero", orbit(target, 12.5, -20, 10), target, (1400, 1000), 50, samples))
    reset_rest_state()
    place_mascot()
    show_cabinet(False)
    show_bubble(True)
    return out, info


def render_compositions(samples=32):
    """Full-body frog + 1.05x cabinet on the SAME floor at the SAME depth, framed into the runtime stage sizes.
    Root owns the real framing; this shows the agreed 1.5:1 height relationship on a shared floor."""
    out = []
    show_original(False)
    show_bubble(True)
    reset_rest_state()
    set_clip_frame("Idle", 0)
    place_mascot()
    cab = REVIEW["cabinet"]
    show_cabinet(True)
    cab.location = (-3.75, 0.1, FLOOR_Z + 2.80 * 1.05)
    cab.rotation_euler = (0, 0, -0.40)
    update()
    lo, hi = np.array([-5.6, -3.0, FLOOR_Z]), np.array([2.0, 3.0, 3.5])
    for name, w, h, mult in (("composition-desktop", 1440, 635, 1), ("composition-phone", 390, 727, 2), ("composition-320", 320, 605, 2)):
        aspect = w / h
        cx, cz = (lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2
        bw, bh = hi[0] - lo[0], hi[2] - lo[2]
        fov = math.radians(32.0)
        half_h = max(bh / 2, bw / (2 * aspect)) * 1.08
        dist = half_h / math.tan(fov / 2) + 2.5
        cam = REVIEW["cam"]
        cam.data.sensor_fit = "VERTICAL"
        cam.data.angle_y = fov
        elev = math.radians(6)
        target = (cx, 0.0, cz)
        pos = (cx, -dist * math.cos(elev), cz + dist * math.sin(elev))
        look_at(cam, pos, target)
        sc = scene()
        sc.camera = cam
        sc.eevee.taa_render_samples = samples
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w * mult, h * mult, 100
        sc.render.filepath = os.path.join(PREVIEW_DIR, name + ".png")
        bpy.ops.render.render(write_still=True)
        out.append(sc.render.filepath)
        cam.data.sensor_fit = "AUTO"
    show_cabinet(False)
    reset_rest_state()
    return out


# =========================================================================================== orchestration
def build_model():
    prepare()
    normalize_visor_rest()
    build_legs()
    build_armature()
    skin_meshes()
    author_clips()
    snapshot_poses()
    write_metadata()
    save_blend()


def build_all(render=True):
    build_model()
    export_glb()
    if render:
        review_scene()
        render_review_set()
    log("done")


if __name__ == "__main__" and "--all" in sys.argv:
    build_all("--no-render" not in sys.argv)
