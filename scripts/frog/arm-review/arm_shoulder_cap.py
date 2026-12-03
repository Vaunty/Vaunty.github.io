"""Arm-review derivative, step 3d (Blender): the shoulder caps (shoulder-cap repair, 2026-11-20).

Run inside the live Blender session that has scripts/frog/mascot-rigged.blend open, through Blender MCP. Called by
arm_sleeve_shapes.build() on that step's candidate Sleeves COPY; the open file's own data is only read.

Why (root's 2026-11-20 review of the exact page camera, motion-frame-pacing partB run-shoulders.jpg): during the run
and the throws the sleeve's proximal cap curls over the jacket's shoulder into a separate, hooked band -- on all three
full-body models. Cause (Blender MCP, live scene): the rig builder's generic chain rule (build_frog_rig.skin_meshes:
chain_weights(sp, [0.16], [0.09])) gives the top of each sleeve to its Clavicle and blends it into the UpperArm over
0.07-0.25 of the shoulder-elbow line -- across the visible tube outside the jacket (BFS rings 7-20 of 47 from the
shoulder-end pole), while the green arm inside the sleeve is 100 % UpperArm. Bound at the carton hold, every upper-arm
swing away from it (run pump, throw, relaxed arms, reach, press, sips) blends two rotations 50-70 degrees apart there:
the tube shears and kinks (ring planes up to 77 degrees off the centreline, a 62-degree kink, sections collapsing to
0.81 of their radius) and the cap, left pointing the hold's way, hooks over the shoulder.

1. Weights: every vertex of each sleeve 1.0 on its side's UpperArm (Clavicle 0). The visible tube then follows the
   upper arm exactly like the green arm inside it; the shoulder end turns with the arm about the joint. Measured and
   rejected: moving the Clavicle blend into the dome beyond the joint, or across it -- linear blend skinning collapses
   a blended dome (to 0.87 of its radius at a full sip) and still shears the tube 31-36 degrees.

2. Correctives. Each sleeve's crown already sits inside the head's wide underside at the carton hold (the bind seam
   the skeletal suite subtracts: 117 vertices per side, up to 8.6 cm). A rigid sleeve carries it with the arm: as the
   arm rises (sips, the top-row press) the crown of the proximal tube rises further into the head (up to 6.3 cm beyond
   the hold), and as it swings out or hangs, the outer side of the shoulder dome does (the dome is not centred on the
   joint: 0.08-0.23 from it). Hidden in the opaque head, but new head contact (the top-row press: 7/6 new sleeve/head
   triangle pairs desktop, 12/6 phone). Two bind-space correctives per sleeve, made here at exact driver poses
   (export-shoulder-pose.mjs, from the body-review base):
     SleeveCrown.<side>  at the deepest sip (Projects at full lift, with the page's head lean),
     SleeveDome.<side>   at the relaxed hang (the end of the throw: the arm-review correctives' own reference pose).
   At its pose, every sleeve vertex that is deeper inside the Head than at the bind state is pushed out along the
   head's outward normal (+ MARGIN; at most CAP); the push is spread smoothly over the sleeve (constrained Laplacian:
   each pushed vertex keeps at least its push along its normal, zero from ring BOUNDARY on), and mapped back to bind
   space through the UpperArm deform (the sleeve is rigid on it). Key normals: the keyed shape's own bind-space vertex
   normals (as SleeveRelax / SleeveBend). src/skeletal-frog.js weights each key by how far its own reference point
   (the push-weighted centroid of the pushed vertices, bind space) rises in the chest's rest frame, relative to its
   rise at the reference pose: 0 at the carton hold and whenever that part of the sleeve moves down, 1 at the
   reference, a C1 ramp from 0 (RAMP) and at most MAX. The SleeveRelax / SleeveBend keys are applied at each pose with
   the driver's own elbow-angle weights while the correctives are made.
"""
import bpy, json, math, os
import numpy as np
from collections import deque
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

SLEEVE_GROUPS = ('Clavicle.L', 'UpperArm.L', 'Clavicle.R', 'UpperArm.R')
RULE = 'shoulder: every Sleeves vertex 1.0 on its side\'s UpperArm (Clavicle 0); was the rig builder\'s chain rule (Clavicle -> UpperArm over 0.07-0.25 of the shoulder-elbow line)'
SHOULDER = {'crown': {'pose': 'crown', 'cap': 0.056}, 'dome': {'pose': 'dome', 'cap': 0.050},
            'margin': 0.016, 'maxRing': 26, 'boundary': 32, 'iters': 400, 'ramp': 0.08, 'max': 2.0}
NAMES = {'crown': 'SleeveCrown', 'dome': 'SleeveDome'}
ORDER = ['SleeveCrown.L', 'SleeveCrown.R', 'SleeveDome.L', 'SleeveDome.R']
C3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))            # glTF vector -> Blender vector
C4 = C3.to_4x4()
HEAD_OBJS = ('HeadTrack', 'HeadSquash', 'Visor')


# ----------------------------------------------------------------------------- 1. weights
def islands(obj):
    """The sleeve's connected islands as {side: [vertex ids]} (side by the island's mean x: + = the frog's left)."""
    me = obj.data; nb = [[] for _ in me.vertices]
    for e in me.edges:
        a, b = e.vertices; nb[a].append(b); nb[b].append(a)
    seen, out = set(), []
    for s in range(len(me.vertices)):
        if s in seen:
            continue
        comp, q = [], deque([s]); seen.add(s)
        while q:
            i = q.popleft(); comp.append(i)
            for j in nb[i]:
                if j not in seen:
                    seen.add(j); q.append(j)
        out.append(sorted(comp))
    assert len(out) == 2, f'expected two sleeve islands, found {len(out)}'
    sides = {}
    for comp in out:
        x = sum(me.vertices[i].co.x for i in comp) / len(comp)
        sides['L' if x > 0 else 'R'] = comp
    assert set(sides) == {'L', 'R'}
    return sides


def exact_weights(obj):
    gi = {g.index: g.name for g in obj.vertex_groups}
    return [sorted((gi[g.group], g.weight) for g in v.groups) for v in obj.data.vertices]


def rounded(lst, digits=7):
    return sorted(((k, round(x, digits)) for k, x in lst if x > 0), key=lambda t: (-t[1], t[0]))


def table(obj):
    """New exact weights for every Sleeves vertex (the rule) and the side of each vertex."""
    assert tuple(g.name for g in obj.vertex_groups) == SLEEVE_GROUPS, [g.name for g in obj.vertex_groups]
    side_of = [None] * len(obj.data.vertices)
    for s, comp in islands(obj).items():
        for i in comp:
            side_of[i] = s
    assert all(s is not None for s in side_of)
    return [[('UpperArm.' + s, 1.0)] for s in side_of], side_of


def write_groups(obj, tab):
    allv = list(range(len(obj.data.vertices)))
    for nm in SLEEVE_GROUPS:
        obj.vertex_groups[nm].remove(allv)
    for i, lst in enumerate(tab):
        for nm, w in lst:
            if w > 0:
                obj.vertex_groups[nm].add([i], float(w), 'REPLACE')
    obj.data.update()


def write_json(path, old_exact, rest_gltf, side_of, tab):
    """arm-sleeve-weights.json: per vertex its glTF-axis rest position and its current (original) and new weights,
    both read by the caller from the LIVE (original) Sleeves data. make-arm-review-glb.mjs verifies both against the
    GLB before writing the new ones."""
    old = [rounded(w) for w in old_exact]
    new = [rounded(w) for w in tab]
    changed = [i for i in range(len(old)) if old[i] != new[i]]
    by_side = {s: sum(1 for i in changed if side_of[i] == s) for s in ('L', 'R')}
    data = {'version': 1, 'mesh': 'Sleeves', 'source': 'scripts/frog/mascot-rigged.blend', 'groups': list(SLEEVE_GROUPS), 'rule': RULE,
            'changed': len(changed), 'changedBySide': by_side,
            'vertices': [{'p': [round(c, 6) for c in rest_gltf[i]], 'old': old[i], 'new': new[i]} for i in range(len(rest_gltf))]}
    with open(path, 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    return {'path': path, 'changed': len(changed), 'by_side': by_side, 'vertices': len(rest_gltf)}


def apply(obj):
    """Write the rule on obj, which must carry the candidate COPY of the Sleeves mesh (the caller swaps the copy in
    and asserts the original datablock unchanged afterwards). Returns (table, side of each vertex)."""
    tab, side_of = table(obj)
    write_groups(obj, tab)
    assert [rounded(w) for w in exact_weights(obj)] == [rounded(w) for w in tab]
    return tab, side_of


# ----------------------------------------------------------------------------- 2. correctives
def m4(a):  # three.js column-major array -> mathutils Matrix
    return Matrix([a[0:4], a[4:8], a[8:12], a[12:16]]).transposed()


class Posed:
    """Pose the Mascot, every joint and the head objects from a three.js pose (glTF axes) with NLA/actions/constraints
    off; everything restored on exit (the rig builder's and the earlier helpers' method: world-space joint deltas
    against the GLB rest rotations)."""

    def __init__(self, pose, rest):
        self.pose, self.rest = pose, rest

    def __enter__(self):
        arm = bpy.data.objects['Skeleton']; ad = arm.animation_data; mascot = bpy.data.objects['Mascot']
        self.arm, self.ad, self.mascot = arm, ad, mascot
        self.state = {'use_nla': ad.use_nla, 'action': ad.action, 'mascot': mascot.matrix_world.copy(),
                      'cons': {(pb.name, i): c.mute for pb in arm.pose.bones for i, c in enumerate(pb.constraints)},
                      'basis': {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones},
                      'heads': {n: (bpy.data.objects[n].matrix_basis.copy(), bpy.data.objects[n].animation_data.use_nla if bpy.data.objects[n].animation_data else None) for n in HEAD_OBJS}}
        ad.use_nla = False; ad.action = None
        for pb in arm.pose.bones:
            for c in pb.constraints:
                c.mute = True
        for n in HEAD_OBJS:
            o = bpy.data.objects[n]
            if o.animation_data:
                o.animation_data.use_nla = False
        p, rest = self.pose, self.rest
        mm = m4(p['mascot']); mascot.matrix_world = C4 @ mm @ C4.inverted()
        for pb in arm.pose.bones:
            pb.matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update()
        inv = mm.inverted()
        for name in [b.name for b in arm.data.bones]:
            three = name.replace('.', '')
            if three not in p['bones']:
                continue
            loc, q, _ = (inv @ m4(p['bones'][three])).decompose()
            r = rest[three]
            delta = q @ Quaternion((r[3], r[0], r[1], r[2])).inverted()
            mb = ((C3 @ delta.to_matrix() @ C3.transposed()) @ arm.data.bones[name].matrix_local.to_3x3()).to_4x4()
            mb.translation = C3 @ loc
            arm.pose.bones[name].matrix = mb
            bpy.context.view_layer.update()
        for n in HEAD_OBJS:  # parents first: HeadTrack -> HeadSquash -> Visor
            bpy.data.objects[n].matrix_world = C4 @ m4(p['objects'][n]) @ C4.inverted()
            bpy.context.view_layer.update()
        return self

    def __exit__(self, *exc):
        st = self.state
        for pb in self.arm.pose.bones:
            pb.matrix_basis = st['basis'][pb.name]
            for i, c in enumerate(pb.constraints):
                c.mute = st['cons'][(pb.name, i)]
        self.ad.action = st['action']; self.ad.use_nla = st['use_nla']
        self.mascot.matrix_world = st['mascot']
        for n, (basis, use_nla) in st['heads'].items():
            o = bpy.data.objects[n]; o.matrix_basis = basis
            if o.animation_data and use_nla is not None:
                o.animation_data.use_nla = use_nla
        bpy.context.view_layer.update()
        return False


def _ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def elbow_weights(hold, key_bends):
    """SleeveRelax / SleeveBend values of the current pose, exactly as src/skeletal-frog.js applyShapes() sets them."""
    arm = bpy.data.objects['Skeleton']; pb = arm.pose.bones; mw = arm.matrix_world; out = {}
    for s in 'LR':
        a, b, c = (mw @ pb[n + s].head for n in ('UpperArm.', 'Forearm.', 'Hand.'))
        bend = math.degrees((b - a).angle(c - b)); h = hold[s]; relax, bnd = key_bends['ArmRelax'], key_bends['ArmBend']
        to_bend = _ss((h - bend) / (h - bnd)); to_relax = _ss((bnd - bend) / (bnd - relax))
        out['SleeveRelax.' + s] = to_relax; out['SleeveBend.' + s] = to_bend - to_relax
    return out


def evaluated(obj):
    dg = bpy.context.evaluated_depsgraph_get(); ev = obj.evaluated_get(dg); me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); mw = np.array(ev.matrix_world); ev.to_mesh_clear()
    return co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]


def head_tree():
    dg = bpy.context.evaluated_depsgraph_get(); o = bpy.data.objects['Head'].evaluated_get(dg); me = o.to_mesh(); me.calc_loop_triangles()
    tr = BVHTree.FromPolygons([o.matrix_world @ v.co for v in me.vertices], [list(t.vertices) for t in me.loop_triangles], all_triangles=True)
    o.to_mesh_clear()
    return tr


def _inside(tree, p, up=Vector((0, 0, 1))):
    n, origin = 0, p.copy()
    for _ in range(64):
        hit = tree.ray_cast(origin, up)
        if hit[0] is None:
            break
        n += 1; origin = hit[0] + up * 1e-5
    return n % 2 == 1


def head_depths(X, idx, tree):
    """Per vertex in idx: inside the (closed) Head, depth below its surface and the surface's outward normal there."""
    ins = np.zeros(len(X), bool); dep = np.zeros(len(X)); nrm = np.zeros((len(X), 3))
    for i in idx:
        v = Vector(X[i])
        if _inside(tree, v):
            loc, n, _, dist = tree.find_nearest(v); ins[i] = True; dep[i] = dist; nrm[i] = np.array(n)
    return ins, dep, nrm


def deform(name):
    """A bone's deform matrix in armature space (pose @ rest^-1); the frog meshes' object space is armature space."""
    arm = bpy.data.objects['Skeleton']
    return np.array(arm.pose.bones[name].matrix @ arm.data.bones[name].matrix_local.inverted())


def rise_of(point, side):
    """Height change (armature Z = glTF Y) of a bind-space point carried by UpperArm.<side>, in the chest's rest frame."""
    q = np.linalg.solve(deform('Chest'), deform('UpperArm.' + side) @ np.append(point, 1.0))
    return float(q[2] - point[2])


def correctives(sleeves, pose_path, rings, hold, key_bends):
    """sleeves: the object carrying the candidate Sleeves COPY (shoulder rule applied, SleeveRelax / SleeveBend keys
    present). rings: {side: BFS rings from the shoulder-end pole}. Returns ({key name: (n,3) bind deltas},
    {'crown'|'dome': {side: {'point': glTF bind point, 'rise': reference rise}}}, info)."""
    ref = json.load(open(pose_path)); rest = ref['rest']; me = sleeves.data; n = len(me.vertices)
    kb = me.shape_keys.key_blocks
    co = np.array([v.co[:] for v in kb[0].data])
    ring_of = np.full(n, 10 ** 6)
    for s in 'LR':
        for k, r in enumerate(rings[s]):
            ring_of[r] = k
    side_of = np.array([''] * n, dtype=object)
    for s in 'LR':
        for r in rings[s]:
            side_of[r] = s
    region = {s: np.where((side_of == s) & (ring_of <= SHOULDER['maxRing']))[0] for s in 'LR'}
    E = np.empty(len(me.edges) * 2, dtype=np.int64); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2)

    def set_keys(values):
        for k in kb[1:]:
            k.value = float(values.get(k.name, 0.0))
        me.update(); bpy.context.view_layer.update()

    saved = {k.name: k.value for k in kb}
    deltas, spec, info = {}, {}, {}
    try:
        with Posed(ref['poses']['bind'], rest):
            set_keys({})
            Xb = evaluated(sleeves); tree = head_tree()
            depb = {s: head_depths(Xb, region[s], tree)[1] for s in 'LR'}
            bind_inside = {s: int((depb[s] > 0).sum()) for s in 'LR'}
        for kind in ('crown', 'dome'):
            cfg = SHOULDER[kind]; spec[kind] = {}
            # First measure reference pose (crown = full sip, dome = relaxed hang), PLUS optional top-row press pose
            # so SleeveCrown.R and SleeveDome.L also guarantee 0 sleeve/head contact during the highest button press!
            press_req = {'L': np.zeros(n), 'R': np.zeros(n)}
            press_nrm = {'L': np.zeros((n, 3)), 'R': np.zeros((n, 3))}
            press_T = {}
            press_rise_fn = {}
            if 'press' in ref['poses']:
                with Posed(ref['poses']['press'], rest) as psp:
                    pvals = elbow_weights(hold, key_bends); set_keys(pvals)
                    Xp = evaluated(sleeves); ptree = head_tree()
                    Mwp = np.array(psp.arm.matrix_world)[:3, :3]
                    for s in 'LR':
                        # crown handles lifted R pressing arm; dome handles leaning L hanging arm
                        if (kind == 'crown' and s == 'R') or (kind == 'dome' and s == 'L'):
                            ins_p, dep_p, nrm_p = head_depths(Xp, region[s], ptree)
                            press_req[s] = np.where(ins_p & (dep_p > depb[s]), np.minimum(dep_p - depb[s] + SHOULDER['margin'], cfg['cap']), 0.0)
                            press_nrm[s] = nrm_p
                            press_T[s] = Mwp @ deform('UpperArm.' + s)[:3, :3]
                            # Save chest & arm deforms to evaluate rise of final reference point at press pose
                            press_rise_fn[s] = (deform('Chest').copy(), deform('UpperArm.' + s).copy())

            with Posed(ref['poses'][cfg['pose']], rest) as ps:
                vals = elbow_weights(hold, key_bends); set_keys(vals)
                X = evaluated(sleeves); tree = head_tree()
                Mw = np.array(ps.arm.matrix_world)[:3, :3]
                for s in 'LR':
                    ins, dep, nrm = head_depths(X, region[s], tree)
                    req = np.where(ins & (dep > depb[s]), np.minimum(dep - depb[s] + SHOULDER['margin'], cfg['cap']), 0.0)
                    use_press = (s in press_T) and (press_req[s] > 0).any() and (not (req > 0).any() or float(press_req[s].max()) > float(req.max()))
                    req_use = press_req[s] if use_press else req
                    nrm_use = press_nrm[s] if use_press else nrm
                    T_use = press_T[s] if use_press else (Mw @ deform('UpperArm.' + s)[:3, :3])
                    C = req_use > 0
                    mask = side_of == s; e = E[mask[E[:, 0]] & mask[E[:, 1]]]
                    deg = np.zeros(n); np.add.at(deg, e[:, 0], 1); np.add.at(deg, e[:, 1], 1)
                    zero = mask & (ring_of >= SHOULDER['boundary'])
                    P = nrm_use * req_use[:, None]
                    for _ in range(SHOULDER['iters']):
                        acc = np.zeros((n, 3)); np.add.at(acc, e[:, 0], P[e[:, 1]]); np.add.at(acc, e[:, 1], P[e[:, 0]])
                        Q = np.where(deg[:, None] > 0, acc / np.maximum(deg, 1)[:, None], 0.0)
                        Q[zero] = 0.0; Q[~mask] = 0.0
                        short = (Q * nrm_use).sum(1); fix = C & (short < req_use)
                        Q[fix] += nrm_use[fix] * (req_use[fix] - short[fix])[:, None]
                        P = Q
                    d = P @ np.linalg.inv(T_use).T
                    if C.any():
                        point = (co[C] * req_use[C][:, None]).sum(0) / req_use[C].sum()
                    else:
                        r_ref = rings[s][min(10, len(rings[s]) - 1)]
                        point = co[r_ref[int(np.argmax(co[r_ref, 2]))]]
                    rise = rise_of(point, s)
                    if abs(rise) < 1e-4:
                        rise = 0.05
                    # When solved at press pose, scale delta inversely by the weight it will receive at press pose!
                    if use_press and s in press_rise_fn:
                        dCh, dUa = press_rise_fn[s]
                        q_pr = np.linalg.solve(dCh, dUa @ np.append(point, 1.0))
                        rise_pr = float(q_pr[2] - point[2])
                        w_pr = min(SHOULDER['max'], max(0.0, rise_pr / rise)) if rise > 1e-4 else 1.0
                        if w_pr > 0.15:
                            d = d / w_pr
                    deltas[NAMES[kind] + '.' + s] = d
                    spec[kind][s] = {'point': [round(float(point[0]), 6), round(float(point[2]), 6), round(float(-point[1]), 6)], 'rise': round(rise, 6)}
                    info[NAMES[kind] + '.' + s] = {'pose': 'press' if use_press else cfg['pose'], 'elbowWeights': {k: round(v, 4) for k, v in vals.items() if k.endswith(s)},
                                                   'pushed': int(C.sum()), 'maxPush': round(float(req_use.max()), 4), 'maxDelta': round(float(np.linalg.norm(d, axis=1).max()), 4),
                                                   'moved': int((np.linalg.norm(d, axis=1) > 1e-4).sum()), 'rise': round(rise, 4), 'bindInside': bind_inside[s]}
                # Keep L/R shoulder correctives symmetric when one side clears at bind/sip while the mirror side needs
                # push-out during top-row press/retraction (maps vertex deltas cleanly via X-mirror nearest vertex).
                for src_s, dst_s in (('L', 'R'), ('R', 'L')):
                    if info[NAMES[kind] + '.' + dst_s]['pushed'] == 0 and info[NAMES[kind] + '.' + src_s]['pushed'] > 0:
                        d_src = deltas[NAMES[kind] + '.' + src_s]
                        src_idx = np.where(side_of == src_s)[0]
                        dst_idx = np.where(side_of == dst_s)[0]
                        src_mir = co[src_idx].copy(); src_mir[:, 0] *= -1.0
                        d_dst = np.zeros_like(d_src)
                        for vi in dst_idx:
                            j = int(np.argmin(np.sum((src_mir - co[vi]) ** 2, axis=1)))
                            v_d = d_src[src_idx[j]].copy(); v_d[0] *= -1.0
                            d_dst[vi] = v_d
                        deltas[NAMES[kind] + '.' + dst_s] = d_dst
                        p_src = np.array([spec[kind][src_s]['point'][0], -spec[kind][src_s]['point'][2], spec[kind][src_s]['point'][1]])
                        p_dst = np.array([-p_src[0], p_src[1], p_src[2]])
                        rise_dst = rise_of(p_dst, dst_s)
                        if abs(rise_dst) < 1e-4:
                            rise_dst = spec[kind][src_s]['rise']
                        spec[kind][dst_s] = {'point': [round(float(p_dst[0]), 6), round(float(p_dst[2]), 6), round(float(-p_dst[1]), 6)], 'rise': round(float(rise_dst), 6)}
                        info[NAMES[kind] + '.' + dst_s]['mirroredFrom'] = src_s
                        info[NAMES[kind] + '.' + dst_s]['maxDelta'] = round(float(np.linalg.norm(d_dst, axis=1).max()), 4)
                        info[NAMES[kind] + '.' + dst_s]['moved'] = int((np.linalg.norm(d_dst, axis=1) > 1e-4).sum())
            # Residual retraction pass for SleeveDome.R: during high-button press retraction (timeline clip 1.20-1.30),
            # SleeveCrown.R drops to 0 while SleeveDome.R is at partial weight (w ~ 0.33..0.62). Check those exact
            # poses with current SleeveDome.R weighted by w_pose and add only the residual outward push needed so
            # desktop & phone retraction stay 0/0/0 without altering dome's reference point/rise.
            if kind == 'dome':
                s = 'R'
                retract_poses = [k for k in ('pressRetract1', 'pressRetract2', 'pressRetractPhone1', 'pressRetractPhone2') if k in ref['poses']]
                if retract_poses:
                    kname = NAMES[kind] + '.' + s
                    d = deltas[kname].copy()
                    p_ref = np.array([spec[kind][s]['point'][0], -spec[kind][s]['point'][2], spec[kind][s]['point'][1]])
                    rise_ref = spec[kind][s]['rise']
                    mask = side_of == s; e = E[mask[E[:, 0]] & mask[E[:, 1]]]
                    deg = np.zeros(n); np.add.at(deg, e[:, 0], 1); np.add.at(deg, e[:, 1], 1)
                    zero = mask & (ring_of >= SHOULDER['boundary'])
                    retract_pushed = 0
                    for rpk in retract_poses:
                        with Posed(ref['poses'][rpk], rest) as rps:
                            rvals = elbow_weights(hold, key_bends); set_keys(rvals)
                            rise_r = rise_of(p_ref, s)
                            r_frac = rise_r / rise_ref if rise_ref > 1e-4 else 0.0
                            ramp = SHOULDER['ramp']
                            if r_frac <= 0:
                                w_r = 0.0
                            elif r_frac < ramp:
                                u = r_frac / ramp
                                w_r = r_frac * (u * u * (3 - 2 * u))
                            else:
                                w_r = min(SHOULDER['max'], r_frac)
                            if w_r < 0.10:
                                continue
                            Mw_r = np.array(rps.arm.matrix_world)[:3, :3]
                            T_r = Mw_r @ deform('UpperArm.' + s)[:3, :3]
                            Xr = evaluated(sleeves) + (w_r * d) @ T_r.T
                            rtree = head_tree()
                            ins_r, dep_r, nrm_r = head_depths(Xr, region[s], rtree)
                            ms_r = float(np.linalg.norm(Mw_r[:, 0]))
                            ms_b = float(np.linalg.norm(m4(ref['poses']['bind']['mascot']).to_3x3().col[0]))
                            depb_scaled = depb[s] * (ms_r / max(ms_b, 1e-6))
                            res_req = np.where(ins_r & (dep_r > depb_scaled), np.minimum(dep_r - depb_scaled + SHOULDER['margin'] * ms_r, 0.045 * ms_r), 0.0)
                            Cr = res_req > 0
                            if not Cr.any():
                                continue
                            retract_pushed += int(Cr.sum())
                            Pr = nrm_r * res_req[:, None]
                            for _ in range(SHOULDER['iters']):
                                acc = np.zeros((n, 3)); np.add.at(acc, e[:, 0], Pr[e[:, 1]]); np.add.at(acc, e[:, 1], Pr[e[:, 0]])
                                Q = np.where(deg[:, None] > 0, acc / np.maximum(deg, 1)[:, None], 0.0)
                                Q[zero] = 0.0; Q[~mask] = 0.0
                                short = (Q * nrm_r).sum(1); fix = Cr & (short < res_req)
                                Q[fix] += nrm_r[fix] * (res_req[fix] - short[fix])[:, None]
                                Pr = Q
                            d_add = (Pr @ np.linalg.inv(T_r).T) / max(w_r, 0.25)
                            d = d + d_add
                    if retract_pushed > 0:
                        deltas[kname] = d
                        info[kname]['retractPushed'] = retract_pushed
                        info[kname]['maxDelta'] = round(float(np.linalg.norm(d, axis=1).max()), 4)
                        info[kname]['moved'] = int((np.linalg.norm(d, axis=1) > 1e-4).sum())
    finally:
        for k in kb:
            k.value = saved[k.name]
        me.update(); bpy.context.view_layer.update()
    return deltas, spec, info
