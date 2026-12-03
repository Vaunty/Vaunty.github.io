"""Compute additive HandPoint.R morph target (extended pointing index finger, curled middle/ring/thumb)
relative to HandRelax.R on scripts/frog/arm-review/mascot-rigged-arm-review.blend (never modifies the
protected scripts/frog/mascot-rigged.blend or saves over any .blend file).

Writes scripts/frog/arm-review/hand-point-shape.json for make-arm-review-glb.mjs to append to
assets/mascot-rigged-arm-review.glb, including the exact index fingertip position in Hand.R local glTF
coordinates so the live 3D mouse cursor pins its exact fingertip to (pointer.x, pointer.y).
"""
import json
import math
import os
import sys
import bpy
import numpy as np
from mathutils import Vector

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import arm_motion_shapes as ams  # noqa: E402

POINT_CFG = {
    # Finger 0 (index): bold, straight, unmistakably elongated cartoon pointer finger so it reads
    # crisply as a natural mouse cursor at floating scale (~130px).
    # Fingers 1 & 2 (middle, ring/pinky): tightly curled into the palm for clean silhouette separation.
    'angles': ((-3.0, -1.5, 0.0), (80.0, 92.0, 44.0), (84.0, 94.0, 46.0)),
    'splay': (10.0, -6.0, -12.0),
    'vis_scales': (2.05, 0.74, 0.72),
    'radii': ((0.0430, 0.0300), (0.0310, 0.0240), (0.0270, 0.0210)),
    'thumb_abduct': 20.0,
    'thumb_oppose': 58.0,
    'thumb_flex': (36.0, 44.0),
}


def build_point_shape():
    blend_path = os.path.join(HERE, 'mascot-rigged-arm-review.blend')
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    hand = bpy.data.objects['Hand']
    arm = bpy.data.objects['Skeleton']
    me = hand.data
    keys = me.shape_keys
    assert keys and 'HandRelax.R' in keys.key_blocks, 'mascot-rigged-arm-review.blend missing HandRelax.R'
    for kb in keys.key_blocks[1:]:
        kb.value = 0.0
    me.update()

    isl = ams.islands(me)
    W = ams.deform_weights(hand)
    rigid_r = W[:, ams.HAND_GROUPS.index('Hand.R')] > 0.98
    shared_n = ams.mirrored_palm_normals(hand, isl, W)['R']

    co, palm, frames, thumb, fk, stack, raw_palm_n = ams._raw_palm_frame(hand, 'R', isl, W)
    palm_n = shared_n if shared_n is not None else raw_palm_n
    th_fr = frames[thumb]
    order = sorted(fk, key=lambda k: float(np.linalg.norm(frames[k]['c'] - th_fr['c'])))
    Wr, a, n, w = ams._hand_axes(hand, 'R', palm_n, th_fr['c'], frames[order[1]]['c'])

    palm_c = co[palm].mean(0)
    caps = {k: ams._capsule_rings(me, frames[k]['idx'], palm_c, n) for k in range(4)}

    q0 = co[palm] - Wr
    pa0 = q0 @ a
    pw0 = q0 @ w
    a0, a1 = float(np.percentile(pa0, 2)), float(np.percentile(pa0, 98))
    w_center = float(np.median(pw0))
    P_palm_pre, _, _, _ = ams._slim_palm(
        me, palm, co[palm], Wr, a, n, w,
        Wr + (a0 + ams.HAND['thumb_u'] * (a1 - a0)) * a + ams.HAND['thumb_w'] * w, []
    )
    qp = P_palm_pre - Wr
    pap = qp @ a
    pnp = qp @ n
    u_p = (pap - a0) / max(a1 - a0, 1e-5)
    kn_mask = u_p >= 0.84
    n_mid_kn = 0.5 * (float(np.percentile(pnp[kn_mask], 5)) + float(np.percentile(pnp[kn_mask], 95)))
    a_knuckle = float(np.percentile(pap[kn_mask], 22))
    th_mask = np.abs(u_p - ams.HAND['thumb_u']) <= 0.12
    n_mid_th = 0.5 * (float(np.percentile(pnp[th_mask], 5)) + float(np.percentile(pnp[th_mask], 95)))

    w_offs = (ams.HAND['spacing'][0], 0.0, -ams.HAND['spacing'][1])
    finger_exits = [
        Wr + (a_knuckle + ams.HAND['stagger'][j]) * a + (w_center + w_offs[j]) * w + n_mid_kn * n
        for j in range(3)
    ]
    thumb_exit = (
        Wr + (a0 + ams.HAND['thumb_u'] * (a1 - a0)) * a
        + (w_center + ams.HAND['thumb_w']) * w + (n_mid_th + ams.HAND['thumb_n']) * n
    )
    P_palm_slim, _, _, _ = ams._slim_palm(me, palm, co[palm], Wr, a, n, w, thumb_exit, finger_exits)

    # Exact HandRelax.R coordinates stored in the blend (so HandRelax.R + HandPoint.R lands exactly on P_point!)
    P_relax = np.array([p.co[:] for p in keys.key_blocks['HandRelax.R'].data])

    # Build P_point with the exact slimmed palm + pointing digits
    P_point = P_relax.copy()
    P_point[palm] = P_relax[palm]  # exact zero palm delta!
    sp_ax = np.cross(a, w)
    sp_ax /= np.linalg.norm(sp_ax)
    index_tip_hand = None
    index_dir_hand = None
    for j, k in enumerate(order):
        cap = caps[k]
        s_exit = 0.058
        r_ex, r_tip = POINT_CFG['radii'][j]
        P_f, C_f, _ = ams._reskin_digit(
            cap, finger_exits[j], s_exit, a, n, sp_ax,
            POINT_CFG['angles'][j], POINT_CFG['splay'][j],
            r_ex, r_tip, ams.HAND['recess_scale'], ams.HAND['flare'],
            vis_scale=POINT_CFG['vis_scales'][j], is_thumb=False, ref_n=n,
        )
        P_point[cap['idx']] = P_f
        if j == 0:
            # Distal tip vertex (pole at the very end of the extended index finger!)
            tip_dir = C_f[-1] - C_f[-2]
            tip_dir /= max(np.linalg.norm(tip_dir), 1e-12)
            # Actual outermost surface point along tip_dir
            proj = (P_f - C_f[-1]) @ tip_dir
            index_tip_hand = C_f[-1] + tip_dir * float(proj.max())
            index_dir_hand = tip_dir

    # Thumb tucked neatly over/beside curled middle finger
    cap_th = caps[thumb]
    s_exit_th = 0.052
    th_vis_orig = max(cap_th['L'] - s_exit_th, 0.04)
    vis_scale_th = ams.HAND['thumb_vis_len'] / th_vis_orig
    ab_ax = np.cross(a, w)
    ab_ax /= np.linalg.norm(ab_ax)
    d_th = ams._rot(ab_ax, math.radians(POINT_CFG['thumb_abduct'])) @ a
    op_ax = np.cross(d_th, n)
    op_ax /= np.linalg.norm(op_ax)
    d_th = ams._rot(op_ax, math.radians(POINT_CFG['thumb_oppose'])) @ d_th
    th_curl_dir = 0.70 * n - 0.70 * w
    th_curl_dir /= np.linalg.norm(th_curl_dir)
    P_th, _, _ = ams._reskin_digit(
        cap_th, thumb_exit, s_exit_th, d_th, th_curl_dir, n,
        POINT_CFG['thumb_flex'], 0.0,
        ams.HAND['thumb_radii'][0], ams.HAND['thumb_radii'][1], ams.HAND['recess_scale'], 0.0,
        vis_scale=vis_scale_th, is_thumb=True, ref_n=n,
    )
    P_point[cap_th['idx']] = P_th

    d_point = P_point - P_relax
    moved = np.linalg.norm(d_point, axis=1) > 1e-9
    assert not np.any(moved & ~rigid_r), 'HandPoint.R moved non-rigid vertices'
    assert float(np.abs(d_point[palm]).max()) < 1e-12, 'HandPoint.R moved palm vertices'

    # Compute exact normal delta relative to HandRelax.R (additive morph!)
    n_relax = np.array(keys.key_blocks['HandRelax.R'].normals_vertex_get()).reshape(-1, 3)
    kb = hand.shape_key_add(name='_HandPoint_tmp', from_mix=False)
    kb.data.foreach_set('co', P_point.ravel())
    me.update()
    n_point = np.array(kb.normals_vertex_get()).reshape(-1, 3)
    hand.shape_key_remove(kb)
    me.update()
    d_n = n_point - n_relax

    # Convert index_tip_hand & index_dir_hand from Hand mesh space -> Hand.R bone-local glTF space
    bone_r = arm.data.bones['Hand.R']
    # Blender bone matrix_local maps bone-local (+Y along bone) -> armature space
    to_bone = (arm.matrix_world @ bone_r.matrix_local).inverted() @ hand.matrix_world
    tip_bone_bl = to_bone @ Vector(index_tip_hand.tolist())
    dir_bone_bl = (to_bone.to_3x3() @ Vector(index_dir_hand.tolist())).normalized()
    # Note: in glTF, bone local coordinates match Blender bone local coordinates directly (Y along bone, X right, Z forward)!
    # Let's double-check against PressContact's stored glTF local translation (~[0.0006, 0.3047, -0.0007]):
    # In Blender, PressContact is parented to Hand.R, so its location relative to Hand.R head is in bone-local coords!
    point_tip_local = [round(float(c), 6) for c in (tip_bone_bl.x, tip_bone_bl.y, tip_bone_bl.z)]
    point_dir_local = [round(float(c), 6) for c in (dir_bone_bl.x, dir_bone_bl.y, dir_bone_bl.z)]

    gl = lambda arr: np.stack([arr[:, 0], arr[:, 2], -arr[:, 1]], 1)
    dp, dn = gl(d_point), gl(d_n)
    idx = np.where((np.abs(dp).max(1) > 1e-9) | (np.abs(dn).max(1) > 1e-7))[0]
    out = {
        'version': 1,
        'mesh': 'Hand',
        'order': ['HandPoint.R'],
        'pointTip': point_tip_local,
        'pointDir': point_dir_local,
        'keys': {
            'HandPoint.R': {
                'count': int(len(idx)),
                'maxDelta': round(float(np.linalg.norm(dp, axis=1).max()), 6),
                'indices': idx.tolist(),
                'position': np.round(dp[idx], 7).ravel().tolist(),
                'normal': np.round(dn[idx], 7).ravel().tolist(),
            },
        },
    }
    out_path = os.path.join(HERE, 'hand-point-shape.json')
    with open(out_path, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print(json.dumps({
        'written': out_path,
        'count': int(len(idx)),
        'maxDelta': out['keys']['HandPoint.R']['maxDelta'],
        'pointTip': point_tip_local,
        'pointDir': point_dir_local,
    }, indent=2))


if __name__ == '__main__':
    build_point_shape()
