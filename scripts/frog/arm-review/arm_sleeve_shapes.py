"""Arm-review derivative, step 3c (Blender): sleeve / cuff / forearm anatomy for free arms (arm sleeve pass, 2026-11-19).

Run inside the live Blender session that has scripts/frog/mascot-rigged.blend open, through Blender MCP
(mcp__blender__execute_blender_code):

    exec(open(r'<repo>/scripts/frog/arm-review/arm_sleeve_shapes.py').read())
    result = build(r'<repo>')

Supersedes step 3b's output (arm_motion_shapes.py stays as written; its helpers are reused). Why (Matthew: "Keep working
on the arms it's still very weird and janky looking"; root review 2026-11-19: the sleeve still reads as a long curved
tube / hook at the pickup, forearms thin, run pump low):

  * The black sleeve is a closed, capped tube (36 rings of 48 vertices between two caps) sculpted round the carton
    hold: its centreline is ON the upper-arm bone at both ends (0.01 at the shoulder, 0.04 at the cuff cap) and bows
    up to 0.20 outward in between (arc 15 % longer than its chord) -- cloth bunched over the 102-degree carton elbow.
    Carried rigidly by the upper arm, that bow points out-up-BACK on a hanging or running arm (a handle-like hook from
    the side) and straight sideways in the pickup reach (the hook root saw at the tray).
    -> SleeveRelax.<side> / SleeveBend.<side> (Sleeves mesh): the tube partly unbent onto its chord (70 % at a
       42-degree elbow, 35 % at 74 degrees; 0 at the hold's own bend), driven by the SAME elbow-angle weights as the
       green arm's ArmRelax / ArmBend. Every vertex is carried in a rotation-minimising frame of the smoothed ring
       centreline, so sections rotate and are never sheared; both ends stay fixed; arc length is mapped onto the chord.
       A fully straightened or a laterally offset tube was rejected (bone-centred it sinks into the jacket on hanging
       arms; offset, it shortens into a shoulder cap -- a visible length change between hold and free poses).
  * The green upper-arm stub under the sleeve would poke through the moved sleeve: its vertices follow the same
    deformation field (weighted by their UpperArm share) inside ArmRelax / ArmBend, contracting toward the sleeve's
    centreline (STUB) so it also stays off the jacket's flare; the contraction fades out before the cuff exit and the
    whole follow fades out inside the cuff cap (elbow skin beyond it follows the bones, not the cap's turn: following
    it swung the elbow into a lump below the cuff).
  * Forearm volume (base shape, every pose): a uniform thickness added radially about the forearm's own least-squares
    centreline, up to 25 % of its smooth mean radius (rising below the elbow region, holding through the forearm's belly, easing out before the wrist band;
    starting at the elbow made a lump below the cuff with the elbow corrective's pinch fill) and exactly 0 on the
    rigid palm/fingers (the arm keys' hand-share fade) -- consistent bulk whatever the elbow does.
  * HandRelax / ArmLine / ArmRelax / ArmBend are then re-derived on the new base with step 3b's own method
    (posed target at the reference pose, delta = J^-1 (target - posed), skinned normals n ~ J^-1 n_true).

build(): candidate COPIES of Hand / Shorts / Sleeves (the open file's datablocks are never edited; their bytes are
asserted unchanged at the end) -> candidate weights (wrist rule, shorts rule, and since the shoulder-cap repair of
2026-11-20 the sleeve rule of arm_shoulder_cap.py: each sleeve 1.0 on its UpperArm, recorded in
arm-sleeve-weights.json) -> forearm volume -> keys (+ the shoulder correctives SleeveCrown / SleeveDome of
arm_shoulder_cap.py, made at the reference poses of arm-shoulder-pose.json) -> normals -> writes arm-sleeve-shapes.json
and saves the separate scene copy arm-review/mascot-rigged-arm-review.blend. SleeveRelax / SleeveBend are bind-space
shapes and do not depend on the sleeve weights; the shoulder correctives and the candidate's validator references
(snapshot) do. Nothing is exported here; make-arm-review-glb.mjs builds the GLB.
"""
import bpy, json, math, os
import numpy as np
from collections import deque
from mathutils import Vector

SLEEVE = {'relax': 0.72, 'bend': 0.40, 's0': 0.0, 's1': 0.25, 'smooth': 2.0}
# Armpit gusset shoulder integration (superseded by arm_proportions.warp_sleeves_to_arms on the shortened arm rig).
SLEEVE_POLISH = {
    'gussetDropZ': 0.044,
    'gussetInX': 0.030,
    'maxRing': 16,
}
# The green stub under the sleeve contracts toward the sleeve's centreline as the sleeve relaxes (to `shrink` of its
# section offset at the 42-degree key, proportionally less at 74), fading out between `fade` of the tube's length
# so the green arm keeps its girth where it leaves the cuff. Hidden inside the sleeve throughout; without it the
# relaxed sleeve's inner wall carried the stub into the jacket's flare while the arm swung down (13 vertices).
STUB = {'shrink': 0.72, 'fade': (0.78, 0.92), 'span': (0.82, 0.95)}
# (A posed containment step was tried and dropped: the sleeve's end is an inward-turned hem, so the forearm passes
# through a hollow that a closed-surface inside test calls "outside"; the vertices it flagged sit in that opening
# -- Blender close-ups show no green through the sleeve -- and it never fired.)
VOLUME = {
    'targetD': [(0.00, 0.224), (0.18, 0.228), (0.35, 0.225), (0.60, 0.212), (0.80, 0.198)],
    'in': (0.14, 0.30),
    'out': (0.74, 0.86),
    'minGain': -0.02,
    'maxDelta': 0.028,
}
SLEEVE_GROUPS = ('Clavicle.L', 'UpperArm.L', 'Clavicle.R', 'UpperArm.R')


def _ss(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


# ----------------------------------------------------------------------------- the sleeve tube
def sleeve_side_rings(obj, side, co):
    """BFS rings from the tube's shoulder-end pole (the vertex furthest back along the upper-arm bone)."""
    me = obj.data
    nb = [[] for _ in range(len(me.vertices))]
    for e in me.edges:
        a, b = e.vertices; nb[a].append(b); nb[b].append(a)
    bones = bpy.data.objects['Skeleton'].data.bones
    sh, el = np.array(bones['UpperArm.' + side].head_local), np.array(bones['UpperArm.' + side].tail_local)
    d = (el - sh) / np.linalg.norm(el - sh)
    sign = 1 if side == 'L' else -1
    cand = np.where(co[:, 0] * sign > 0.3)[0]
    start = int(cand[np.argmin((co[cand] - sh) @ d)])
    dist = {start: 0}; q = deque([start])
    while q:
        i = q.popleft()
        for j in nb[i]:
            if j not in dist:
                dist[j] = dist[i] + 1; q.append(j)
    rings = {}
    for i, k in dist.items():
        rings.setdefault(k, []).append(i)
    rings = [np.array(rings[k]) for k in sorted(rings)]
    island = np.array(sorted(dist))
    return island, rings


def centreline(co, rings, smooth):
    C = np.array([co[r].mean(0) for r in rings])
    tube = [k for k, r in enumerate(rings) if len(r) == 48]
    P = C[tube[0]:tube[-1] + 1]
    n = len(P); idx = np.arange(n); Q = P.copy()
    for i in range(1, n - 1):
        w = np.exp(-0.5 * ((idx - i) / smooth) ** 2); w[0] = w[-1] = 0; w /= w.sum(); Q[i] = (w[:, None] * P).sum(0)
    t0 = Q[0] - Q[1]; t0 /= np.linalg.norm(t0); t1 = Q[-1] - Q[-2]; t1 /= np.linalg.norm(t1)
    return np.vstack([Q[0] + t0 * 0.4, Q, Q[-1] + t1 * 0.4]), len(tube)


def rmf(P):
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    a = np.cross(T[0], [0, 0, 1.0])
    N = [a / np.linalg.norm(a)]
    for i in range(len(P) - 1):
        v1 = P[i + 1] - P[i]; c1 = v1 @ v1
        rL = N[i] - (2 / c1) * (v1 @ N[i]) * v1; tL = T[i] - (2 / c1) * (v1 @ T[i]) * v1
        v2 = T[i + 1] - tL; c2 = v2 @ v2
        n = rL - (2 / c2) * (v2 @ rL) * v2 if c2 > 1e-14 else rL
        n -= (n @ T[i + 1]) * T[i + 1]; N.append(n / np.linalg.norm(n))
    N = np.array(N)
    return T, N, np.cross(T, N)


def unbend_map(P, X, amount, s0, s1, shrink=None):
    """Map points X through the partial unbend of the centreline P (see the module docstring). shrink: optional
    function of the normalized tube station (0 shoulder end .. 1 cuff end) giving each point's section-offset scale."""
    T, N, B = rmf(P)
    seg = P[1:] - P[:-1]; L = np.linalg.norm(seg, axis=1); cum = np.concatenate([[0], np.cumsum(L)])
    best = np.full(len(X), np.inf); s = np.zeros(len(X))
    for i in range(len(seg)):
        u = np.clip(((X - P[i]) @ seg[i]) / (L[i] ** 2), 0, 1)
        dd = np.linalg.norm(X - (P[i] + u[:, None] * seg[i]), axis=1)
        m = dd < best; best[m] = dd[m]; s[m] = cum[i] + u[m] * L[i]
    i = np.clip(np.searchsorted(cum, s) - 1, 0, len(P) - 2); f = ((s - cum[i]) / (cum[i + 1] - cum[i]))[:, None]
    C = P[i] * (1 - f) + P[i + 1] * f
    lerpn = lambda A: (lambda V: V / np.linalg.norm(V, axis=1, keepdims=True))(A[i] * (1 - f) + A[i + 1] * f)
    Tv, Nv, Bv = lerpn(T), lerpn(N), lerpn(B)
    local = np.stack([((X - C) * Nv).sum(1), ((X - C) * Bv).sum(1), ((X - C) * Tv).sum(1)], 1)
    s_lo, s_hi = cum[1], cum[-2]; span = s_hi - s_lo
    if shrink is not None:
        local[:, :2] *= shrink((s - s_lo) / span)[:, None]
    A, Bp = P[1], P[-2]; chord = np.linalg.norm(Bp - A); D = (Bp - A) / chord
    b = _ss(((s - s_lo) / span - s0) / max(s1 - s0, 1e-9)) * amount
    Cs = A + np.outer((s - s_lo) * (chord / span), D)
    v = np.cross(Tv, D); sn = np.linalg.norm(v, axis=1); ax = v / np.maximum(sn, 1e-12)[:, None]; ang = np.arctan2(sn, Tv @ D) * b
    def rot(V):
        c, s_ = np.cos(ang)[:, None], np.sin(ang)[:, None]
        return V * c + np.cross(ax, V) * s_ + ax * (ax * V).sum(1)[:, None] * (1 - c)
    Ct = C * (1 - b)[:, None] + Cs * b[:, None]
    return Ct + rot(Nv) * local[:, :1] + rot(Bv) * local[:, 1:2] + rot(Tv) * local[:, 2:3], {'arc': float(span), 'chord': float(chord), 'bow': float(np.linalg.norm((P[1:-1] - A) - np.outer((P[1:-1] - A) @ D, D), axis=1).max()), 'station': (s - s_lo) / span}


# ----------------------------------------------------------------------------- forearm volume
def forearm_volume(co, W, side, groups):
    bones = bpy.data.objects['Skeleton'].data.bones
    E, Wr = np.array(bones['Forearm.' + side].head_local), np.array(bones['Hand.' + side].head_local)
    u = Wr - E; L = float(np.linalg.norm(u)); u /= L
    fw, hs, us = (W[:, groups.index(g + '.' + side)] for g in ('Forearm', 'Hand', 'UpperArm'))
    idx = np.where(fw > 1e-6)[0]
    q = co[idx] - E; t = q @ u / L; radial = q - np.outer(t * L, u)
    m = (t >= -0.05) & (t <= 1.02) & (fw[idx] > 0.5)
    coef, *_ = np.linalg.lstsq(np.vander(t[m], 6), radial[m], rcond=None)
    Ct = np.vander(t, 6) @ coef
    g_in = _ss((t - VOLUME['in'][0]) / (VOLUME['in'][1] - VOLUME['in'][0]))
    g_out = 1.0 - _ss((t - VOLUME['out'][0]) / (VOLUME['out'][1] - VOLUME['out'][0]))
    g = g_in * g_out
    fade = _ss((1 - hs[idx] - 0.02) / 0.33)
    # Smooth target-diameter forearm taper (replaces fixed +25% spindle bulge so forearm tapers cleanly
    # into the wrist without a Popeye lump or skinny neck, while staying 0 on rigid hand vertices).
    off = radial - Ct; r = np.linalg.norm(off, axis=1)
    mean_r = np.vander(t, 3) @ np.linalg.lstsq(np.vander(t[m], 3), r[m], rcond=None)[0]
    ts_k = [p[0] for p in VOLUME['targetD']]; rs_k = [0.5 * p[1] for p in VOLUME['targetD']]
    r_target = np.interp(t, ts_k, rs_k)
    dr = np.clip(r_target - mean_r, VOLUME['minGain'] * mean_r, VOLUME['maxDelta'])
    delta = np.zeros_like(co); delta[idx] = off / np.maximum(r, 1e-9)[:, None] * (dr * g * fade)[:, None]
    return delta


def sleeve_shoulder_polish(sleeves):
    """Apply downward/inward armpit gusset on rings 4..16 (u < 0.24) to cand['sleeves'] Basis before correctives.
    Preserves all 47 BFS rings of 48 verts, keeps u in [0.25, 0.75] exact, and keeps top crest strictly clear of Head."""
    me = sleeves.data
    kb0 = me.shape_keys.key_blocks[0]
    co0 = np.array([p.co[:] for p in kb0.data])
    n0 = mesh_normals(sleeves)
    n0 = n0 / np.maximum(np.linalg.norm(n0, axis=1, keepdims=True), 1e-12)
    co1 = co0.copy()
    for s in 'LR':
        sign = 1.0 if s == 'L' else -1.0
        _, rings = sleeve_side_rings(sleeves, s, co0)
        for rk, r_idx in enumerate(rings):
            if rk < 6 or rk > SLEEVE_POLISH['maxRing']:
                continue
            pts = co0[r_idx]
            c = pts.mean(0)
            off = pts - c
            gus_ring = float(_ss((rk - 5.5) / 2.5) * (1.0 - _ss((rk - 11.0) / 5.0)))
            if gus_ring <= 1e-6:
                continue
            r_norm = np.maximum(np.linalg.norm(off, axis=1), 1e-6)
            # Strictly underside & torso-facing armpit hemisphere (z < c_z - 0.01): ZERO movement on top crest!
            down_w = _ss((-off[:, 2] / r_norm - 0.05) / 0.75)
            in_w = _ss((-sign * off[:, 0] / r_norm + 0.30) / 1.0)
            w_pit = down_w * (0.45 + 0.55 * in_w) * gus_ring
            d_rad = np.zeros_like(pts)
            d_rad[:, 2] = -SLEEVE_POLISH['gussetDropZ'] * w_pit
            d_rad[:, 0] = -sign * SLEEVE_POLISH['gussetInX'] * w_pit * (0.4 + 0.6 * in_w)
            co1[r_idx] = pts + d_rad
    kb0.data.foreach_set('co', co1.ravel())
    me.vertices.foreach_set('co', co1.ravel())
    me.update()
    bpy.context.view_layer.update()
    n1 = mesh_normals(sleeves)
    n1 = n1 / np.maximum(np.linalg.norm(n1, axis=1, keepdims=True), 1e-12)
    moved = np.linalg.norm(co1 - co0, axis=1)
    n_diff = np.linalg.norm(n1 - n0, axis=1)
    changed = np.where((moved > 1e-9) | (n_diff > 1e-6))[0]
    info = {
        'params': SLEEVE_POLISH,
        'vertices': int(len(changed)),
        'maxDelta': round(float(moved.max()), 6),
        'maxNormalDiff': round(float(n_diff.max()), 6),
    }
    return changed, co1, n1, info


def mesh_normals(obj):
    """Blender's vertex normals of obj's basis."""
    me = obj.data
    return np.array(me.shape_keys.key_blocks[0].normals_vertex_get() if me.shape_keys else [x for v in me.vertices for x in v.normal]).reshape(-1, 3)


def build(repo, snapshot=None):
    here = os.path.join(repo, 'scripts', 'frog', 'arm-review')
    src = os.path.normcase(os.path.abspath(bpy.data.filepath))
    assert src.endswith(os.path.normcase(os.path.join('scripts', 'frog', 'mascot-rigged.blend'))), bpy.data.filepath
    v1 = {}
    exec(open(os.path.join(here, 'arm_motion_shapes.py')).read(), v1)
    HG = v1['HAND_GROUPS']
    ref = json.load(open(os.path.join(here, 'arm-shape-pose.json')))
    hand, shorts, sleeves, base_obj, skel_obj = (bpy.data.objects[n] for n in ('Hand', 'Shorts', 'Sleeves', 'Base', 'Skeleton'))
    assert tuple(g.name for g in hand.vertex_groups) == HG and all(o.data.users == 1 for o in (hand, shorts, sleeves, base_obj, skel_obj))
    assert tuple(g.name for g in sleeves.vertex_groups) == SLEEVE_GROUPS
    origs = {'hand': hand.data, 'shorts': shorts.data, 'sleeves': sleeves.data, 'base': base_obj.data}
    orig_skel_data = skel_obj.data
    orig_skel_name = orig_skel_data.name
    snap = lambda: {k: (v1['snapshot'](m), v1['exact_weights'](o)) for (k, m), o in zip(origs.items(), (hand, shorts, sleeves, base_obj))}
    before = snap()
    ns = {}; exec(open(os.path.join(here, 'arm_wrist_weights.py')).read(), ns)
    sh = {}; exec(open(os.path.join(repo, 'scripts', 'frog', 'body-review', 'shorts_rigid_tubes.py')).read(), sh)
    wrist, _ = ns['wrist_table'](hand, skel_obj)
    s_exact = before['shorts'][1]; s_side = sh['shells'](shorts)
    s_new = [s_exact[i] if s == 'hip' else [('Thigh.' + s, 1.0)] for i, s in enumerate(s_side)]
    # step 3d (shoulder-cap repair, 2026-11-20): each sleeve follows its upper arm (arm_shoulder_cap.py); the
    # original weights and rest positions are read here, from the live data, for arm-sleeve-weights.json
    sw = {}; exec(open(os.path.join(here, 'arm_shoulder_cap.py')).read(), sw)
    # step 3e (rounded streetwear crewneck torso): on candidate Base copy
    jt = {}; exec(open(os.path.join(here, 'arm_jacket_tailor.py')).read(), jt)
    # step 3f-arms (2026-11-30): proportional arm shortening & seamless shoulder integration on candidate copies
    ap = {}; exec(open(os.path.join(here, 'arm_proportions.py')).read(), ap)
    sl_old = before['sleeves'][1]; sl_rest = [(v.co.x, v.co.z, -v.co.y) for v in sleeves.data.vertices]
    cand = {k: m.copy() for k, m in origs.items()}
    cand_skel_data = orig_skel_data.copy()
    names = {k: m.name for k, m in origs.items()}
    out = {}
    grip_ad = None
    try:
        hand.data, shorts.data, sleeves.data, base_obj.data = cand['hand'], cand['shorts'], cand['sleeves'], cand['base']
        skel_obj.data = cand_skel_data
        b_changed, b_co1, b_n1, b_info = jt['apply'](base_obj)
        out['jacket_tailor'] = b_info
        v1['write_groups'](hand, wrist, HG); v1['write_groups'](shorts, s_new, sh['SHORTS_GROUPS'])
        sw_tab, sw_side = sw['apply'](sleeves)
        out['sleeve_weights'] = sw['write_json'](os.path.join(here, 'arm-sleeve-weights.json'), sl_old, sl_rest, sw_side, sw_tab)
        # Save original basis positions & normals BEFORE arm proportion retargeting (make-arm-review-glb checks delta vs original GLB!)
        assert not cand['sleeves'].shape_keys
        sleeves.shape_key_add(name='Basis', from_mix=False)
        sl_co0_orig = np.array([p.co[:] for p in cand['sleeves'].shape_keys.key_blocks[0].data], dtype=np.float64)
        sl_n0_orig = mesh_normals(sleeves)
        sl_n0_orig /= np.maximum(np.linalg.norm(sl_n0_orig, axis=1, keepdims=True), 1e-12)

        keys = cand['hand'].shape_keys
        grip_ad = keys.animation_data.action if keys.animation_data else None
        if keys.animation_data:
            keys.animation_data.action = None
        for k in keys.key_blocks[1:]:
            k.value = 0.0
        me = cand['hand']
        W = v1['deform_weights'](hand)
        co0_orig = v1['basis_co'](me).copy()
        n0_orig = mesh_normals(hand)

        # ---- 0. Retarget candidate Skeleton + warp Hand & Sleeves proportionally (rigid Hand.L/R untouched!)
        old_arm_snap, new_arm_snap, skel_patch = ap['retarget_skeleton_copy'](skel_obj)
        out['arm_proportions'] = {'lengthsBefore': skel_patch['lengthsBefore'], 'lengthsAfter': skel_patch['lengthsAfter']}
        ap['warp_hand_to_arms'](hand, W, HG, old_arm_snap, new_arm_snap)
        # Note: warp_sleeves_to_arms reads old ring geometry using old_arm_snap before updating Basis
        sl_co1, sl_warp_info = ap['warp_sleeves_to_arms'](sleeves, old_arm_snap, new_arm_snap, unbend_map, sleeve_side_rings, centreline, SLEEVE['smooth'])
        sl_n1 = mesh_normals(sleeves)
        sl_n1 /= np.maximum(np.linalg.norm(sl_n1, axis=1, keepdims=True), 1e-12)
        sl_moved = np.linalg.norm(sl_co1 - sl_co0_orig, axis=1)
        sl_ndiff = np.linalg.norm(sl_n1 - sl_n0_orig, axis=1)
        sl_changed = np.where((sl_moved > 1e-9) | (sl_ndiff > 1e-6))[0]
        sl_base_info = {'warp': sl_warp_info, 'vertices': int(len(sl_changed)), 'maxDelta': round(float(sl_moved.max()), 6), 'maxNormalDiff': round(float(sl_ndiff.max()), 6)}
        out['sleeve_polish'] = sl_base_info

        # ---- 1. forearm volume on the warped candidate basis (and on Grip, which Blender stores as absolute coordinates)
        co0 = v1['basis_co'](me)
        vol = forearm_volume(co0, W, 'L', HG) + forearm_volume(co0, W, 'R', HG)
        rigid = {s: W[:, HG.index('Hand.' + s)] > 0.98 for s in 'LR'}
        assert float(np.abs(vol[rigid['L'] | rigid['R']]).max()) < 1e-12, 'the volume moved rigid hand vertices'
        for kb in keys.key_blocks:
            c = np.array([p.co[:] for p in kb.data]); kb.data.foreach_set('co', (c + vol).ravel())
        me.vertices.foreach_set('co', (co0 + vol).ravel()); me.update(); bpy.context.view_layer.update()
        # Keep hidden green UpperArm stub tucked cleanly inside the shorter, straighter sleeve tube!
        co_after_vol = v1['basis_co'](me).copy()
        for s in 'LR':
            I_s, rings_s = sleeve_side_rings(sleeves, s, sl_co1)
            P_s, _ = centreline(sl_co1, rings_s, SLEEVE['smooth'])
            # Smoothly draw hidden upper-arm stub slightly toward sleeve centreline (fading out before cuff exit!)
            stub_i = np.where((W[:, HG.index('UpperArm.' + s)] > 0.35) & (~rigid[s]))[0]
            if len(stub_i):
                pts_st = co_after_vol[stub_i]
                # Project onto UpperArm1 bone axis to fade cleanly before cuff (station > 0.72)
                o1, _, L1 = new_arm_snap[f'UpperArm.{s}']['origin'], new_arm_snap[f'UpperArm.{s}']['R'], new_arm_snap[f'UpperArm.{s}']['length']
                d1 = (new_arm_snap[f'UpperArm.{s}']['tail'] - o1) / max(L1, 1e-9)
                t_st = ((pts_st - o1[None, :]) @ d1) / max(L1, 1e-9)
                inside_tube = 1.0 - _ss((t_st - 0.68) / 0.16)
                # Compute nearest point on sleeve centreline P_s
                dists = np.linalg.norm(pts_st[:, None, :] - P_s[None, :, :], axis=2)
                nearest_c = P_s[np.argmin(dists, axis=1)]
                pull = (nearest_c - pts_st) * (0.28 * inside_tube * W[stub_i, HG.index('UpperArm.' + s)])[:, None]
                co_after_vol[stub_i] += pull
        d_stub_fix = co_after_vol - v1['basis_co'](me)
        if float(np.abs(d_stub_fix).max()) > 1e-12:
            for kb in keys.key_blocks:
                c = np.array([p.co[:] for p in kb.data]); kb.data.foreach_set('co', (c + d_stub_fix).ravel())
            me.vertices.foreach_set('co', co_after_vol.ravel()); me.update(); bpy.context.view_layer.update()
        co_hand_final = v1['basis_co'](me).copy()
        n_base = mesh_normals(hand); n_base /= np.linalg.norm(n_base, axis=1, keepdims=True)
        # ---- 2. the arm keys on the new base (step 3b's method)
        isl = v1['islands'](me); N = v1['neighbor_table'](me); T = v1['tris'](me)
        deltas, info, normals = {}, {}, {}

        def bind_normals(obj, d, J, Nt, nb):
            kb = obj.shape_key_add(name='_normal_probe', from_mix=False)
            kb.data.foreach_set('co', (v1['basis_co'](obj.data) + d).ravel()); kb.value = 1.0
            obj.data.update(); bpy.context.view_layer.update()
            dg = bpy.context.evaluated_depsgraph_get(); ev = obj.evaluated_get(dg); em = ev.to_mesh(); rot = ev.matrix_world.to_3x3()
            n_true = np.array([(rot @ v.normal).normalized()[:] for v in em.vertices]); ev.to_mesh_clear()
            obj.shape_key_remove(kb); obj.data.update(); bpy.context.view_layer.update()
            moved = np.linalg.norm(d, axis=1) > 1e-9
            moved = moved | np.any(np.where(Nt >= 0, moved[np.where(Nt >= 0, Nt, 0)], False), axis=1)
            out_n = nb.copy(); out_n[moved] = np.einsum('nij,nj->ni', np.linalg.inv(J[moved]), n_true[moved])
            out_n[moved] /= np.linalg.norm(out_n[moved], axis=1, keepdims=True)
            return out_n

        # sleeve tube and the stub's deformation fields (bind space)
        sco = v1['basis_co'](cand['sleeves'])
        sl_islands, stubs, sleeve_info = {}, {}, {}
        for s in 'LR':
            I, rings = sleeve_side_rings(sleeves, s, sco)
            P, ntube = centreline(sco, rings, SLEEVE['smooth'])
            sl_islands[s] = (I, P); sleeve_info[s] = {'island': int(len(I)), 'tubeRings': ntube}
        stub_idx = {s: np.where(W[:, HG.index('UpperArm.' + s)] > 1e-6)[0] for s in 'LR'}

        def sleeve_key(s, amount):
            I, P = sl_islands[s]
            Xn, inf = unbend_map(P, sco[I], amount, SLEEVE['s0'], SLEEVE['s1'])
            d = np.zeros_like(sco); d[I] = Xn - sco[I]
            return d, inf

        def stub_key(s, amount):
            I, P = sl_islands[s]; idx = stub_idx[s]; base = v1['basis_co'](me)
            k = 1 - (1 - STUB['shrink']) * amount / SLEEVE['relax']
            shrink = lambda u: 1 - (1 - k) * (1 - _ss((u - STUB['fade'][0]) / (STUB['fade'][1] - STUB['fade'][0])))
            Xn, inf = unbend_map(P, base[idx], amount, SLEEVE['s0'], SLEEVE['s1'], shrink)
            # only inside the tube's span: elbow skin beyond the cuff cap follows the bones, not the cap's turn
            inside = 1 - _ss((inf['station'] - STUB['span'][0]) / (STUB['span'][1] - STUB['span'][0]))
            d = np.zeros_like(base); d[idx] = (Xn - base[idx]) * (W[idx, HG.index('UpperArm.' + s)] * inside)[:, None]
            return d

        Nsl = v1['neighbor_table'](cand['sleeves']); sleeve_n0 = mesh_normals(sleeves); sleeve_n0 /= np.linalg.norm(sleeve_n0, axis=1, keepdims=True)
        gi = {g.index: g.name for g in sleeves.vertex_groups}
        Wsl = np.zeros((len(sco), 4))
        for v in cand['sleeves'].vertices:
            for g in v.groups:
                Wsl[v.index, SLEEVE_GROUPS.index(gi[g.group])] = g.weight
        Wsl /= np.maximum(Wsl.sum(1, keepdims=True), 1e-12)
        sleeve_deltas, sleeve_normals = {}, {}
        with v1['Posed'](ref):
            ref_bends = {s: round(v1['elbow_bend'](s), 3) for s in 'LR'}
            saved = {pb.name: pb.matrix_basis.copy() for pb in bpy.data.objects['Skeleton'].pose.bones}
            mains = {s: max(isl[:2], key=lambda i: W[i, HG.index('Forearm.' + s)].sum()) for s in 'LR'}
            line_normals = {}
            for s in 'LR':
                d, i_ = v1['arm_corrective'](hand, s, mains[s], N, T, line_only=True)
                i_['elbowBend'] = round(v1['elbow_bend'](s), 3)
                assert float(np.abs(d[rigid[s]]).max()) < 1e-9, 'a line key moved rigid hand vertices'
                line_normals[s] = bind_normals(hand, d, v1['arm_corrective'].J, N, n_base)
                normals[f'ArmLine.{s}'] = line_normals[s]; deltas[f'ArmLine.{s}'] = d; info[f'ArmLine.{s}'] = i_
            for s in 'LR':
                wd, wi = v1['wrist_corrective'](hand, s, mains[s], N, T)
                assert float(np.abs(wd[rigid[s]]).max()) < 1e-12, 'a wrist key moved rigid hand vertices'
                normals[f'WristRelax.{s}'] = bind_normals(hand, wd, v1['wrist_corrective'].J, N, n_base)
                deltas[f'WristRelax.{s}'] = wd; info[f'WristRelax.{s}'] = wi
            for key, bend in v1['KEY_BENDS'].items():
                amount = SLEEVE['relax'] if key == 'ArmRelax' else SLEEVE['bend']
                skey = 'SleeveRelax' if key == 'ArmRelax' else 'SleeveBend'
                for s in 'LR':
                    for pb in bpy.data.objects['Skeleton'].pose.bones:
                        pb.matrix_basis = saved[pb.name]
                    bpy.context.view_layer.update()
                    v1['set_elbow_bend'](s, bend)
                    d, i_ = v1['arm_corrective'](hand, s, mains[s], N, T)
                    J = v1['arm_corrective'].J
                    st = stub_key(s, amount)
                    i_['elbowBend'] = round(v1['elbow_bend'](s), 3); i_['stubMax'] = round(float(np.linalg.norm(st, axis=1).max()), 4)
                    full = d + st
                    assert float(np.abs(full[rigid[s]]).max()) < 1e-9, 'an arm key moved rigid hand vertices'
                    normals[f'{key}.{s}'] = bind_normals(hand, full, J, N, n_base) - line_normals[s] + n_base   # line + key = full
                    deltas[f'{key}.{s}'] = full - deltas[f'ArmLine.{s}']; info[f'{key}.{s}'] = i_
                    # the sleeve key at the same pose (its skinning Jacobian maps the bind normals)
                    sd, si = sleeve_key(s, amount)
                    arm = bpy.data.objects['Skeleton']; Ma = arm.matrix_world
                    A = np.array([np.array(Ma @ arm.pose.bones[n].matrix @ arm.data.bones[n].matrix_local.inverted() @ Ma.inverted() @ sleeves.matrix_world) for n in SLEEVE_GROUPS])
                    Jsl = np.einsum('nk,kij->nij', Wsl, A[:, :3, :3])
                    sleeve_deltas[f'{skey}.{s}'] = sd; sleeve_info[f'{skey}.{s}'] = {k: round(v, 4) for k, v in si.items() if k != 'station'}
        hold = {}
        b = bpy.data.objects['Skeleton'].data.bones
        for s in 'LR':
            u = b['Forearm.' + s].head_local - b['UpperArm.' + s].head_local; f = b['Hand.' + s].head_local - b['Forearm.' + s].head_local
            hold[s] = round(math.degrees(u.angle(f)), 3)
        mir_palms = v1['mirrored_palm_normals'](hand, isl, W)
        additive_poses = {}
        for s in 'LR':
            hs = v1['hand_shapes'](hand, s, isl, W, shared_palm_n=mir_palms[s])
            for tag, kname in (('relax', f'HandRelax.{s}'), ('curl', f'HandCurl.{s}'), ('open', f'HandOpen.{s}')):
                d, i_ = hs[tag]
                assert not np.any((np.linalg.norm(d, axis=1) > 0) & ~rigid[s]), f'{kname} moved non-rigid vertices'
                deltas[kname] = d
                if 'poseCo' in i_:
                    additive_poses[kname] = (f'HandRelax.{s}', i_.pop('poseCo'))
                info[kname] = i_
        # ---- 3. keys on the candidate meshes (for the scene copy) and the JSON
        base = v1['basis_co'](me)
        order = ['HandRelax.L', 'HandRelax.R', 'HandCurl.L', 'HandCurl.R', 'HandOpen.L', 'HandOpen.R',
                 'WristRelax.L', 'WristRelax.R', 'ArmLine.L', 'ArmLine.R', 'ArmRelax.L', 'ArmRelax.R', 'ArmBend.L', 'ArmBend.R']
        for name in order:
            kb = hand.shape_key_add(name=name, from_mix=False); kb.data.foreach_set('co', (base + deltas[name]).ravel()); kb.value = 0.0
        me.update()
        n_after = np.array(keys.key_blocks[0].normals_vertex_get()).reshape(-1, 3)
        # Exact Blender vertex normals for additive digit morphs (computed on P_relax + d_add, minus n_relax)
        n_relax = {f'HandRelax.{s}': np.array(keys.key_blocks[f'HandRelax.{s}'].normals_vertex_get()).reshape(-1, 3) for s in 'LR'}
        additive_dn = {}
        for name, (rname, pose_co) in additive_poses.items():
            tmp = hand.shape_key_add(name='__tmp_nrm', from_mix=False)
            tmp.data.foreach_set('co', pose_co.ravel())
            me.update()
            n_pose = np.array(tmp.normals_vertex_get()).reshape(-1, 3)
            hand.shape_key_remove(tmp)
            additive_dn[name] = n_pose - n_relax[rname]
        me.update()
        sorder = ['SleeveRelax.L', 'SleeveRelax.R', 'SleeveBend.L', 'SleeveBend.R']
        for name in sorder:
            kb = sleeves.shape_key_add(name=name, from_mix=False); kb.data.foreach_set('co', (sco + sleeve_deltas[name]).ravel()); kb.value = 0.0
        cand['sleeves'].update()
        # step 3d: the shoulder correctives on the rigid sleeves, with SleeveRelax / SleeveBend at each reference
        # pose's own elbow weights (arm_shoulder_cap.py)
        sh_rings = {s: sleeve_side_rings(sleeves, s, sco)[1] for s in 'LR'}
        cap_d, cap_spec, cap_info = sw['correctives'](sleeves, os.path.join(here, 'arm-shoulder-pose.json'), sh_rings, hold, v1['KEY_BENDS'])
        for name in sw['ORDER']:
            kb = sleeves.shape_key_add(name=name, from_mix=False); kb.data.foreach_set('co', (sco + cap_d[name]).ravel()); kb.value = 0.0
            sleeve_deltas[name] = cap_d[name]; sleeve_info[name] = cap_info[name]
        sorder = sorder + list(sw['ORDER'])
        cand['sleeves'].update()
        # Sleeve key normals: the key shape's own bind-space vertex normals (the keys are bind-space shapes, like
        # HandRelax), so three.js skins them exactly like the base normals. Mapping them through one key pose's
        # skinning Jacobian (as the posed arm correctives do) was wrong on the clavicle-blended shoulder in other
        # poses: the full-sip sleeve normals were off by 55 degrees (p95) against Blender's, vs 17 for the base mesh.
        s0 = np.array(cand['sleeves'].shape_keys.key_blocks[0].normals_vertex_get()).reshape(-1, 3)
        for name in sorder:
            sleeve_normals[name] = np.array(cand['sleeves'].shape_keys.key_blocks[name].normals_vertex_get()).reshape(-1, 3) - s0 + sleeve_n0
        gl = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
        def pack(dp, dn, extra):
            dp, dn = gl(dp), gl(dn)
            idx = np.where((np.abs(dp).max(1) > 1e-9) | (np.abs(dn).max(1) > 1e-7))[0]
            return {'count': int(len(idx)), 'maxDelta': round(float(np.linalg.norm(dp, axis=1).max()), 6), 'info': extra,
                    'indices': idx.tolist(), 'position': np.round(dp[idx], 7).ravel().tolist(), 'normal': np.round(dn[idx], 7).ravel().tolist()}
        hand_keys = {}
        for name in order:
            if name in normals:
                d_n = normals[name] - n_base
            elif name in additive_dn:
                d_n = additive_dn[name]
            else:
                d_n = np.array(keys.key_blocks[name].normals_vertex_get()).reshape(-1, 3) - n_after
            hand_keys[name] = pack(deltas[name], d_n, info[name])
        sleeve_keys = {name: pack(sleeve_deltas[name], sleeve_normals[name] - sleeve_n0, sleeve_info[name]) for name in sorder}
        # the new Hand base: positions (proportional arm warp + forearm volume + stub tuck) and Blender's own vertex normals, vs original GLB basis
        n0o = n0_orig / np.linalg.norm(n0_orig, axis=1, keepdims=True)
        hand_total_delta = co_hand_final - co0_orig
        changed = np.where((np.linalg.norm(hand_total_delta, axis=1) > 1e-9) | (np.linalg.norm(n_base - n0o, axis=1) > 1e-6))[0]
        data = {'version': 2, 'source': 'scripts/frog/mascot-rigged.blend', 'weights': 'arm-weights.json (wrist rule); arm-sleeve-weights.json (each sleeve on its UpperArm)',
                'referencePose': 'arm-shape-pose.json', 'referenceElbowBend': ref_bends, 'holdElbowBend': hold, 'keyBends': v1['KEY_BENDS'],
                'params': {'mush': v1['MUSH'], 'unbow': v1['UNBOW'], 'wrist': v1['WRIST_CORR'], 'hand': v1['HAND'], 'sleeve': SLEEVE, 'stub': STUB, 'volume': VOLUME, 'shoulder': sw['SHOULDER'], 'jacket': jt['TAILOR'], 'armProportions': ap['ARM_PROPORTIONS']},
                'skeletonPatch': skel_patch,
                'Hand': {'base': {'count': int(len(changed)), 'indices': changed.tolist(), 'position': np.round(gl(co_hand_final[changed]), 7).ravel().tolist(),
                                  'normal': np.round(gl(n_base[changed]), 7).ravel().tolist(), 'maxDelta': round(float(np.linalg.norm(hand_total_delta, axis=1).max()), 6)},
                         'order': order, 'keys': hand_keys},
                'Base': {'base': jt['pack'](b_changed, b_co1, b_n1, b_info)},
                'Sleeves': {'base': {'count': int(len(sl_changed)), 'indices': sl_changed.tolist(),
                                     'position': np.round(gl(sl_co1[sl_changed]), 7).ravel().tolist(),
                                     'normal': np.round(gl(sl_n1[sl_changed]), 7).ravel().tolist(),
                                     'maxDelta': sl_base_info['maxDelta'], 'info': sl_base_info},
                            'order': sorder, 'keys': sleeve_keys, 'info': {k: v for k, v in sleeve_info.items() if k in ('L', 'R')},
                            'shoulder': {'crown': cap_spec['crown'], 'dome': cap_spec['dome'], 'ramp': sw['SHOULDER']['ramp'], 'max': sw['SHOULDER']['max'],
                                         'poses': 'arm-shoulder-pose.json', 'generator': 'scripts/frog/arm-review/arm_shoulder_cap.py'}}}
        path = os.path.join(here, 'arm-sleeve-shapes.json')
        with open(path, 'w') as f:
            json.dump(data, f, separators=(',', ':'))
        out['shapes_json'] = path
        out['hand_keys'] = {k: {'count': v['count'], 'maxDelta': v['maxDelta']} for k, v in hand_keys.items()}
        out['sleeve_keys'] = {k: {'count': v['count'], 'maxDelta': v['maxDelta'], 'info': v['info']} for k, v in sleeve_keys.items()}
        out['base'] = {'count': data['Hand']['base']['count'], 'maxDelta': data['Hand']['base']['maxDelta']}
        out['shoulder'] = {'spec': cap_spec, 'info': cap_info}
        out['referenceElbowBend'] = ref_bends; out['holdElbowBend'] = hold
        if keys.animation_data:
            keys.animation_data.action = grip_ad
        if snapshot:
            # The candidate's own posed references for validate_frog_rig.py --poses: Blender's evaluated meshes of THIS
            # candidate (weights, forearm volume, keys at their default 0, Grip's authored action) at the rig builder's
            # snapshot frames, exactly as build_frog_rig.snapshot_poses() writes them for the rigged model.
            fr = {'__file__': os.path.join(repo, 'scripts', 'frog', 'build_frog_rig.py')}
            exec(open(fr['__file__']).read(), fr)
            sc = bpy.context.scene; frame0 = sc.frame_current
            # reset_rest_state() zeroes every shape-key value and resets the pose and HeadSquash/Visor: save and restore all of it
            saved_keys = {(o.name, kb.name): kb.value for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys for kb in o.data.shape_keys.key_blocks}
            saved_tf = {n: (bpy.data.objects[n].location.copy(), bpy.data.objects[n].rotation_euler.copy(), bpy.data.objects[n].scale.copy()) for n in ('HeadSquash', 'Visor') if n in bpy.data.objects}
            skel = bpy.data.objects['Skeleton']; saved_pose = {pb.name: pb.matrix_basis.copy() for pb in skel.pose.bones}
            fr['reset_rest_state']()
            meshes = [o for o in fr['tree'](fr['obj']('Mascot')) if o.type == 'MESH']
            posed = {'fps': np.array([fr['FPS']], float)}
            for o in meshes:
                posed['rest|' + o.name] = fr['mesh_world_verts'](o)
            for clip, i in fr['POSE_FRAMES']:
                sc.frame_set(fr['CLIP_START'][clip] + i)
                dg = bpy.context.evaluated_depsgraph_get()
                for o in meshes:
                    posed[f'{clip}|{i}|{o.name}'] = fr['evaluated_world_verts'](o, dg)
            fr['reset_rest_state'](); sc.frame_set(frame0)
            for (on, kn), v in saved_keys.items():
                o = bpy.data.objects.get(on)
                if o and o.data.shape_keys and kn in o.data.shape_keys.key_blocks:
                    o.data.shape_keys.key_blocks[kn].value = v
            for n, (l, r, sc_) in saved_tf.items():
                o = bpy.data.objects[n]; o.location, o.rotation_euler, o.scale = l, r, sc_
            for pb in skel.pose.bones:
                pb.matrix_basis = saved_pose[pb.name]
            bpy.context.view_layer.update()
            np.savez_compressed(snapshot, **posed)
            out['snapshot'] = {'path': snapshot, 'arrays': len(posed), 'meshes': [o.name for o in meshes]}
        for k, m in origs.items():
            m.name = names[k] + '_live'
        for k, m in cand.items():
            m.name = names[k]
        orig_skel_data.name = orig_skel_name + '_live'
        cand_skel_data.name = orig_skel_name
        blend = os.path.join(here, 'mascot-rigged-arm-review.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True, compress=False)
        out['blend_copy'] = blend
    finally:
        hand.data, shorts.data, sleeves.data, base_obj.data = origs['hand'], origs['shorts'], origs['sleeves'], origs['base']
        skel_obj.data = orig_skel_data
        for m in cand.values():
            if m.users == 0:
                bpy.data.meshes.remove(m)
        if cand_skel_data.users == 0:
            bpy.data.armatures.remove(cand_skel_data)
        for k, m in origs.items():
            m.name = names[k]
        orig_skel_data.name = orig_skel_name
        assert all(origs[k].name == names[k] for k in origs), {k: m.name for k, m in origs.items()}
        bpy.context.view_layer.update()
    after = snap()
    assert after == before, 'live Hand/Shorts/Sleeves/Base data changed'
    out.update({'open_file': bpy.data.filepath, 'dirty': bpy.data.is_dirty, 'objects': len(bpy.data.objects)})
    return out
