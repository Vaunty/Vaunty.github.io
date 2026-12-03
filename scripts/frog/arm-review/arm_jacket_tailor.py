"""Arm-review derivative, step 3e (Blender): sculpted rounded-shoulder streetwear crewneck torso for Base (2026-11-30).

Run inside Blender on scripts/frog/mascot-rigged.blend (read-only), called by
arm_sleeve_shapes.build() on that step's candidate Base COPY; the open file's own data is only read.

Sculpts Base in place (preserving exact topology, vertex count, and Pelvis/Spine/Chest weights):
  1. Broad, soft rounded shoulders (0.935 chest/shoulder breadth) flowing smoothly into the lowered,
     tucked sleeve caps (+/-0.72, -0.10, -0.11) — killing both the narrow boxy black-pill silhouette
     AND the sharp flat-top 90-degree shoulder shelf!
  2. Clean athletic taper through mid-torso (0.842 waist) to a snug ribbed hem cuff (0.840) —
     giving natural cozy cartoon frog proportions while keeping generous swinging-arm clearance (0 inside).
  3. Subtle sculpted crewneck collar band + lower ribbed hem cuff + generous -0.082 rear/front hem drape
     that overlaps the raised Shorts waistband cleanly from every angle (0 green hip/butt gap).
"""
import bpy
import numpy as np

TAILOR = {
    'origShoulderX': 0.90,
    'origHemX': 1.169,
    'origHemZ': -1.05,
    'origTopY': 0.725,
    'origHemY': 0.971,
    'centerY': 0.02,
    # Smooth continuous raglan/crewneck shoulder dome -> broad cozy chest -> trim athletic waist & ribbed hem
    'topX': 0.840,
    'chestX': 0.922,
    'waistX': 0.842,
    'hemX': 0.844,
    # Cozy natural cartoon frog chest/tummy curve, rounded smoothly at upper back/chest (kills flat cylinder lid!)
    'topYFront': 0.655,
    'topYBack': 0.640,
    'chestYFront': 0.768,
    'chestYBack': 0.728,
    'hemYFront': 0.678,
    'hemYBack': 0.668,
    # Continuous dome over the shoulder joint (matches lowered sleeve cap cleanly -> ZERO V-notch or boxy shelf!)
    'shoulderDropZ': 0.088,
    'backNeckDropZ': 0.072,
    'frontNeckDropZ': 0.042,
    'collarLiftZ': 0.015,
    # Generous downward hem drape + crisp sculpted ribbed hem band
    'hemStartZ': -0.86,
    'hemEndZ': -1.15,
    'hemDrop': 0.084,
    'hemRibOut': 0.012,
    'hemTuck': 0.020,
}


def _ss(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def tailor_coords(co):
    """Return sculpted Blender-space coordinates (x=left, y=-forward, z=up) for Base vertices."""
    out = co.copy()
    x = co[:, 0]
    y = co[:, 1]
    z = co[:, 2]

    # Normalized height fraction u: 0 at top (+0.04) -> 1 at lower hem (-1.05)
    u = np.clip((0.04 - z) / (0.04 - TAILOR['origHemZ']), 0.0, 1.0)

    # 1. Lateral X profile: smooth curved top-to-shoulder oval dome -> full chest -> smooth taper to waist/hem
    orig_max_x = TAILOR['origShoulderX'] + (TAILOR['origHemX'] - TAILOR['origShoulderX']) * u
    # Upper shoulder dome blooms smoothly from rounded neck-yoke (topX) to broad soft chest (chestX) by u=0.30
    t_sh = _ss(u / 0.30)
    t_waist = _ss((u - 0.30) / 0.44)
    t_hem = _ss((u - 0.72) / 0.28)
    desired_x = (
        TAILOR['topX']
        + (TAILOR['chestX'] - TAILOR['topX']) * t_sh
        + (TAILOR['waistX'] - TAILOR['chestX']) * t_waist
        + (TAILOR['hemX'] - TAILOR['waistX']) * t_hem
    )
    # Subtle ribbed sweatshirt hem cuff: tiny outward rib lip at z ~ -1.03, then clean inward tuck at bottom edge
    rib_band = np.exp(-0.5 * ((z - (-1.035)) / 0.045) ** 2)
    cuff_tuck = _ss((-1.05 - z) / 0.10)
    desired_x = desired_x + TAILOR['hemRibOut'] * rib_band - TAILOR['hemTuck'] * cuff_tuck
    sx = np.minimum(1.03, desired_x / np.maximum(orig_max_x, 1e-6))
    out[:, 0] = x * sx

    # 2. Front/Back Y profile: rounded upper chest/shoulder-blade yoke (kills flat horizontal top ridge!) -> soft chest -> clean hem
    y_rel = y - TAILOR['centerY']
    orig_max_y = TAILOR['origTopY'] + (TAILOR['origHemY'] - TAILOR['origTopY']) * u
    is_front = y_rel < 0.0
    top_y = np.where(is_front, TAILOR['topYFront'], TAILOR['topYBack'])
    chest_y = np.where(is_front, TAILOR['chestYFront'], TAILOR['chestYBack'])
    hem_y = np.where(is_front, TAILOR['hemYFront'], TAILOR['hemYBack'])
    chest_curve = np.where(is_front, 0.022 * np.sin(np.pi * np.clip((u - 0.10) / 0.78, 0.0, 1.0)), 0.0)
    t_taper = _ss((u - 0.30) / 0.68)
    desired_y = top_y + (chest_y - top_y) * t_sh + (hem_y - chest_y) * t_taper + chest_curve
    desired_y = desired_y + TAILOR['hemRibOut'] * 0.85 * rib_band - TAILOR['hemTuck'] * 0.85 * cuff_tuck
    sy = np.minimum(1.04, desired_y / np.maximum(orig_max_y, 1e-6))
    out[:, 1] = TAILOR['centerY'] + y_rel * sy

    # 3. Continuous rounded shoulder dome + soft upper-back + subtle sculpted crewneck collar ring
    top_band = _ss((z - (-0.42)) / 0.46)
    sh_lat = _ss((np.abs(out[:, 0]) - 0.24) / 0.68)
    drop_sh = TAILOR['shoulderDropZ'] * (sh_lat ** 1.25) * top_band
    back_rad = _ss((out[:, 1] - 0.18) / 0.54)
    drop_back = TAILOR['backNeckDropZ'] * back_rad * top_band
    front_rad = _ss((-out[:, 1] - 0.28) / 0.46)
    drop_front = TAILOR['frontNeckDropZ'] * front_rad * top_band
    r_neck = np.hypot(out[:, 0] / 0.80, (out[:, 1] + 0.02) / 0.66)
    collar_ring = np.exp(-0.5 * ((r_neck - 0.62) / 0.095) ** 2) * _ss((z - (-0.06)) / 0.10)
    lift_collar = TAILOR['collarLiftZ'] * collar_ring

    # 4. Generous downward hem drape so the crewneck cleanly overlaps the raised Shorts waistband
    hem_t = _ss((TAILOR['hemStartZ'] - z) / (TAILOR['hemStartZ'] - TAILOR['hemEndZ']))
    out[:, 2] = z - drop_sh - drop_back - drop_front + lift_collar - TAILOR['hemDrop'] * hem_t
    return out


def mesh_normals(obj):
    me = obj.data
    n = np.array([x for v in me.vertices for x in v.normal]).reshape(-1, 3)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def apply(obj):
    """Apply sculpted rounded-shoulder crewneck contour onto obj (candidate COPY of Base).
    Returns (changed_indices, new_co_bl, new_normals_bl, info)."""
    me = obj.data
    co0 = np.array([v.co[:] for v in me.vertices])
    n0 = mesh_normals(obj)
    co1 = tailor_coords(co0)
    delta = co1 - co0
    me.vertices.foreach_set('co', co1.ravel())
    me.update()
    bpy.context.view_layer.update()
    n1 = mesh_normals(obj)
    moved = np.linalg.norm(delta, axis=1)
    n_diff = np.linalg.norm(n1 - n0, axis=1)
    changed = np.where((moved > 1e-9) | (n_diff > 1e-6))[0]
    info = {
        'params': TAILOR,
        'vertices': int(len(changed)),
        'maxDelta': round(float(moved.max()), 6),
        'maxNormalDiff': round(float(n_diff.max()), 6),
        'oldBounds': {'min': np.round(co0.min(0), 5).tolist(), 'max': np.round(co0.max(0), 5).tolist()},
        'newBounds': {'min': np.round(co1.min(0), 5).tolist(), 'max': np.round(co1.max(0), 5).tolist()},
    }
    return changed, co1, n1, info


def gl(a):
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], axis=1)


def pack(changed, co1, n1, info):
    return {
        'count': int(len(changed)),
        'indices': changed.tolist(),
        'position': np.round(gl(co1[changed]), 7).ravel().tolist(),
        'normal': np.round(gl(n1[changed]), 7).ravel().tolist(),
        'maxDelta': info['maxDelta'],
        'info': info,
    }
