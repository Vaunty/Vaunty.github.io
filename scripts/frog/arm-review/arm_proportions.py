"""Arm-review derivative, step 3f-arms (Blender): proportional arm shortening & chest/shoulder/sleeve integration.

Operates strictly on candidate COPIES of Skeleton, Hand, and Sleeves (scripts/frog/mascot-rigged.blend is
strictly read-only).

Why (Matthew's 2026-11-30 live demo feedback):
  1. Original UpperArm (0.783) + Forearm (0.639-0.721) + Hand (0.277) = 1.78 units (~150% of torso height),
     causing elbows to jut out to +/-1.26 (wider than the head!) with big hollow armpit triangles in front view
     and hands dangling past the shorts hem when empty.
  2. Moving ONLY the shoulder (UpperArm head) slightly down-inward into Base's rounded shoulder dome
     (+/-0.74, -0.08, -0.05 -> +/-0.72, -0.10, -0.11) and pulling the elbow (Forearm head) cleanly inward
     (+/-1.03, -0.70, -0.43 -> +/-0.86, -0.58, -0.44) shortens UpperArm by -23.5% (0.783 -> 0.599) and
     Forearm by -11..-14% (0.639/0.721 -> 0.547/0.642) while keeping Hand.L/R world head, tail, roll,
     and all rigid palm/finger vertices 100.000% UNCHANGED (zero carton/drink/sip/palmHull drift!).
  3. Simultaneously tames the carton-hold outer sleeve bow (~50% straighter at rest) and seats the sleeve
     shoulder cap smoothly into Base's rounded shoulder dome, eliminating the rear mug-handle loop and
     front armpit triangles while keeping the upper head-facing crest clear of Head.
"""
import bpy
import numpy as np
from mathutils import Matrix, Vector

ARM_PROPORTIONS = {
    'shoulder': {'L': (0.72, -0.10, -0.11), 'R': (-0.72, -0.10, -0.11)},
    'elbow': {'L': (0.88, -0.58, -0.44), 'R': (-0.88, -0.58, -0.44)},
    'holdUnbend': 0.52,
    'shoulderSeatInX': 0.048,
    'shoulderSeatDropZ': 0.046,
    'shoulderCapSoftIn': 0.045,
    'shoulderCrownDropZ': 0.088,
    'elbowCuffScale': 1.04,
}

C4 = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
ARM_BONES = ('Clavicle.L', 'UpperArm.L', 'Forearm.L', 'Hand.L',
             'Clavicle.R', 'UpperArm.R', 'Forearm.R', 'Hand.R')


def _ss(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def _gl_pt(v):
    return [round(float(v[0]), 6), round(float(v[2]), 6), round(float(-v[1]), 6)]


def _bone_frame(bone):
    """Return (origin, R_3x3, length) in armature space where column 1 (+Y) is bone axis."""
    M = np.array(bone.matrix_local, dtype=np.float64)
    origin = M[:3, 3].copy()
    R = M[:3, :3].copy()
    # Orthonormalize just in case
    for c in range(3):
        R[:, c] /= max(np.linalg.norm(R[:, c]), 1e-12)
    length = float((bone.tail_local - bone.head_local).length)
    return origin, R, length


def snapshot_arm_bones(skel_obj):
    out = {}
    for name in ARM_BONES:
        b = skel_obj.data.bones[name]
        o, R, L = _bone_frame(b)
        out[name] = {
            'head': np.array(b.head_local[:], dtype=np.float64),
            'tail': np.array(b.tail_local[:], dtype=np.float64),
            'z_axis': Vector((b.matrix_local[0][2], b.matrix_local[1][2], b.matrix_local[2][2])).normalized(),
            'matrix_local': np.array(b.matrix_local, dtype=np.float64),
            'origin': o, 'R': R, 'length': L,
        }
    return out


def retarget_skeleton_copy(skel_obj):
    """Edit skel_obj.data (MUST already be a candidate copy!) in place to apply ARM_PROPORTIONS.
    Preserves Hand.L/R world matrix_local identically (< 1e-6) and returns (old_snap, new_snap, gltf_patch)."""
    old_snap = snapshot_arm_bones(skel_obj)
    prev_active = bpy.context.view_layer.objects.active
    prev_mode = prev_active.mode if prev_active else 'OBJECT'
    if prev_active and prev_mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.objects.active = skel_obj
    skel_obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    try:
        eb = skel_obj.data.edit_bones
        for s in 'LR':
            sh = Vector(ARM_PROPORTIONS['shoulder'][s])
            el = Vector(ARM_PROPORTIONS['elbow'][s])
            h_head = Vector(old_snap[f'Hand.{s}']['head'])
            h_tail = Vector(old_snap[f'Hand.{s}']['tail'])
            cl, ua, fa, ha = eb[f'Clavicle.{s}'], eb[f'UpperArm.{s}'], eb[f'Forearm.{s}'], eb[f'Hand.{s}']
            # Disconnect during moves so Blender never auto-drags Hand.head/tail
            ua_conn, fa_conn, ha_conn = ua.use_connect, fa.use_connect, ha.use_connect
            hand_roll = ha.roll
            ua.use_connect = fa.use_connect = ha.use_connect = False

            cl.tail = sh
            cl.align_roll(old_snap[f'Clavicle.{s}']['z_axis'])

            ua.head = sh
            ua.tail = el
            ua.align_roll(old_snap[f'UpperArm.{s}']['z_axis'])

            fa.head = el
            fa.tail = h_head
            fa.align_roll(old_snap[f'Forearm.{s}']['z_axis'])

            # Exact Hand preservation!
            ha.head = h_head
            ha.tail = h_tail
            ha.roll = hand_roll

            ua.use_connect, fa.use_connect, ha.use_connect = ua_conn, fa_conn, ha_conn

            # Pull IK pole helper proportionally inward (neatness in .blend copy)
            pole = eb.get(f'IK_Elbow.{s}')
            if pole:
                dx = -0.25 if s == 'L' else 0.25
                pole.head.x += dx
                pole.tail.x += dx
    finally:
        bpy.ops.object.mode_set(mode='OBJECT')
        if prev_active:
            bpy.context.view_layer.objects.active = prev_active
        bpy.context.view_layer.update()

    new_snap = snapshot_arm_bones(skel_obj)
    for s in 'LR':
        err = float(np.abs(new_snap[f'Hand.{s}']['matrix_local'] - old_snap[f'Hand.{s}']['matrix_local']).max())
        assert err < 1e-5, f'Hand.{s} world bind matrix drifted by {err}'

    # Build exact glTF patch for the 8 arm joints (verified: M_gl = C4 @ b.matrix_local)
    joints_patch = {}
    rig_joints = {}
    for name in ARM_BONES:
        b = skel_obj.data.bones[name]
        M_gl = C4 @ b.matrix_local
        P_gl = C4 @ b.parent.matrix_local
        L_gl = P_gl.inverted() @ M_gl
        t, q, _ = L_gl.decompose()
        ibm = M_gl.inverted()
        # Column-major 16-float IBM (glTF spec)
        ibm_col = [round(float(ibm[r][c]), 7) for c in range(4) for r in range(4)]

        M_old = C4 @ Matrix(old_snap[name]['matrix_local'].tolist())
        P_old = C4 @ (Matrix(old_snap[b.parent.name]['matrix_local'].tolist()) if b.parent.name in old_snap else b.parent.matrix_local)
        _, q_old, _ = (P_old.inverted() @ M_old).decompose()

        joints_patch[name] = {
            'translation': [round(float(t.x), 7), round(float(t.y), 7), round(float(t.z), 7)],
            'rotation': [round(float(q.x), 7), round(float(q.y), 7), round(float(q.z), 7), round(float(q.w), 7)],
            'oldRotation': [round(float(q_old.x), 7), round(float(q_old.y), 7), round(float(q_old.z), 7), round(float(q_old.w), 7)],
            'ibm': ibm_col,
        }
        rig_joints[name] = {
            'head': _gl_pt(b.head_local),
            'tail': _gl_pt(b.tail_local),
            'length': round(float((b.tail_local - b.head_local).length), 6),
        }

    gltf_patch = {
        'params': ARM_PROPORTIONS,
        'bones': list(ARM_BONES),
        'joints': joints_patch,
        'rigJoints': rig_joints,
        'lengthsBefore': {n: round(old_snap[n]['length'], 5) for n in ARM_BONES},
        'lengthsAfter': {n: round(new_snap[n]['length'], 5) for n in ARM_BONES},
    }
    return old_snap, new_snap, gltf_patch


def _map_bone_points(pts, b_old, b_new, scale_radial=1.0):
    """Map points expressed in b_old bone frame into b_new bone frame, scaling along-bone +Y by L1/L0."""
    o0, R0, L0 = b_old['origin'], b_old['R'], b_old['length']
    o1, R1, L1 = b_new['origin'], b_new['R'], b_new['length']
    loc = (pts - o0[None, :]) @ R0  # (N, 3): x, y_along, z
    loc_new = np.empty_like(loc)
    loc_new[:, 0] = loc[:, 0] * scale_radial
    loc_new[:, 1] = loc[:, 1] * (L1 / max(L0, 1e-9))
    loc_new[:, 2] = loc[:, 2] * scale_radial
    return o1[None, :] + loc_new @ R1.T


def warp_hand_to_arms(hand_obj, W, groups, old_snap, new_snap):
    """Warp candidate Hand (Basis + Grip) cleanly from old arm bones to new arm bones.
    Rigid Hand.L/R vertices (w_Hand >= 0.98) move by EXACTLY 0.00000."""
    me = hand_obj.data
    kb0 = me.shape_keys.key_blocks[0]
    co0 = np.array([p.co[:] for p in kb0.data], dtype=np.float64)
    co1 = co0.copy()

    for s in 'LR':
        iu = groups.index(f'UpperArm.{s}')
        if_ = groups.index(f'Forearm.{s}')
        ih = groups.index(f'Hand.{s}')
        wu, wf, wh = W[:, iu], W[:, if_], W[:, ih]
        side_m = (wu + wf + wh) > 1e-6
        rigid_m = wh >= 0.98
        move_m = side_m & (~rigid_m)
        if not move_m.any():
            continue
        idx = np.where(move_m)[0]
        pts = co0[idx]
        p_u = _map_bone_points(pts, old_snap[f'UpperArm.{s}'], new_snap[f'UpperArm.{s}'], scale_radial=1.0)
        p_f = _map_bone_points(pts, old_snap[f'Forearm.{s}'], new_snap[f'Forearm.{s}'], scale_radial=1.0)
        wsum = np.maximum(wu[idx] + wf[idx] + wh[idx], 1e-9)
        p_blend = (wu[idx, None] * p_u + wf[idx, None] * p_f + wh[idx, None] * pts) / wsum[:, None]
        # Smoothly zero out near rigid Hand transition (wh in [0.92, 0.98]) so palm boundary stays crisp
        fade = 1.0 - _ss((wh[idx] - 0.92) / 0.06)
        co1[idx] = pts + (p_blend - pts) * fade[:, None]

    delta = co1 - co0
    for s in 'LR':
        rigid_m = W[:, groups.index(f'Hand.{s}')] > 0.98
        assert float(np.abs(delta[rigid_m]).max()) < 1e-12, f'warp_hand_to_arms moved rigid Hand.{s} vertices'

    for kb in me.shape_keys.key_blocks:
        c = np.array([p.co[:] for p in kb.data], dtype=np.float64)
        kb.data.foreach_set('co', (c + delta).ravel())
    me.vertices.foreach_set('co', co1.ravel())
    me.update()
    bpy.context.view_layer.update()
    return delta


def warp_sleeves_to_arms(sleeves_obj, old_snap, new_snap, unbend_map_fn, rings_fn, centreline_fn, smooth_k=2.0):
    """Warp candidate Sleeves Basis cleanly to new shorter UpperArm bones, tame the hold-pose outer bow
    so sleeves hug the torso cleanly (killing front armpit triangles & rear mug-handle loops), and
    blend the shoulder cap smoothly into Base's rounded shoulder dome while keeping Head clearance."""
    me = sleeves_obj.data
    kb0 = me.shape_keys.key_blocks[0]
    co0 = np.array([p.co[:] for p in kb0.data], dtype=np.float64)
    co1 = co0.copy()

    for s in 'LR':
        sign = 1.0 if s == 'L' else -1.0
        I, rings = rings_fn(sleeves_obj, s, co0)
        P, _ = centreline_fn(co0, rings, smooth_k)
        # 1. Tame 52% of the carton-hold outer bow BEFORE mapping into the new shorter bone frame!
        # Start unbend gently from s0=0.04..s1=0.28 so the proximal shoulder cap stays smooth and round.
        X_unbent, inf = unbend_map_fn(P, co0[I], ARM_PROPORTIONS['holdUnbend'], 0.04, 0.28)

        # 2. Map cleanly from old UpperArm0 frame -> new shorter UpperArm1 frame
        # Keep slight radial fullness (1.03x mid/cuff) so the shorter sleeve feels cozy and covers the fuller arm
        b0, b1 = old_snap[f'UpperArm.{s}'], new_snap[f'UpperArm.{s}']
        o0, R0, L0 = b0['origin'], b0['R'], b0['length']
        o1, R1, L1 = b1['origin'], b1['R'], b1['length']
        loc = (X_unbent - o0[None, :]) @ R0
        u_along = np.clip(loc[:, 1] / max(L0, 1e-9), -0.3, 1.3)
        # Subtle cozy cuff fullness toward elbow (1.00 at shoulder -> 1.05 at cuff)
        r_scale = 1.0 + (ARM_PROPORTIONS['elbowCuffScale'] - 1.0) * _ss((u_along - 0.35) / 0.55)
        loc_new = np.empty_like(loc)
        loc_new[:, 0] = loc[:, 0] * r_scale
        loc_new[:, 1] = loc[:, 1] * (L1 / max(L0, 1e-9))
        loc_new[:, 2] = loc[:, 2] * r_scale
        X_mapped = o1[None, :] + loc_new @ R1.T
        co1[I] = X_mapped

        # 3. Seamless shoulder-to-torso integration on proximal rings (0..18):
        #    - Gently tuck inner-shoulder cap & armpit underside inward into Base's rounded shoulder dome
        #    - Smoothly lower the upper proximal shoulder crown (rings 0..14) so it sits flush INSIDE Base's
        #      rounded shoulder slope (eliminates sticking-up shoulder nubs on empty hang AND head collisions on press/sip!)
        for rk, r_idx in enumerate(rings):
            if rk > 18:
                continue
            pts = co1[r_idx]
            c = pts.mean(0)
            off = pts - c
            r_norm = np.maximum(np.linalg.norm(off, axis=1), 1e-6)
            # Armpit gusset wedge (rings 5..18, underside + torso-facing side)
            gus_ring = float(_ss((rk - 4.5) / 3.0) * (1.0 - _ss((rk - 12.0) / 6.0)))
            down_w = _ss((-off[:, 2] / r_norm - 0.02) / 0.72)
            in_w = _ss((-sign * off[:, 0] / r_norm + 0.35) / 1.05)
            w_pit = down_w * (0.45 + 0.55 * in_w) * gus_ring
            # Soft inward shoulder-cap seat on rings 0..12
            cap_ring = float(1.0 - _ss((rk - 3.0) / 9.0))
            out_cap = _ss((sign * off[:, 0] / r_norm + 0.10) / 0.85) * (1.0 - _ss((off[:, 2] / r_norm - 0.55) / 0.40))
            # Lower upper crown smoothly on rings 0..14 (kills sticking-up shoulder bumps + top-row head contact!)
            crown_ring = float(1.0 - _ss((rk - 2.0) / 12.0))
            up_w = _ss((off[:, 2] / r_norm + 0.15) / 0.85)
            d_pt = np.zeros_like(pts)
            d_pt[:, 2] = -ARM_PROPORTIONS['shoulderSeatDropZ'] * w_pit - ARM_PROPORTIONS['shoulderCrownDropZ'] * crown_ring * up_w
            d_pt[:, 0] = -sign * (ARM_PROPORTIONS['shoulderSeatInX'] * w_pit * (0.45 + 0.55 * in_w)
                                  + ARM_PROPORTIONS['shoulderCapSoftIn'] * (cap_ring * out_cap + 0.55 * crown_ring * up_w))
            co1[r_idx] = pts + d_pt

        # Keep ring 0 (the single shoulder-end pole vertex, hidden inside Base) cleanly behind ring 1 along -UpperArm1
        # so BFS ring topology from the shoulder-end pole always recovers all 47 exact 48-vertex sections!
        if len(rings[0]) == 1 and len(rings) > 1:
            p_pole = rings[0][0]
            d1 = (b1['tail'] - b1['origin']) / max(b1['length'], 1e-9)
            r1_min = float(((co1[rings[1]] - b1['origin'][None, :]) @ d1).min())
            cur_proj = float((co1[p_pole] - b1['origin']) @ d1)
            if cur_proj > r1_min - 0.012:
                co1[p_pole] -= d1 * (cur_proj - (r1_min - 0.014))

    kb0.data.foreach_set('co', co1.ravel())
    me.vertices.foreach_set('co', co1.ravel())
    me.update()
    bpy.context.view_layer.update()
    moved = np.linalg.norm(co1 - co0, axis=1)
    return co1, {
        'params': ARM_PROPORTIONS,
        'maxDelta': round(float(moved.max()), 6),
        'newBounds': {'min': np.round(co1.min(0), 4).tolist(), 'max': np.round(co1.max(0), 4).tolist()},
    }
