"""Standalone (no Blender) validator for assets/mascot-rigged.glb.

    python scripts/frog/validate_frog_rig.py [--glb assets/mascot-rigged.glb]
        [--snapshot scripts/frog/checkpoints-2026-11-12/original-world-snapshot.npz]
        [--original assets/mascot.glb]
        [--poses scripts/frog/checkpoints-2026-11-16/pose-snapshot.npz]
        [--report test-results/frog-rig-validation.json]

Checks (every one of them must pass for exit code 0):
  * hierarchy: joints, markers, parents, no IK_/CTRL_ control bones leaked, rest positions of the sole/ground/drink nodes;
  * rigid original hierarchy: the HeadTrack/HeadSquash/Visor/DrinkRig pivots, BubbleRig and HeroCam keep the ORIGINAL assets/mascot.glb
    world transforms (translation, rotation, scale), the camera keeps its projection and the mesh nodes keep their extras (Liquid t_box/t_mouth);
  * skins: valid joint/IBM data (bind pose == rest pose), <= 4 normalised non-negative influences, finite bounds, morph targets;
  * extras.rig_json contract: markers and joint heads match the exported rest transforms, clip durations/events present;
  * animations (sampled at 60 Hz through the real glTF hierarchy, LINEAR/STEP interpolation like three.js):
      - constant bone lengths, soles never below the floor, the Skeleton node and the Mascot node never move,
      - loop clips (Idle, WalkCycle) end where they start; action clips (Press, Pickup, Discard, SipLift, Sip) start and end
        in the rest pose; turn clips start at rest and END IN THE REST POSE YAWED by rootYawDeltaDeg about the Root axis,
      - WalkCycle: during each declared contact interval at least one foot marker (Sole/Heel/ToeTip) is on the floor, and every
        marker that is on the floor at two consecutive samples moves exactly with the floor (in-place speed, no lateral drift):
        the no-slip condition for a rolling foot; the swing foot clears the floor,
      - turns: the planted foot does not drift, the Root joint only yaws (monotonically, no jumps), the yaw delta matches the contract,
      - Press: feet planted, hip centre nearly still (the HAND presses, not the torso), PressContact reaches the contract's
        nominal key at the contact event and travels along the key normal at the pressed event,
      - Pickup/Discard/SipLift/Sip: feet planted; Pickup actually crouches; Sip drives the original morph/visor/squash channels;
  * original preservation: every original mesh still matches the pre-rig world-space snapshot (positions, vertex colours, morph
    deltas) within float precision;
  * posed cross-check (when a pose snapshot exists): CPU linear-blend skinning of the exported skin/joints/animation reproduces
    Blender's evaluated meshes (skinned and rigid, morphs included) at the snapshot frames within 2e-3.
"""
import argparse
import json
import math
import os
import struct
import sys

import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.abspath(os.path.join(HERE, "..", ".."))
CT = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
EXPECTED_JOINTS = ["Root", "Pelvis", "Spine", "Chest", "Neck", "HeadBone"] + [f"{b}.{s}" for s in "LR" for b in
                   ("Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Shin", "Foot", "Toes")]
EXPECTED_CLIPS = ["Idle", "WalkCycle", "WalkStart", "WalkStop", "TurnLeft45", "TurnRight45", "TurnLeft90", "TurnRight90", "Press", "Pickup", "Discard", "SipLift", "Sip"]
LOOP_CLIPS = ["Idle", "WalkCycle"]
ACTION_CLIPS = ["Press", "Pickup", "Discard", "SipLift", "Sip"]
TURN_CLIPS = ["TurnLeft45", "TurnRight45", "TurnLeft90", "TurnRight90"]
EXPECTED_MARKERS = ["Sole.L", "Sole.R", "Heel.L", "Heel.R", "ToeTip.L", "ToeTip.R", "Grip.L", "Grip.R", "HeldDrinkSocket", "PressContact",
                    "MouthContact", "StrawMouth", "HeadTop", "HipCenter", "Ground"]
POSE_MARKERS = ["Sole.L", "Sole.R", "Heel.L", "Heel.R", "ToeTip.L", "ToeTip.R", "Grip.L", "Grip.R", "PressContact", "MouthContact", "HeadTop", "HipCenter"]
FOOT_MARKS = ("Sole", "Heel", "ToeTip")
EXPECTED_MORPHS = {"Head": ["CheekPuff", "Pucker", "SwallowHigh", "SwallowLow"], "Lips": ["CheekPuff", "Pucker"], "Box": ["Squeeze", "Sag"],
                   "Hand": ["Grip"], "Liquid": ["Fill"]}
SKINNED = ["Base", "Sleeves", "Hand", "Legs", "Shorts"]
ORIGINAL_MESHES = ["Base", "Box", "ChatBubbleFace", "ChatBubbleFrame", "Hand", "Head", "Lips", "Liquid", "Sleeves", "Straw", "VisorFrame", "VisorLenses"]
RIGID_FROM_ORIGINAL = ["HeadTrack", "HeadSquash", "Visor", "DrinkRig", "BubbleRig", "HeroCam"]   # pivot nodes the runtime drives; the mesh
# nodes are compared in WORLD space through the snapshot (the source scene bakes the original's mesh-node TRS into the geometry)
EXTRAS_FROM_ORIGINAL = ["Liquid", "Box", "Straw", "Head", "Lips", "Hand", "Base", "Sleeves"]
GROUND = -2.55
FLOOR_TOL = 0.015          # a marker this close to the floor counts as touching it
SAMPLE_HZ = 60.0


class GLB:
    def __init__(self, path):
        data = open(path, "rb").read()
        magic, version, length = struct.unpack_from("<4sII", data, 0)
        assert magic == b"glTF", "not a GLB"
        off, chunks = 12, []
        while off < length:
            clen, ctype = struct.unpack_from("<I4s", data, off)
            chunks.append((ctype, data[off + 8:off + 8 + clen]))
            off += 8 + clen
        self.js = json.loads(chunks[0][1])
        self.bin = chunks[1][1] if len(chunks) > 1 else b""
        self.size = len(data)
        self._cache = {}

    def view(self, i):
        bv = self.js["bufferViews"][i]
        o = bv.get("byteOffset", 0)
        return self.bin[o:o + bv["byteLength"]], bv.get("byteStride")

    def accessor(self, i):
        if i in self._cache:
            return self._cache[i]
        a = self.js["accessors"][i]
        fmt, size = CT[a["componentType"]]
        n = NCOMP[a["type"]]
        count = a["count"]
        dt = np.dtype("<" + fmt)
        out = np.zeros((count, n), dtype=np.float64)
        if "bufferView" in a:
            raw, stride = self.view(a["bufferView"])
            off = a.get("byteOffset", 0)
            stride = stride or size * n
            if stride == size * n:
                out = np.frombuffer(raw, dtype=dt, count=count * n, offset=off).reshape(count, n).astype(np.float64)
            else:
                for k in range(count):
                    out[k] = np.frombuffer(raw, dtype=dt, count=n, offset=off + k * stride)
        if "sparse" in a:
            sp = a["sparse"]
            ir, _ = self.view(sp["indices"]["bufferView"])
            ifmt, _ = CT[sp["indices"]["componentType"]]
            idx = np.frombuffer(ir, dtype=np.dtype("<" + ifmt), count=sp["count"], offset=sp["indices"].get("byteOffset", 0))
            vr, _ = self.view(sp["values"]["bufferView"])
            vals = np.frombuffer(vr, dtype=dt, count=sp["count"] * n, offset=sp["values"].get("byteOffset", 0)).reshape(-1, n)
            out = out.copy()
            out[idx] = vals
        if a.get("normalized") and fmt != "f":
            maxv = {"b": 127.0, "B": 255.0, "h": 32767.0, "H": 65535.0, "I": 4294967295.0}[fmt]
            out = np.maximum(out / maxv, -1.0)
        self._cache[i] = out
        return out


def trs(t, r, s):
    x, y, z, w = r
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * np.asarray(s)[None, :]
    M[:3, 3] = t
    return M


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    M = np.eye(4)
    M[0, 0], M[0, 2], M[2, 0], M[2, 2] = c, s, -s, c
    return M


def translation(p):
    M = np.eye(4)
    M[:3, 3] = p
    return M


def slerp(q0, q1, t):
    d = float(np.dot(q0, q1))
    if d < 0:
        q1, d = -q1, -d
    if d > 0.9995:
        q = q0 + t * (q1 - q0)
        return q / np.linalg.norm(q)
    th = math.acos(d)
    return (math.sin((1 - t) * th) * q0 + math.sin(t * th) * q1) / math.sin(th)


class Scene:
    def __init__(self, g):
        self.g = g
        js = g.js
        self.nodes = js["nodes"]
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get("children", []):
                self.parent[c] = i
        self.by_name = {}
        for i, n in enumerate(self.nodes):
            self.by_name.setdefault(n.get("name", f"#{i}"), i)
        self.rest = [(np.array(n.get("translation", [0, 0, 0]), float), np.array(n.get("rotation", [0, 0, 0, 1]), float),
                      np.array(n.get("scale", [1, 1, 1]), float)) for n in self.nodes]

    def globals(self, local):
        out = {}

        def G(i):
            if i in out:
                return out[i]
            M = trs(*local[i])
            if i in self.parent:
                M = G(self.parent[i]) @ M
            out[i] = M
            return M
        for i in range(len(self.nodes)):
            G(i)
        return out

    def sample(self, anim, t):
        """Global matrices of every node and morph weights per node at time t (LINEAR / STEP samplers)."""
        local = [tuple(np.copy(v) for v in r) for r in self.rest]
        weights = {}
        for ch in anim["channels"]:
            tgt = ch["target"]
            if "node" not in tgt:
                continue
            s = anim["samplers"][ch["sampler"]]
            times = self.g.accessor(s["input"])[:, 0]
            vals = self.g.accessor(s["output"])
            path = tgt["path"]
            if path == "weights":
                vals = vals.reshape(len(times), -1)
            if t <= times[0]:
                v = vals[0]
            elif t >= times[-1]:
                v = vals[-1]
            else:
                k = int(np.searchsorted(times, t, side="right") - 1)
                u = (t - times[k]) / max(times[k + 1] - times[k], 1e-9)
                if s.get("interpolation", "LINEAR") == "STEP":
                    v = vals[k]
                elif path == "rotation":
                    v = slerp(vals[k], vals[k + 1], u)
                else:
                    v = vals[k] + u * (vals[k + 1] - vals[k])
            if path == "weights":
                weights[tgt["node"]] = np.array(v, float)
                continue
            idx = {"translation": 0, "rotation": 1, "scale": 2}[path]
            l = list(local[tgt["node"]])
            l[idx] = np.array(v, float)
            local[tgt["node"]] = tuple(l)
        return self.globals(local), weights


def anim_duration(g, anim):
    return max(float(g.accessor(s["input"])[-1, 0]) for s in anim["samplers"])


def pose_points(sc, G, names):
    return np.array([G[sc.by_name[n]][:3, 3] for n in names])


def to_gltf(P):
    """Blender world (x, y, z) -> glTF (x, z, -y)."""
    P = np.asarray(P, float)
    return np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--glb", default=os.path.join(PROJ, "assets", "mascot-rigged.glb"))
    ap.add_argument("--snapshot", default=os.path.join(HERE, "checkpoints-2026-11-12", "original-world-snapshot.npz"))
    ap.add_argument("--original", default=os.path.join(PROJ, "assets", "mascot.glb"))
    ap.add_argument("--poses", default=os.path.join(HERE, "checkpoints-2026-11-16", "pose-snapshot.npz"))
    ap.add_argument("--report", default=os.path.join(PROJ, "test-results", "frog-rig-validation.json"))
    args = ap.parse_args()
    g = GLB(args.glb)
    js = g.js
    sc = Scene(g)
    import hashlib
    problems, info = [], {"file": args.glb, "bytes": g.size, "sha256": hashlib.sha256(open(args.glb, "rb").read()).hexdigest(), "generator": js["asset"].get("generator"),
                          "extensionsUsed": js.get("extensionsUsed", []), "extensionsRequired": js.get("extensionsRequired", []),
                          "validatorRevision": "2026-11-16"}

    def check(cond, msg):
        if not cond:
            problems.append(msg)
        return bool(cond)

    # ------------------------------------------------------------------ nodes / hierarchy
    names = [n.get("name") for n in js["nodes"]]
    info["nodeCount"] = len(names)
    check(len(names) == len(set(names)), "duplicate node names: " + str(sorted({n for n in names if names.count(n) > 1})))
    for j in EXPECTED_JOINTS:
        check(j in sc.by_name, f"missing joint node {j}")
    for n in names:
        check(not str(n).startswith(("IK_", "CTRL_")), f"control bone leaked into export: {n}")
    for mname in EXPECTED_MARKERS:
        check(mname in sc.by_name, f"missing marker node {mname}")
    missing_core = [n for n in EXPECTED_JOINTS + EXPECTED_MARKERS + ["Skeleton", "Mascot"] if n not in sc.by_name]
    if missing_core:
        problems.append(f"cannot continue without nodes {missing_core}")
        return finish(args, info, problems, {}, {})

    def pname(n):
        i = sc.by_name.get(n)
        return names[sc.parent[i]] if i is not None and i in sc.parent else None
    for child, parent in (("HeadTrack", "HeadBone"), ("HeadSquash", "HeadTrack"), ("Head", "HeadSquash"), ("Lips", "HeadSquash"), ("Visor", "HeadSquash"),
                          ("VisorFrame", "Visor"), ("VisorLenses", "Visor"), ("HeldDrinkSocket", "Hand.L"), ("DrinkRig", "HeldDrinkSocket"),
                          ("Box", "DrinkRig"), ("Straw", "DrinkRig"), ("Liquid", "DrinkRig"), ("PressContact", "Hand.R"), ("Grip.L", "Hand.L"),
                          ("Grip.R", "Hand.R"), ("Sole.L", "Foot.L"), ("Sole.R", "Foot.R"), ("Heel.L", "Foot.L"), ("ToeTip.L", "Toes.L"),
                          ("ToeTip.R", "Toes.R"), ("MouthContact", "HeadBone"), ("StrawMouth", "HeadBone"), ("HeadTop", "HeadBone"),
                          ("HipCenter", "Pelvis"), ("Ground", "Mascot"), ("Skeleton", "Mascot"), ("Root", "Skeleton"),
                          ("Pelvis", "Root"), ("Spine", "Pelvis"), ("Chest", "Spine"), ("Neck", "Chest"), ("HeadBone", "Neck"),
                          ("Thigh.L", "Pelvis"), ("Thigh.R", "Pelvis"), ("Shin.L", "Thigh.L"), ("Foot.L", "Shin.L"), ("Toes.L", "Foot.L"),
                          ("Clavicle.L", "Chest"), ("Clavicle.R", "Chest"), ("UpperArm.R", "Clavicle.R"), ("Forearm.R", "UpperArm.R"), ("Hand.R", "Forearm.R")):
        check(pname(child) == parent, f"{child} parent is {pname(child)}, expected {parent}")
    rest_globals = sc.globals(sc.rest)
    info["restWorld"] = {n: [round(float(v), 4) for v in rest_globals[sc.by_name[n]][:3, 3]]
                         for n in ("HeadTrack", "Visor", "HeldDrinkSocket", "DrinkRig", "Sole.L", "Sole.R", "Ground", "PressContact", "MouthContact", "Grip.L", "Grip.R", "HipCenter", "HeadTop")
                         if n in sc.by_name}
    p = rest_globals[sc.by_name["HeadTrack"]][:3, 3]
    check(np.allclose(p, [0, 0.03, 0], atol=1e-4), f"HeadTrack rest world {p.round(4)} != (0, 0.03, 0)")
    p = rest_globals[sc.by_name["DrinkRig"]][:3, 3]
    check(np.allclose(p, [0, -0.46, 0.94], atol=1e-4), f"DrinkRig rest world {p.round(4)} != (0, -0.46, 0.94)")
    for s in ("L", "R"):
        for k in FOOT_MARKS:
            p = rest_globals[sc.by_name[f"{k}.{s}"]][:3, 3]
            check(abs(p[1] - GROUND) < 1e-4, f"{k}.{s} rest y {p[1]:.4f} != {GROUND}")
    p = rest_globals[sc.by_name["Ground"]][:3, 3]
    check(abs(p[1] - GROUND) < 1e-6 and abs(p[0]) < 1e-6 and abs(p[2]) < 1e-6, f"Ground rest {p.round(4)} != (0, {GROUND}, 0)")
    for n in ("Mascot", "Skeleton"):
        check(np.allclose(rest_globals[sc.by_name[n]], np.eye(4), atol=1e-6), f"{n} node is not at identity")

    # ------------------------------------------------------------------ rigid original hierarchy vs assets/mascot.glb
    if os.path.exists(args.original):
        og = GLB(args.original)
        osc = Scene(og)
        oG = osc.globals(osc.rest)
        rigid = {}
        for n in RIGID_FROM_ORIGINAL:
            if n not in osc.by_name or n not in sc.by_name:
                check(False, f"rigid node {n} missing from {'original' if n not in osc.by_name else 'export'}")
                continue
            A, B = oG[osc.by_name[n]], rest_globals[sc.by_name[n]]
            dt = float(np.abs(A[:3, 3] - B[:3, 3]).max())
            dr = float(np.abs(A[:3, :3] - B[:3, :3]).max())
            rigid[n] = {"maxTranslationDiff": round(dt, 6), "maxRotScaleDiff": round(dr, 6)}
            check(dt < 2e-4 and dr < 2e-4, f"{n}: world rest transform differs from the original asset (dt {dt:.5f}, dR {dr:.5f})")
        for n in RIGID_FROM_ORIGINAL + EXTRAS_FROM_ORIGINAL:
            if n not in osc.by_name or n not in sc.by_name:
                continue
            oe, ne = og.js["nodes"][osc.by_name[n]].get("extras"), js["nodes"][sc.by_name[n]].get("extras")
            if oe:
                check(ne == oe, f"{n}: node extras {ne} != original {oe}")
        info["rigidOriginalHierarchy"] = rigid
        ocam = og.js.get("cameras", [])
        ncam = js.get("cameras", [])
        check(len(ocam) == 1 and len(ncam) == 1 and ocam[0].get("perspective") == ncam[0].get("perspective"), f"HeroCam camera parameters changed: {ncam} vs {ocam}")
    else:
        problems.append(f"original asset {args.original} not found for the rigid-hierarchy comparison")

    # ------------------------------------------------------------------ skins
    skins = js.get("skins", [])
    info["skinCount"] = len(skins)
    check(len(skins) == 1, f"expected exactly one skin, got {len(skins)}")
    ibms = {}
    for si, sk in enumerate(skins):
        joints = sk["joints"]
        jn = [names[j] for j in joints]
        ibm = g.accessor(sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)   # column-major -> row-major
        check(len(ibm) == len(joints), f"skin {si}: IBM count {len(ibm)} != joints {len(joints)}")
        check(np.isfinite(ibm).all(), f"skin {si}: non-finite inverse bind matrices")
        arm_node = sk.get("skeleton", sc.by_name.get("Skeleton"))
        A = rest_globals[arm_node] if arm_node is not None else np.eye(4)
        worst = 0.0
        for k, j in enumerate(joints):
            expected = np.linalg.inv(rest_globals[j])
            expected_rel = np.linalg.inv(np.linalg.inv(A) @ rest_globals[j])
            err = min(float(np.abs(ibm[k] - expected).max()), float(np.abs(ibm[k] - expected_rel).max()))
            worst = max(worst, err)
            ibms[(si, j)] = ibm[k]
        check(worst < 2e-4, f"skin {si}: inverse bind matrices are not the inverse rest transforms (max err {worst:.5f}: bind pose != rest pose)")
        info[f"skin{si}"] = {"joints": len(joints), "names": jn, "maxIbmError": round(worst, 7)}
        for j in EXPECTED_JOINTS:
            check(j in jn, f"joint {j} missing from skin {si}")
        check(sorted(jn) == sorted(EXPECTED_JOINTS), f"skin {si} joints {sorted(jn)} != expected deform set")

    # ------------------------------------------------------------------ meshes
    mesh_info = {}
    tri_total = 0
    for ni, n in enumerate(js["nodes"]):
        if "mesh" not in n:
            continue
        me = js["meshes"][n["mesh"]]
        name = n.get("name")
        rec = {"primitives": len(me["primitives"]), "verts": 0, "tris": 0, "skin": n.get("skin")}
        check(len(me["primitives"]) == 1, f"{name}: expected one primitive, got {len(me['primitives'])}")
        for prim in me["primitives"]:
            attrs = prim["attributes"]
            pos = g.accessor(attrs["POSITION"])
            rec["verts"] += len(pos)
            check(np.isfinite(pos).all(), f"{name}: non-finite positions")
            acc = js["accessors"][attrs["POSITION"]]
            check(np.allclose(pos.min(0), acc["min"], atol=1e-5) and np.allclose(pos.max(0), acc["max"], atol=1e-5), f"{name}: accessor min/max do not match data")
            if "indices" in prim:
                rec["tris"] += js["accessors"][prim["indices"]]["count"] // 3
            tn = me.get("extras", {}).get("targetNames")
            if name in EXPECTED_MORPHS:
                check(tn == EXPECTED_MORPHS[name], f"{name}: morph targets {tn} != {EXPECTED_MORPHS[name]}")
                check(len(prim.get("targets", [])) == len(EXPECTED_MORPHS[name]), f"{name}: target count mismatch")
                for tgt in prim.get("targets", []):
                    d = g.accessor(tgt["POSITION"])
                    check(np.isfinite(d).all(), f"{name}: non-finite morph deltas")
            else:
                check(not prim.get("targets"), f"{name}: unexpected morph targets")
            rec["attributes"] = sorted(attrs.keys())
            if name in SKINNED:
                check("skin" in n, f"{name} is not skinned")
                check("JOINTS_0" in attrs and "WEIGHTS_0" in attrs, f"{name}: missing JOINTS_0/WEIGHTS_0")
                check("JOINTS_1" not in attrs, f"{name}: more than 4 influences exported")
                if "WEIGHTS_0" in attrs and "skin" in n:
                    W = g.accessor(attrs["WEIGHTS_0"])
                    J = g.accessor(attrs["JOINTS_0"]).astype(int)
                    sums = W.sum(1)
                    check(np.all(np.abs(sums - 1) < 0.01), f"{name}: weights not normalised (sum range {sums.min():.4f}..{sums.max():.4f})")
                    check(np.all(W >= -1e-6), f"{name}: negative weights")
                    nj = len(skins[n["skin"]]["joints"])
                    check(J.max() < nj and J.min() >= 0, f"{name}: joint index out of range")
                    inf = (W > 1e-6).sum(1)
                    rec["maxInfluences"] = int(inf.max())
                    rec["jointsUsed"] = sorted({names[skins[n["skin"]]["joints"][j]] for j in np.unique(J[W > 1e-6])})
                    rec["weightSumRange"] = [round(float(sums.min()), 5), round(float(sums.max()), 5)]
            else:
                check("skin" not in n, f"{name}: unexpectedly skinned")
        tri_total += rec["tris"]
        mesh_info[name] = rec
    info["meshes"] = mesh_info
    info["triangles"] = tri_total
    info["materials"] = [m["name"] for m in js.get("materials", [])]
    info["images"] = [(i.get("name"), i.get("mimeType")) for i in js.get("images", [])]
    check(sorted(info["materials"]) == sorted(["BaseBlack", "BoxPaper", "BubbleFace", "ChocLiquid", "LensRed", "Lip", "Skin", "StrawClear", "VisorWhite"]), f"material set changed: {info['materials']}")
    check(len(js.get("images", [])) == 2, f"expected 2 images, got {len(js.get('images', []))}")
    for mname in ("Legs", "Shorts"):
        check(mname in mesh_info, f"missing new mesh {mname}")
    for ni, n in enumerate(js["nodes"]):
        if n.get("name") in ("Legs", "Shorts"):
            mats = {js["materials"][p["material"]]["name"] for p in js["meshes"][n["mesh"]]["primitives"]}
            check(mats == ({"Skin"} if n["name"] == "Legs" else {"BaseBlack"}), f"{n['name']} material {mats}")
    mesh_names = sorted(mesh_info)
    check(mesh_names == sorted(ORIGINAL_MESHES + ["Legs", "Shorts"]), f"mesh set {mesh_names} != originals + Legs/Shorts")
    check(tri_total < 200000, f"{tri_total} triangles is above the phone budget (200k)")

    # ------------------------------------------------------------------ extras / contract
    sk_node = js["nodes"][sc.by_name["Skeleton"]]
    rig = None
    if "extras" in sk_node and "rig_json" in sk_node["extras"]:
        rig = json.loads(sk_node["extras"]["rig_json"])
        info["rigVersion"] = rig.get("version")
        for key in ("version", "axes", "ground", "restBounds", "motionBounds", "skeleton", "markers", "meshes", "heldDrink", "clips", "runtimeOwned", "transitions", "locomotion"):
            check(key in rig, f"contract key {key} missing from extras.rig_json")
        for mname in rig.get("markers", {}):
            check(mname in sc.by_name, f"contract marker {mname} missing from nodes")
            if mname in sc.by_name:
                p = rest_globals[sc.by_name[mname]][:3, 3]
                check(np.allclose(p, rig["markers"][mname]["rest"], atol=2e-3), f"marker {mname} rest {p.round(4)} != contract {rig['markers'][mname]['rest']}")
        for jname, jd in rig.get("skeleton", {}).get("joints", {}).items():
            check(jname in sc.by_name, f"contract joint {jname} missing")
            if jname in sc.by_name:
                p = rest_globals[sc.by_name[jname]][:3, 3]
                check(np.allclose(p, jd["head"], atol=2e-3), f"joint {jname} head {p.round(4)} != contract {jd['head']}")
        check(abs(rig.get("ground", {}).get("y", 0) - GROUND) < 1e-6, "contract ground.y != -2.55")
        rb, mb = rig.get("restBounds", {}), rig.get("motionBounds", {})
        if "min" in rb and "max" in rb and "min" in mb and "max" in mb:
            rlo, rhi, mlo, mhi = (np.array(v, float) for v in (rb["min"], rb["max"], mb["min"], mb["max"]))
            check(np.all(rlo <= rhi) and np.all(mlo <= mhi), f"contract bounds are not ordered: rest {rb} motion {mb}")
            check(np.all(mlo <= rlo + 1e-6) and np.all(mhi >= rhi - 1e-6), "contract motionBounds do not contain restBounds")
            lo_all, hi_all = np.full(3, np.inf), np.full(3, -np.inf)
            for ni, n in enumerate(js["nodes"]):
                if "mesh" not in n or n.get("name") in ("ChatBubbleFace", "ChatBubbleFrame"):
                    continue
                pos = g.accessor(js["meshes"][n["mesh"]]["primitives"][0]["attributes"]["POSITION"])
                Mw = rest_globals[ni] if "skin" not in n else np.eye(4)
                P = pos @ Mw[:3, :3].T + Mw[:3, 3]
                lo_all, hi_all = np.minimum(lo_all, P.min(0)), np.maximum(hi_all, P.max(0))
            check(np.all(lo_all >= rlo - 2e-3) and np.all(hi_all <= rhi + 2e-3), f"rest geometry {lo_all.round(3)}..{hi_all.round(3)} exceeds contract restBounds {rb['min']}..{rb['max']}")
            info["restGeometryBounds"] = {"min": [round(float(v), 4) for v in lo_all], "max": [round(float(v), 4) for v in hi_all]}
            check(abs(lo_all[1] - GROUND) < 2e-3, f"lowest rest vertex y {lo_all[1]:.4f} is not on the floor")
        for cname in EXPECTED_CLIPS:
            check(cname in rig.get("clips", {}), f"contract has no clip entry for {cname}")
        # two-bone IK reach lengths must equal the exported joint spacing (shoulder->elbow->wrist, hip->knee->ankle)
        for key, (a, b, c) in {"armL": ("UpperArm.L", "Forearm.L", "Hand.L"), "armR": ("UpperArm.R", "Forearm.R", "Hand.R"),
                               "legL": ("Thigh.L", "Shin.L", "Foot.L"), "legR": ("Thigh.R", "Shin.R", "Foot.R")}.items():
            pa, pb, pc = (rest_globals[sc.by_name[n]][:3, 3] for n in (a, b, c))
            measured = float(np.linalg.norm(pb - pa) + np.linalg.norm(pc - pb))
            stated = rig.get("skeleton", {}).get("chainLengths", {}).get(key)
            check(stated is not None and abs(stated - measured) < 1e-3, f"contract chainLengths.{key} = {stated} but the exported joints measure {measured:.5f}")
    else:
        problems.append("Skeleton node has no extras.rig_json contract")
    check("rest_transforms" not in js["nodes"][sc.by_name["Mascot"]].get("extras", {}), "build-only rest_transforms property leaked into the Mascot node extras")

    # ------------------------------------------------------------------ animations
    anims = {a["name"]: a for a in js.get("animations", [])}
    info["animations"] = {}
    check(sorted(anims) == sorted(EXPECTED_CLIPS), f"clip names {sorted(anims)} != {sorted(EXPECTED_CLIPS)}")
    joint_children = {}
    for i, n in enumerate(js["nodes"]):
        for c in n.get("children", []):
            if names[c] in EXPECTED_JOINTS and names[i] in EXPECTED_JOINTS:
                joint_children.setdefault(i, []).append(c)
    pose_names = EXPECTED_JOINTS + POSE_MARKERS
    rest_pose = pose_points(sc, rest_globals, pose_names)
    root_rest_p = rest_globals[sc.by_name["Root"]][:3, 3]
    R0 = rest_globals[sc.by_name["Root"]][:3, :3]
    walk0 = pose_points(sc, sc.sample(anims["WalkCycle"], 0.0)[0], pose_names) if "WalkCycle" in anims else None
    for cname, a in anims.items():
        for s in a["samplers"]:
            check(s.get("interpolation", "LINEAR") in ("LINEAR", "STEP"), f"{cname}: sampler interpolation {s.get('interpolation')} is not sampled by this validator")
        dur = anim_duration(g, a)
        rec = {"durationSeconds": round(dur, 4), "channels": len(a["channels"]), "samplers": len(a["samplers"])}
        targets = {(names[ch["target"]["node"]], ch["target"]["path"]) for ch in a["channels"] if "node" in ch["target"]}
        rec["animatedNodes"] = sorted({t[0] for t in targets})
        times = sorted({float(t) for s in a["samplers"] for t in g.accessor(s["input"])[:, 0]})
        rec["firstKeyTime"] = round(times[0], 4)
        check(times[0] < 1e-6, f"{cname}: first keyframe at {times[0]} (expected 0)")
        check("Mascot" not in rec["animatedNodes"], f"{cname}: the Mascot placement node must never be animated")
        cm = rig["clips"].get(cname, {}) if rig else {}
        if cm:
            check(abs(cm["durationSeconds"] - dur) < 0.04, f"{cname}: duration {dur:.3f} != contract {cm['durationSeconds']:.3f}")
            check(bool(cm.get("loop")) == (cname in LOOP_CLIPS), f"{cname}: contract loop flag {cm.get('loop')} is wrong")
        sample_t = np.arange(0.0, dur, 1.0 / SAMPLE_HZ)
        if dur - sample_t[-1] > 1e-4:                       # end the grid exactly on the clip end (never a near-duplicate sample)
            sample_t = np.append(sample_t, dur)
        else:
            sample_t[-1] = dur
        lengths = {}
        feet = {s: {k: [] for k in FOOT_MARKS} for s in ("L", "R")}
        root_yaw, root_pos, skel_err, hip, pad, poses = [], [], 0.0, [], [], []
        for t in sample_t:
            G, _ = sc.sample(a, t)
            for pi, cs in joint_children.items():
                for c in cs:
                    lengths.setdefault(f"{names[pi]}->{names[c]}", []).append(float(np.linalg.norm(G[c][:3, 3] - G[pi][:3, 3])))
            for s in ("L", "R"):
                for k in FOOT_MARKS:
                    feet[s][k].append(G[sc.by_name[f"{k}.{s}"]][:3, 3].copy())
            Rrel = G[sc.by_name["Root"]][:3, :3] @ R0.T
            fwd = Rrel @ np.array([0, 0, 1.0])
            root_yaw.append(math.degrees(math.atan2(fwd[0], fwd[2])))
            root_pos.append(G[sc.by_name["Root"]][:3, 3].copy())
            skel_err = max(skel_err, float(np.abs(G[sc.by_name["Skeleton"]] - np.eye(4)).max()))
            hip.append(G[sc.by_name["HipCenter"]][:3, 3].copy())
            pad.append(G[sc.by_name["PressContact"]][:3, 3].copy())
            poses.append(pose_points(sc, G, pose_names))
        poses = np.array(poses)
        root_pos = np.array(root_pos)
        hip = np.array(hip)
        pad = np.array(pad)
        # Root->Pelvis is the translating hip control (bob / sway / crouch); every other joint pair is a fixed-length bone
        bad = {k: (round(min(v), 4), round(max(v), 4)) for k, v in lengths.items() if max(v) - min(v) > 2e-3 and k != "Root->Pelvis"}
        check(not bad, f"{cname}: bone lengths vary: {bad}")
        rec["maxBoneLengthVariation"] = round(max(max(v) - min(v) for k, v in lengths.items() if k != "Root->Pelvis"), 6)
        rec["pelvisTravel"] = round(max(lengths["Root->Pelvis"]) - min(lengths["Root->Pelvis"]), 5) if "Root->Pelvis" in lengths else None
        rec["rootYawDeg"] = [round(root_yaw[0], 2), round(root_yaw[-1], 2)]
        rec["rootTranslationDrift"] = round(float(np.linalg.norm(root_pos.max(0) - root_pos.min(0))), 5)
        check(rec["rootTranslationDrift"] < 1e-3, f"{cname}: the Root joint translates {rec['rootTranslationDrift']:.4f} (root motion must stay runtime-owned)")
        check(skel_err < 1e-5, f"{cname}: the Skeleton node moves ({skel_err:.5f})")
        for s in ("L", "R"):
            P = np.array(feet[s]["Sole"])
            rec[f"sole{s}MinY"] = round(float(P[:, 1].min()), 4)
            lowest = np.min(np.stack([np.array(feet[s][k])[:, 1] for k in FOOT_MARKS], 0), 0)
            rec[f"foot{s}LowestMinY"] = round(float(lowest.min()), 4)
            check(lowest.min() > GROUND - 0.012, f"{cname}: foot {s} dips below the floor by {GROUND - lowest.min():.4f}")
        # ---- transition contract: where does the clip start / end relative to the rest pose?
        d_start = float(np.linalg.norm(poses[0] - rest_pose, axis=1).max())
        d_end_rest = float(np.linalg.norm(poses[-1] - rest_pose, axis=1).max())
        d_loop = float(np.linalg.norm(poses[-1] - poses[0], axis=1).max())
        rec["startVsRest"], rec["endVsRest"], rec["endVsStart"] = round(d_start, 5), round(d_end_rest, 5), round(d_loop, 5)
        if cname in LOOP_CLIPS:
            check(d_loop < 3e-3, f"{cname}: loop does not close (end differs from start by {d_loop:.4f})")
        if cname in ACTION_CLIPS:
            check(d_start < 3e-3, f"{cname}: does not start in the rest pose (max {d_start:.4f})")
            check(d_end_rest < 3e-3, f"{cname}: does not end in the rest pose (max {d_end_rest:.4f})")
        if cname in TURN_CLIPS and cm:
            yaw = math.radians(cm["rootYawDeltaDeg"])
            Ry = translation(root_rest_p) @ rot_y(yaw) @ translation(-root_rest_p)
            expected = (Ry[:3, :3] @ rest_pose.T).T + Ry[:3, 3]
            d_turn = float(np.linalg.norm(poses[-1] - expected, axis=1).max())
            rec["endVsYawedRest"] = round(d_turn, 5)
            check(d_start < 3e-3, f"{cname}: does not start in the rest pose (max {d_start:.4f})")
            check(d_turn < 4e-3, f"{cname}: does not end in the rest pose yawed by {cm['rootYawDeltaDeg']} deg (max {d_turn:.4f})")
            check(abs((root_yaw[-1] - root_yaw[0]) - cm["rootYawDeltaDeg"]) < 1.0, f"{cname}: root yaw delta {root_yaw[-1] - root_yaw[0]:.2f} vs contract {cm['rootYawDeltaDeg']}")
            yaw_series = np.array(root_yaw)
            dy = np.diff(yaw_series)
            check(np.all(dy * np.sign(yaw) >= -1e-6), f"{cname}: root yaw is not monotonic")
            check(np.abs(dy).max() < 6.0, f"{cname}: root yaw jumps {np.abs(dy).max():.2f} deg between 60 Hz samples")
            ev = cm["events"]
            inner = "L" if "Left" in cname else "R"
            outer = "R" if inner == "L" else "L"
            for s, (t0, t1) in ((outer, (0.0, ev["outerFootUp"])), (inner, (ev["innerFootDown"], dur)), (inner, (0.0, ev["innerFootUp"])), (outer, (ev["outerFootDown"], dur))):
                P = np.array(feet[s]["Sole"])
                m = (sample_t >= t0 + 0.01) & (sample_t <= t1 - 0.01)
                if m.sum() >= 2:
                    drift = float(np.linalg.norm(P[m].max(0) - P[m].min(0)))
                    rec[f"plantedDrift{s}_{t0:.2f}-{t1:.2f}"] = round(drift, 4)
                    check(drift < 0.01, f"{cname}: planted Sole.{s} drifts {drift:.4f} during {t0:.2f}-{t1:.2f}s")
        if cname == "WalkStart" and walk0 is not None:
            d_entry = float(np.linalg.norm(poses[-1] - walk0, axis=1).max())
            rec["endVsWalkPhase0"] = round(d_entry, 5)
            check(d_start < 3e-3, f"WalkStart: does not start in the rest pose (max {d_start:.4f})")
            check(d_entry < 3e-3, f"WalkStart: does not end in the WalkCycle phase-0 pose (max {d_entry:.4f})")
        if cname == "WalkStop" and walk0 is not None:
            d_exit = float(np.linalg.norm(poses[0] - walk0, axis=1).max())
            rec["startVsWalkPhase0"] = round(d_exit, 5)
            check(d_exit < 3e-3, f"WalkStop: does not start in the WalkCycle phase-0 pose (max {d_exit:.4f})")
            check(d_end_rest < 3e-3, f"WalkStop: does not end in the rest pose (max {d_end_rest:.4f})")
        if cm and "rootDistanceByFrame" in cm:
            # gait clips: the placement node advances by the contract's distance curve; any foot marker that is on the floor at
            # two consecutive samples must move backward by exactly that advance (rolling no-slip), with no lateral drift
            curve = np.array(cm["rootDistanceByFrame"], float)
            fps = float(rig.get("fps", 30))
            check(abs(curve[0]) < 1e-6 and np.all(np.diff(curve) >= -1e-6), f"{cname}: rootDistanceByFrame must start at 0 and never decrease")
            check(len(curve) == cm["frames"] + 1, f"{cname}: rootDistanceByFrame has {len(curve)} entries for {cm['frames']} frames")
            dist = lambda tt: float(np.interp(tt * fps, np.arange(len(curve)), curve))
            spd_ref = max(cm.get("speed", 0.0), cm.get("speedStart", 0.0), cm.get("speedEnd", 0.0))
            if cname == "WalkCycle":
                check(abs(cm["strideLength"] / cm["durationSeconds"] - cm["speed"]) < 1e-3, "WalkCycle: speed != strideLength / duration")
                check(abs(curve[-1] - cm["strideLength"]) < 1e-3, "WalkCycle: rootDistanceByFrame does not end at strideLength")
            if "speedEnd" in cm:
                v_end = (curve[-1] - curve[-2]) * fps
                check(abs(v_end - cm["speedEnd"]) < 0.15 * spd_ref + 1e-6, f"{cname}: end speed {v_end:.3f} vs contract speedEnd {cm['speedEnd']}")
            if "speedStart" in cm:
                v0 = (curve[1] - curve[0]) * fps
                check(abs(v0 - cm["speedStart"]) < 0.15 * spd_ref + 1e-6, f"{cname}: start speed {v0:.3f} vs contract speedStart {cm['speedStart']}")
            for s in ("L", "R"):
                M = {k: np.array(feet[s][k]) for k in FOOT_MARKS}
                on = {k: (M[k][:, 1] - GROUND) < FLOOR_TOL for k in FOOT_MARKS}
                worst_slip, worst_lat, worst_lift = 0.0, 0.0, 0.0
                for (t0, t1) in cm.get("contacts", {}).get(s, []):
                    m = (sample_t >= t0 - 1e-6) & (sample_t <= t1 + 1e-6)
                    idx = np.nonzero(m)[0]
                    touching = np.any(np.stack([on[k][idx] for k in FOOT_MARKS]), 0)
                    lost = sample_t[idx][~touching]
                    check(touching.all(), f"{cname} foot {s}: no foot marker touches the floor at t={np.round(lost[:5], 3).tolist()} inside the declared contact {t0:.2f}-{t1:.2f}s")
                    rec[f"contact{s}_{t0:.2f}-{t1:.2f}"] = {"samples": int(m.sum()), "touchingAll": bool(touching.all())}
                for k in FOOT_MARKS:
                    for a_ in range(len(sample_t) - 1):
                        b_ = a_ + 1
                        if on[k][a_] and on[k][b_]:
                            dt = sample_t[b_] - sample_t[a_]
                            dz = M[k][b_][2] - M[k][a_][2]
                            dd = dist(sample_t[b_]) - dist(sample_t[a_])
                            worst_slip = max(worst_slip, abs((dz + dd) / dt))
                            worst_lat = max(worst_lat, abs((M[k][b_][0] - M[k][a_][0]) / dt))
                in_contact = np.zeros(len(sample_t), bool)
                for (t0, t1) in cm.get("contacts", {}).get(s, []):
                    in_contact |= (sample_t >= t0 - 1e-6) & (sample_t <= t1 + 1e-6)
                lowest = np.min(np.stack([M[k][:, 1] for k in FOOT_MARKS], 0), 0)
                if (~in_contact).any():
                    worst_lift = float((lowest[~in_contact] - GROUND).max())
                    check(worst_lift > 0.05, f"{cname} foot {s}: swing foot never clears the floor (peak {worst_lift:.3f})")
                rec[f"noSlip{s}"] = {"maxFloorSpeedError": round(worst_slip, 4), "maxLateralSpeed": round(worst_lat, 4), "swingPeakClearance": round(worst_lift, 4)}
                check(worst_slip < 0.072, f"{cname} foot {s}: a planted marker slides (speed error {worst_slip:.3f}/s against the floor)")
                check(worst_lat < 0.06, f"{cname} foot {s}: a planted marker drifts sideways at {worst_lat:.3f}/s")
        if cname == "Press" and cm:
            ev = cm["events"]
            key = cm["nominalKey"]
            P0 = np.array(key["contact"], float)
            nrm = np.array(key["faceNormal"], float)
            nrm /= np.linalg.norm(nrm)
            at = lambda tt: pad[int(np.argmin(np.abs(sample_t - tt)))]
            d_contact = float(np.linalg.norm(at(ev["contact"]) - P0))
            depth = float((P0 - at(ev["pressed"])) @ nrm)
            rec["padToKeyAtContact"], rec["pressDepthAlongNormal"] = round(d_contact, 4), round(depth, 4)
            check(d_contact < 0.02, f"Press: PressContact is {d_contact:.4f} from the nominal key at the contact event")
            check(0.6 * key["travel"] <= depth <= 1.4 * key["travel"], f"Press: key travel {depth:.4f} vs nominal {key['travel']}")
            pre = float((at(ev["preContact"]) - P0) @ nrm)
            check(pre > 0.03, f"Press: the hand does not approach from in front of the key face (pre-contact offset {pre:.4f})")
        if cname in ("Press", "Pickup", "Discard", "SipLift", "Sip"):
            for s in ("L", "R"):
                P = np.array(feet[s]["Sole"])
                drift = float(np.linalg.norm(P.max(0) - P.min(0)))
                rec[f"plantedDrift{s}"] = round(drift, 4)
                check(drift < 0.01, f"{cname}: planted Sole.{s} drifts {drift:.4f}")
            hip_move = float(np.linalg.norm(hip - hip[0], axis=1).max())
            rec["hipCenterMaxDisplacement"] = round(hip_move, 4)
            if cname == "Press":
                check(hip_move < 0.05, f"Press: the hip centre moves {hip_move:.3f} (the torso must not do the pressing)")
            if cname == "Pickup":
                check(hip_move > 0.10, f"Pickup: the hips only move {hip_move:.3f}; the crouch is missing")
        if cname == "Sip":
            morph_nodes = {names[ch["target"]["node"]] for ch in a["channels"] if "node" in ch["target"] and ch["target"]["path"] == "weights"}
            check(morph_nodes == set(EXPECTED_MORPHS), f"Sip: morph weight channels on {sorted(morph_nodes)} != {sorted(EXPECTED_MORPHS)}")
            check(("HeadSquash", "rotation") in targets and ("Visor", "translation") in targets, "Sip: original HeadSquash lean / Visor bounce channels missing")
        info["animations"][cname] = rec

    # ------------------------------------------------------------------ original preservation vs snapshot
    pres = {}
    if os.path.exists(args.snapshot):
        snap = np.load(args.snapshot)
        for ni, n in enumerate(js["nodes"]):
            name = n.get("name")
            if name not in ORIGINAL_MESHES or "mesh" not in n:
                continue
            me = js["meshes"][n["mesh"]]
            prim = me["primitives"][0]
            pos = g.accessor(prim["attributes"]["POSITION"])
            Mw = rest_globals[ni]
            P = pos @ Mw[:3, :3].T + Mw[:3, 3]
            Sg = to_gltf(snap[name + "|V"])
            tree = cKDTree(Sg)
            d, idx = tree.query(P)
            r = {"glbVerts": int(len(P)), "snapshotVerts": int(len(Sg)), "maxNearestDist": round(float(d.max()), 6)}
            check(d.max() < 2e-4, f"{name}: geometry deviates from the original snapshot by {d.max():.5f}")
            if "COLOR_0" in prim["attributes"] and (name + "|Col") in snap.files:
                # coincident snapshot vertices (seams between parts) can carry different colours: match the colour against
                # every snapshot vertex at the same position, not only the arbitrary nearest one
                C = g.accessor(prim["attributes"]["COLOR_0"])[:, :3]
                SCall = snap[name + "|Col"][:, :3]
                dk, ik = tree.query(P, k=8)
                cand = np.where(dk < 1e-5, 1.0, np.nan)                                   # (n, 8) mask of coincident candidates
                diff = np.nanmin(np.abs(C[:, None, :] - SCall[ik]).max(-1) * cand, axis=1)
                diff = np.where(np.isnan(diff), np.abs(C - SCall[idx]).max(-1), diff)
                r["maxColorDiff"] = round(float(diff.max()), 5)
                check(diff.max() < 0.01, f"{name}: vertex colours deviate by {diff.max():.4f}")
            for k, tname in enumerate(me.get("extras", {}).get("targetNames", [])):
                if (name + "|key|" + tname) in snap.files:
                    D = g.accessor(prim["targets"][k]["POSITION"]) @ Mw[:3, :3].T
                    SDg = to_gltf(snap[name + "|key|" + tname])[idx]
                    r[f"morph:{tname}"] = round(float(np.abs(D - SDg).max()), 6)
                    check(np.abs(D - SDg).max() < 2e-4, f"{name}: morph {tname} deviates by {np.abs(D - SDg).max():.5f}")
            pres[name] = r
        for name in ORIGINAL_MESHES:
            check(name in pres, f"{name}: original mesh missing from the export")
    else:
        problems.append(f"snapshot {args.snapshot} not found: original preservation not verified")
    info["originalPreservation"] = pres

    # ------------------------------------------------------------------ posed cross-check: exported skin + clips vs Blender evaluation
    posed = {}
    if os.path.exists(args.poses):
        ps = np.load(args.poses)
        fps = float(ps["fps"][0]) if "fps" in ps.files else 30.0
        keys = [k for k in ps.files if k.count("|") == 2 and not k.startswith("rest|")]
        mapping = {}
        for ni, n in enumerate(js["nodes"]):
            name = n.get("name")
            if "mesh" not in n or ("rest|" + name) not in ps.files:
                continue
            prim = js["meshes"][n["mesh"]]["primitives"][0]
            pos = g.accessor(prim["attributes"]["POSITION"])
            Mw = rest_globals[ni] if "skin" not in n else np.eye(4)
            P = pos @ Mw[:3, :3].T + Mw[:3, 3]
            d, idx = cKDTree(to_gltf(ps["rest|" + name])).query(P)
            check(d.max() < 2e-4, f"{name}: rest positions do not match the pose snapshot ({d.max():.5f})")
            mapping[name] = (ni, idx)
        worst_all = 0.0
        for key in sorted(keys):
            cname, frame, name = key.split("|")
            if name not in mapping or cname not in anims:
                continue
            ni, idx = mapping[name]
            n = js["nodes"][ni]
            prim = js["meshes"][n["mesh"]]["primitives"][0]
            t = int(frame) / fps
            G, W = sc.sample(anims[cname], t)
            pos = g.accessor(prim["attributes"]["POSITION"]).copy()
            if ni in W and prim.get("targets"):
                for k, tgt in enumerate(prim["targets"]):
                    if abs(W[ni][k]) > 1e-9:
                        pos += W[ni][k] * g.accessor(tgt["POSITION"])
            if "skin" in n:
                sk = skins[n["skin"]]
                Jx = g.accessor(prim["attributes"]["JOINTS_0"]).astype(int)
                Wt = g.accessor(prim["attributes"]["WEIGHTS_0"])
                mats = np.array([G[j] @ ibms[(n["skin"], j)] for j in sk["joints"]])        # (J, 4, 4)
                hom = np.concatenate([pos, np.ones((len(pos), 1))], 1)
                out = np.zeros((len(pos), 3))
                for col in range(4):
                    Mv = mats[Jx[:, col]]                                                   # (n, 4, 4)
                    out += Wt[:, col:col + 1] * np.einsum("nij,nj->ni", Mv, hom)[:, :3]
                P = out
            else:
                M = G[ni]
                P = pos @ M[:3, :3].T + M[:3, 3]
            B = to_gltf(ps[key])[idx]
            err = float(np.linalg.norm(P - B, axis=1).max())
            posed[key] = round(err, 6)
            worst_all = max(worst_all, err)
            check(err < 2e-3, f"posed cross-check {key}: exported skin/clip differs from Blender's evaluation by {err:.5f}")
        info["posedCrossCheckMax"] = round(worst_all, 6)
        info["posedCrossCheckCount"] = len(posed)
        check(len(posed) >= 20, f"posed cross-check covered only {len(posed)} mesh/frame pairs")
    else:
        problems.append(f"pose snapshot {args.poses} not found: exported skinning not cross-checked against Blender")
    info["posedCrossCheck"] = posed
    return finish(args, info, problems, mesh_info, pres)


def finish(args, info, problems, mesh_info, pres):
    info["problems"] = problems
    info["passed"] = not problems
    os.makedirs(os.path.dirname(args.report), exist_ok=True)
    with open(args.report, "w", encoding="utf-8") as fh:
        json.dump(info, fh, indent=1)
    print(json.dumps({k: v for k, v in info.items() if k not in ("meshes", "animations", "originalPreservation", "skin0", "posedCrossCheck", "rigidOriginalHierarchy")}, indent=1))
    print("animations:", json.dumps(info.get("animations")))
    print("preservation:", json.dumps(pres))
    print("posed:", json.dumps(info.get("posedCrossCheck")))
    print("PASSED" if not problems else f"FAILED ({len(problems)} problems)")
    for p in problems:
        print(" -", p)
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
