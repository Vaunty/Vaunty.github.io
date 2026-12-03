"""Arm-review derivative, step 1 of 2 (Blender): a smooth Forearm -> Hand weight gradient at the wrists.

Run inside the live Blender session that has scripts/frog/mascot-rigged.blend open, through Blender MCP
(mcp__blender__execute_blender_code):

    exec(open(r'<repo>/scripts/frog/arm-review/arm_wrist_weights.py').read())
    result = build(r'<repo>')

Arm review (2026-11-18). Matthew's screenshots showed narrow, angular forearms ending in
broken-looking wrists. Blender MCP inspection of the evaluated skin found the cause at the wrist: the green
arm mesh ('Hand') is split between Forearm.* and Hand.* by a HARD, slanted seam. In the 0.07-0.17 band
above each wrist joint the vertices average 72 % Forearm / 28 % Hand but none is mixed (each is 100 % one
bone), the Hand-weighted ones on the outer side further up the arm. Any rotation of the hand against the
forearm (relaxed arms, presses, the throw) therefore sheared a faceted shelf/knob into the wrist (section
roundness 0.92, convexity 0.98; side and back renders in test-results/arm-shape-2026-11-18/evidence/diag/).

Rule: for each side, every Hand-mesh vertex weighted only to Forearm.<side>/Hand.<side>, within RMAX of the
forearm axis and at most OVER past the wrist joint along it, gets
    hand share h = smoothstep((a + BAND) / (BAND + OVER)),  forearm share 1 - h
with a = signed distance along the forearm axis from the wrist joint (bind pose); originally mixed vertices up
to TAIL further (a few 50/50 ones sit just past the joint) become 100 % Hand. h > 1 - SNAP becomes
exactly 1 and h < SNAP exactly 0, so the rigid palm/finger set the press contact uses (Hand >= .98) stays
exactly rigid. The elbow (UpperArm/Forearm), every other mesh, geometry, bones, clips, morphs and markers
are untouched. Only the WEIGHTS of the listed vertices change (max 2 influences, sum 1).

build():
  1. computes the new Hand weights from the LIVE (original) weights and writes arm-weights.json: per vertex,
     glTF-axis rest position, current weights and new weights (Node step 2 verifies both against the GLB);
  2. saves a separate copy, arm-review/mascot-rigged-arm-review.blend, with the body-review shorts rule
     (scripts/frog/body-review/shorts_rigid_tubes.py) and this wrist rule applied, then restores the live
     weights exactly (asserted). The open file is never saved; nothing is exported.
"""
import bpy, json, os

HAND_GROUPS = ('UpperArm.L', 'Forearm.L', 'Hand.L', 'UpperArm.R', 'Forearm.R', 'Hand.R')
WRIST = {'band': 0.14, 'over': 0.02, 'tail': 0.05, 'rmax': 0.14, 'snap': 0.02}


def _ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def weights_of(obj, digits=7):
    gi = {g.index: g.name for g in obj.vertex_groups}
    return [sorted(((gi[g.group], round(g.weight, digits)) for g in v.groups if g.weight > 0), key=lambda t: (-t[1], t[0])) for v in obj.data.vertices]


def exact_weights(obj):
    gi = {g.index: g.name for g in obj.vertex_groups}
    return [sorted((gi[g.group], g.weight) for g in v.groups) for v in obj.data.vertices]


def wrist_table(obj, arm, p=WRIST):
    """New (exact) weights for every Hand vertex: the wrist rule where it applies, else the current ones."""
    exact = exact_weights(obj)
    table = [list(w) for w in exact]
    changed = []
    bones = arm.data.bones
    for side in ('L', 'R'):
        F, H = 'Forearm.' + side, 'Hand.' + side
        E = bones[F].head_local
        J = bones[H].head_local
        d = (J - E).normalized()
        for v in obj.data.vertices:
            w = dict(exact[v.index])
            if not w or set(w) - {F, H}:
                continue
            q = v.co - J
            a = q.dot(d)
            r = (q - d * a).length
            if r > p['rmax'] or a > p['over'] + p['tail']:
                continue
            if a > p['over']:
                # Just past the band the share is 1: the few originally mixed (50/50) vertices there
                # would otherwise dip the gradient (0.9 -> 0.5 -> 1) right at the joint.
                if F not in w:
                    continue
                h = 1.0
            else:
                h = _ss((a + p['band']) / (p['band'] + p['over']))
            h = 1.0 if h > 1 - p['snap'] else 0.0 if h < p['snap'] else h
            new = [(F, 1.0)] if h <= 0 else [(H, 1.0)] if h >= 1 else sorted([(F, 1.0 - h), (H, h)])
            old = sorted((k, x) for k, x in w.items())
            if [(k, round(x, 7)) for k, x in new] != [(k, round(x, 7)) for k, x in old]:
                table[v.index] = new
                changed.append(v.index)
    return table, changed


def write_groups(obj, table, names):
    allv = list(range(len(obj.data.vertices)))
    for nm in names:
        obj.vertex_groups[nm].remove(allv)
    for i, lst in enumerate(table):
        for nm, w in lst:
            if w > 0:
                obj.vertex_groups[nm].add([i], float(w), 'REPLACE')
    obj.data.update()


def build(repo):
    out_dir = os.path.join(repo, 'scripts', 'frog', 'arm-review')
    os.makedirs(out_dir, exist_ok=True)
    src = os.path.normcase(os.path.abspath(bpy.data.filepath))
    assert src.endswith(os.path.normcase(os.path.join('scripts', 'frog', 'mascot-rigged.blend'))), bpy.data.filepath
    hand, arm = bpy.data.objects['Hand'], bpy.data.objects['Skeleton']
    assert hand.parent and hand.parent.name == 'Skeleton' and tuple(g.name for g in hand.vertex_groups) == HAND_GROUPS
    old = weights_of(hand)
    table, changed = wrist_table(hand, arm)
    new = [sorted(((k, round(x, 7)) for k, x in lst if x > 0), key=lambda t: (-t[1], t[0])) for lst in table]
    assert sum(1 for a, b in zip(old, new) if a != b) == len(changed)
    rest = [(v.co.x, v.co.z, -v.co.y) for v in hand.data.vertices]                # Blender -> glTF axes
    sides = {s: sum(1 for i in changed if hand.data.vertices[i].co.x * (1 if s == 'L' else -1) > 0) for s in ('L', 'R')}
    data = {'version': 1, 'mesh': 'Hand', 'source': 'scripts/frog/mascot-rigged.blend', 'groups': list(HAND_GROUPS),
            'rule': 'wrist: Forearm->Hand smoothstep over %.2f proximal..%.2f distal of each wrist joint (r <= %.2f; mixed vertices up to %.2f further -> Hand), snapped at %.2f/%.2f'
                    % (WRIST['band'], WRIST['over'], WRIST['rmax'], WRIST['tail'], WRIST['snap'], 1 - WRIST['snap']),
            'params': WRIST, 'changed': len(changed), 'changedBySide': sides,
            'vertices': [{'p': [round(c, 6) for c in rest[i]], 'old': old[i], 'new': new[i]} for i in range(len(rest))]}
    path = os.path.join(out_dir, 'arm-weights.json')
    with open(path, 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    # Blend copy = body-review shorts rule + this wrist rule (the open file is restored and never saved).
    ns = {}
    exec(open(os.path.join(repo, 'scripts', 'frog', 'body-review', 'shorts_rigid_tubes.py')).read(), ns)
    shorts = bpy.data.objects['Shorts']
    s_exact = exact_weights(shorts)
    s_side = ns['shells'](shorts)
    s_new = [s_exact[i] if s == 'hip' else [('Thigh.' + s, 1.0)] for i, s in enumerate(s_side)]
    h_exact = exact_weights(hand)
    blend = os.path.join(out_dir, 'mascot-rigged-arm-review.blend')
    try:
        write_groups(shorts, s_new, ns['SHORTS_GROUPS'])
        write_groups(hand, table, HAND_GROUPS)
        bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True, compress=False)
    finally:
        write_groups(shorts, s_exact, ns['SHORTS_GROUPS'])
        write_groups(hand, h_exact, HAND_GROUPS)
    assert exact_weights(hand) == h_exact and exact_weights(shorts) == s_exact, 'live weights not restored exactly'
    return {'weights_json': path, 'blend_copy': blend, 'changed_vertices': len(changed), 'by_side': sides,
            'open_file': bpy.data.filepath, 'dirty': bpy.data.is_dirty}
