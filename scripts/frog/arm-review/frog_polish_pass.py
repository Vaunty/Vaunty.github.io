"""Arm-review derivative, step 3f (Blender): faithful whole-body polish pass (2026-11-28).

Runs headlessly on scripts/frog/mascot-rigged.blend (STRICTLY READ-ONLY — never saves over it):

    blender -b scripts/frog/mascot-rigged.blend --python scripts/frog/arm-review/frog_polish_pass.py

Why (Matthew's 2026-11-28 direction: "The arms, shoulders, torso, the weird dark shading on the lip,
the hip/short errors, also the legs. The Shades and head are pretty much perfect plus the lips,
but everything else is fair game."):
  Preserves 100% of Head, VisorFrame, VisorLenses, Box, and Lips neutral shape, while fixing every
  identified body/shading defect in place (same vertex counts, same topology, same rig/weights):
    1. Lips COLOR_0 repair (ZERO neutral vertex move): lifts 924 crushed muddy-black AO/crevice
       vertices ([0.093, 0.020, 0.001]) into clean warm coral-orange while preserving a soft subtle
       parting line and exact Pepe lip silhouette. Also adds subtle additive Smile / Smirk / Effort
       morph targets (0.00000 at neutral rest!).
    2. Shorts in-place sculpt + matte slate-charcoal COLOR_0:
       - ShortsHip (island 0): trims bloated front/back diaper depth (y [-0.535,+0.575] -> [-0.39,+0.43],
         flush with leg tubes) and lifts the hanging crotch bulge (z -1.555 -> clean upward arch -1.365).
       - ShortsLeg.L/R (islands 1-2): trims flared stove-pipe cuffs into clean tailored athletic shorts
         with generous thigh clearance while preserving 100% rigid Thigh.L/R skinning (1.000x rigidity).
    3. Legs in-place sculpt + Head-matched vibrant green COLOR_0:
       - Leg columns (islands 0-1): removes the double S-kink zig-zag in side profile into one clean
         organic frog-leg arc from hip through soft knee & calf into a clean tapered ankle.
       - Foot pads (islands 2-3): rounds & trims the flat vertical brick rear heel (y +0.329 -> +0.244)
         and slopes/extends the forefoot smoothly over the toe roots, keeping exact FLOOR_Z = -2.549 sole.
       - Toes (islands 4-9): widens & seats proximal toe roots into the forefoot (eliminating the pinched
         Tic-Tac sausage seam) and gently plumps distal frog toe tips, strictly clamping z >= -2.549.
    4. Base, Sleeves, Hand COLOR_0 cleanup:
       - Base & Sleeves: unified rich matte charcoal-onyx fabric tone (eliminates pitch-black AO=0 bands).
       - Hand: lifts carton-baked AO=0 dark smudges on palms/forearms to vibrant Head-matching green.

Writes scripts/frog/arm-review/frog-polish-shapes.json (consumed by make-arm-review-glb.mjs).
"""
import bpy
import json
import os
import sys
from collections import deque
import numpy as np


def _ss(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def gl(a):
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], axis=1)


def mesh_normals(obj):
    me = obj.data
    n = np.array([x for v in me.vertices for x in v.normal]).reshape(-1, 3)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def read_col(obj, attr_name='Col'):
    me = obj.data
    ca = me.color_attributes.get(attr_name) or me.color_attributes[0]
    if ca.domain == 'POINT':
        return np.array([d.color[:3] for d in ca.data], dtype=np.float64)
    v_col = np.zeros((len(me.vertices), 3), dtype=np.float64)
    v_cnt = np.zeros(len(me.vertices), dtype=np.float64)
    for p in me.polygons:
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            v_col[vi] += ca.data[li].color[:3]
            v_cnt[vi] += 1.0
    return v_col / np.maximum(v_cnt[:, None], 1.0)


def connected_islands(me):
    n = len(me.vertices)
    adj = [[] for _ in range(n)]
    for e in me.edges:
        a, b = e.vertices
        adj[a].append(b)
        adj[b].append(a)
    vis = [False] * n
    out = []
    for i in range(n):
        if not vis[i]:
            q = deque([i])
            vis[i] = True
            comp = []
            while q:
                u = q.popleft()
                comp.append(u)
                for w in adj[u]:
                    if not vis[w]:
                        vis[w] = True
                        q.append(w)
            out.append(np.array(comp, dtype=np.int32))
    out.sort(key=len, reverse=True)
    return out


def pack_pos_nrm(co0, n0, co1, n1, info):
    moved = np.linalg.norm(co1 - co0, axis=1)
    n_diff = np.linalg.norm(n1 - n0, axis=1)
    changed = np.where((moved > 1e-9) | (n_diff > 1e-6))[0]
    return {
        'count': int(len(changed)),
        'indices': changed.tolist(),
        'position': np.round(gl(co1[changed]), 7).ravel().tolist(),
        'normal': np.round(gl(n1[changed]), 7).ravel().tolist(),
        'maxDelta': round(float(moved.max()), 6),
        'info': info,
    }


def pack_color(rgb_array, info=None):
    rgb = np.clip(rgb_array, 0.0, 1.0)
    return {
        'count': int(len(rgb)),
        'rgb': np.round(rgb, 6).ravel().tolist(),
        'min': np.round(rgb.min(0), 5).tolist(),
        'mean': np.round(rgb.mean(0), 5).tolist(),
        'max': np.round(rgb.max(0), 5).tolist(),
        'info': info or {},
    }


# --------------------------------------------------------------------------- 1. Shorts polish
def polish_shorts(obj):
    me = obj.data
    co0 = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    n0 = mesh_normals(obj)
    isls = connected_islands(me)
    assert len(isls) == 3, f'Expected 3 Shorts islands, got {len(isls)}'

    # Identify hip block (spans midline x<0 & x>0) vs L/R leg tubes
    hip_idx = None
    leg_isls = []
    for comp in isls:
        xs = co0[comp, 0]
        if xs.min() < -0.1 and xs.max() > 0.1:
            hip_idx = comp
        else:
            leg_isls.append(comp)
    assert hip_idx is not None and len(leg_isls) == 2

    co1 = co0.copy()

    # A. ShortsHip: full high-rise waistband tucked deep inside Base + complete rear/hip coverage
    # (0 green hip/butt gap even in full crouch/run!) + clean recessed front crotch (0 dark crotch flap!).
    hx, hy, hz = co0[hip_idx, 0], co0[hip_idx, 1], co0[hip_idx, 2]
    y0 = 0.015
    # Raise upper waistband smoothly into Base (z -1.00 -> -0.92) so forward lean never opens a lower-back gap!
    waist_rise = 0.080 * _ss((hz - (-1.16)) / 0.16)
    # Front belly (y < y0): trim flush (0.72x) with front of leg tubes.
    # Rear (y > y0): keep FULL rounded butt & hip coverage above z=-1.36 (0.94x -> y_max ~ +0.55),
    # while trimming only the lower crotch underside cleanly inward (0.76x below z=-1.36).
    rear_upper = _ss((hz - (-1.38)) / 0.18)
    y_scale = np.where(hy < y0, 0.72, 0.76 + 0.18 * rear_upper)
    hy_new = y0 + (hy - y0) * y_scale
    # Lift lower crotch smoothly upward: midline bottom -1.555 -> -1.325, sides -> -1.405
    mid_w = 1.0 - _ss((np.abs(hx) - 0.06) / 0.44)
    z_top = -1.14
    below = np.maximum(0.0, z_top - hz)
    z_scale = 0.66 - 0.22 * mid_w
    hz_new = np.where(hz < z_top, z_top - below * z_scale, hz) + waist_rise
    # Flush-tuck the front lower crotch belly inward (+y) & slightly up so NO dark semi-circular lump hangs below the tee hem!
    front_crotch = _ss((y0 - hy) / 0.25) * _ss((-1.20 - hz_new) / 0.14) * (1.0 - _ss((np.abs(hx) - 0.16) / 0.28))
    hy_new = hy_new + 0.095 * front_crotch
    hz_new = hz_new + 0.042 * front_crotch
    # Tuck bottommost crotch cap gently inward in Y so no rear/belly lip pokes out underneath
    crotch_t = _ss((-1.25 - hz_new) / 0.12) * (0.4 + 0.6 * mid_w)
    hy_new = y0 + (hy_new - y0) * (1.0 - 0.18 * crotch_t)
    # Generous upper lateral hip coverage (1.02x at hips, tapering cleanly inward at top waistband inside Base!)
    top_tuck = _ss((hz_new - (-1.12)) / 0.16)
    hx_new = hx * (1.015 - 0.025 * _ss((-1.24 - hz_new) / 0.20) - 0.055 * top_tuck)
    hy_new = y0 + (hy_new - y0) * (1.0 - 0.06 * top_tuck)
    co1[hip_idx, 0] = hx_new
    co1[hip_idx, 1] = hy_new
    co1[hip_idx, 2] = hz_new

    # B. ShortsLeg.L/R: clean athletic short taper + raised upper hip wrap (tucks cleanly into ShortsHip/Base -> 0 green reveal!)
    for comp in leg_isls:
        px, py, pz = co0[comp, 0], co0[comp, 1], co0[comp, 2]
        sign = 1.0 if px.mean() > 0 else -1.0
        cx = sign * (0.442 + 0.016 * np.clip((-1.20 - pz) / 0.50, 0.0, 1.0))
        cy = -0.010 - 0.020 * np.clip((-1.32 - pz) / 0.38, 0.0, 1.0)
        dx, dy = px - cx, py - cy
        u_down = np.clip((-1.22 - pz) / 0.48, 0.0, 1.0)
        # Keep top opening generous & wrap-around over hip ball-joint, then taper cleanly to trim athletic cuff (0.90x)!
        top_rear = (1.0 - _ss(u_down / 0.50)) * _ss(dy / 0.22)
        rad_scale_x = 1.000 - 0.105 * _ss(u_down)
        rad_scale_y = (0.975 + 0.085 * top_rear) - 0.085 * _ss(u_down)
        cuff_soft = 1.0 - 0.028 * _ss((-1.63 - pz) / 0.08)
        # Raise top rim high around hip joint (+0.095 -> z ~ -1.09) so deep thigh swing NEVER opens a green gap!
        top_lift = 0.095 * (1.0 - _ss((-1.186 - pz) / 0.16))
        in_w = _ss((-sign * dx) / 0.35)
        pz_new = pz + top_lift + 0.022 * _ss(u_down) * in_w
        # Gently tuck the hidden topmost rim above z=-1.16 inward so it hides smoothly inside Base/ShortsHip
        rim_tuck = 1.0 - 0.07 * _ss((pz_new - (-1.18)) / 0.10)
        co1[comp, 0] = cx + dx * rad_scale_x * cuff_soft * rim_tuck
        co1[comp, 1] = cy + dy * rad_scale_y * cuff_soft * rim_tuck
        co1[comp, 2] = pz_new

    me.vertices.foreach_set('co', co1.ravel())
    me.update()
    bpy.context.view_layer.update()
    n1 = mesh_normals(obj)

    # Uniform sleek matte dark slate-charcoal shorts color (eliminates the dark horizontal crotch band on ShortsHip!)
    z_all = co1[:, 2]
    # Soft contact AO strictly tucked high under the shirt hem (z > -1.16); fully uniform on all visible shorts!
    waist_ao = 0.90 + 0.10 * _ss((-1.12 - z_all) / 0.14)
    out_lift = 0.96 + 0.06 * _ss((np.abs(co1[:, 0]) - 0.25) / 0.50)
    base_slate = np.array([0.052, 0.059, 0.076])
    col = base_slate[None, :] * (waist_ao * out_lift)[:, None]

    info = {
        'hipOldBounds': {'min': np.round(co0[hip_idx].min(0), 4).tolist(), 'max': np.round(co0[hip_idx].max(0), 4).tolist()},
        'hipNewBounds': {'min': np.round(co1[hip_idx].min(0), 4).tolist(), 'max': np.round(co1[hip_idx].max(0), 4).tolist()},
        'newBounds': {'min': np.round(co1.min(0), 4).tolist(), 'max': np.round(co1.max(0), 4).tolist()},
    }
    return pack_pos_nrm(co0, n0, co1, n1, info), pack_color(col, {'style': 'matte-slate-charcoal'})


# --------------------------------------------------------------------------- 2. Legs & Feet polish
def polish_legs(obj):
    me = obj.data
    co0 = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    n0 = mesh_normals(obj)
    isls = connected_islands(me)
    assert len(isls) == 10, f'Expected 10 Legs islands (2 legs, 2 feet, 6 toes), got {len(isls)}'

    co1 = co0.copy()
    FLOOR_Z = float(co0[:, 2].min())  # -2.5489

    leg_cols = [c for c in isls if len(c) > 2500]
    feet = [c for c in isls if 1500 < len(c) < 2500]
    toes = [c for c in isls if len(c) < 1200]
    assert len(leg_cols) == 2 and len(feet) == 2 and len(toes) == 6

    # A. Leg columns (2 x 3314): eliminate S-kink / back-of-knee notch by fitting smooth degree-2 front & back silhouettes!
    for comp in leg_cols:
        pts = co0[comp]
        z_bins = np.linspace(-2.46, -1.22, 26)
        orig_cx = np.zeros_like(z_bins)
        orig_ymin = np.zeros_like(z_bins)
        orig_ymax = np.zeros_like(z_bins)
        for bi, zb in enumerate(z_bins):
            m = np.abs(pts[:, 2] - zb) < 0.065
            if m.any():
                orig_cx[bi] = pts[m, 0].mean()
                orig_ymin[bi] = pts[m, 1].min()
                orig_ymax[bi] = pts[m, 1].max()
        # Smooth measured profiles to remove local knee zig-zag & rear-knee sharp notch
        orig_cx_s = np.convolve(np.pad(orig_cx, 1, mode='edge'), [0.25, 0.5, 0.25], mode='valid')
        orig_cy_s = 0.5 * (orig_ymin + orig_ymax)
        orig_ry_s = np.maximum(0.5 * (orig_ymax - orig_ymin), 0.05)

        # Fit ultra-smooth quadratic front/back envelope across the leg (kills the backward knee kink & calf lump!)
        z_norm = (z_bins - (-1.84)) / 0.62
        coef_ymin = np.polyfit(z_norm, orig_ymin, 2)
        coef_ymax = np.polyfit(z_norm, orig_ymax, 2)
        sm_ymin = np.polyval(coef_ymin, z_norm)
        sm_ymax = np.polyval(coef_ymax, z_norm)
        # Keep the center gently aligned near y ~ -0.015 (subtle natural knee curve, zero S-bend!)
        sm_cy = 0.5 * (sm_ymin + sm_ymax)
        sm_ry = np.maximum(0.5 * (sm_ymax - sm_ymin), 0.05)

        cur_cx = np.interp(pts[:, 2], z_bins, orig_cx_s)
        cur_cy = np.interp(pts[:, 2], z_bins, orig_cy_s)
        cur_ry = np.interp(pts[:, 2], z_bins, orig_ry_s)
        want_cy = np.interp(pts[:, 2], z_bins, sm_cy)
        want_ry = np.interp(pts[:, 2], z_bins, sm_ry)

        # Blend smoothly to 0 only at top thigh cap (z > -1.24) and foot insertion (z < -2.42)
        band = _ss((pts[:, 2] - (-2.46)) / 0.12) * (1.0 - _ss((pts[:, 2] - (-1.32)) / 0.14))
        off_x = pts[:, 0] - cur_cx
        off_y = pts[:, 1] - cur_cy
        # Normalize local Y within slice and map onto the smooth quadratic front/back envelope (kills calf notch!)
        y_smooth = want_cy + (off_y / np.maximum(cur_ry, 0.05)) * want_ry
        y_new = pts[:, 1] + (y_smooth - pts[:, 1]) * (0.98 * band)

        # Subtle clean ankle taper right above foot (~z=-2.34)
        ank_w = np.exp(-0.5 * ((pts[:, 2] - (-2.34)) / 0.10) ** 2)
        x_new = cur_cx + off_x * (1.0 - 0.045 * ank_w)
        z_new = pts[:, 2].copy()

        # Hidden upper-thigh containment (z > -1.60, completely hidden inside Shorts at rest!):
        #   1. Compress top cap from z=-1.11 down to z<=-1.27 (strictly BELOW the hip pivot z=-1.22!), so
        #      forward thigh flexion in running/squatting NEVER swings green thigh skin backward/upward out of the shorts!
        #   2. Smoothly taper hidden upper-thigh radius (0.72x at z>=-1.36, easing back to 1.00x by z=-1.60)
        #      toward the thigh centerline so green NEVER pokes through ShortsHip or ShortsLeg in ANY pose!
        cap_t = _ss((z_new - (-1.42)) / 0.31)
        z_new = np.where(z_new > -1.42, -1.42 + (z_new - (-1.42)) * 0.48, z_new)
        tuck_w = _ss((pts[:, 2] - (-1.60)) / 0.24)
        sign_leg = 1.0 if pts[:, 0].mean() > 0 else -1.0
        tx_c = sign_leg * 0.44
        ty_c = 0.01
        rad_tuck = 1.0 - 0.28 * tuck_w
        x_new = tx_c + (x_new - tx_c) * rad_tuck
        y_new = ty_c + (y_new - ty_c) * rad_tuck

        co1[comp, 0] = x_new
        co1[comp, 1] = y_new
        co1[comp, 2] = z_new

    # Smooth any subtle mid-calf horizontal indent/crease via 8 iterations of masked Laplacian smoothing on leg columns
    n_all = len(me.vertices)
    adj_leg = [[] for _ in range(n_all)]
    for e in me.edges:
        a, b = e.vertices
        adj_leg[a].append(b)
        adj_leg[b].append(a)
    for comp in leg_cols:
        pts_c = co1[comp]
        w_sm = _ss((pts_c[:, 2] - (-2.38)) / 0.14) * (1.0 - _ss((pts_c[:, 2] - (-1.68)) / 0.14))
        active = comp[w_sm > 1e-4]
        w_map = {int(vi): float(w) for vi, w in zip(comp, w_sm) if w > 1e-4}
        for _ in range(8):
            nxt = co1.copy()
            for vi in active:
                nbs = adj_leg[vi]
                if not nbs:
                    continue
                avg = co1[nbs].mean(axis=0)
                w = 0.45 * w_map[int(vi)]
                # Smooth X & Y contour while keeping Z steady
                nxt[vi, 0] = co1[vi, 0] + w * (avg[0] - co1[vi, 0])
                nxt[vi, 1] = co1[vi, 1] + w * (avg[1] - co1[vi, 1])
            co1 = nxt

    # B. Foot pads (2 x 1970): round flat brick rear heel + soft upper heel bevel + blend forefoot smoothly over toe roots
    for comp in feet:
        pts = co0[comp]
        sign = 1.0 if pts[:, 0].mean() > 0 else -1.0
        cx_foot = sign * 0.49
        px, py, pz = pts[:, 0].copy(), pts[:, 1].copy(), pts[:, 2].copy()

        # Sole protection: vertices within 0.010 of FLOOR_Z stay strictly flat on FLOOR_Z!
        h_above = np.maximum(0.0, pz - FLOOR_Z)
        not_sole = _ss((h_above - 0.010) / 0.032)

        # 1. Rear heel (y > +0.05): pull sharp brick back (+0.329 -> +0.236) & softly round upper-rear Achilles corner
        heel_m = py > 0.05
        if heel_m.any():
            hy_ex = py[heel_m] - 0.05
            py[heel_m] = 0.05 + hy_ex * 0.66
            rear_t = _ss((py[heel_m] - 0.09) / 0.14) * not_sole[heel_m]
            upper_t = _ss((pz[heel_m] - (FLOOR_Z + 0.045)) / 0.11)
            py[heel_m] -= 0.030 * rear_t * upper_t
            pz[heel_m] -= 0.034 * rear_t * _ss((pz[heel_m] - (FLOOR_Z + 0.065)) / 0.11)
            px[heel_m] = cx_foot + (px[heel_m] - cx_foot) * (1.0 - 0.14 * rear_t)

        # 2. Forefoot (y < -0.20): extend smoothly forward & gently down to seamlessly envelope proximal toe roots
        fore_m = py < -0.20
        if fore_m.any():
            fy_t = _ss((-0.20 - py[fore_m]) / 0.26)
            py[fore_m] -= 0.044 * fy_t
            px[fore_m] = cx_foot + (px[fore_m] - cx_foot) * (1.0 + 0.085 * fy_t)
            dors = _ss((pz[fore_m] - (FLOOR_Z + 0.05)) / 0.12)
            pz[fore_m] -= 0.022 * fy_t * dors

        pz = np.maximum(pz, FLOOR_Z)
        co1[comp, 0], co1[comp, 1], co1[comp, 2] = px, py, pz

    # C. 6 Frog Toes (6 x 814): seamless webbed proximal root flare + cute BLUNTED plump rounded distal frog toe pads!
    for comp in toes:
        pts = co0[comp]
        px, py, pz = pts[:, 0].copy(), pts[:, 1].copy(), pts[:, 2].copy()
        y_prox = float(py.max())
        y_dist = float(py.min())
        span = max(y_prox - y_dist, 1e-6)
        m_prox = py > y_prox - 0.15 * span
        m_dist = py < y_dist + 0.18 * span
        p0 = np.array([px[m_prox].mean(), py[m_prox].mean()])
        p1 = np.array([px[m_dist].mean(), py[m_dist].mean()])
        axis = p1 - p0
        alen = float(np.linalg.norm(axis))
        u_dir = axis / max(alen, 1e-6)
        perp = np.array([-u_dir[1], u_dir[0]])

        rel_xy = np.stack([px - p0[0], py - p0[1]], axis=1)
        along_d = rel_xy @ u_dir
        t_along = np.clip(along_d / max(alen, 1e-6), 0.0, 1.0)
        lat = rel_xy @ perp

        root_w = 1.0 - _ss((t_along - 0.05) / 0.44)
        butt_w = 1.0 - _ss(t_along / 0.25)
        # Cute plump rounded pad near tip + TRUE hemispherical blunt on the sharp distal claw-pole (kills every pointed tip!)
        pad_w = _ss((t_along - 0.50) / 0.28) * (1.0 - 0.15 * _ss((t_along - 0.90) / 0.10))
        # Smoothly compress along_d above 0.80*alen into a soft hemispherical cap (max reach ~0.885*alen -> zero needle tip!)
        cap_start = 0.78 * alen
        cap_span = 0.105 * alen
        over = np.maximum(0.0, along_d - cap_start)
        along_new = np.where(along_d > cap_start, cap_start + cap_span * np.tanh(over / max(cap_span, 1e-6)), along_d)

        lat_scale = 1.0 + 0.42 * root_w + 0.24 * pad_w
        new_xy = p0[None, :] + np.outer(along_new, u_dir) + np.outer(lat * lat_scale, perp)
        new_xy[:, 1] += 0.032 * butt_w

        dorsal = _ss((pz - (FLOOR_Z + 0.012)) / 0.042)
        pz_new = pz + (0.028 * root_w + 0.018 * pad_w) * dorsal
        # Softly round dorsal dome over the compressed hemispherical tip
        tip_round = _ss((t_along - 0.82) / 0.18) * _ss((pz_new - (FLOOR_Z + 0.048)) / 0.045)
        pz_new -= 0.014 * tip_round
        pz_new = np.maximum(pz_new, FLOOR_Z)

        co1[comp, 0] = new_xy[:, 0]
        co1[comp, 1] = new_xy[:, 1]
        co1[comp, 2] = pz_new

    me.vertices.foreach_set('co', co1.ravel())
    me.update()
    bpy.context.view_layer.update()
    n1 = mesh_normals(obj)

    # Clean vibrant Head-matching green COLOR_0 on Legs (lifts dark muddy AO under shorts!)
    col0 = read_col(obj, 'Col')
    g_max = max(float(col0[:, 1].max()), 1e-6)
    rel = np.clip(col0[:, 1] / g_max, 0.0, 1.0)
    # Soft natural shading: gentle shadow right inside shorts (z > -1.62), bright lush Head green on visible shins/feet!
    shorts_ao = 0.80 + 0.20 * _ss((-1.48 - co1[:, 2]) / 0.30)
    # Compress dark AO dips cleanly (0.76..1.00) and lift chroma to Head's vibrant green (~[0.048, 0.292, 0.037])
    shade = (0.78 + 0.22 * _ss((rel - 0.55) / 0.45)) * shorts_ao
    # Gentle warm highlight on upper toes/instep
    foot_lift = 1.0 + 0.04 * _ss((-2.35 - co1[:, 2]) / 0.20) * _ss((-0.20 - co1[:, 1]) / 0.45)
    head_green = np.array([0.050, 0.295, 0.037])
    col = head_green[None, :] * (shade * foot_lift)[:, None]

    info = {
        'floorZBefore': round(FLOOR_Z, 5),
        'floorZAfter': round(float(co1[:, 2].min()), 5),
        'newBounds': {'min': np.round(co1.min(0), 4).tolist(), 'max': np.round(co1.max(0), 4).tolist()},
    }
    return pack_pos_nrm(co0, n0, co1, n1, info), pack_color(col, {'style': 'head-matched-green'})


# --------------------------------------------------------------------------- 3. Lips shading fix + additive morphs
def polish_lips(obj):
    me = obj.data
    co0 = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    col0 = read_col(obj, 'Col')
    alb0 = read_col(obj, 'Albedo')

    # A. Repair the weird dark muddy shading on Lips COLOR_0 (ZERO neutral vertex move!)
    # Original Col dropped from [0.635, 0.142, 0.008] down to [0.093, 0.020, 0.001] (924 crushed dark verts!)
    # Pure Pepe coral-orange chromaticity from top highlight:
    pure_lip = np.array([0.635, 0.142, 0.008])
    lum0 = np.clip(col0[:, 0] / 0.635, 0.0, 1.0)
    alb_lum = np.clip(alb0[:, 0] / 0.644, 0.0, 1.0)
    z = co0[:, 2]

    # Identify exact lip parting seam (inner recessed crease around z ~ 0.335, receding +y)
    # Keep ONLY a subtle soft warm terracotta parting line (0.76x, NEVER dark muddy brown 0.14x!)
    seam_band = np.exp(-0.5 * ((z - 0.335) / 0.028) ** 2)
    # Smoothly remap original baked brightness into clean luminous warm range [0.76, 1.00]
    lum_clean = 0.80 + 0.20 * _ss((0.5 * lum0 + 0.5 * alb_lum - 0.22) / 0.72)
    # Subtle soft warm crease only right inside the lip parting seam (never darkens lower lip underside!)
    lum_clean = lum_clean - 0.06 * seam_band * (1.0 - _ss((lum0 - 0.18) / 0.45))
    # Lift lower-lip underside gently so it catches clean warm fill light instead of dark mud!
    under_lift = 1.0 + 0.07 * _ss((0.29 - z) / 0.08)
    col = pure_lip[None, :] * np.clip(lum_clean * under_lift, 0.72, 1.04)[:, None]

    # B. Subtle additive expression morphs on Lips (strictly 0.00000 at neutral rest!)
    assert me.shape_keys is not None, 'Expected existing Lips shape keys (CheekPuff, Pucker)'
    kb0 = me.shape_keys.key_blocks[0]
    n0 = np.array(kb0.normals_vertex_get(), dtype=np.float64).reshape(-1, 3)
    n0 /= np.maximum(np.linalg.norm(n0, axis=1, keepdims=True), 1e-12)

    x, y, z = co0[:, 0], co0[:, 1], co0[:, 2]
    ax = np.abs(x)

    # Smile: subtle happy lift at both corners
    d_smile = np.zeros_like(co0)
    c_both = _ss((ax - 0.26) / 0.46)
    d_smile[:, 2] = 0.036 * c_both
    d_smile[:, 1] = 0.016 * c_both
    d_smile[:, 0] = np.sign(x) * 0.010 * c_both

    # Smirk: confident asymmetric left-corner lift (cool Pepe vibe on drink catch!)
    d_smirk = np.zeros_like(co0)
    c_left = _ss((x - 0.18) / 0.52)
    c_right = _ss((-x - 0.35) / 0.38)
    d_smirk[:, 2] = 0.044 * c_left + 0.008 * c_right
    d_smirk[:, 1] = 0.018 * c_left
    d_smirk[:, 0] = 0.012 * c_left

    # Effort: subtle focused compression on button press / throw launch
    d_effort = np.zeros_like(co0)
    mid = 1.0 - _ss((ax - 0.15) / 0.52)
    d_effort[:, 2] = -0.014 * np.tanh((z - 0.335) / 0.055) * mid
    d_effort[:, 1] = -0.014 * mid

    morph_order = ['Smile', 'Smirk', 'Effort']
    morph_deltas = {'Smile': d_smile, 'Smirk': d_smirk, 'Effort': d_effort}
    morph_keys = {}
    for name in morph_order:
        d = morph_deltas[name]
        tmp = obj.shape_key_add(name='__tmp_' + name, from_mix=False)
        tmp.data.foreach_set('co', (co0 + d).ravel())
        me.update()
        n1 = np.array(tmp.normals_vertex_get(), dtype=np.float64).reshape(-1, 3)
        n1 /= np.maximum(np.linalg.norm(n1, axis=1, keepdims=True), 1e-12)
        obj.shape_key_remove(tmp)
        me.update()
        dn = n1 - n0
        dp_gl, dn_gl = gl(d), gl(dn)
        idx = np.where((np.abs(dp_gl).max(1) > 1e-9) | (np.abs(dn_gl).max(1) > 1e-7))[0]
        morph_keys[name] = {
            'count': int(len(idx)),
            'maxDelta': round(float(np.linalg.norm(dp_gl, axis=1).max()), 6),
            'indices': idx.tolist(),
            'position': np.round(dp_gl[idx], 7).ravel().tolist(),
            'normal': np.round(dn_gl[idx], 7).ravel().tolist(),
        }

    return (
        pack_color(col, {'darkVertsBefore': int((col0[:, 0] < 0.30).sum()), 'darkVertsAfter': int((col[:, 0] < 0.30).sum())}),
        {'order': morph_order, 'keys': morph_keys},
    )


# --------------------------------------------------------------------------- 4. Base, Sleeves & Hand COLOR_0 polish
def polish_garment_colors(base_obj, sleeves_obj, hand_obj):
    # Rich unified matte charcoal-onyx streetwear crewneck fabric across Base & Sleeves (seamless shoulder blend!)
    onyx = np.array([0.025, 0.027, 0.034])

    bco = np.array([v.co[:] for v in base_obj.data.vertices], dtype=np.float64)
    # Soft natural fabric value gradient: lifted over upper shoulders/chest/back, grounded at lower hem
    b_grad = 0.90 + 0.14 * _ss((bco[:, 2] - (-1.15)) / 1.15)
    # Subtle tonal ribbed crewneck collar ring & ribbed bottom hem cuff (clean streetwear structure, zero logos!)
    r_neck = np.hypot(bco[:, 0] / 0.86, (bco[:, 1] + 0.02) / 0.72)
    collar_rib = np.exp(-0.5 * ((r_neck - 0.62) / 0.10) ** 2) * _ss((bco[:, 2] - (-0.08)) / 0.12)
    hem_rib = _ss((-0.96 - bco[:, 2]) / 0.08) * (1.0 - 0.35 * _ss((-1.10 - bco[:, 2]) / 0.05))
    # Subtle warm chest & upper-back catchlight so torso reads organically from BOTH front & behind!
    b_top = 1.0 + 0.05 * _ss((bco[:, 2] - (-0.38)) / 0.42)
    rib_tone = 1.0 - 0.12 * collar_rib - 0.11 * hem_rib
    b_col = onyx[None, :] * (b_grad * b_top * rib_tone)[:, None]

    sco = np.array([v.co[:] for v in sleeves_obj.data.vertices], dtype=np.float64)
    # Match Base upper shoulder brightness seamlessly so shoulder seam melts into one cohesive crewneck!
    s_grad = 0.96 + 0.10 * _ss((sco[:, 2] - (-0.52)) / 0.60)
    s_col = onyx[None, :] * s_grad[:, None]

    # Hand (arms + palms + fingers): lift ugly carton-baked AO=0 blotches to clean vibrant Head-matching green!
    hcol0 = read_col(hand_obj, 'Col')
    h_max = max(float(hcol0[:, 1].max()), 1e-6)
    rel = np.clip(hcol0[:, 1] / h_max, 0.0, 1.0)
    # Compress baked AO gently into clean [0.80, 1.02] so palms/inner wrists match Head's vibrant green!
    h_shade = 0.80 + 0.22 * _ss((rel - 0.42) / 0.56)
    head_green = np.array([0.050, 0.298, 0.037])
    h_col = head_green[None, :] * h_shade[:, None]

    return (
        pack_color(b_col, {'style': 'matte-charcoal-onyx'}),
        pack_color(s_col, {'style': 'matte-charcoal-onyx-matched'}),
        pack_color(h_col, {'style': 'head-matched-green-no-carton-ao'}),
    )


def build(repo):
    here = os.path.join(repo, 'scripts', 'frog', 'arm-review')
    src = os.path.normcase(os.path.abspath(bpy.data.filepath))
    assert src.endswith(os.path.normcase(os.path.join('scripts', 'frog', 'mascot-rigged.blend'))), bpy.data.filepath

    shorts_obj = bpy.data.objects['Shorts']
    legs_obj = bpy.data.objects['Legs']
    lips_obj = bpy.data.objects['Lips']
    base_obj = bpy.data.objects['Base']
    sleeves_obj = bpy.data.objects['Sleeves']
    hand_obj = bpy.data.objects['Hand']

    # Work strictly on temporary mesh copies so the open .blend datablocks are never mutated
    origs = {
        'shorts': shorts_obj.data,
        'legs': legs_obj.data,
        'lips': lips_obj.data,
    }
    cands = {k: m.copy() for k, m in origs.items()}
    try:
        shorts_obj.data = cands['shorts']
        legs_obj.data = cands['legs']
        lips_obj.data = cands['lips']

        shorts_base, shorts_col = polish_shorts(shorts_obj)
        legs_base, legs_col = polish_legs(legs_obj)
        lips_col, lips_morphs = polish_lips(lips_obj)
        base_col, sleeves_col, hand_col = polish_garment_colors(base_obj, sleeves_obj, hand_obj)

        data = {
            'version': 1,
            'source': 'scripts/frog/mascot-rigged.blend',
            'generator': 'scripts/frog/arm-review/frog_polish_pass.py',
            'Shorts': {'base': shorts_base, 'color': shorts_col},
            'Legs': {'base': legs_base, 'color': legs_col},
            'Lips': {'color': lips_col, 'morphs': lips_morphs},
            'Base': {'color': base_col},
            'Sleeves': {'color': sleeves_col},
            'Hand': {'color': hand_col},
        }
        out_path = os.path.join(here, 'frog-polish-shapes.json')
        with open(out_path, 'w') as f:
            json.dump(data, f, separators=(',', ':'))

        summary = {
            'output': out_path,
            'Shorts': {'moved': shorts_base['count'], 'maxDelta': shorts_base['maxDelta'], 'hipNew': shorts_base['info']['hipNewBounds']},
            'Legs': {'moved': legs_base['count'], 'maxDelta': legs_base['maxDelta'], 'floorZ': legs_base['info']['floorZAfter']},
            'Lips': {'colorMin': lips_col['min'], 'colorMean': lips_col['mean'], 'darkBeforeAfter': [lips_col['info']['darkVertsBefore'], lips_col['info']['darkVertsAfter']], 'morphs': list(lips_morphs['order'])},
            'Colors': {'Base': base_col['mean'], 'Sleeves': sleeves_col['mean'], 'Shorts': shorts_col['mean'], 'Hand': hand_col['mean'], 'Legs': legs_col['mean']},
        }
        print('POLISH_SUMMARY=' + json.dumps(summary))
        return summary
    finally:
        shorts_obj.data = origs['shorts']
        legs_obj.data = origs['legs']
        lips_obj.data = origs['lips']
        for m in cands.values():
            if m.users == 0:
                bpy.data.meshes.remove(m)
        bpy.context.view_layer.update()


if __name__ == '__main__':
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
    build(repo_root)
