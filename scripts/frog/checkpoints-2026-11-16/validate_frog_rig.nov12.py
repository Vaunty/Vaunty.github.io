"""Standalone (no Blender) validator for assets/mascot-rigged.glb.

    python scripts/frog/validate_frog_rig.py [--glb assets/mascot-rigged.glb] [--snapshot scripts/frog/checkpoints-2026-11-12/original-world-snapshot.npz]
                                             [--report test-results/frog-rig-validation.json]

Checks the exported skin/joint/inverse-bind data, 4-influence normalised weights, finite bounds, morph targets,
clip names/durations, constant bone lengths over every sampled clip, sole drift during declared contact phases,
planted feet during turns, the marker/hierarchy contract in extras.rig_json, and that every original mesh still
matches the pre-rig world-space snapshot (positions + vertex colours) within float precision.
Exit code 0 = all checks passed.
"""
import argparse
import json
import math
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.abspath(os.path.join(HERE, "..", ".."))
CT = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
EXPECTED_JOINTS = ["Root", "Pelvis", "Spine", "Chest", "Neck", "HeadBone"] + [f"{b}.{s}" for s in "LR" for b in
                   ("Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Shin", "Foot", "Toes")]
EXPECTED_CLIPS = ["Idle", "WalkCycle", "TurnLeft45", "TurnRight45", "TurnLeft90", "TurnRight90", "Press", "Pickup", "Discard", "SipLift", "Sip"]
EXPECTED_MARKERS = ["Sole.L", "Sole.R", "Heel.L", "Heel.R", "ToeTip.L", "ToeTip.R", "Grip.L", "Grip.R", "HeldDrinkSocket", "PressContact",
                    "MouthContact", "StrawMouth", "HeadTop", "HipCenter", "Ground"]
EXPECTED_MORPHS = {"Head": ["CheekPuff", "Pucker", "SwallowHigh", "SwallowLow"], "Lips": ["CheekPuff", "Pucker"], "Box": ["Squeeze", "Sag"],
                   "Hand": ["Grip"], "Liquid": ["Fill"]}
SKINNED = ["Base", "Sleeves", "Hand", "Legs", "Shorts"]
ORIGINAL_MESHES = ["Base", "Box", "ChatBubbleFace", "ChatBubbleFrame", "Hand", "Head", "Lips", "Liquid", "Sleeves", "Straw", "VisorFrame", "VisorLenses"]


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

    def view(self, i):
        bv = self.js["bufferViews"][i]
        o = bv.get("byteOffset", 0)
        return self.bin[o:o + bv["byteLength"]], bv.get("byteStride")

    def accessor(self, i):
        a = self.js["accessors"][i]
        fmt, size = CT[a["componentType"]]
        n = NCOMP[a["type"]]
        count = a["count"]
        out = np.zeros((count, n), dtype=np.float64 if fmt == "f" else np.int64)
        if "bufferView" in a:
            raw, stride = self.view(a["bufferView"])
            off = a.get("byteOffset", 0)
            stride = stride or size * n
            dt = np.dtype("<" + fmt)
            for k in range(count):
                out[k] = np.frombuffer(raw, dtype=dt, count=n, offset=off + k * stride)
        if "sparse" in a:
            sp = a["sparse"]
            ir, _ = self.view(sp["indices"]["bufferView"])
            ifmt, _ = CT[sp["indices"]["componentType"]]
            idx = np.frombuffer(ir, dtype=np.dtype("<" + ifmt), count=sp["count"], offset=sp["indices"].get("byteOffset", 0))
            vr, _ = self.view(sp["values"]["bufferView"])
            vals = np.frombuffer(vr, dtype=np.dtype("<" + fmt), count=sp["count"] * n, offset=sp["values"].get("byteOffset", 0)).reshape(-1, n)
            out[idx] = vals
        if a.get("normalized") and fmt != "f":
            maxv = {"b": 127.0, "B": 255.0, "h": 32767.0, "H": 65535.0, "I": 4294967295.0}[fmt]
            out = np.maximum(out / maxv, -1.0)
        return out.astype(np.float64)


def trs(t, r, s):
    x, y, z, w = r
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * np.asarray(s)[None, :]
    M[:3, 3] = t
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
        self.rest = [(np.array(n.get("translation", [0, 0, 0]), float), np.array(n.get("rotation", [0, 0, 0, 1]), float), np.array(n.get("scale", [1, 1, 1]), float)) for n in self.nodes]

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
        local = [tuple(np.copy(v) for v in r) for r in self.rest]
        for ch in anim["channels"]:
            tgt = ch["target"]
            if "node" not in tgt or tgt["path"] == "weights":
                continue
            s = anim["samplers"][ch["sampler"]]
            times = self.g.accessor(s["input"])[:, 0]
            vals = self.g.accessor(s["output"])
            if t <= times[0]:
                v = vals[0]
            elif t >= times[-1]:
                v = vals[-1]
            else:
                k = int(np.searchsorted(times, t, side="right") - 1)
                u = (t - times[k]) / max(times[k + 1] - times[k], 1e-9)
                if s.get("interpolation", "LINEAR") == "STEP":
                    v = vals[k]
                elif tgt["path"] == "rotation":
                    v = slerp(vals[k], vals[k + 1], u)
                else:
                    v = vals[k] + u * (vals[k + 1] - vals[k])
            idx = {"translation": 0, "rotation": 1, "scale": 2}[tgt["path"]]
            l = list(local[tgt["node"]])
            l[idx] = np.array(v, float)
            local[tgt["node"]] = tuple(l)
        return self.globals(local)


def anim_duration(g, anim):
    return max(float(g.accessor(s["input"])[-1, 0]) for s in anim["samplers"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--glb", default=os.path.join(PROJ, "assets", "mascot-rigged.glb"))
    ap.add_argument("--snapshot", default=os.path.join(HERE, "checkpoints-2026-11-12", "original-world-snapshot.npz"))
    ap.add_argument("--report", default=os.path.join(PROJ, "test-results", "frog-rig-validation.json"))
    args = ap.parse_args()
    g = GLB(args.glb)
    js = g.js
    sc = Scene(g)
    problems, info = [], {"file": args.glb, "bytes": g.size, "generator": js["asset"].get("generator"),
                          "extensionsUsed": js.get("extensionsUsed", []), "extensionsRequired": js.get("extensionsRequired", [])}

    def check(cond, msg):
        if not cond:
            problems.append(msg)
        return cond

    # ---- nodes / hierarchy
    names = [n.get("name") for n in js["nodes"]]
    info["nodeCount"] = len(names)
    check(len(names) == len(set(names)), "duplicate node names: " + str([n for n in names if names.count(n) > 1]))
    for j in EXPECTED_JOINTS:
        check(j in sc.by_name, f"missing joint node {j}")
    for n in names:
        check(not n.startswith(("IK_", "CTRL_")), f"control bone leaked into export: {n}")
    for mname in EXPECTED_MARKERS:
        check(mname in sc.by_name, f"missing marker node {mname}")

    def pname(n):
        i = sc.by_name.get(n)
        return names[sc.parent[i]] if i is not None and i in sc.parent else None
    for child, parent in (("HeadTrack", "HeadBone"), ("HeadSquash", "HeadTrack"), ("Head", "HeadSquash"), ("Lips", "HeadSquash"), ("Visor", "HeadSquash"),
                          ("VisorFrame", "Visor"), ("VisorLenses", "Visor"), ("HeldDrinkSocket", "Hand.L"), ("DrinkRig", "HeldDrinkSocket"),
                          ("Box", "DrinkRig"), ("Straw", "DrinkRig"), ("Liquid", "DrinkRig"), ("PressContact", "Hand.R"), ("Grip.L", "Hand.L"),
                          ("Sole.L", "Foot.L"), ("ToeTip.R", "Toes.R"), ("MouthContact", "HeadBone"), ("Ground", "Mascot"), ("Skeleton", "Mascot"),
                          ("Pelvis", "Root"), ("Thigh.L", "Pelvis"), ("Clavicle.R", "Chest"), ("HeadBone", "Neck")):
        check(pname(child) == parent, f"{child} parent is {pname(child)}, expected {parent}")
    rest_globals = sc.globals(sc.rest)
    info["restWorld"] = {n: [round(float(v), 4) for v in rest_globals[sc.by_name[n]][:3, 3]] for n in ("HeadTrack", "HeldDrinkSocket", "DrinkRig", "Sole.L", "Sole.R", "Ground", "PressContact", "MouthContact", "Grip.L", "Grip.R") if n in sc.by_name}
    if "HeadTrack" in sc.by_name:
        p = rest_globals[sc.by_name["HeadTrack"]][:3, 3]
        check(np.allclose(p, [0, 0.03, 0], atol=1e-4), f"HeadTrack rest world {p.round(4)} != (0, 0.03, 0)")
    if "DrinkRig" in sc.by_name:
        p = rest_globals[sc.by_name["DrinkRig"]][:3, 3]
        check(np.allclose(p, [0, -0.46, 0.94], atol=1e-4), f"DrinkRig rest world {p.round(4)} != (0, -0.46, 0.94)")
    for s in ("L", "R"):
        p = rest_globals[sc.by_name[f"Sole.{s}"]][:3, 3]
        check(abs(p[1] + 2.55) < 1e-4, f"Sole.{s} rest y {p[1]:.4f} != -2.55")

    # ---- skins
    skins = js.get("skins", [])
    info["skinCount"] = len(skins)
    check(len(skins) >= 1, "no skins exported")
    joint_sets = []
    for si, sk in enumerate(skins):
        joints = sk["joints"]
        jn = [names[j] for j in joints]
        joint_sets.append(jn)
        ibm = g.accessor(sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)   # column-major -> row-major
        check(len(ibm) == len(joints), f"skin {si}: IBM count {len(ibm)} != joints {len(joints)}")
        check(np.isfinite(ibm).all(), f"skin {si}: non-finite inverse bind matrices")
        for k, j in enumerate(joints):
            expected = np.linalg.inv(rest_globals[j])
            # bind space = skeleton root space; the exporter expresses IBMs relative to the armature node
            arm_node = sk.get("skeleton", sc.by_name.get("Skeleton"))
            A = rest_globals[arm_node] if arm_node is not None else np.eye(4)
            expected_rel = np.linalg.inv(np.linalg.inv(A) @ rest_globals[j])
            if not (np.allclose(ibm[k], expected, atol=2e-4) or np.allclose(ibm[k], expected_rel, atol=2e-4)):
                problems.append(f"skin {si}: IBM of {names[j]} is not the inverse rest transform (bind pose != rest pose)")
                break
        info[f"skin{si}"] = {"joints": len(joints), "names": jn}
    for jn in joint_sets:
        for j in EXPECTED_JOINTS:
            check(j in jn, f"joint {j} missing from a skin")

    # ---- meshes
    mesh_info = {}
    tri_total = 0
    for ni, n in enumerate(js["nodes"]):
        if "mesh" not in n:
            continue
        me = js["meshes"][n["mesh"]]
        name = n.get("name")
        rec = {"primitives": len(me["primitives"]), "verts": 0, "tris": 0, "skin": n.get("skin")}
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
            rec["attributes"] = sorted(attrs.keys())
            if name in SKINNED:
                check("skin" in n, f"{name} is not skinned")
                check("JOINTS_0" in attrs and "WEIGHTS_0" in attrs, f"{name}: missing JOINTS_0/WEIGHTS_0")
                check("JOINTS_1" not in attrs, f"{name}: more than 4 influences exported")
                if "WEIGHTS_0" in attrs:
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
    # Legs/Shorts must reuse the original materials
    for ni, n in enumerate(js["nodes"]):
        if n.get("name") in ("Legs", "Shorts"):
            mats = {js["materials"][p["material"]]["name"] for p in js["meshes"][n["mesh"]]["primitives"]}
            check(mats == ({"Skin"} if n["name"] == "Legs" else {"BaseBlack"}), f"{n['name']} material {mats}")

    # ---- extras / contract
    sk_node = js["nodes"][sc.by_name["Skeleton"]] if "Skeleton" in sc.by_name else {}
    rig = None
    if "extras" in sk_node and "rig_json" in sk_node["extras"]:
        rig = json.loads(sk_node["extras"]["rig_json"])
        info["rigVersion"] = rig.get("version")
        for mname in rig["markers"]:
            check(mname in sc.by_name, f"contract marker {mname} missing from nodes")
            if mname in sc.by_name:
                p = rest_globals[sc.by_name[mname]][:3, 3]
                check(np.allclose(p, rig["markers"][mname]["rest"], atol=2e-3), f"marker {mname} rest {p.round(4)} != contract {rig['markers'][mname]['rest']}")
        for jname, jd in rig["skeleton"]["joints"].items():
            check(jname in sc.by_name, f"contract joint {jname} missing")
            if jname in sc.by_name:
                p = rest_globals[sc.by_name[jname]][:3, 3]
                check(np.allclose(p, jd["head"], atol=2e-3), f"joint {jname} head {p.round(4)} != contract {jd['head']}")
    else:
        problems.append("Skeleton node has no extras.rig_json contract")

    # ---- animations
    anims = {a["name"]: a for a in js.get("animations", [])}
    info["animations"] = {}
    check(sorted(anims) == sorted(EXPECTED_CLIPS), f"clip names {sorted(anims)} != {sorted(EXPECTED_CLIPS)}")
    joint_children = {}
    for i, n in enumerate(js["nodes"]):
        for c in n.get("children", []):
            if names[c] in EXPECTED_JOINTS and names[i] in EXPECTED_JOINTS:
                joint_children.setdefault(i, []).append(c)
    ground = -2.55
    for cname, a in anims.items():
        dur = anim_duration(g, a)
        rec = {"durationSeconds": round(dur, 4), "channels": len(a["channels"]), "samplers": len(a["samplers"])}
        targets = {(names[ch["target"]["node"]], ch["target"]["path"]) for ch in a["channels"] if "node" in ch["target"]}
        rec["animatedNodes"] = sorted({t[0] for t in targets})
        times = sorted({float(t) for s in a["samplers"] for t in g.accessor(s["input"])[:, 0]})
        rec["firstKeyTime"] = round(times[0], 4)
        check(times[0] < 1e-6, f"{cname}: first keyframe at {times[0]} (expected 0)")
        if rig and cname in rig["clips"]:
            check(abs(rig["clips"][cname]["durationSeconds"] - dur) < 0.04, f"{cname}: duration {dur:.3f} != contract {rig['clips'][cname]['durationSeconds']:.3f}")
        # bone lengths + sole motion over sampled frames
        sample_t = np.linspace(0, dur, min(len(times), 40))
        lengths = {}
        soles = {s: [] for s in ("L", "R")}
        feet = {s: {k: [] for k in ("Sole", "Heel", "ToeTip")} for s in ("L", "R")}
        root_yaw = []
        R0 = rest_globals[sc.by_name["Root"]][:3, :3]
        for t in sample_t:
            G = sc.sample(a, t)
            for pi, cs in joint_children.items():
                for c in cs:
                    L = float(np.linalg.norm(G[c][:3, 3] - G[pi][:3, 3]))
                    lengths.setdefault(f"{names[pi]}->{names[c]}", []).append(L)
            for s in ("L", "R"):
                soles[s].append(G[sc.by_name[f"Sole.{s}"]][:3, 3].copy())
                for k in ("Sole", "Heel", "ToeTip"):
                    feet[s][k].append(G[sc.by_name[f"{k}.{s}"]][:3, 3].copy())
            Rrel = G[sc.by_name["Root"]][:3, :3] @ R0.T          # rotation relative to the rest orientation
            fwd = Rrel @ np.array([0, 0, 1.0])
            root_yaw.append(math.degrees(math.atan2(fwd[0], fwd[2])))
        bad = {k: (round(min(v), 4), round(max(v), 4)) for k, v in lengths.items() if max(v) - min(v) > 2e-3 and not k.startswith("Root->")}
        check(not bad, f"{cname}: bone lengths vary: {bad}")
        rec["maxBoneLengthVariation"] = round(max(max(v) - min(v) for k, v in lengths.items() if not k.startswith("Root->")), 6)
        rec["rootYawDeg"] = [round(root_yaw[0], 2), round(root_yaw[-1], 2)]
        for s in ("L", "R"):
            P = np.array(soles[s])
            rec[f"sole{s}MinY"] = round(float(P[:, 1].min()), 4)
            check(P[:, 1].min() > ground - 0.012, f"{cname}: Sole.{s} dips below ground by {ground - P[:, 1].min():.4f}")
        if cname == "WalkCycle" and rig:
            spd = rig["clips"]["WalkCycle"]["speed"]
            for s in ("L", "R"):
                # the foot rolls heel -> sole -> toes during a contact: the LOWEST foot marker is the pivot
                stack = np.stack([np.array(feet[s][k]) for k in ("Sole", "Heel", "ToeTip")], 0)   # (3, n, 3)
                low = stack[np.argmin(stack[:, :, 1], axis=0), np.arange(stack.shape[1])]          # (n, 3)
                for (t0, t1) in rig["clips"]["WalkCycle"]["contacts"][s]:
                    m = (sample_t >= t0 + 0.02) & (sample_t <= t1 - 0.02)
                    if m.sum() < 3:
                        continue
                    z = low[m, 2]
                    tt = sample_t[m]
                    fit = np.polyfit(tt, z, 1)
                    resid = z - np.polyval(fit, tt)
                    rec[f"contact{s}_{t0:.2f}-{t1:.2f}"] = {"pivotSlideSpeedZ": round(float(fit[0]), 4), "expected": round(-spd, 4), "linearityResidual": round(float(np.abs(resid).max()), 4),
                                                            "pivotHeightRange": [round(float(low[m, 1].min()), 4), round(float(low[m, 1].max()), 4)], "lateralDrift": round(float(low[m, 0].max() - low[m, 0].min()), 4)}
                    check(abs(fit[0] + spd) < 0.12 * spd, f"WalkCycle foot {s}: planted pivot slide speed {fit[0]:.3f} vs expected {-spd:.3f}")
                    check(np.abs(resid).max() < 0.03, f"WalkCycle foot {s}: contact phase not linear ({np.abs(resid).max():.4f})")
                    check(low[m, 1].max() - ground < 0.015, f"WalkCycle foot {s}: ground contact lost by {low[m, 1].max() - ground:.4f}")
        if cname.startswith("Turn") and rig:
            ev = rig["clips"][cname]["events"]
            inner = "L" if "Left" in cname else "R"
            outer = "R" if inner == "L" else "L"
            for s, (t0, t1) in ((outer, (0.0, ev["outerFootUp"])), (inner, (ev["innerFootDown"], dur))):
                P = np.array(soles[s])
                m = (sample_t >= t0 + 0.01) & (sample_t <= t1 - 0.01)
                if m.sum() >= 2:
                    drift = float(np.linalg.norm(P[m].max(0) - P[m].min(0)))
                    rec[f"plantedDrift{s}"] = round(drift, 4)
                    check(drift < 0.01, f"{cname}: planted Sole.{s} drifts {drift:.4f}")
            check(abs((root_yaw[-1] - root_yaw[0]) - rig["clips"][cname]["rootYawDeltaDeg"]) < 1.0, f"{cname}: root yaw delta {root_yaw[-1] - root_yaw[0]:.2f} vs contract {rig['clips'][cname]['rootYawDeltaDeg']}")
        info["animations"][cname] = rec

    # ---- original preservation vs snapshot
    if os.path.exists(args.snapshot):
        snap = np.load(args.snapshot)
        pres = {}
        for ni, n in enumerate(js["nodes"]):
            name = n.get("name")
            if name not in ORIGINAL_MESHES or "mesh" not in n:
                continue
            me = js["meshes"][n["mesh"]]
            prim = me["primitives"][0]
            pos = g.accessor(prim["attributes"]["POSITION"])
            Mw = rest_globals[ni] if "skin" not in n else rest_globals[sc.by_name["Skeleton"]] @ np.eye(4) if False else rest_globals[ni]
            P = pos @ Mw[:3, :3].T + Mw[:3, 3]
            S = snap[name + "|V"]
            Sg = np.stack([S[:, 0], S[:, 2], -S[:, 1]], 1)
            # nearest-neighbour (chunked brute force)
            d = np.empty(len(P))
            idx = np.empty(len(P), int)
            for i in range(0, len(P), 400):
                dd = ((P[i:i + 400, None, :] - Sg[None, :, :]) ** 2).sum(-1)
                idx[i:i + 400] = dd.argmin(1)
                d[i:i + 400] = np.sqrt(dd.min(1))
            r = {"glbVerts": int(len(P)), "snapshotVerts": int(len(Sg)), "maxNearestDist": round(float(d.max()), 6)}
            check(d.max() < 2e-4, f"{name}: geometry deviates from the original snapshot by {d.max():.5f}")
            if "COLOR_0" in prim["attributes"] and (name + "|Col") in snap.files:
                C = g.accessor(prim["attributes"]["COLOR_0"])[:, :3]
                SC = snap[name + "|Col"][idx][:, :3]
                r["maxColorDiff"] = round(float(np.abs(C - SC).max()), 5)
                check(np.abs(C - SC).max() < 0.01, f"{name}: vertex colours deviate by {np.abs(C - SC).max():.4f}")
            for k, tname in enumerate(me.get("extras", {}).get("targetNames", [])):
                if (name + "|key|" + tname) in snap.files:
                    D = g.accessor(prim["targets"][k]["POSITION"]) @ Mw[:3, :3].T
                    SD = snap[name + "|key|" + tname]
                    SDg = np.stack([SD[:, 0], SD[:, 2], -SD[:, 1]], 1)[idx]
                    r[f"morph:{tname}"] = round(float(np.abs(D - SDg).max()), 6)
                    check(np.abs(D - SDg).max() < 2e-4, f"{name}: morph {tname} deviates by {np.abs(D - SDg).max():.5f}")
            pres[name] = r
        info["originalPreservation"] = pres
    info["problems"] = problems
    info["passed"] = not problems
    os.makedirs(os.path.dirname(args.report), exist_ok=True)
    with open(args.report, "w", encoding="utf-8") as fh:
        json.dump(info, fh, indent=1)
    print(json.dumps({k: v for k, v in info.items() if k not in ("meshes", "animations", "originalPreservation", "skin0")}, indent=1))
    print("meshes:", json.dumps(mesh_info))
    print("animations:", json.dumps(info["animations"]))
    print("preservation:", json.dumps(info.get("originalPreservation")))
    print("PASSED" if not problems else f"FAILED ({len(problems)} problems)")
    for p in problems:
        print(" -", p)
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
