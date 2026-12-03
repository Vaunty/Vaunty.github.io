"""Arm-review derivative, step 3b (Blender): pose-space arm correctives and relaxed-hand shape keys.

Run inside the live Blender session that has scripts/frog/mascot-rigged.blend open, through Blender MCP
(mcp__blender__execute_blender_code):

    exec(open(r'<repo>/scripts/frog/arm-review/arm_motion_shapes.py').read())
    result = build(r'<repo>')

Motion review (2026-11-19). The green arm ('Hand' mesh) was sculpted only for the carton hold (bind pose: elbows bent 102
degrees, palms squeezing the carton's side faces). Blender MCP inspection of the evaluated skin in the page's
other poses (relaxed, walk, run, reach) found:
  1. the forearm is an S-curve: its cross-section centroids sit up to 0.076 off the forearm bone (~38 % of its
     0.19 diameter); straightened by the bones it reads as a banana that hooks the hand forward;
  2. opening the 102-degree elbow to 40-75 degrees folds the outer elbow sculpt just under the sleeve hem
     (linear blend skinning) and pinches the girth ~20 % inside the hem;
  3. empty hands keep the flat squeeze shape (three straight capsule fingers and a thumb pressed flat), which
     reads as a stiff paddle/claw.
The carton hold itself is good and must stay exact, so the fixes are pose-space shape keys (zero at the hold):
  ArmRelax.<side>  the arm re-sculpted at a 42-degree elbow;  ArmBend.<side>  the same at 74 degrees.
     Each = Delta Mush over the elbow band (smooth the posed and the bind mesh alike, then re-add the sculpt's
     own bind-space detail in each vertex's local frame: removes the skinning fold, keeps the surface) plus the
     forearm's bow moved onto the chord of its own least-squares centreline (cross-sections unchanged, the
     elbow pinch filled to the forearm-root girth). The posed target is mapped back to bind space through each
     vertex's blended skinning Jacobian, delta = J^-1 (target - posed), so Blender's (and three.js's) linear
     blend skinning reproduces the target exactly at the key pose. The driver blends ArmRelax/ArmBend by the
     measured elbow angle (C1-smooth, both 0 at the 102-degree hold).
  HandRelax.<side>  a relaxed empty hand: each finger flexes at the knuckle and curls along its length toward
     the palm, slightly fanned; the thumb tucks toward the fingers. Rigid hand vertices only.
Weights: the arm-review candidate's (step 1: wrist gradient; plus the body-review shorts rule for the copy).

build():
  1. swaps the Hand and Shorts objects onto candidate COPIES of their meshes (the original datablocks are never
     edited), writes the candidate weights there, poses the armature at the reference pose
     (arm-shape-pose.json, step 3a), sets each elbow to the key angle about its own hinge and computes the keys
     from Blender's evaluated skin;
  2. adds the keys to the candidate Hand mesh and reads each key's vertex normals from Blender
     (ShapeKey.normals_vertex_get) for the morph NORMAL deltas;
  3. writes arm-motion-shapes.json (sparse glTF-axis position/normal deltas, parameters, checks) and saves the
     separate copy arm-review/mascot-rigged-arm-review.blend (candidate weights + keys);
  4. swaps the originals back, deletes the copies and asserts the open file's Hand/Shorts data are unchanged.
Nothing is exported; the open file is never saved.
"""
import bpy, json, math, os
import numpy as np
from mathutils import Matrix, Vector, Quaternion

HAND_GROUPS = ('UpperArm.L', 'Forearm.L', 'Hand.L', 'UpperArm.R', 'Forearm.R', 'Hand.R')
KEY_BENDS = {'ArmRelax': 42.0, 'ArmBend': 74.0}
MUSH = {'band': (-0.16, 0.30), 'edge': 0.10, 'iters': 80}
UNBOW = {'root': 0.08, 'ramp': (0.0, 0.10), 'out': (0.82, 0.98), 'fill': (-0.10, 0.14)}
WRIST_CORR = {'band': (0.56, 1.04), 'edge': 0.08, 'iters': 60, 'roundBlend': 0.72, 'minNeckRatio': 0.96}
HAND = {
    'relax': {
        'angles': ((9.0, 10.0, 5.0), (13.0, 15.0, 7.0), (17.0, 19.0, 10.0)),
        'splay': (0.0, 0.0, 0.0),
        'thumb_abduct': 36.0, 'thumb_oppose': 24.0, 'thumb_flex': (7.0, 12.0),
    },
    'curl': {
        'angles': ((22.0, 22.0, 10.0), (28.0, 28.0, 12.0), (34.0, 34.0, 14.0)),
        'splay': (-2.5, 0.0, 2.5),
        'thumb_abduct': 18.0, 'thumb_oppose': 36.0, 'thumb_flex': (16.0, 22.0),
    },
    'open': {
        'angles': ((2.0, 3.0, 2.0), (2.0, 4.0, 2.0), (2.0, 5.0, 3.0)),
        'splay': (12.5, 0.0, -13.5),
        'thumb_abduct': 48.0, 'thumb_oppose': 14.0, 'thumb_flex': (2.0, 3.0),
    },
    'vis_scale': 0.92,
    'stagger': (-0.009, 0.0, -0.025),
    'spacing': (0.063, 0.060),
    'radii': ((0.0315, 0.0265), (0.0325, 0.0275), (0.0280, 0.0235)),
    'thumb_radii': (0.036, 0.025),
    'thumb_vis_len': 0.118,
    'thumb_u': 0.48, 'thumb_w': 0.068, 'thumb_n': 0.008,
    'recess_scale': 0.62, 'flare': 0.03,
    'palm_thickness': ((0.35, 0.168), (0.60, 0.144), (0.85, 0.122), (1.00, 0.108)),
    'knuckle_mound': 0.005, 'thenar_mound': 0.009, 'cup': 0.0035,
}
C3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # glTF vector -> Blender vector
C4 = C3.to_4x4()


# ----------------------------------------------------------------------------- mesh helpers
def ss(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def basis_co(me):
    return np.array([p.co[:] for p in me.shape_keys.key_blocks[0].data]) if me.shape_keys else np.array([v.co[:] for v in me.vertices])


def islands(me):
    n = len(me.vertices); parent = np.arange(n)
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for e in me.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            parent[a] = b
    roots = np.array([find(i) for i in range(n)])
    out = [np.where(roots == r)[0] for r in np.unique(roots)]
    return sorted(out, key=len, reverse=True)


def neighbor_table(me):
    nb = [[] for _ in range(len(me.vertices))]
    for e in me.edges:
        a, b = e.vertices
        nb[a].append(b); nb[b].append(a)
    N = np.full((len(nb), max(len(x) for x in nb)), -1, dtype=np.int64)
    for i, x in enumerate(nb):
        N[i, :len(x)] = x
    return N


def tris(me):
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, dtype=np.int64); me.loop_triangles.foreach_get('vertices', t)
    return t.reshape(-1, 3)


def smooth_uniform(P, N, w, iters):
    valid = N >= 0; Nz = np.where(valid, N, 0); cnt = np.maximum(valid.sum(1), 1)[:, None]
    P = P.copy()
    for _ in range(iters):
        P += w[:, None] * ((P[Nz] * valid[..., None]).sum(1) / cnt - P)
    return P


def vertex_normals(P, T):
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    vn = np.zeros_like(P)
    for k in range(3):
        np.add.at(vn, T[:, k], fn)
    return vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)


def local_frames(P, N, T):
    n = vertex_normals(P, T)
    t = P[np.where(N[:, 0] >= 0, N[:, 0], 0)] - P
    t -= (t * n).sum(1)[:, None] * n
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-12)
    return np.stack([t, np.cross(n, t), n], axis=2)


def delta_mush(X, P, N, T, w, iters):
    Sr = smooth_uniform(X, N, w, iters); Fr = local_frames(Sr, N, T)
    detail = np.einsum('nij,ni->nj', Fr, X - Sr)
    Sp = smooth_uniform(P, N, w, iters); Fp = local_frames(Sp, N, T)
    return Sp + np.einsum('nij,nj->ni', Fp, detail)


def deform_weights(obj):
    gi = {g.index: g.name for g in obj.vertex_groups}
    W = np.zeros((len(obj.data.vertices), len(HAND_GROUPS)))
    for v in obj.data.vertices:
        for g in v.groups:
            n = gi.get(g.group)
            if n in HAND_GROUPS:
                W[v.index, HAND_GROUPS.index(n)] = g.weight
    s = W.sum(1, keepdims=True)
    return np.divide(W, s, out=np.zeros_like(W), where=s > 0)


def bone_affines(obj):
    arm = bpy.data.objects['Skeleton']; Ma, Mo = arm.matrix_world, obj.matrix_world
    return np.array([np.array(Ma @ arm.pose.bones[n].matrix @ arm.data.bones[n].matrix_local.inverted() @ Ma.inverted() @ Mo) for n in HAND_GROUPS])


def evaluated(obj):
    dg = bpy.context.evaluated_depsgraph_get(); ev = obj.evaluated_get(dg); me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co)
    mw = np.array(ev.matrix_world); ev.to_mesh_clear()
    return co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]


def chain(side):
    arm = bpy.data.objects['Skeleton']; mw = arm.matrix_world; pb = arm.pose.bones
    return {k: mw @ pb[n + side].head for k, n in (('shoulder', 'UpperArm.'), ('elbow', 'Forearm.'), ('wrist', 'Hand.'))}


def elbow_bend(side):
    P = chain(side)
    return math.degrees((P['elbow'] - P['shoulder']).angle(P['wrist'] - P['elbow']))


def set_elbow_bend(side, target):
    """Turn the posed forearm (with its hand) about the elbow hinge so the bend becomes `target` degrees."""
    arm = bpy.data.objects['Skeleton']; P = chain(side)
    up = (P['elbow'] - P['shoulder']).normalized(); fo = (P['wrist'] - P['elbow']).normalized()
    R = Matrix.Rotation(math.radians(target - math.degrees(up.angle(fo))), 4, up.cross(fo).normalized())
    pb = arm.pose.bones['Forearm.' + side]
    pb.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(P['elbow']) @ R @ Matrix.Translation(-P['elbow']) @ arm.matrix_world @ pb.matrix)
    bpy.context.view_layer.update()


# ----------------------------------------------------------------------------- the arm corrective at the current pose
def forearm_target(Pw, idx, E, Wr, root, ramp, out, fill=None):
    u = Wr - E; L = float(np.linalg.norm(u)); u = u / L
    q = Pw[idx] - E; t = q @ u / L; radial = q - np.outer(t * L, u)
    def fit(lo, hi, deg, y):
        m = (t >= lo) & (t <= hi)
        coef, *_ = np.linalg.lstsq(np.vander(t[m], deg + 1), y[m], rcond=None)
        return lambda x: np.vander(np.atleast_1d(x), deg + 1) @ coef
    cfit = fit(-0.05, 1.04, 5, radial)
    Ct = cfit(t); c0, c1 = cfit(root)[0], cfit(1.0)[0]
    chord = c0 + np.outer(np.clip((t - root) / (1 - root), 0, 1), c1 - c0)
    f = ss((t - ramp[0]) / (ramp[1] - ramp[0])) * (1 - ss((t - out[0]) / (out[1] - out[0])))
    Cnew = Ct + (chord - Ct) * f[:, None]
    rfit = fit(-0.30, 0.45, 4, np.linalg.norm(radial - Ct, axis=1)[:, None])
    Rt = rfit(t)[:, 0]; Rroot = float(rfit(root + 0.07)[0, 0])
    g = ss((t - fill[0]) / 0.06) * (1 - ss((t - fill[1]) / 0.06)) if fill else np.zeros_like(t)
    scale = 1 + g * np.clip(Rroot / np.maximum(Rt, 1e-6) - 1, 0, 0.6)
    ts = np.linspace(0.1, 0.9, 81)
    bow = np.linalg.norm(cfit(ts) - (c0 + np.outer(np.clip((ts - root) / (1 - root), 0, 1), c1 - c0)), axis=1)
    return E + np.outer(t * L, u) + Cnew + (radial - Ct) * scale[:, None], float(bow.max())


def arm_corrective(hand, side, main, N, T, line_only=False):
    """Bind-space deltas (object coords) for one side at the current pose. line_only: only the forearm's
    bow onto its chord (the ArmLine key), without the elbow band's Delta Mush and pinch fill."""
    co = basis_co(hand.data); W = deform_weights(hand); A = bone_affines(hand)
    Pw = evaluated(hand)
    lb = np.einsum('nk,kij,nj->ni', W, A[:, :3, :3], co) + W @ A[:, :3, 3]
    lbs_err = float(np.abs(lb - Pw).max())
    J = np.einsum('nk,kij->nij', W, A[:, :3, :3])
    P = chain(side); E, Wr = np.array(P['elbow']), np.array(P['wrist'])
    u = (Wr - E) / np.linalg.norm(Wr - E); L = float(np.linalg.norm(Wr - E))
    mw = np.array(hand.matrix_world); Xw = co @ mw[:3, :3].T + mw[:3, 3]
    tt = (Pw[main] - E) @ u / L
    w = np.zeros(len(co)); lo, hi = MUSH['band']; e = MUSH['edge']
    w[main] = ss((tt - lo) / e) * (1 - ss((tt - hi) / e))
    dm = Pw if line_only else delta_mush(Xw, Pw, N, T, w, MUSH['iters'])
    cur = Pw.copy(); cur[main] = dm[main]
    target, bow = forearm_target(cur, main, E, Wr, **({**UNBOW, 'fill': None} if line_only else UNBOW))
    delta = np.zeros_like(co)
    delta[main] = np.einsum('nij,nj->ni', np.linalg.inv(J[main]), target - Pw[main])
    arm_corrective.J = J
    check = float(np.abs((Pw[main] + np.einsum('nij,nj->ni', J[main], delta[main])) - target).max())
    # Fade across the wrist gradient by the hand share: exactly 0 on the rigid palm/fingers (hand >= .98, the set
    # the press contact treats as rigid), full where the forearm owns >= 35 % less than that.
    hand_share = W[:, HAND_GROUPS.index('Hand.' + side)]
    fade = ss((1 - hand_share - 0.02) / 0.33)
    delta *= fade[:, None]
    return delta, {'lbsError': lbs_err, 'targetError': check, 'mushMax': float(np.linalg.norm(dm[main] - Pw[main], axis=1).max()),
                   'bowToChord': bow, 'shiftMax': float(np.linalg.norm(target - Pw[main], axis=1).max()),
                   'wristFadeMax': float(np.linalg.norm(delta[main] - np.einsum('nij,nj->ni', np.linalg.inv(J[main]), target - Pw[main]), axis=1).max())}


# ----------------------------------------------------------------------------- wrist straightening corrective
def wrist_corrective(hand, side, main, N, T):
    """Pose-space corrective for the straightened empty wrist (WristRelax.<side>):
    removes the LBS crease from opening the carton-hold's 34-39 deg wrist bend and fills the pinched
    wrist neck smoothly into the palm heel, while keeping rigid palm/finger vertices (Hand >= 0.98) at 0."""
    co = basis_co(hand.data); W = deform_weights(hand); A = bone_affines(hand)
    Pw = evaluated(hand)
    J = np.einsum('nk,kij->nij', W, A[:, :3, :3])
    hand_share = W[:, HAND_GROUPS.index('Hand.' + side)]
    mixed = main[(hand_share[main] > 0.02) & (hand_share[main] < 0.98)]
    min_det = float(np.linalg.det(J[mixed]).min()) if len(mixed) else 1.0
    P = chain(side); E, Wr = np.array(P['elbow']), np.array(P['wrist'])
    u = Wr - E; L = float(np.linalg.norm(u)); u = u / L
    mw = np.array(hand.matrix_world); Xw = co @ mw[:3, :3].T + mw[:3, 3]
    tt = (Pw[main] - E) @ u / L
    rigid_fade = ss((0.98 - hand_share) / 0.08)
    lo, hi = WRIST_CORR['band']; e = WRIST_CORR['edge']
    w = np.zeros(len(co))
    w[main] = ss((tt - lo) / e) * (1.0 - ss((tt - hi) / e)) * rigid_fade[main]
    dm = delta_mush(Xw, Pw, N, T, w, WRIST_CORR['iters'])
    # Smooth cubic centerline through lower forearm -> wrist -> palm heel
    qm = dm[main] - E; tm = qm @ u / L; radm = qm - np.outer(tm * L, u)
    cmask = (tm >= 0.42) & (tm <= 1.12)
    ccoef, *_ = np.linalg.lstsq(np.vander(tm[cmask], 4), radm[cmask], rcond=None)
    Ct = np.vander(tm, 4) @ ccoef
    off = radm - Ct; r = np.linalg.norm(off, axis=1)
    r_fore = float(np.median(r[(tm >= 0.64) & (tm <= 0.74)]))
    r_heel = float(np.median(r[(tm >= 0.98) & (tm <= 1.06)]))
    r_floor = WRIST_CORR['minNeckRatio'] * min(r_fore, r_heel)
    r_t = np.maximum(r_floor, r_fore + (r_heel - r_fore) * ss((tm - 0.68) / 0.34))
    g_fill = ss((tm - 0.62) / 0.12) * (1.0 - ss((tm - 1.00) / 0.08)) * rigid_fade[main]
    # Fill pinched radii isotropically toward r_t without inflating already-wide regions
    dr = np.maximum(0.0, r_t - r) * WRIST_CORR['roundBlend'] * g_fill
    target = dm[main] + (off / np.maximum(r, 1e-9)[:, None]) * dr[:, None]
    delta = np.zeros_like(co)
    delta[main] = np.einsum('nij,nj->ni', np.linalg.inv(J[main]), target - Pw[main])
    delta *= (hand_share < 0.98)[:, None] * rigid_fade[:, None]
    assert float(np.abs(delta[hand_share >= 0.98]).max()) < 1e-12, 'wrist_corrective moved rigid hand vertices'
    wrist_corrective.J = J
    return delta, {
        'minDetJ': round(min_det, 5),
        'rFore': round(r_fore, 4),
        'rHeel': round(r_heel, 4),
        'mushMax': round(float(np.linalg.norm(dm[main] - Pw[main], axis=1).max()), 5),
        'fillMax': round(float(dr.max()), 5),
        'shiftMax': round(float(np.linalg.norm(delta, axis=1).max()), 5),
    }


# ----------------------------------------------------------------------------- the relaxed hand
def _rot(axis, ang):
    axis = axis / max(np.linalg.norm(axis), 1e-12)
    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K


def _bishop_frames(C, ref_n):
    """Twist-free double-reflection Bishop (rotation-minimising) frame (T, N, B) along polyline C."""
    K = len(C)
    T = np.zeros_like(C)
    for k in range(K):
        d = C[1] - C[0] if k == 0 else (C[-1] - C[-2] if k == K - 1 else C[k + 1] - C[k - 1])
        T[k] = d / max(np.linalg.norm(d), 1e-12)
    N = np.zeros_like(C)
    n0 = ref_n - (ref_n @ T[0]) * T[0]
    if np.linalg.norm(n0) < 1e-8:
        alt = np.array([1.0, 0.0, 0.0]) if abs(T[0, 0]) < 0.9 else np.array([0.0, 1.0, 0.0])
        n0 = alt - (alt @ T[0]) * T[0]
    N[0] = n0 / np.linalg.norm(n0)
    for k in range(K - 1):
        v1 = C[k + 1] - C[k]
        c1 = float(v1 @ v1)
        if c1 < 1e-16:
            N[k + 1] = N[k]
            continue
        rL = N[k] - (2.0 / c1) * float(v1 @ N[k]) * v1
        tL = T[k] - (2.0 / c1) * float(v1 @ T[k]) * v1
        v2 = T[k + 1] - tL
        c2 = float(v2 @ v2)
        nk = rL - (2.0 / c2) * float(v2 @ rL) * v2 if c2 > 1e-16 else rL
        nk -= float(nk @ T[k + 1]) * T[k + 1]
        N[k + 1] = nk / max(np.linalg.norm(nk), 1e-12)
    B = np.cross(T, N)
    return T, N, B


def _capsule_rings(me, idx, palm_c, ref_n):
    """Extract the 31 exact topological BFS rings (proximal pole -> distal pole) of a 698-vert digit capsule."""
    co = basis_co(me)
    iset = set(int(i) for i in idx)
    adj = {i: set() for i in iset}
    for a, b, c in tris(me):
        a, b, c = int(a), int(b), int(c)
        if a in iset and b in iset and c in iset:
            adj[a].add(b); adj[a].add(c)
            adj[b].add(a); adj[b].add(c)
            adj[c].add(a); adj[c].add(b)
    poles = sorted(iset, key=lambda v: -len(adj[v]))[:2]
    assert len(adj[poles[0]]) >= 16 and len(adj[poles[1]]) >= 16, (len(adj[poles[0]]), len(adj[poles[1]]))
    prox = poles[0] if np.linalg.norm(co[poles[0]] - palm_c) < np.linalg.norm(co[poles[1]] - palm_c) else poles[1]
    dist = {prox: 0}
    q = [prox]
    h = 0
    while h < len(q):
        u = q[h]; h += 1; d = dist[u]
        for v in adj[u]:
            if v not in dist:
                dist[v] = d + 1; q.append(v)
    n_rings = max(dist.values()) + 1
    rings = [[] for _ in range(n_rings)]
    for v, d in dist.items():
        rings[d].append(v)
    C_raw = np.array([co[r].mean(0) for r in rings])
    seg = np.linalg.norm(np.diff(C_raw, axis=0), axis=1)
    s_raw = np.concatenate([[0.0], np.cumsum(seg)])
    T0, N0, B0 = _bishop_frames(C_raw, ref_n)
    rn = np.zeros(len(idx)); rb = np.zeros(len(idx)); r_idx = np.zeros(len(idx), dtype=np.int64)
    v2l = {int(v): k for k, v in enumerate(idx)}
    ring_rad = np.zeros(n_rings)
    for k, rv in enumerate(rings):
        loc = [v2l[v] for v in rv]
        q_k = co[rv] - C_raw[k]
        rn_k = q_k @ N0[k]; rb_k = q_k @ B0[k]
        rn[loc] = rn_k; rb[loc] = rb_k; r_idx[loc] = k
        ring_rad[k] = float(np.sqrt(rn_k * rn_k + rb_k * rb_k).mean())
    return {'idx': idx, 'rings': rings, 'C_raw': C_raw, 's_raw': s_raw, 'L': float(s_raw[-1]),
            'T0': T0, 'N0': N0, 'B0': B0, 'rn': rn, 'rb': rb, 'r_idx': r_idx, 'ring_rad': ring_rad}


def _gauss_angles(u_grid, V, angles_rad, centers, sigmas):
    """Integrate normalized Gaussian joint curvature so total bend equals sum(angles_rad) smoothly."""
    kappa = np.zeros_like(u_grid)
    for ang, c, sig in zip(angles_rad, centers, sigmas):
        g = np.exp(-0.5 * ((u_grid - c) / sig) ** 2)
        area = float(np.trapezoid(g, u_grid))
        if area > 1e-12:
            kappa += ang * (g / area)
    th = np.zeros_like(u_grid)
    th[1:] = np.cumsum(0.5 * (kappa[:-1] + kappa[1:]) * np.diff(u_grid))
    return th


def _reskin_digit(cap, exit_pt, s_exit, d0, curl_dir, splay_axis, angles_deg, splay_deg,
                  r_exit, r_pretip, recess_scale, flare, vis_scale=1.0, is_thumb=False, ref_n=None):
    """Re-skin a 31-ring capsule onto an un-hooked smooth anatomical curve with exact arc length."""
    d0 = d0 / np.linalg.norm(d0)
    d_vis = _rot(splay_axis, math.radians(splay_deg)) @ d0 if abs(splay_deg) > 1e-6 else d0.copy()
    n_c = curl_dir - (curl_dir @ d_vis) * d_vis
    n_c /= max(np.linalg.norm(n_c), 1e-12)
    s_raw = cap['s_raw']
    L = cap['L']
    V_orig = max(L - s_exit, 0.04)
    V = V_orig * vis_scale
    M = 200
    u_grid = np.linspace(0.0, V, M + 1)
    if is_thumb:
        centers = (0.012, 0.58 * V)
        sigmas = (0.016, 0.014)
    else:
        centers = (0.014, 0.45 * V, 0.75 * V)
        sigmas = (0.020, 0.018, 0.014)
    th_grid = _gauss_angles(u_grid, V, [math.radians(a) for a in angles_deg], centers, sigmas)
    ct, st = np.cos(th_grid), np.sin(th_grid)
    du = V / M
    cx = np.concatenate([[0.0], np.cumsum(0.5 * (ct[:-1] + ct[1:]) * du)])
    cy = np.concatenate([[0.0], np.cumsum(0.5 * (st[:-1] + st[1:]) * du)])

    K = len(s_raw)
    C_t = np.zeros((K, 3))
    for k, sk in enumerate(s_raw):
        if sk <= s_exit:
            C_t[k] = exit_pt + (sk - s_exit) * d_vis
        else:
            sv = (sk - s_exit) * vis_scale
            xi = float(np.interp(sv, u_grid, cx))
            yi = float(np.interp(sv, u_grid, cy))
            C_t[k] = exit_pt + xi * d_vis + yi * n_c

    # Reference normal for Bishop frame alignment matches source N0[0] (ref_n)
    T_t, N_t, B_t = _bishop_frames(C_t, ref_n if ref_n is not None else n_c)

    # Smooth radius taper + buried cap recess + subtle knuckle flare
    r_shaft = float(np.median(cap['ring_rad'][6:15]))
    r_scale = np.ones(K)
    for k, sk in enumerate(s_raw):
        if sk < s_exit:
            t_bur = float(ss((sk - (s_exit - 0.026)) / 0.026))
            r_base = (r_exit / max(r_shaft, 1e-6)) * (recess_scale + (1.0 - recess_scale) * t_bur)
        else:
            uv = min(1.0, (sk - s_exit) / max(V_orig, 1e-5))
            r_tgt = r_exit + (r_pretip - r_exit) * float(ss(uv / 0.82))
            r_base = r_tgt / max(r_shaft, 1e-6)
        fl = flare * math.exp(-0.5 * ((sk - s_exit) / 0.011) ** 2)
        r_scale[k] = r_base * (1.0 + fl)

    ri = cap['r_idx']
    sc = r_scale[ri]
    P_out = C_t[ri] + (cap['rn'] * sc)[:, None] * N_t[ri] + (cap['rb'] * sc)[:, None] * B_t[ri]
    # Measure max inter-ring turn angle past exit and tip tangent angle vs d0
    vis_rings = [k for k in range(K - 1) if s_raw[k] >= s_exit]
    turns = [math.degrees(math.acos(np.clip(float(T_t[k] @ T_t[k + 1]), -1.0, 1.0))) for k in vis_rings]
    tip_ang = math.degrees(math.acos(np.clip(float(T_t[-3] @ d_vis), -1.0, 1.0)))
    return P_out, C_t, {'maxRingTurn': round(max(turns) if turns else 0.0, 2), 'tipAngle': round(tip_ang, 2)}


def _raw_palm_frame(hand, side, isl, W):
    co = basis_co(hand.data); col = HAND_GROUPS.index('Hand.' + side)
    main = max(isl[:2], key=lambda i: W[i, col].sum())
    palm = main[W[main, col] > 0.98]
    fingers = [i for i in isl[2:] if W[i, col].mean() > 0.5]
    assert len(fingers) == 4, (side, len(fingers))
    pc = co[palm].mean(0); frames = []
    for idx in fingers:
        P = co[idx]; c = P.mean(0)
        ax = np.linalg.svd(P - c, full_matrices=False)[2][0]; proj = (P - c) @ ax
        e0, e1 = c + ax * proj.min(), c + ax * proj.max()
        if np.linalg.norm(e0 - pc) > np.linalg.norm(e1 - pc):
            ax, e0, e1, proj = -ax, e1, e0, -proj
        frames.append({'idx': idx, 'c': c, 'axis': ax, 'base': e0, 'len': float(proj.max() - proj.min())})
    thumb = min(range(4), key=lambda k: frames[k]['len'])
    fk = [k for k in range(4) if k != thumb]
    cs = np.array([frames[k]['c'] for k in fk])
    stack = np.linalg.svd(cs - cs.mean(0))[2][0]
    mean_axis = np.mean([frames[k]['axis'] for k in fk], 0); mean_axis /= np.linalg.norm(mean_axis)
    palm_n = np.cross(stack, mean_axis); palm_n /= np.linalg.norm(palm_n)
    box = bpy.data.objects['Box']
    bco = np.array([box.matrix_world @ v.co for v in box.data.vertices])
    nearest = bco[np.argmin(np.linalg.norm(bco - cs.mean(0), axis=1))]
    if np.dot(nearest - cs.mean(0), palm_n) < 0:
        palm_n = -palm_n
    return co, palm, frames, thumb, fk, stack, palm_n


def mirrored_palm_normals(hand, isl, W):
    """Average L's palm normal with X-mirrored R's so both hands share one symmetric curl plane."""
    pL = _raw_palm_frame(hand, 'L', isl, W)[-1]
    pR = _raw_palm_frame(hand, 'R', isl, W)[-1]
    pR_mir = np.array([-pR[0], pR[1], pR[2]])
    avg = pL + pR_mir
    avg /= np.linalg.norm(avg)
    return {'L': avg, 'R': np.array([-avg[0], avg[1], avg[2]])}


def _hand_axes(hand, side, palm_n, th_c, mid_c):
    """Build exact bone-aligned (Wr, a, n, w) palm frame in Hand object coordinates.
    a: wrist -> knuckles (distal), n: dorsal -> palmar (inward), w: pinky -> index/thumb."""
    arm = bpy.data.objects['Skeleton']
    bone = arm.data.bones['Hand.' + side]
    to_hand = hand.matrix_world.inverted() @ arm.matrix_world
    Wr = np.array(to_hand @ bone.head_local)
    Ht = np.array(to_hand @ bone.tail_local)
    n = palm_n / np.linalg.norm(palm_n)
    a = (Ht - Wr) - float((Ht - Wr) @ n) * n
    a /= np.linalg.norm(a)
    w = np.cross(n, a)
    w /= np.linalg.norm(w)
    if float((th_c - mid_c) @ w) < 0:
        w = -w
    return Wr, a, n, w


def _slim_palm(me, palm, co_palm, Wr, a, n, w, thumb_exit, finger_exits):
    """Slim the bulbous carton-sculpted palm (75% palmar / 25% dorsal), add soft cup, knuckle mounds & thenar pad.
    Fades cleanly to 0 near the wrist edge (u <= 0.04) and smooths the delta field so palm edge ratio stays < 1.3x."""
    q = co_palm - Wr
    pa = q @ a; pn = q @ n; pw = q @ w
    a0, a1 = float(np.percentile(pa, 2)), float(np.percentile(pa, 98))
    u = np.clip((pa - a0) / max(a1 - a0, 1e-5), 0.0, 1.0)
    # Measure smooth current thickness profile across 9 bins along u
    bins = np.linspace(0.0, 1.0, 9)
    n_lo = np.zeros(len(bins)); n_hi = np.zeros(len(bins))
    for i, ub in enumerate(bins):
        m = np.abs(u - ub) <= 0.16
        if m.sum() < 8:
            m = np.argsort(np.abs(u - ub))[:16]
        n_lo[i] = float(np.percentile(pn[m], 4))
        n_hi[i] = float(np.percentile(pn[m], 96))
    T_cur = n_hi - n_lo
    c_n = 0.5 * (n_hi + n_lo)
    # Piecewise target thickness interpolating current wrist thickness -> smooth gentle taper
    knots_u = np.array([0.0] + [p[0] for p in HAND['palm_thickness']])
    knots_t = np.array([T_cur[0]] + [p[1] for p in HAND['palm_thickness']])
    T_tgt_v = np.interp(u, knots_u, knots_t)
    T_cur_v = np.interp(u, bins, T_cur)
    c_n_v = np.interp(u, bins, c_n)
    half_v = np.maximum(0.5 * T_cur_v, 1e-4)
    dn = pn - c_n_v
    g_u = ss((u - 0.04) / 0.44)
    excess = np.maximum(0.0, T_cur_v - T_tgt_v) * g_u
    # 80% off bloated palmar side (dn > 0), 20% off dorsal side (dn < 0) so dorsal arch stays silky smooth
    pull_p = np.where(dn > 0.0, -0.80 * excess * np.clip(dn / half_v, 0.0, 1.15), 0.0)
    pull_d = np.where(dn < 0.0, +0.20 * excess * np.clip(-dn / half_v, 0.0, 1.15), 0.0)
    # Subtle palmar cup centered at u=0.58, mid-width
    w_mid = float(np.median(pw))
    cup_w = np.exp(-0.5 * ((u - 0.58) / 0.24) ** 2) * np.exp(-0.5 * ((pw - w_mid) / 0.080) ** 2)
    pull_cup = np.where(dn > 0.0, -HAND['cup'] * cup_w * np.clip(dn / half_v, 0.0, 1.0) * g_u, 0.0)
    d_palm = (pull_p + pull_d + pull_cup)[:, None] * n
    # Smooth dorsal + distal knuckle mounds bridging palm cleanly into finger bases
    for ex in finger_exits:
        dist = np.linalg.norm((co_palm + d_palm) - ex, axis=1)
        mound = 0.5 * (1.0 + np.cos(np.pi * np.clip(dist / 0.036, 0.0, 1.0))) * (dn < 0.01) * g_u
        d_palm = d_palm + (HAND['knuckle_mound'] * mound)[:, None] * (-0.75 * n + 0.66 * a)
    # Soft wide anatomical thenar pad around the mid-palm thumb root
    d_th = np.linalg.norm((co_palm + d_palm) - thumb_exit, axis=1)
    th_pad = 0.5 * (1.0 + np.cos(np.pi * np.clip(d_th / 0.056, 0.0, 1.0))) * g_u
    th_dir = 0.50 * n + 0.86 * w
    th_dir /= np.linalg.norm(th_dir)
    d_palm = d_palm + (HAND['thenar_mound'] * th_pad)[:, None] * th_dir
    # Smooth the palm displacement field inside the rigid palm to guarantee glassy C2 flow & < 1.4x edge ratio
    p2l = {int(v): i for i, v in enumerate(palm)}
    nb = [[] for _ in range(len(palm))]
    for e in me.edges:
        ia, ib = p2l.get(e.vertices[0], -1), p2l.get(e.vertices[1], -1)
        if ia >= 0 and ib >= 0:
            nb[ia].append(ib); nb[ib].append(ia)
    if nb:
        deg = max((len(x) for x in nb), default=1)
        Nt = np.full((len(palm), max(deg, 1)), -1, dtype=np.int64)
        for i, x in enumerate(nb):
            Nt[i, :len(x)] = x
        valid = Nt >= 0; Nz = np.where(valid, Nt, 0); cnt = np.maximum(valid.sum(1), 1)[:, None]
        sm_w = (0.50 * ss((u - 0.02) / 0.16))[:, None]
        for _ in range(32):
            avg = (d_palm[Nz] * valid[..., None]).sum(1) / cnt
            d_palm = d_palm + sm_w * (avg - d_palm)
        d_palm *= (u > 0.02)[:, None]
    return co_palm + d_palm, a0, a1, w_mid


def hand_shapes(hand, side, isl, W, shared_palm_n=None):
    """Build re-authored HandRelax.<side> (un-hooked fingers + slim palm + mid-palm thumb) and additive
    HandCurl.<side> & HandOpen.<side> (finger/thumb-only deltas measured from HandRelax)."""
    me = hand.data
    co, palm, frames, thumb, fk, stack, raw_palm_n = _raw_palm_frame(hand, side, isl, W)
    palm_n = shared_palm_n if shared_palm_n is not None else raw_palm_n
    th_fr = frames[thumb]
    order = sorted(fk, key=lambda k: float(np.linalg.norm(frames[k]['c'] - th_fr['c'])))
    Wr, a, n, w = _hand_axes(hand, side, palm_n, th_fr['c'], frames[order[1]]['c'])

    # Extract exact 31-ring capsule topology for all 4 digits
    palm_c = co[palm].mean(0)
    caps = {k: _capsule_rings(me, frames[k]['idx'], palm_c, n) for k in range(4)}

    # Preliminary palm bounds for placing exits before final palm slimming
    q0 = co[palm] - Wr
    pa0 = q0 @ a; pw0 = q0 @ w; pn0 = q0 @ n
    a0, a1 = float(np.percentile(pa0, 2)), float(np.percentile(pa0, 98))
    w_center = float(np.median(pw0))
    # First pass of slimming (without knuckle/thenar mounds) to measure exact slimmed mid-thickness at knuckles & thumb
    P_palm_pre, _, _, _ = _slim_palm(me, palm, co[palm], Wr, a, n, w, Wr + (a0 + HAND['thumb_u'] * (a1 - a0)) * a + HAND['thumb_w'] * w, [])
    qp = P_palm_pre - Wr
    pap = qp @ a; pnp = qp @ n; pwp = qp @ w
    u_p = (pap - a0) / max(a1 - a0, 1e-5)
    kn_mask = u_p >= 0.84
    n_kn_lo = float(np.percentile(pnp[kn_mask], 5))
    n_kn_hi = float(np.percentile(pnp[kn_mask], 95))
    n_mid_kn = 0.5 * (n_kn_lo + n_kn_hi)
    a_knuckle = float(np.percentile(pap[kn_mask], 22))
    th_mask = np.abs(u_p - HAND['thumb_u']) <= 0.12
    n_mid_th = 0.5 * (float(np.percentile(pnp[th_mask], 5)) + float(np.percentile(pnp[th_mask], 95)))

    w_offs = (HAND['spacing'][0], 0.0, -HAND['spacing'][1])
    finger_exits = [
        Wr + (a_knuckle + HAND['stagger'][j]) * a + (w_center + w_offs[j]) * w + n_mid_kn * n
        for j in range(3)
    ]
    thumb_exit = Wr + (a0 + HAND['thumb_u'] * (a1 - a0)) * a + (w_center + HAND['thumb_w']) * w + (n_mid_th + HAND['thumb_n']) * n

    # Final slimmed palm with dorsal knuckle mounds & soft thenar pad
    P_palm_slim, _, _, _ = _slim_palm(me, palm, co[palm], Wr, a, n, w, thumb_exit, finger_exits)

    def build_digits(pose_key):
        cfg = HAND[pose_key]
        out_co = co.copy()
        out_co[palm] = P_palm_slim
        meta = {}
        # 3 long fingers: un-hooked along a, gently curled toward n, cleanly spaced & tapered
        sp_ax = np.cross(a, w); sp_ax /= np.linalg.norm(sp_ax)
        for j, k in enumerate(order):
            cap = caps[k]
            s_exit = 0.058  # ring ~6 deeply seated inside the knuckle face
            r_ex, r_tip = HAND['radii'][j]
            P_f, C_f, info_f = _reskin_digit(
                cap, finger_exits[j], s_exit, a, n, sp_ax,
                cfg['angles'][j], cfg['splay'][j],
                r_ex, r_tip, HAND['recess_scale'], HAND['flare'],
                vis_scale=HAND['vis_scale'], is_thumb=False, ref_n=n,
            )
            out_co[cap['idx']] = P_f
            meta[('index', 'middle', 'pinky')[j]] = info_f
        # Thumb: anchored deeply inside mid-palm thenar pad, abducted toward +w, opposed toward +n, tapered
        cap_th = caps[thumb]
        s_exit_th = 0.052
        th_vis_orig = max(cap_th['L'] - s_exit_th, 0.04)
        vis_scale_th = HAND['thumb_vis_len'] / th_vis_orig
        # Start from a, abduct toward +w, oppose toward +n
        ab_ax = np.cross(a, w); ab_ax /= np.linalg.norm(ab_ax)
        d_th = _rot(ab_ax, math.radians(cfg['thumb_abduct'])) @ a
        op_ax = np.cross(d_th, n); op_ax /= np.linalg.norm(op_ax)
        d_th = _rot(op_ax, math.radians(cfg['thumb_oppose'])) @ d_th
        # Thumb curls gently toward palm + slightly toward index (-w)
        th_curl_dir = 0.70 * n - 0.70 * w
        th_curl_dir /= np.linalg.norm(th_curl_dir)
        P_th, C_th, info_th = _reskin_digit(
            cap_th, thumb_exit, s_exit_th, d_th, th_curl_dir, n,
            cfg['thumb_flex'], 0.0,
            HAND['thumb_radii'][0], HAND['thumb_radii'][1], HAND['recess_scale'], 0.0,
            vis_scale=vis_scale_th, is_thumb=True, ref_n=n,
        )
        out_co[cap_th['idx']] = P_th
        meta['thumb'] = info_th
        return out_co, meta

    P_relax, m_relax = build_digits('relax')
    P_curl, m_curl = build_digits('curl')
    P_open, m_open = build_digits('open')

    # HandRelax moves palm + digits relative to Basis; HandCurl & HandOpen are additive deltas from HandRelax (digits only!)
    d_relax = P_relax - co
    d_curl = P_curl - P_relax
    d_open = P_open - P_relax
    assert float(np.abs(d_curl[palm]).max()) < 1e-12, 'HandCurl moved palm vertices'
    assert float(np.abs(d_open[palm]).max()) < 1e-12, 'HandOpen moved palm vertices'

    # Measure palm thickness profile after slimming & minimum tip separation in HandRelax
    q_sl = P_palm_slim - Wr
    us_sl = (q_sl @ a - a0) / max(a1 - a0, 1e-5)
    pn_sl = q_sl @ n
    t_prof = {}
    for uq in (0.25, 0.50, 0.75, 0.95):
        m = np.abs(us_sl - uq) <= 0.10
        if m.sum() >= 6:
            t_prof[f'u{int(uq*100)}'] = round(float(np.percentile(pn_sl[m], 96) - np.percentile(pn_sl[m], 4)), 4)

    info_common = {
        'palmNormal': np.round(n, 4).tolist(),
        'palmAxis': np.round(a, 4).tolist(),
        'palmThickness': t_prof,
    }
    return {
        'relax': (d_relax, {**info_common, 'digits': m_relax}),
        'curl': (d_curl, {'digits': m_curl, 'poseCo': P_curl}),
        'open': (d_open, {'digits': m_open, 'poseCo': P_open}),
    }


def hand_relax(hand, side, isl, W, shared_palm_n=None):
    return hand_shapes(hand, side, isl, W, shared_palm_n=shared_palm_n)['relax']


# ----------------------------------------------------------------------------- posing (as the QA tools: world deltas vs GLB rest)
def m4(a):
    return Matrix([a[0:4], a[4:8], a[8:12], a[12:16]]).transposed()


class Posed:
    """Mute NLA/constraints, pose the armature and Mascot from a three.js pose (glTF axes), Grip key at 0;
    everything restored on exit."""

    def __init__(self, ref):
        self.ref = ref

    def __enter__(self):
        arm = bpy.data.objects['Skeleton']; ad = arm.animation_data; mascot = bpy.data.objects['Mascot']
        self.arm, self.ad, self.mascot = arm, ad, mascot
        self.state = {'use_nla': ad.use_nla, 'action': ad.action, 'mascot': mascot.matrix_world.copy(),
                      'cons': {(pb.name, i): c.mute for pb in arm.pose.bones for i, c in enumerate(pb.constraints)},
                      'basis': {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}}
        ad.use_nla = False; ad.action = None
        for pb in arm.pose.bones:
            for c in pb.constraints:
                c.mute = True
        p, rest = self.ref['pose'], self.ref['rest']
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
        return self

    def __exit__(self, *exc):
        st = self.state
        for pb in self.arm.pose.bones:
            pb.matrix_basis = st['basis'][pb.name]
            for i, c in enumerate(pb.constraints):
                c.mute = st['cons'][(pb.name, i)]
        self.ad.action = st['action']; self.ad.use_nla = st['use_nla']
        self.mascot.matrix_world = st['mascot']
        bpy.context.view_layer.update()
        return False


# ----------------------------------------------------------------------------- candidate data
def exact_weights(obj):
    gi = {g.index: g.name for g in obj.vertex_groups}
    return [sorted((gi[g.group], g.weight) for g in v.groups) for v in obj.data.vertices]


def write_groups(obj, table, names):
    allv = list(range(len(obj.data.vertices)))
    for nm in names:
        obj.vertex_groups[nm].remove(allv)
    for i, lst in enumerate(table):
        for nm, w in lst:
            if w > 0:
                obj.vertex_groups[nm].add([i], float(w), 'REPLACE')
    obj.data.update()


def snapshot(me):
    keys = me.shape_keys
    return {'name': me.name, 'co': basis_co(me).tobytes(),
            'keys': [(k.name, k.value, np.array([p.co[:] for p in k.data]).tobytes()) for k in keys.key_blocks] if keys else []}


def build(repo):
    here = os.path.join(repo, 'scripts', 'frog', 'arm-review')
    src = os.path.normcase(os.path.abspath(bpy.data.filepath))
    assert src.endswith(os.path.normcase(os.path.join('scripts', 'frog', 'mascot-rigged.blend'))), bpy.data.filepath
    ref = json.load(open(os.path.join(here, 'arm-shape-pose.json')))
    hand, shorts = bpy.data.objects['Hand'], bpy.data.objects['Shorts']
    assert tuple(g.name for g in hand.vertex_groups) == HAND_GROUPS and hand.data.users == 1 and shorts.data.users == 1
    orig_hand, orig_shorts = hand.data, shorts.data
    before = {'hand': snapshot(orig_hand), 'shorts': snapshot(orig_shorts), 'hand_w': exact_weights(hand), 'shorts_w': exact_weights(shorts)}
    ns = {}
    exec(open(os.path.join(here, 'arm_wrist_weights.py')).read(), ns)
    sh = {}
    exec(open(os.path.join(repo, 'scripts', 'frog', 'body-review', 'shorts_rigid_tubes.py')).read(), sh)
    wrist, changed = ns['wrist_table'](hand, bpy.data.objects['Skeleton'])
    s_exact = before['shorts_w']; s_side = sh['shells'](shorts)
    s_new = [s_exact[i] if s == 'hip' else [('Thigh.' + s, 1.0)] for i, s in enumerate(s_side)]
    cand_hand, cand_shorts = orig_hand.copy(), orig_shorts.copy()
    names = {'hand': orig_hand.name, 'shorts': orig_shorts.name}
    out = {}
    grip_ad = None
    try:
        hand.data = cand_hand; shorts.data = cand_shorts
        write_groups(hand, wrist, HAND_GROUPS); write_groups(shorts, s_new, sh['SHORTS_GROUPS'])
        keys = cand_hand.shape_keys
        grip_ad = keys.animation_data.action if keys.animation_data else None
        if keys.animation_data:
            keys.animation_data.action = None
        for k in keys.key_blocks[1:]:
            k.value = 0.0
        me = cand_hand
        isl = islands(me); N = neighbor_table(me); T = tris(me); W = deform_weights(hand)
        rigid = {s: W[:, HAND_GROUPS.index('Hand.' + s)] > 0.98 for s in 'LR'}
        deltas, info, normals = {}, {}, {}
        n_base = np.array(keys.key_blocks[0].normals_vertex_get()).reshape(-1, 3)
        n_base /= np.linalg.norm(n_base, axis=1, keepdims=True)

        def bind_normals(d):
            """Normals: three.js skins a vertex normal with the same blended matrix J as its position (Blender
            instead recomputes normals from the deformed surface). Per vertex, the bind normal that J carries onto
            the TRUE normal of the shape basis + d at the current pose (n ~ J^-1 n_true) on the moved vertices and
            their one-ring; the basis normal elsewhere. (Bind-space key normals skinned by J were off by up to 81
            degrees in the reshaped elbow band: a bright streak under the sleeve hems.)"""
            J = arm_corrective.J
            kb = hand.shape_key_add(name='_normal_probe', from_mix=False)
            kb.data.foreach_set('co', (basis_co(me) + d).ravel()); kb.value = 1.0
            me.update(); bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get(); ev = hand.evaluated_get(dg); em = ev.to_mesh()
            rot = ev.matrix_world.to_3x3()
            n_true = np.array([(rot @ v.normal).normalized()[:] for v in em.vertices]); ev.to_mesh_clear()
            hand.shape_key_remove(kb); me.update(); bpy.context.view_layer.update()
            moved = np.linalg.norm(d, axis=1) > 1e-9
            moved = moved | np.any(np.where(N >= 0, moved[np.where(N >= 0, N, 0)], False), axis=1)
            nb = n_base.copy()
            nb[moved] = np.einsum('nij,nj->ni', np.linalg.inv(J[moved]), n_true[moved])
            nb[moved] /= np.linalg.norm(nb[moved], axis=1, keepdims=True)
            return nb

        with Posed(ref):
            ref_bends = {s: round(elbow_bend(s), 3) for s in 'LR'}
            saved = {pb.name: pb.matrix_basis.copy() for pb in bpy.data.objects['Skeleton'].pose.bones}
            mains = {s: max(isl[:2], key=lambda i: W[i, HAND_GROUPS.index('Forearm.' + s)].sum()) for s in 'LR'}
            line_normals = {}
            # ArmLine.<side>: only the forearm's bow onto its chord (relaxed reference pose). The bow belongs to the
            # forearm along its own bone, not to the elbow angle, so the driver applies it whenever the arm is free
            # (not holding), e.g. through the whole run, whose pumping elbows reach the hold's ~100 degrees.
            for s in 'LR':
                d, i_ = arm_corrective(hand, s, mains[s], N, T, line_only=True)
                i_['elbowBend'] = round(elbow_bend(s), 3)
                assert float(np.abs(d[rigid[s]]).max()) < 1e-9, 'a line key moved rigid hand vertices'
                line_normals[s] = bind_normals(d)
                normals[f'ArmLine.{s}'] = line_normals[s]
                deltas[f'ArmLine.{s}'] = d; info[f'ArmLine.{s}'] = i_
            # ArmRelax / ArmBend.<side>: the whole re-sculpt at the key elbow angle MINUS the line key, so for a free
            # arm (line key on) line + angle key is exactly the full corrective at that angle.
            for key, bend in KEY_BENDS.items():
                for s in 'LR':
                    for pb in bpy.data.objects['Skeleton'].pose.bones:
                        pb.matrix_basis = saved[pb.name]
                    bpy.context.view_layer.update()
                    set_elbow_bend(s, bend)
                    d, i_ = arm_corrective(hand, s, mains[s], N, T)
                    i_['elbowBend'] = round(elbow_bend(s), 3)
                    assert float(np.abs(d[rigid[s]]).max()) < 1e-9, 'an arm key moved rigid hand vertices'
                    normals[f'{key}.{s}'] = bind_normals(d) - line_normals[s] + n_base   # line + key = full
                    deltas[f'{key}.{s}'] = d - deltas[f'ArmLine.{s}']; info[f'{key}.{s}'] = i_
            hold = {}
        # the bind (carton hold) elbow bend, for the driver's weights
        arm = bpy.data.objects['Skeleton']; b = arm.data.bones
        for s in 'LR':
            u = b['Forearm.' + s].head_local - b['UpperArm.' + s].head_local; f = b['Hand.' + s].head_local - b['Forearm.' + s].head_local
            hold[s] = round(math.degrees(u.angle(f)), 3)
        for s in 'LR':
            d, i_ = hand_relax(hand, s, isl, W)
            moved = np.linalg.norm(d, axis=1) > 0
            assert not np.any(moved & ~rigid[s]), 'the hand key moved non-rigid vertices'
            deltas[f'HandRelax.{s}'] = d; info[f'HandRelax.{s}'] = i_
        # keys on the candidate mesh; Blender's own vertex normals per key for the morph NORMAL deltas
        base = basis_co(me)
        order = ['HandRelax.L', 'HandRelax.R', 'ArmLine.L', 'ArmLine.R', 'ArmRelax.L', 'ArmRelax.R', 'ArmBend.L', 'ArmBend.R']
        for name in order:
            kb = hand.shape_key_add(name=name, from_mix=False)
            kb.data.foreach_set('co', (base + deltas[name]).ravel()); kb.value = 0.0
        me.update()
        n0 = np.array(keys.key_blocks[0].normals_vertex_get()).reshape(-1, 3)
        gl = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)   # Blender -> glTF axes
        data = {'version': 1, 'mesh': 'Hand', 'source': 'scripts/frog/mascot-rigged.blend', 'weights': 'arm-weights.json (wrist rule) applied',
                'referencePose': 'arm-shape-pose.json', 'referenceElbowBend': ref_bends, 'holdElbowBend': hold, 'keyBends': KEY_BENDS,
                'params': {'mush': MUSH, 'unbow': UNBOW, 'hand': HAND}, 'order': order, 'keys': {}}
        for name in order:
            if name in normals:   # arm keys: the skinned normal reproduces the corrected surface's (see above)
                d_n = normals[name] - n_base
            else:                 # hand keys: rigid vertices, so the key shape's own bind normals are exact
                d_n = np.array(keys.key_blocks[name].normals_vertex_get()).reshape(-1, 3) - n0
            dp, dn = gl(deltas[name]), gl(d_n)
            idx = np.where((np.abs(dp).max(1) > 1e-9) | (np.abs(dn).max(1) > 1e-7))[0]
            data['keys'][name] = {'count': int(len(idx)), 'maxDelta': round(float(np.linalg.norm(dp, axis=1).max()), 6), 'info': info[name],
                                  'indices': idx.tolist(), 'position': np.round(dp[idx], 7).ravel().tolist(), 'normal': np.round(dn[idx], 7).ravel().tolist()}
        path = os.path.join(here, 'arm-motion-shapes.json')
        with open(path, 'w') as f:
            json.dump(data, f, separators=(',', ':'))
        out['shapes_json'] = path
        out['keys'] = {k: {'count': v['count'], 'maxDelta': v['maxDelta'], 'info': v['info']} for k, v in data['keys'].items()}
        out['referenceElbowBend'] = ref_bends; out['holdElbowBend'] = hold
        if keys.animation_data:   # the copy keeps the Grip key's authored action, like the source scene
            keys.animation_data.action = grip_ad
        # separate copy of the source scene: the candidate meshes take the original names for the save
        orig_hand.name, orig_shorts.name = names['hand'] + '_live', names['shorts'] + '_live'
        cand_hand.name, cand_shorts.name = names['hand'], names['shorts']
        blend = os.path.join(here, 'mascot-rigged-arm-review.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True, compress=False)
        out['blend_copy'] = blend
    finally:
        hand.data = orig_hand; shorts.data = orig_shorts
        # remove the copies BEFORE the originals take their names back (a name still held by a copy would make
        # Blender suffix the original, e.g. 'Hand.001')
        for m in (cand_hand, cand_shorts):
            if m.users == 0:
                bpy.data.meshes.remove(m)
        orig_hand.name, orig_shorts.name = names['hand'], names['shorts']
        assert orig_hand.name == names['hand'] and orig_shorts.name == names['shorts'], (orig_hand.name, orig_shorts.name)
        bpy.context.view_layer.update()
    after = {'hand': snapshot(orig_hand), 'shorts': snapshot(orig_shorts), 'hand_w': exact_weights(hand), 'shorts_w': exact_weights(shorts)}
    assert after == before, 'live Hand/Shorts data changed'
    out.update({'open_file': bpy.data.filepath, 'dirty': bpy.data.is_dirty, 'hand_data': hand.data.name, 'shorts_data': shorts.data.name,
                'objects': len(bpy.data.objects)})
    return out
