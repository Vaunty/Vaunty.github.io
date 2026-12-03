"""Body-review derivative, step 1 of 2 (Blender): shorts leg tubes follow their own thigh.

Run inside the live Blender session that has scripts/frog/mascot-rigged.blend open, through
Blender MCP (mcp__blender__execute_blender_code):

    exec(open(r'<repo>/scripts/frog/body-review/shorts_rigid_tubes.py').read())
    result = build(r'<repo>')

Pickup pose review (2026-11-18). build_frog_rig.build_legs() swept each shorts leg tube
around the hip joint itself (centre line from the Thigh head (+/-0.43, 0.03, -1.22) to the hem) but
weighted its top band Pelvis -> Thigh over z -1.24..-1.46. Any hip flexion rotated the tube's lower
part with the thigh while the band stayed with the pelvis, so the tube folded into a sharp V and the
thigh top poked through it: Blender BVH of the evaluated skin showed leg-tube edge strain 0.04-2.8x
in the pickup squat, the run and Back's run home, and 31-67 normally hidden thigh vertices exposed up
to 4.5 cm. A tube centred on the joint that follows its thigh rigidly just spins about its own top
inside the Pelvis-weighted hip block: strain 1.0 and 0 newly exposed thigh vertices in every pose.

Only the Shorts' two leg-tube shells change (each vertex 100% Thigh.L or Thigh.R). The hip block,
every other mesh, all geometry, bones, actions, materials and morphs are untouched.

build():
  1. finds the Shorts' three connectivity shells (hip block spans x = 0; tubes by side);
  2. writes body-review/shorts-weights.json: per vertex, glTF-axis rest position, original and new
     (joint, weight) lists, for the GLB patcher (step 2: make-body-review-glb.mjs);
  3. applies the new weights, saves a COPY as body-review/mascot-rigged-body-review.blend
     (save_as_mainfile(copy=True): the open file stays scripts/frog/mascot-rigged.blend), then restores
     the original weights in the live session. The original .blend on disk is never written.
"""
import bpy, bmesh, json, os

SHORTS_GROUPS = ('Pelvis', 'Thigh.L', 'Thigh.R')


def shells(obj):
    bm = bmesh.new(); bm.from_mesh(obj.data); bm.verts.ensure_lookup_table()
    shell = [-1] * len(bm.verts); k = 0
    for v in bm.verts:
        if shell[v.index] >= 0:
            continue
        stack = [v]
        while stack:
            x = stack.pop()
            if shell[x.index] >= 0:
                continue
            shell[x.index] = k
            stack.extend(e.other_vert(x) for e in x.link_edges if shell[e.other_vert(x).index] < 0)
        k += 1
    xs = {}
    for v in bm.verts:
        xs.setdefault(shell[v.index], []).append(v.co.x)
    bm.free()
    names = {}
    for s, x in xs.items():
        names[s] = 'hip' if min(x) < -0.1 and max(x) > 0.1 else ('L' if sum(x) / len(x) > 0 else 'R')
    assert sorted(names.values()) == ['L', 'R', 'hip'], names
    return [names[s] for s in shell]


def weights_of(obj):
    gi = {g.index: g.name for g in obj.vertex_groups}
    return [sorted(((gi[g.group], round(g.weight, 7)) for g in v.groups if g.weight > 0), key=lambda t: -t[1]) for v in obj.data.vertices]


def new_weights(obj):
    side = shells(obj)
    old = weights_of(obj)
    new = []
    for i, s in enumerate(side):
        new.append([('Thigh.L', 1.0)] if s == 'L' else [('Thigh.R', 1.0)] if s == 'R' else old[i])
    return side, old, new


def write_groups(obj, table):
    allv = list(range(len(obj.data.vertices)))
    for nm in SHORTS_GROUPS:
        obj.vertex_groups[nm].remove(allv)
    for i, lst in enumerate(table):
        for nm, w in lst:
            obj.vertex_groups[nm].add([i], float(w), 'REPLACE')
    obj.data.update()


def build(repo):
    out_dir = os.path.join(repo, 'scripts', 'frog', 'body-review')
    os.makedirs(out_dir, exist_ok=True)
    src = os.path.normcase(os.path.abspath(bpy.data.filepath))
    assert src.endswith(os.path.normcase(os.path.join('scripts', 'frog', 'mascot-rigged.blend'))), bpy.data.filepath
    obj = bpy.data.objects['Shorts']
    assert obj.parent and obj.parent.name == 'Skeleton' and tuple(g.name for g in obj.vertex_groups) == SHORTS_GROUPS
    side, old, new = new_weights(obj)
    rest = [(v.co.x, v.co.z, -v.co.y) for v in obj.data.vertices]          # Blender -> glTF axes
    changed = sum(1 for a, b in zip(old, new) if a != b)
    data = {'version': 1, 'mesh': 'Shorts', 'source': 'scripts/frog/mascot-rigged.blend', 'groups': list(SHORTS_GROUPS),
            'rule': 'leg-tube shells weighted 100% to their own thigh; hip block unchanged',
            'shells': {k: side.count(k) for k in ('hip', 'L', 'R')}, 'changed': changed,
            'vertices': [{'p': [round(c, 6) for c in rest[i]], 'old': old[i], 'new': new[i], 'shell': side[i]} for i in range(len(rest))]}
    path = os.path.join(out_dir, 'shorts-weights.json')
    with open(path, 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    blend = os.path.join(out_dir, 'mascot-rigged-body-review.blend')
    gi = {g.index: g.name for g in obj.vertex_groups}
    snapshot = lambda: [sorted((gi[g.group], g.weight) for g in v.groups) for v in obj.data.vertices]
    exact = snapshot()                                                       # unrounded, for the copy and the restore
    new_exact = [exact[i] if s == 'hip' else [('Thigh.' + s, 1.0)] for i, s in enumerate(side)]
    try:
        write_groups(obj, new_exact)
        bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True, compress=False)
    finally:
        write_groups(obj, exact)
    assert snapshot() == exact, 'live weights not restored exactly'
    return {'weights_json': path, 'blend_copy': blend, 'changed_vertices': changed, 'shells': data['shells'],
            'open_file': bpy.data.filepath, 'dirty': bpy.data.is_dirty}
