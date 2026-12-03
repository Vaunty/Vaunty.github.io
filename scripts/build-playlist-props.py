"""Build the 8 hand-crafted, canonically accurate 3D playlist collectibles in Blender 5.2.

Run:
  blender --background --python scripts/build-playlist-props.py -- [--preview]

Exports assets/playlist-props.glb containing 8 root groups, each resting cleanly
on y = 0 in glTF Y-up coordinates (X right, Y up, Z toward the viewer):
  1. Prop_slap_vinyl     — MF DOOM Sculpted Gladiator Metal Mask + 7" Vinyl Sleeve & USPS 228 DOOM Tag
  2. Prop_ooo_dusk       — Adventure Time x Moebius Seamless Metaball Ooo Cloud + Enchiridion + Scarlet Sword (blade-down!)
  3. Prop_chowder_swirl  — Chowder: Mung Daal's plum stew pot (ChowderDamaskMat enamel), wooden spoon, Kimchi the stink cloud
  4. Prop_last_call      — Gintama Sakata Gintoki's actual tsuba-less Lake Toya Bokuto (洞爺湖 on handle) + Izakaya Beer Mug
  5. Prop_transmutation  — Fullmetal Alchemist Alphonse Elric's Armor Helmet + Human Transmutation Circle + Philosopher's Stone & Flamel
  6. Prop_flat_sunshine  — Tower of God: the Chicken Love Club mascot from Mule Love's jacket (node 'BongBong') + Khun's Lighthouse
  7. Prop_tv_left_on     — Codename: Kids Next Door Iconic Rainbow Monkey Plush Pair (with head-stem rainbow arcs!)
  8. Prop_castle_baile   — Super Mario 64 Plump Golden Power Star + Princess Peach's Regal Crown on Velvet Cushion
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT_DIR = Path(__file__).resolve().parents[1]
OUTPUT = ROOT_DIR / 'assets' / 'playlist-props.glb'
SCRIPT_DIR = ROOT_DIR / 'scripts' / 'playlist-props'
TEX_DIR = SCRIPT_DIR / 'textures'
PREVIEW_DIR = SCRIPT_DIR / 'previews'
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

# glTF (X right, Y up, Z front) -> Blender (X right, Y back, Z up)
GLTF_TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
BLENDER_TO_GLTF = GLTF_TO_BLENDER.inverted()


def B(x, y, z):
    return Vector((x, -z, y))


def set_gltf_xform(obj, loc=(0, 0, 0), rot_deg=(0, 0, 0), scale=(1, 1, 1)):
    rx, ry, rz = [math.radians(a) for a in rot_deg]
    m_gltf = (
        Matrix.Translation(Vector(loc))
        @ Euler((rx, ry, rz), 'YXZ').to_matrix().to_4x4()
        @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    )
    obj.matrix_basis = GLTF_TO_BLENDER @ m_gltf @ BLENDER_TO_GLTF


def srgb(hex_color):
    h = hex_color.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def reset_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images,
                 bpy.data.curves, bpy.data.metaballs, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)
    MAT_CACHE.clear()
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    return scene


MAT_CACHE = {}


def mat(name, color='#cccccc', roughness=0.38, metallic=0.0, alpha=1.0,
        coat=0.0, emission=None, emission_strength=1.0, texture=None):
    if name in MAT_CACHE:
        return MAT_CACHE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    links = m.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    base = srgb(color) if isinstance(color, str) else tuple(color)
    bsdf.inputs['Base Color'].default_value = (*base, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Alpha'].default_value = alpha
    bsdf.inputs['Coat Weight'].default_value = coat
    if emission is not None:
        em = srgb(emission) if isinstance(emission, str) else tuple(emission)
        bsdf.inputs['Emission Color'].default_value = (*em, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    if texture:
        img_path = TEX_DIR / texture
        if img_path.exists():
            tex_node = nodes.new('ShaderNodeTexImage')
            img = bpy.data.images.load(str(img_path), check_existing=True)
            img.pack()
            tex_node.image = img
            links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    if alpha < 0.99 and hasattr(m, 'blend_method'):
        m.blend_method = 'BLEND'
    MAT_CACHE[name] = m
    return m


def make_empty(name, parent=None, loc=(0, 0, 0), rot_deg=(0, 0, 0), scale=(1, 1, 1)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    set_gltf_xform(obj, loc, rot_deg, scale)
    return obj


def finish_mesh(name, bm, material_obj, parent=None, smooth=True,
                loc=(0, 0, 0), rot_deg=(0, 0, 0), scale=(1, 1, 1), subsurf=0):
    bmesh.ops.transform(bm, matrix=GLTF_TO_BLENDER, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = smooth
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material_obj)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    set_gltf_xform(obj, loc, rot_deg, scale)
    if subsurf > 0:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = subsurf
        mod.render_levels = subsurf
    return obj


def make_metaball_mesh(name, balls, material_obj, parent=None, res=0.024,
                       threshold=0.58, flatten_y=None, loc=(0, 0, 0), rot_deg=(0, 0, 0), scale=(1, 1, 1)):
    """Create a single seamless organic mesh via Blender Metaballs (zero sphere seams!)."""
    mb = bpy.data.metaballs.new(name + '_MB')
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = threshold
    for (x, y, z, rx, ry, rz) in balls:
        el = mb.elements.new(type='ELLIPSOID')
        el.co = B(x, y, z)
        el.radius = 1.0
        el.size_x = rx
        el.size_y = rz
        el.size_z = ry
    mb_obj = bpy.data.objects.new(name + '_MBObj', mb)
    bpy.context.collection.objects.link(mb_obj)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = mb_obj.evaluated_get(depsgraph)
    mesh = bpy.data.meshes.new_from_object(eval_obj)
    bpy.data.objects.remove(mb_obj, do_unlink=True)
    bpy.data.metaballs.remove(mb)

    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Work in glTF coords for optional bottom flatten, then return to Blender coords
    bmesh.ops.transform(bm, matrix=BLENDER_TO_GLTF, verts=bm.verts)
    if flatten_y is not None:
        for v in bm.verts:
            if v.co.y < flatten_y + 0.03:
                v.co.y = flatten_y + (v.co.y - (flatten_y + 0.03)) * 0.14
    bmesh.ops.transform(bm, matrix=GLTF_TO_BLENDER, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material_obj)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    set_gltf_xform(obj, loc, rot_deg, scale)
    return obj


def bm_sphere(r=1.0, segs=28, rings=16, sx=1.0, sy=1.0, sz=1.0, offset=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    m = Matrix.Translation(Vector(offset)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def bm_box(sx=1.0, sy=1.0, sz=1.0, bevel=0.0, segs=2, offset=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
    if offset != (0, 0, 0):
        bmesh.ops.translate(bm, vec=Vector(offset), verts=bm.verts)
    return bm


def bm_cyl(r1=0.5, r2=0.5, h=1.0, segs=32, axis='Y', offset=(0, 0, 0), bevel=0.0, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h)
    if axis == 'Y':
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.radians(-90), 3, 'X'), verts=bm.verts)
    elif axis == 'X':
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.radians(90), 3, 'Y'), verts=bm.verts)
    if bevel > 0 and cap:
        cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.6]
        if cap_edges:
            bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    if offset != (0, 0, 0):
        bmesh.ops.translate(bm, vec=Vector(offset), verts=bm.verts)
    return bm


def bm_torus(major_r=0.5, minor_r=0.06, major_segs=40, minor_segs=14, axis='Z', offset=(0, 0, 0)):
    bm = bmesh.new()
    rings = []
    for i in range(major_segs):
        theta = (i / major_segs) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_segs):
            phi = (j / minor_segs) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            rr = major_r + minor_r * cp
            x, y, z = rr * ct, rr * st, minor_r * sp
            if axis == 'Y':
                v = Vector((x, z, y))
            elif axis == 'X':
                v = Vector((z, y, x))
            else:
                v = Vector((x, y, z))
            ring.append(bm.verts.new(v + Vector(offset)))
        rings.append(ring)
    for i in range(major_segs):
        r0, r1 = rings[i], rings[(i + 1) % major_segs]
        for j in range(minor_segs):
            jn = (j + 1) % minor_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    return bm


def bm_tube_curve(pts, radii, segs=16, oval_aspect=1.0, cap=True):
    """Sweep a smooth circular/elliptical tube along a 3D glTF polyline."""
    bm = bmesh.new()
    n = len(pts)
    vecs = [Vector(p) for p in pts]
    rings = []
    up_hint = Vector((0, 0, 1))
    prev_nrm = None
    for i, p in enumerate(vecs):
        if i == 0:
            tan = (vecs[1] - vecs[0]).normalized()
        elif i == n - 1:
            tan = (vecs[-1] - vecs[-2]).normalized()
        else:
            tan = (vecs[i + 1] - vecs[i - 1]).normalized()
        if prev_nrm is None:
            ref = Vector((1, 0, 0)) if abs(tan.dot(up_hint)) > 0.92 else up_hint
            nrm = tan.cross(ref).normalized()
        else:
            nrm = (prev_nrm - tan * prev_nrm.dot(tan))
            if nrm.length < 1e-5:
                nrm = tan.cross(Vector((1, 0, 0))).normalized()
            else:
                nrm.normalize()
        prev_nrm = nrm
        binrm = tan.cross(nrm).normalized()
        rad = radii[i] if isinstance(radii, (list, tuple)) else radii
        r1 = rad[0] if isinstance(rad, (list, tuple)) else rad
        r2 = rad[1] if isinstance(rad, (list, tuple)) else rad * oval_aspect
        ring = []
        for k in range(segs):
            a = (k / segs) * math.tau
            off = nrm * (math.cos(a) * r1) + binrm * (math.sin(a) * r2)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    if cap:
        c0 = bm.verts.new(vecs[0])
        c1 = bm.verts.new(vecs[-1])
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((c0, rings[0][kn], rings[0][k]))
            bm.faces.new((c1, rings[-1][k], rings[-1][kn]))
    return bm


def bm_arc_band(r_in, r_out, thickness, start_deg=0, end_deg=180, segs=24):
    """3D extruded circular arc ribbon in the XY plane (for Rainbow Monkey rainbow arcs!)."""
    bm = bmesh.new()
    hz = thickness * 0.5
    front_in, front_out, back_in, back_out = [], [], [], []
    for i in range(segs + 1):
        a = math.radians(start_deg + (end_deg - start_deg) * (i / segs))
        ca, sa = math.cos(a), math.sin(a)
        front_in.append(bm.verts.new((ca * r_in, sa * r_in, hz)))
        front_out.append(bm.verts.new((ca * r_out, sa * r_out, hz)))
        back_in.append(bm.verts.new((ca * r_in, sa * r_in, -hz)))
        back_out.append(bm.verts.new((ca * r_out, sa * r_out, -hz)))
    for i in range(segs):
        bm.faces.new((front_in[i], front_out[i], front_out[i + 1], front_in[i + 1]))
        bm.faces.new((back_in[i + 1], back_out[i + 1], back_out[i], back_in[i]))
        bm.faces.new((front_out[i], back_out[i], back_out[i + 1], front_out[i + 1]))
        bm.faces.new((back_in[i], front_in[i], front_in[i + 1], back_in[i + 1]))
    # End caps
    bm.faces.new((front_in[0], back_in[0], back_out[0], front_out[0]))
    bm.faces.new((front_out[-1], back_out[-1], back_in[-1], front_in[-1]))
    return bm


def bm_uv_quad(w, h, offset=(0, 0, 0)):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')
    hw, hh = w * 0.5, h * 0.5
    ox, oy, oz = offset
    verts = [
        bm.verts.new((ox - hw, oy - hh, oz)),
        bm.verts.new((ox + hw, oy - hh, oz)),
        bm.verts.new((ox + hw, oy + hh, oz)),
        bm.verts.new((ox - hw, oy + hh, oz)),
    ]
    f = bm.faces.new(verts)
    for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop[uv_layer].uv = uv
    return bm


def bm_uv_disc(r, segs=40, offset=(0, 0, 0), axis='Z'):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')
    ox, oy, oz = offset
    c = bm.verts.new((ox, oy, oz))
    ring = []
    for i in range(segs):
        a = (i / segs) * math.tau
        if axis == 'Y':
            ring.append(bm.verts.new((ox + math.cos(a) * r, oy, oz - math.sin(a) * r)))
        else:
            ring.append(bm.verts.new((ox + math.cos(a) * r, oy + math.sin(a) * r, oz)))
    for i in range(segs):
        v1, v2 = ring[i], ring[(i + 1) % segs]
        f = bm.faces.new((c, v1, v2))
        for loop in f.loops:
            p = loop.vert.co
            if axis == 'Y':
                loop[uv_layer].uv = (0.5 + (p.x - ox) / (2 * r), 0.5 - (p.z - oz) / (2 * r))
            else:
                loop[uv_layer].uv = (0.5 + (p.x - ox) / (2 * r), 0.5 + (p.y - oy) / (2 * r))
    return bm


def bm_cyl_plate(x_vals, y_bot, y_top, radius=0.40, thickness=0.036, z_shift=0.14):
    """Smooth quad-strip curved plate wrapped cleanly around a cylinder — Subsurf-ready!"""
    bm = bmesh.new()
    n = len(x_vals)
    top_out, bot_out, top_in, bot_in = [], [], [], []
    for i in range(n):
        th = x_vals[i] / radius
        sx, sz = math.sin(th), math.cos(th)
        r0, r1 = radius, radius - thickness
        top_out.append(bm.verts.new((r0 * sx, y_top[i], r0 * sz - radius + z_shift)))
        bot_out.append(bm.verts.new((r0 * sx, y_bot[i], r0 * sz - radius + z_shift)))
        top_in.append(bm.verts.new((r1 * sx, y_top[i], r1 * sz - radius + z_shift)))
        bot_in.append(bm.verts.new((r1 * sx, y_bot[i], r1 * sz - radius + z_shift)))
    for i in range(n - 1):
        bm.faces.new((bot_out[i], bot_out[i + 1], top_out[i + 1], top_out[i]))
        bm.faces.new((top_in[i], top_in[i + 1], bot_in[i + 1], bot_in[i]))
        bm.faces.new((top_out[i], top_out[i + 1], top_in[i + 1], top_in[i]))
        bm.faces.new((bot_in[i], bot_in[i + 1], bot_out[i + 1], bot_out[i]))
    bm.faces.new((bot_in[0], bot_out[0], top_out[0], top_in[0]))
    bm.faces.new((bot_out[-1], bot_in[-1], top_in[-1], top_out[-1]))
    return bm


# ==============================================================================
# 1. MF DOOM (Matthew — slap-vinyl)
#    Smooth Forged Gladiator Metal Mask on matte pedestal + 7" Vinyl inside Kraft Sleeve
#    with USPS Priority Mail Label 228 "DOOM" slap sticker stuck cleanly on the jacket!
# ==============================================================================
def build_prop_doom():
    root = make_empty('Prop_slap_vinyl')
    m_steel = mat('DoomSteel', '#c9d0d8', roughness=0.22, metallic=0.88, coat=0.26)
    m_steel_hi = mat('DoomSteelBright', '#e2e7ee', roughness=0.16, metallic=0.94, coat=0.32)
    m_dark = mat('DoomPedestal', '#171a18', roughness=0.68, metallic=0.15)
    m_shadow = mat('DoomEyeShadow', '#090a09', roughness=0.92)
    m_ruby = mat('DoomBrowRuby', '#b81d2c', roughness=0.14, metallic=0.15, coat=0.88)
    m_vinyl = mat('DoomVinyl', '#111312', roughness=0.18, metallic=0.06, coat=0.55)
    m_olive = mat('DoomOliveLabel', '#4f703b', roughness=0.45)
    m_kraft = mat('DoomKraftSleeve', '#b4956e', roughness=0.78)
    m_tag = mat('DoomPriorityTag', '#ffffff', roughness=0.40, texture='doom_sticker.png')

    # Solid stepped matte charcoal pedestal resting squarely on y = 0
    finish_mesh('DoomBaseLower', bm_cyl(0.48, 0.45, 0.055, segs=44, bevel=0.010, offset=(0, 0.028, 0)), m_dark, root)
    finish_mesh('DoomBaseUpper', bm_cyl(0.34, 0.31, 0.042, segs=44, bevel=0.008, offset=(0.10, 0.072, 0.03)), m_dark, root)
    finish_mesh('DoomStandRod', bm_cyl(0.034, 0.028, 0.46, segs=20, offset=(0.10, 0.30, -0.04)), m_dark, root)

    # Back-left: Grounded Kraft 7" Record Sleeve resting SOLIDLY on the pedestal + Vinyl + USPS 228 DOOM sticker!
    sleeve = make_empty('DoomSleeveGrp', root, loc=(-0.29, 0.275, -0.11), rot_deg=(-7, 16, 4))
    finish_mesh('DoomSleeveBody', bm_box(0.44, 0.44, 0.024, bevel=0.005), m_kraft, sleeve)
    finish_mesh('DoomVinylDisc', bm_cyl(0.205, 0.205, 0.012, segs=44, axis='Z', bevel=0.003, offset=(-0.12, 0.14, 0)), m_vinyl, sleeve)
    finish_mesh('DoomVinylGroove1', bm_torus(0.165, 0.0025, 44, 8, axis='Z', offset=(-0.12, 0.14, 0.006)), m_steel, sleeve)
    finish_mesh('DoomVinylGroove2', bm_torus(0.125, 0.0025, 44, 8, axis='Z', offset=(-0.12, 0.14, 0.006)), m_steel, sleeve)
    finish_mesh('DoomVinylLabel', bm_cyl(0.075, 0.075, 0.014, segs=28, axis='Z', offset=(-0.12, 0.14, 0)), m_olive, sleeve)
    finish_mesh('DoomVinylHole', bm_cyl(0.014, 0.014, 0.016, segs=14, axis='Z', offset=(-0.12, 0.14, 0)), m_dark, sleeve)
    finish_mesh('DoomSlapSticker', bm_uv_quad(0.33, 0.22, offset=(-0.02, -0.04, 0.014)),
                m_tag, sleeve, rot_deg=(0, 0, -6))

    # Forged Smooth Maximus Gladiator MF DOOM Mask mounted solidly on rod
    mask = make_empty('DoomMask', root, loc=(0.12, 0.56, 0.06), rot_deg=(-5, -14, 0))

    # Recessed slim shadow eye-backing tucked STRICTLY behind the eye slits (never visible under chin!)
    finish_mesh('DoomEyeBacking', bm_cyl_plate(
        [-0.24, -0.14, 0.0, 0.14, 0.24],
        [-0.08, -0.09, -0.07, -0.09, -0.08],
        [0.14, 0.14, 0.14, 0.14, 0.14],
        radius=0.34, thickness=0.02, z_shift=0.09), m_shadow, mask)

    # Smooth curved forged forehead crown plate (13 smooth quad columns, Subsurf 1)
    xs_fh = [-0.30 + i * (0.60 / 12) for i in range(13)]
    y_top_fh = [0.16 + 0.25 * math.cos(x / 0.30 * math.pi * 0.5) ** 0.72 for x in xs_fh]
    y_bot_fh = [0.06 + 0.06 * abs(x / 0.30) - 0.04 * (1 - abs(x / 0.30)) for x in xs_fh]
    finish_mesh('DoomForehead', bm_cyl_plate(xs_fh, y_bot_fh, y_top_fh, radius=0.39, thickness=0.038, z_shift=0.14),
                m_steel, mask, subsurf=1)

    # Forged central helmet vertical crest ridge + ruby forehead gem
    finish_mesh('DoomCrestRidge', bm_box(0.036, 0.28, 0.034, bevel=0.008, offset=(0, 0.24, 0.148)),
                m_steel_hi, mask, rot_deg=(-12, 0, 0))
    finish_mesh('DoomForeheadGem', bm_sphere(0.024, 16, 12, sx=0.85, sy=1.15, sz=0.65, offset=(0, 0.175, 0.168)),
                m_ruby, mask)

    # Sculpted stern V-brow plates arching cleanly over the angular eye cutouts
    for side in (-1, 1):
        xs_b = [side * (0.025 + i * 0.048) for i in range(7)]
        if side < 0:
            xs_b = list(reversed(xs_b))
        yt_b = [0.10 + 0.08 * (abs(x) / 0.31) - 0.04 * ((abs(x) / 0.31) ** 2) for x in xs_b]
        yb_b = [0.035 + 0.075 * (abs(x) / 0.31) - 0.06 * ((abs(x) / 0.31) ** 2) for x in xs_b]
        finish_mesh(f'DoomBrow_{"L" if side > 0 else "R"}',
                    bm_cyl_plate(xs_b, yb_b, yt_b, radius=0.41, thickness=0.036, z_shift=0.162),
                    m_steel_hi, mask, subsurf=1)

    # Sleek tapered forged nasal guard flowing cleanly from brow to nose tip
    bm_n = bmesh.new()
    v_top = bm_n.verts.new((0, 0.135, 0.166))
    v_peak = bm_n.verts.new((0, -0.02, 0.212))
    v_bot = bm_n.verts.new((0, -0.13, 0.168))
    v_tl = bm_n.verts.new((-0.038, 0.11, 0.145))
    v_tr = bm_n.verts.new((0.038, 0.11, 0.145))
    v_ml = bm_n.verts.new((-0.048, -0.025, 0.148))
    v_mr = bm_n.verts.new((0.048, -0.025, 0.148))
    v_bl = bm_n.verts.new((-0.022, -0.105, 0.145))
    v_br = bm_n.verts.new((0.022, -0.105, 0.145))
    for face in ((v_top, v_tl, v_ml, v_peak), (v_top, v_peak, v_mr, v_tr),
                 (v_peak, v_ml, v_bl, v_bot), (v_peak, v_bot, v_br, v_mr),
                 (v_tl, v_top, v_tr, v_mr, v_br, v_bot, v_bl, v_ml)):
        bm_n.faces.new(face)
    finish_mesh('DoomNose', bm_n, m_steel_hi, mask, smooth=False)

    # Iconic long curved sweeping gladiator cheek-fangs dropping past the jawline
    for side in (-1, 1):
        xs_c = [side * (0.095 + i * 0.038) for i in range(7)]
        if side < 0:
            xs_c = list(reversed(xs_c))
        yt_c, yb_c = [], []
        for x in xs_c:
            t = (abs(x) - 0.095) / (0.038 * 6)
            yt_c.append(-0.055 + 0.115 * (t ** 1.15))
            # Swoop smoothly down to iconic sharp cheek fang tip around t=0.45
            fang = math.exp(-((t - 0.38) / 0.34) ** 2)
            yb_c.append(-0.15 - 0.28 * fang + 0.05 * t)
        finish_mesh(f'DoomCheek_{"L" if side > 0 else "R"}',
                    bm_cyl_plate(xs_c, yb_c, yt_c, radius=0.385, thickness=0.038, z_shift=0.142),
                    m_steel, mask, subsurf=1)
        # Subtle forged helmet temple hinge bolts seated flush onto the mask sides
        finish_mesh(f'DoomTempleLug_{"L" if side > 0 else "R"}',
                    bm_cyl(0.036, 0.030, 0.042, segs=18, axis='X', bevel=0.006),
                    m_steel_hi, mask, loc=(side * 0.258, 0.08, 0.035))

    # Symmetrical forged brow rivets
    for rx, ry, rz in ((-0.20, 0.25, 0.098), (0.20, 0.25, 0.098), (-0.11, 0.31, 0.125), (0.11, 0.31, 0.125)):
        finish_mesh('DoomRivet', bm_sphere(0.014, 12, 8), m_steel_hi, mask, loc=(rx, ry, rz))
    return root


# ==============================================================================
# 2. Adventure Time x Moebius (Mood Junkie — ooo-dusk)
#    Seamless Metaball Land of Ooo Puffy Cloud + Illustrated Enchiridion +
#    Finn's Golden Scarlet Sword (BLADE-DOWN, black guard & ruby pommel UP!)
# ==============================================================================
def build_prop_adventure_time():
    root = make_empty('Prop_ooo_dusk')
    m_cloud = mat('OooCloud', '#f4f8fd', roughness=0.56, coat=0.05)
    m_leather = mat('EnchiridionLeather', '#8b5c3e', roughness=0.64)
    m_cover = mat('EnchiridionCover', '#ffffff', roughness=0.52, texture='enchiridion_cover.png')
    m_pages = mat('EnchiridionPages', '#f3e7c9', roughness=0.76)
    m_iron = mat('EnchiridionIron', '#474c58', roughness=0.42, metallic=0.65)
    m_gold = mat('ScarletGold', '#f2c428', roughness=0.26, metallic=0.72, coat=0.22)
    m_guard = mat('ScarletGuard', '#151a2e', roughness=0.40, metallic=0.38)
    m_grip = mat('ScarletGrip', '#3a3f4a', roughness=0.68)
    m_ruby = mat('ScarletRuby', '#e8222a', roughness=0.12, metallic=0.12, coat=0.90, emission='#c9161e', emission_strength=0.35)
    m_rib1 = mat('BookRibbonRed', '#8f2438', roughness=0.65)
    m_rib2 = mat('BookRibbonOrange', '#d46a2c', roughness=0.65)
    m_rib3 = mat('BookRibbonGreen', '#2d7a48', roughness=0.65)

    # 1) ONE seamless hand-sculpted Adventure Time / Moebius puffy cumulus cloud via Metaballs!
    cloud_balls = [
        (-0.37, 0.16, 0.00, 0.23, 0.19, 0.21),
        (-0.20, 0.25, 0.02, 0.27, 0.24, 0.24),
        (0.00, 0.28, -0.01, 0.30, 0.26, 0.26),
        (0.23, 0.23, 0.02, 0.26, 0.22, 0.23),
        (0.39, 0.15, -0.01, 0.21, 0.17, 0.19),
        (-0.14, 0.15, 0.13, 0.21, 0.17, 0.18),
        (0.14, 0.15, 0.12, 0.22, 0.17, 0.18),
        (-0.12, 0.16, -0.12, 0.21, 0.17, 0.18),
        (0.15, 0.16, -0.11, 0.21, 0.17, 0.17),
    ]
    make_metaball_mesh('OooCloudMesh', cloud_balls, m_cloud, root, res=0.024, threshold=0.56, flatten_y=0.015)

    # 2) The Enchiridion resting solidly on the upper-left billow of the cloud (matching enchiridion.png!)
    book = make_empty('Enchiridion', root, loc=(-0.15, 0.45, 0.04), rot_deg=(24, 18, 12))
    finish_mesh('BookPages', bm_box(0.32, 0.095, 0.41, bevel=0.008), m_pages, book)
    finish_mesh('BookCoverTop', bm_box(0.35, 0.022, 0.44, bevel=0.006, offset=(0, 0.052, 0)), m_leather, book)
    finish_mesh('BookCoverBot', bm_box(0.35, 0.022, 0.44, bevel=0.006, offset=(0, -0.052, 0)), m_leather, book)
    finish_mesh('BookSpine', bm_cyl(0.064, 0.064, 0.44, segs=18, axis='Z', offset=(-0.172, 0, 0)), m_leather, book)
    # Illustrated Enchiridion cover artwork facing cleanly upward on top cover
    cov_q = bm_uv_quad(0.33, 0.42, offset=(0.005, 0, 0))
    bmesh.ops.rotate(cov_q, matrix=Matrix.Rotation(math.radians(-90), 3, 'X'), verts=cov_q.verts)
    bmesh.ops.translate(cov_q, vec=Vector((0, 0.065, 0)), verts=cov_q.verts)
    finish_mesh('BookCoverArt', cov_q, m_cover, book)
    # 4 authentic dark-iron corner brackets + 2 side clasps (matching official show art!)
    for cx, cz in ((-0.135, -0.185), (0.142, -0.185), (-0.135, 0.185), (0.142, 0.185)):
        finish_mesh('BookIronCorner', bm_box(0.062, 0.028, 0.062, bevel=0.005, offset=(cx, 0.056, cz)), m_iron, book)
    finish_mesh('BookSideClasp', bm_box(0.036, 0.036, 0.072, bevel=0.005, offset=(0.165, 0.052, 0)), m_iron, book)
    # 3 colorful bookmark ribbons peeking cleanly out the bottom page edge!
    for rx, rmat in ((-0.09, m_rib1), (-0.01, m_rib2), (0.09, m_rib3)):
        finish_mesh('BookRibbon', bm_box(0.028, 0.006, 0.075, offset=(rx, -0.012, 0.23)), rmat, book, rot_deg=(12, 0, 0))

    # 3) Finn's Golden Sword *Scarlet* — DRIVEN BLADE-FIRST DOWN INTO THE CLOUD (matching scarlet.png!)
    # Blade runs along -Y (0 down to -0.52), Black Guard at y=0, Wrapped Grip + Ruby Pommel UP along +Y!
    sword = make_empty('ScarletSword', root, loc=(0.24, 0.56, 0.02), rot_deg=(-6, -12, -24))
    bm_bl = bmesh.new()
    # Chunky golden broadsword blade with subtle battle-notched silhouette extending DOWN (-Y) into cloud
    stations = [
        (0.0, 0.056, 0.018),
        (-0.14, 0.054, 0.017),
        (-0.18, 0.044, 0.016),  # iconic battle nick!
        (-0.22, 0.052, 0.016),
        (-0.38, 0.046, 0.014),
    ]
    s_rings = []
    for sy, sw, st in stations:
        s_rings.append([bm_bl.verts.new(p) for p in ((-sw, sy, 0), (0, sy, st), (sw, sy, 0), (0, sy, -st))])
    for i in range(len(s_rings) - 1):
        r0, r1 = s_rings[i], s_rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm_bl.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    v_tip = bm_bl.verts.new((0, -0.50, 0))
    for k in range(4):
        kn = (k + 1) % 4
        bm_bl.faces.new((s_rings[-1][k], s_rings[-1][kn], v_tip))
    bm_bl.faces.new(list(reversed(s_rings[0])))
    finish_mesh('SwordBlade', bm_bl, m_gold, sword, smooth=False)
    # Iconic thick dark-navy/black crossguard!
    finish_mesh('SwordGuard', bm_box(0.24, 0.058, 0.062, bevel=0.012, offset=(0, 0.025, 0)), m_guard, sword)
    # Ribbed charcoal wrapped leather grip sticking cleanly UP (rings centered on grip!)
    finish_mesh('SwordHilt', bm_cyl(0.028, 0.025, 0.16, segs=18, axis='Y', offset=(0, 0.125, 0)), m_grip, sword)
    for gy in (0.088, 0.126, 0.164):
        finish_mesh('SwordWrap', bm_torus(0.029, 0.007, 18, 8, axis='Y'), m_guard, sword, loc=(0, gy, 0), rot_deg=(0, 0, 14))
    # Iconic round black pommel with glowing bright red ruby jewel centered on both sides!
    finish_mesh('SwordPommel', bm_cyl(0.052, 0.052, 0.036, segs=24, axis='Z', bevel=0.010, offset=(0, 0.235, 0)), m_guard, sword)
    finish_mesh('SwordRubyF', bm_sphere(0.028, 16, 12, sx=1.0, sy=1.0, sz=0.55, offset=(0, 0.235, 0.018)), m_ruby, sword)
    finish_mesh('SwordRubyB', bm_sphere(0.028, 16, 12, sx=1.0, sy=1.0, sz=0.55, offset=(0, 0.235, -0.018)), m_ruby, sword)
    return root


# ==============================================================================
# 3. Chowder (Meticulous Discordance — chowder-swirl)
#    Chowder's iconic oversized cartoon 3-prong Fork & Serrated Butter Knife
#    floating side-by-side (refs/chowder-more/05-utensils-front.png) in cool
#    cel-steel blue with crisp cartoon dark-ink trim so they pop cleanly against
#    both the light stage card and dark themes!
# ==============================================================================
def _bm_profile_2d(poly_xy, thickness=0.048, bevel=0.012):
    """Extrude a closed 2D (x, y) cartoon silhouette along Z with soft rounded edges."""
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, -thickness * 0.5)) for (x, y) in poly_xy]
    face = bm.faces.new(verts)
    bmesh.ops.recalc_face_normals(bm, faces=[face])
    res = bmesh.ops.extrude_face_region(bm, geom=[face])
    top_verts = [g for g in res['geom'] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=Vector((0, 0, thickness)), verts=top_verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        rim_edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.7]
        if rim_edges:
            bmesh.ops.bevel(bm, geom=rim_edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    return bm


def build_prop_chowder():
    root = make_empty('Prop_chowder_swirl')
    m_cutlery = mat('ChowderCutlerySteel', '#9dbce8', roughness=0.26, metallic=0.34, coat=0.40)
    m_trim = mat('ChowderCutleryInk', '#24233b', roughness=0.52, metallic=0.15)

    # --- 1) Chowder's Chunky Cartoon 3-Prong Fork (left side, jaunty outward lean) ---
    fork = make_empty('ChowderFork', root, loc=(-0.22, 0.02, 0.02), rot_deg=(4, 10, 14))
    # Plump round cartoon pommel bulb at handle base
    finish_mesh('ForkPommel', bm_sphere(0.078, 20, 14, sx=1.0, sy=1.0, sz=0.44, offset=(0.0, 0.08, 0.0)), m_cutlery, fork)
    # Tapered handle neck
    finish_mesh('ForkHandle', bm_tube_curve([(0.0, 0.12, 0.0), (0.0, 0.28, 0.0), (0.0, 0.44, 0.0)],
                                            [0.030, 0.028, 0.042], segs=14, oval_aspect=0.52), m_cutlery, fork)
    # Rounded U-shaped fork shoulder/bowl cradling the 3 curved cartoon tines
    bowl_pts = [
        (-0.132, 0.56, 0.0), (-0.115, 0.47, 0.0), (-0.062, 0.435, 0.0),
        (0.0, 0.425, 0.0),
        (0.062, 0.435, 0.0), (0.115, 0.47, 0.0), (0.132, 0.56, 0.0),
    ]
    finish_mesh('ForkBowl', bm_tube_curve(bowl_pts, [0.036, 0.044, 0.048, 0.052, 0.048, 0.044, 0.036],
                                          segs=14, oval_aspect=0.55), m_cutlery, fork)
    # Left, tall center, and right plump rounded cartoon prongs!
    tine_l = [(-0.128, 0.52, 0.0), (-0.146, 0.64, 0.0), (-0.128, 0.74, 0.0), (-0.098, 0.80, 0.0)]
    tine_c = [(0.0, 0.46, 0.0), (0.0, 0.62, 0.0), (0.0, 0.75, 0.0), (0.0, 0.84, 0.0)]
    tine_r = [(0.128, 0.52, 0.0), (0.146, 0.64, 0.0), (0.128, 0.74, 0.0), (0.098, 0.80, 0.0)]
    for name, pts, rads in (
        ('ForkTineL', tine_l, [0.036, 0.032, 0.025, 0.015]),
        ('ForkTineC', tine_c, [0.038, 0.033, 0.026, 0.016]),
        ('ForkTineR', tine_r, [0.036, 0.032, 0.025, 0.015]),
    ):
        finish_mesh(name, bm_tube_curve(pts, rads, segs=14, oval_aspect=0.58), m_cutlery, fork)
    # Crisp dark cartoon outline rings around handle collar & pommel edge for stage readability
    finish_mesh('ForkNeckTrim', bm_torus(0.034, 0.008, 18, 8, axis='Y', offset=(0.0, 0.42, 0.0)), m_trim, fork)
    finish_mesh('ForkPommelTrim', bm_torus(0.079, 0.008, 24, 8, axis='Z', offset=(0.0, 0.08, 0.0)), m_trim, fork)

    # --- 2) Chowder's Chunky Cartoon Serrated Butter Knife (right side, playful tilt) ---
    knife = make_empty('ChowderKnife', root, loc=(0.24, 0.04, -0.02), rot_deg=(-4, -12, -15))
    # Iconic Chowder butter knife silhouette (flared paddle base -> slim bolster -> bumpy serrated left blade -> rounded top tip!)
    knife_poly = [
        (-0.056, 0.03),   # flared paddle base bottom-left
        (0.058, 0.03),    # flared paddle base bottom-right
        (0.068, 0.09),    # paddle flare right
        (0.044, 0.24),    # handle mid right
        (0.036, 0.35),    # bolster right
        (0.058, 0.42),    # straight blade spine lower-right
        (0.068, 0.62),    # straight blade spine mid-right
        (0.062, 0.80),    # straight blade spine upper-right
        (0.042, 0.855),   # rounded butter-knife tip right
        (0.002, 0.850),   # tip curve
        (-0.048, 0.795),  # upper serrated scallop 1
        (-0.082, 0.730),  # scallop 1 dip
        (-0.068, 0.700),  # serration notch 1
        (-0.104, 0.640),  # scallop 2 bulge
        (-0.086, 0.605),  # serration notch 2
        (-0.114, 0.540),  # broad lower-belly bulge
        (-0.102, 0.460),  # belly taper
        (-0.062, 0.390),  # heel of blade
        (-0.022, 0.355),  # bolster left
        (-0.036, 0.24),   # handle mid left
        (-0.064, 0.09),   # paddle flare left
    ]
    finish_mesh('KnifeBody', _bm_profile_2d(knife_poly, thickness=0.048, bevel=0.013), m_cutlery, knife)
    # Iconic dark cartoon blade detail lines from Chowder's reference drawing (vertical spine groove + 2 horizontal slash marks!)
    for z_side in (-1.0, 1.0):
        zz = z_side * 0.025
        finish_mesh('KnifeSpineLine', bm_tube_curve([(0.022, 0.44, zz), (0.026, 0.64, zz), (0.020, 0.79, zz)], 0.008, segs=8), m_trim, knife)
        finish_mesh('KnifeSlashA', bm_tube_curve([(-0.072, 0.72, zz), (-0.010, 0.75, zz)], 0.007, segs=8), m_trim, knife)
        finish_mesh('KnifeSlashB', bm_tube_curve([(-0.088, 0.635, zz), (-0.022, 0.665, zz)], 0.007, segs=8), m_trim, knife)
    finish_mesh('KnifeBolsterTrim', bm_torus(0.036, 0.008, 18, 8, axis='Y', offset=(0.006, 0.355, 0.0)), m_trim, knife)

    return root


# ==============================================================================
# 4. Gintama (People Who Make Good Impressions Usually Suck — last-call)
#    Sakata Gintoki's ACTUAL Tsuba-less Dark-Walnut Lake Toya Bokuto (洞爺湖 on handle!)
#    on refined curved Edo katana-kake + Faceted Izakaya Beer Mug with Handle & Frothy Foam!
# ==============================================================================
def build_prop_gintama():
    root = make_empty('Prop_last_call')
    m_lacquer = mat('EdoLacquer', '#1b1111', roughness=0.22, coat=0.45)
    m_gold_trim = mat('EdoGoldTrim', '#d4a644', roughness=0.28, metallic=0.82)
    m_walnut = mat('LakeToyaWalnut', '#7d5a3c', roughness=0.46, coat=0.08)
    m_kanji = mat('LakeToyaKanji', '#ffffff', roughness=0.44, texture='bokuto_kanji.png')
    m_glass = mat('IzakayaGlass', '#f8fcff', roughness=0.05, alpha=0.11, coat=0.95)
    m_beer = mat('IzakayaAmber', '#e08204', roughness=0.14, coat=0.55, emission='#c96d02', emission_strength=0.16)
    m_foam = mat('IzakayaFoam', '#fffaf0', roughness=0.66)

    # 1) Refined Traditional Curved Edo Katana-Kake (zero-clip U-cradles + gold inlay base!)
    finish_mesh('StandBaseLow', bm_box(0.88, 0.040, 0.24, bevel=0.008, offset=(-0.08, 0.020, -0.02)), m_lacquer, root)
    finish_mesh('StandGoldLine', bm_box(0.84, 0.008, 0.22, offset=(-0.08, 0.042, -0.02)), m_gold_trim, root)
    finish_mesh('StandBaseTop', bm_box(0.76, 0.026, 0.19, bevel=0.006, offset=(-0.08, 0.056, -0.02)), m_lacquer, root)
    finish_mesh('StandCrossbar', bm_box(0.56, 0.036, 0.032, bevel=0.006, offset=(-0.08, 0.16, -0.02)), m_lacquer, root)
    # Two sculpted upright posts with exact cradle height BELOW the curved bokuto!
    for sx, top_y in ((-0.34, 0.345), (0.18, 0.355)):
        pts_u = [(sx, 0.06, -0.02), (sx, 0.18, -0.02), (sx, top_y, -0.02)]
        finish_mesh('StandUpright', bm_tube_curve(pts_u, [(0.030, 0.034), (0.024, 0.028), (0.022, 0.026)], segs=14), m_lacquer, root)
        # Sculpted open U-cradle arms hugging front & back of the wood cleanly (never clipping!)
        for fz in (-0.038, 0.038):
            finish_mesh('StandCradleArm', bm_box(0.044, 0.052, 0.016, bevel=0.005, offset=(sx, top_y + 0.022, -0.02 + fz)), m_lacquer, root)

    # 2) Sakata Gintoki's ACTUAL Lake Toya Bokuto (洞爺湖木刀):
    #    100% pure dark walnut hardwood, ZERO tsuba (handguard), ZERO white wrap,
    #    thicker smooth oval wooden handle (tsuka) with bold '洞爺湖' burnt into the handle!
    sword = make_empty('LakeToyaBokuto', root, loc=(-0.06, 0.375, -0.02), rot_deg=(0, -8, 1.5))
    bm_b = bmesh.new()
    segs = 32
    rings = []
    for i in range(segs):
        t = i / (segs - 1)
        x = -0.68 + t * 1.44
        # Authentic gentle upward katana sori curve along blade, straighter along handle (t < 0.28)
        y = 0.095 * (max(0.0, t - 0.22) ** 2)
        if t < 0.27:
            # Smooth rounded-oval bare wooden handle (tsuka), slightly fuller than blade neck
            h_half = 0.036
            w_half = 0.023
            pts = [
                (x, y + h_half, 0),
                (x, y + h_half * 0.72, w_half * 0.86),
                (x, y, w_half),
                (x, y - h_half * 0.72, w_half * 0.86),
                (x, y - h_half, 0),
                (x, y - h_half * 0.72, -w_half * 0.86),
                (x, y, -w_half),
                (x, y + h_half * 0.72, -w_half * 0.86),
            ]
        else:
            # Classic hexagonal/octagonal bokuto blade with subtle shinogi spine ridge tapering to tip
            tb = (t - 0.27) / 0.73
            h_half = 0.033 * (1.0 - 0.24 * tb)
            w_half = 0.020 * (1.0 - 0.30 * tb)
            pts = [
                (x, y + h_half, 0),
                (x, y + h_half * 0.62, w_half * 0.84),
                (x, y + h_half * 0.10, w_half),
                (x, y - h_half * 0.52, w_half * 0.62),
                (x, y - h_half, 0),
                (x, y - h_half * 0.52, -w_half * 0.62),
                (x, y + h_half * 0.10, -w_half),
                (x, y + h_half * 0.62, -w_half * 0.84),
            ]
        rings.append([bm_b.verts.new(p) for p in pts])
    for i in range(segs - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(8):
            kn = (k + 1) % 8
            bm_b.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    # Rounded wooden kissaki tip & wooden pommel cap
    tip_v = bm_b.verts.new((0.795, 0.095 * (0.82 ** 2) + 0.008, 0))
    pom_v = bm_b.verts.new((-0.695, 0, 0))
    for k in range(8):
        kn = (k + 1) % 8
        bm_b.faces.new((rings[-1][k], rings[-1][kn], tip_v))
        bm_b.faces.new((rings[0][kn], rings[0][k], pom_v))
    finish_mesh('BokutoBody', bm_b, m_walnut, sword, smooth=True)

    # Iconic bold '洞 爺 湖' (Lake Toya) burnt right onto the front side of the BARE WOODEN HANDLE!
    finish_mesh('BokutoHandleKanji', bm_uv_quad(0.28, 0.056, offset=(-0.48, 0.0, 0.0245)), m_kanji, sword)

    # 3) Faceted Japanese Izakaya Beer Mug (jokki) with Curved Glass Handle & Frothy Metaball Foam!
    mug = make_empty('IzakayaMug', root, loc=(0.48, 0.0, 0.12), rot_deg=(0, -18, 0))
    # Thick crystal glass base disc
    finish_mesh('MugBase', bm_cyl(0.088, 0.090, 0.032, segs=14, bevel=0.006, offset=(0, 0.016, 0)), m_glass, mug, smooth=False)
    # Rich glowing golden-amber beer liquid core (bold, un-washed amber!)
    finish_mesh('MugBeer', bm_cyl(0.076, 0.084, 0.175, segs=24, offset=(0, 0.118, 0)), m_beer, mug)
    # Thin faceted open-top glass wall (outer hollow ring + crystal lip torus so amber shines vividly!)
    finish_mesh('MugGlassWall', bm_cyl(0.090, 0.100, 0.235, segs=14, offset=(0, 0.145, 0), cap=False), m_glass, mug, smooth=False)
    finish_mesh('MugRim', bm_torus(0.098, 0.008, 28, 10, axis='Y', offset=(0, 0.262, 0)), m_glass, mug)
    # Sturdy curved C-shaped glass beer-mug handle on right side!
    handle_pts = [
        (0.092, 0.215, 0), (0.148, 0.205, 0), (0.164, 0.145, 0),
        (0.150, 0.082, 0), (0.088, 0.070, 0),
    ]
    finish_mesh('MugHandle', bm_tube_curve(handle_pts, 0.016, segs=12), m_glass, mug)
    # Lush overflowing frothy white foam head via Metaballs!
    foam_balls = [
        (0.0, 0.235, 0.0, 0.096, 0.044, 0.096),
        (-0.045, 0.258, 0.03, 0.056, 0.042, 0.054),
        (0.042, 0.262, -0.02, 0.058, 0.046, 0.056),
        (0.0, 0.275, 0.01, 0.062, 0.044, 0.058),
        (-0.055, 0.230, 0.065, 0.036, 0.045, 0.032),  # cute foam drip over rim!
    ]
    make_metaball_mesh('MugFoamHead', foam_balls, m_foam, mug, res=0.014, threshold=0.56)
    return root


# ==============================================================================
# 5. Fullmetal Alchemist (Truth — transmutation)
#    ALPHONSE ELRIC'S ICONIC ARMOR HELMET (conical horn, sweeping white hair-plume,
#    glowing soul eyes, sawtooth visor teeth!) resting SOLIDLY on a Crimson
#    Human Transmutation Circle Stone Plinth + Glowing Philosopher's Stone & Flamel!
# ==============================================================================
def build_prop_fma():
    root = make_empty('Prop_transmutation')
    m_armor = mat('AlphonseSteel', '#9ba8bc', roughness=0.28, metallic=0.84, coat=0.20)
    m_armor_dark = mat('AlphonseSteelDark', '#556072', roughness=0.38, metallic=0.78)
    m_plume = mat('AlphonsePlume', '#eef2f7', roughness=0.34, metallic=0.18, coat=0.20)
    m_void = mat('AlphonseVoid', '#0a0b0e', roughness=0.95)
    m_soul = mat('AlphonseSoulEye', '#ff5260', roughness=0.10, emission='#ff4655', emission_strength=2.2)
    m_stone = mat('FmaObsidian', '#191a1f', roughness=0.62, metallic=0.12)
    m_circle = mat('FmaTransCircle', '#ffffff', roughness=0.42, texture='fma_transmutation.png')
    m_flamel = mat('FmaFlamelPlaque', '#ffffff', roughness=0.40, texture='fma_flamel.png')
    m_pstone = mat('PhilosopherStone', '#d91222', roughness=0.08, metallic=0.12, coat=0.95, emission='#c80e1c', emission_strength=0.95)
    m_wisp = mat('PhilosopherWisp', '#ff2a38', roughness=0.15, emission='#ff2432', emission_strength=1.4)

    # 1) Grounded Octagonal Obsidian Stone Pedestal with Crimson Transmutation Circle inlaid on TOP!
    finish_mesh('FmaPlinthBase', bm_cyl(0.46, 0.43, 0.075, segs=32, bevel=0.012, offset=(0, 0.038, 0)), m_stone, root)
    finish_mesh('FmaTransCircleTop', bm_uv_disc(0.41, segs=40, offset=(0, 0.077, 0), axis='Y'), m_circle, root)
    # Crimson Flamel Emblem Plaque mounted cleanly on front bevel of the plinth
    finish_mesh('FmaFlamelBack', bm_box(0.145, 0.145, 0.022, bevel=0.005),
                m_stone, root, loc=(-0.24, 0.085, 0.34), rot_deg=(-28, -28, 0))
    finish_mesh('FmaFlamelFace', bm_uv_quad(0.132, 0.132, offset=(0, 0, 0.012)),
                m_flamel, root, loc=(-0.24, 0.085, 0.34), rot_deg=(-28, -28, 0))

    # 2) ALPHONSE ELRIC'S ICONIC ARMOR HELMET resting solidly on y = 0.075 (ZERO floating!)
    helm = make_empty('AlphonseHelmet', root, loc=(-0.03, 0.075, -0.02), rot_deg=(0, -14, 0))

    # Ribbed armored neck gorget collar sitting squarely on the stone plinth
    finish_mesh('AlGorget', bm_cyl(0.24, 0.21, 0.12, segs=24, bevel=0.010, offset=(0, 0.06, 0)), m_armor_dark, helm)
    for k in range(-2, 3):
        finish_mesh('AlNeckVent', bm_box(0.016, 0.082, 0.024, offset=(k * 0.044, 0.06, 0.215)), m_void, helm)

    # Main medieval-kabuto helmet cranium dome + cheek armor skirts
    finish_mesh('AlCranium', bm_sphere(0.245, segs=32, rings=20, sx=0.96, sy=1.12, sz=1.08, offset=(0, 0.38, -0.01)), m_armor, helm)
    # Flared samurai/kabuto lower rear neck guard (shikoro)
    finish_mesh('AlBackGuard', bm_cyl(0.295, 0.245, 0.22, segs=24, bevel=0.010, offset=(0, 0.20, -0.04)), m_armor, helm)
    # Solid sculpted jawline / armored chin projecting slightly forward
    finish_mesh('AlChin', bm_box(0.27, 0.12, 0.24, bevel=0.028, offset=(0, 0.18, 0.12)), m_armor, helm)

    # Dark hollow interior faceplate shadow + TWO GLOWING SOUL EYES (clearly visible under brow!)
    finish_mesh('AlVisorVoid', bm_box(0.255, 0.095, 0.055, bevel=0.008, offset=(0, 0.345, 0.232)), m_void, helm)
    for side in (-1, 1):
        finish_mesh(f'AlEye_{"L" if side > 0 else "R"}',
                    bm_sphere(0.036, 16, 10, sx=1.24, sy=0.46, sz=0.38),
                    m_soul, helm, loc=(side * 0.068, 0.348, 0.258), rot_deg=(0, side * 10, side * -12))

    # Brow visor overhang plate cleanly ABOVE the glowing soul eyes (zero obstruction!)
    finish_mesh('AlBrowPlate', bm_box(0.30, 0.064, 0.14, bevel=0.016, offset=(0, 0.432, 0.195)),
                m_armor, helm, rot_deg=(6, 0, 0))
    # Cheek plates + twin horizontal cheek ventilation slits beneath each eye!
    finish_mesh('AlCheekMask', bm_box(0.29, 0.105, 0.12, bevel=0.020, offset=(0, 0.252, 0.205)), m_armor, helm)
    for side in (-1, 1):
        for vy in (0.274, 0.244):
            finish_mesh('AlCheekSlit', bm_box(0.058, 0.011, 0.022, offset=(side * 0.088, vy, 0.262)), m_void, helm)
        finish_mesh('AlEarBoss', bm_cyl(0.056, 0.048, 0.042, segs=18, axis='X', bevel=0.008, offset=(side * 0.235, 0.28, 0.02)), m_armor_dark, helm)

    # Centered jagged sawtooth "mouth/teeth" armor seam right across the front jaw!
    for k in range(-2, 3):
        finish_mesh('AlTooth', bm_cyl(0.020, 0.004, 0.032, segs=4, axis='Y'),
                    m_void, helm, loc=(k * 0.042, 0.202, 0.258), rot_deg=(0, 45, 0))

    # Iconic curved conical FOREHEAD HORN projecting proudly forward from the brow!
    horn_pts = [(0, 0.47, 0.21), (0, 0.505, 0.30), (0, 0.545, 0.385)]
    finish_mesh('AlForeheadHorn', bm_tube_curve(horn_pts, [0.050, 0.030, 0.007], segs=18), m_armor, helm, subsurf=1)

    # Iconic tall sweeping WHITE HAIR-PLUME ribbon arching proudly above the helmet and curling back!
    finish_mesh('AlPlumeSocket', bm_cyl(0.042, 0.034, 0.052, segs=16, offset=(0, 0.64, -0.02)), m_armor_dark, helm)
    plume_pts = [
        (0.0, 0.65, -0.02), (0.04, 0.78, -0.08), (0.12, 0.81, -0.20),
        (0.18, 0.68, -0.32), (0.18, 0.44, -0.38), (0.14, 0.20, -0.35),
    ]
    plume_rads = [(0.024, 0.036), (0.032, 0.050), (0.034, 0.056), (0.028, 0.048), (0.020, 0.036), (0.008, 0.015)]
    finish_mesh('AlHairPlume', bm_tube_curve(plume_pts, plume_rads, segs=14), m_plume, helm, subsurf=1)

    # 3) Glowing Smooth Blood-Crimson PHILOSOPHER'S STONE + smooth swirling crimson energy curls!
    ps = make_empty('PhilosopherStoneGrp', root, loc=(0.28, 0.165, 0.22), rot_deg=(12, -16, -14))
    finish_mesh('PStoneBody', bm_sphere(0.088, 24, 16, sx=0.76, sy=1.18, sz=0.68), m_pstone, ps)
    w1 = [(-0.095 * math.cos(t * math.pi), -0.04 + 0.15 * t, 0.03 * math.sin(t * math.pi)) for t in [i / 12 for i in range(13)]]
    w2 = [(0.095 * math.cos(t * math.pi), 0.04 - 0.15 * t, 0.03 * math.sin(t * math.pi)) for t in [i / 12 for i in range(13)]]
    finish_mesh('PStoneWisp1', bm_tube_curve(w1, [0.004 + 0.006 * math.sin(i / 12 * math.pi) for i in range(13)], segs=8), m_wisp, ps)
    finish_mesh('PStoneWisp2', bm_tube_curve(w2, [0.004 + 0.006 * math.sin(i / 12 * math.pi) for i in range(13)], segs=8), m_wisp, ps)
    return root


# ==============================================================================
# 6. Tower of God (Shinshu — flat-sunshine)
#    Cover-Accurate 3D Bong Bong (clean recessed smiling mouth, sparkle eyes,
#    sculpted tapered blue wing feathers, coral paddle) + Khun's Suspendium Lighthouse!
# ==============================================================================
def build_prop_tower_of_god():
    root = make_empty('Prop_flat_sunshine')
    m_yellow = mat('BongYellow', '#ffc818', roughness=0.28, coat=0.26)
    m_red = mat('BongRed', '#e4241c', roughness=0.26, coat=0.30)
    m_mouth_dark = mat('BongMouthDark', '#38090c', roughness=0.78)
    m_black = mat('BongEyeBlack', '#101014', roughness=0.12, coat=0.72)
    m_white = mat('BongEyeSpec', '#ffffff', roughness=0.08, emission='#ffffff', emission_strength=0.75)
    m_blush = mat('BongBlush', '#ff7b72', roughness=0.46)
    m_wing = mat('BongWingBlue', '#5b9eff', roughness=0.30, coat=0.22)
    m_meat = mat('ChickenLoveDrumstick', '#c9744f', roughness=0.42, coat=0.3)
    m_bone = mat('ChickenLoveBone', '#f3efe4', roughness=0.5)
    m_shinsu = mat('ShinsuGlass', '#6ec8ff', roughness=0.10, alpha=0.34, coat=0.88, emission='#4cb8ff', emission_strength=0.32)
    m_core = mat('ShinsuCore', '#d8f4ff', roughness=0.08, emission='#7ad8ff', emission_strength=1.6)
    m_ring = mat('ShinsuRing', '#8ce0ff', roughness=0.12, emission='#62cbff', emission_strength=1.2)
    m_frame = mat('LighthouseSteel', '#25354e', roughness=0.24, metallic=0.86)
    m_ripple = mat('ShinsuRipple', '#62b8ff', roughness=0.18, alpha=0.24, emission='#4ea8ff', emission_strength=0.45)

    # Subtle luminous translucent Shinsu ripple ring resting cleanly on y = 0.008
    finish_mesh('ShinsuAuraRing1', bm_torus(0.36, 0.010, 44, 10, axis='Y', offset=(0.04, 0.012, 0)), m_ripple, root)
    finish_mesh('ShinsuAuraRing2', bm_torus(0.22, 0.007, 36, 8, axis='Y', offset=(-0.14, 0.010, 0.04)), m_ripple, root)

    # 1) The Chicken Love Club mascot (the patch on Mule Love's jacket; the node keeps
    #    its old 'BongBong' name because src/hero.js animates it by that name).
    bb = make_empty('BongBong', root, loc=(-0.16, 0.44, 0.06), rot_deg=(-4, 10, -4))
    finish_mesh('BB_Body', bm_sphere(0.30, segs=32, rings=20, sx=0.98, sy=1.05, sz=0.88), m_yellow, bb)

    # 3 smooth beveled yellow crown spikes with glossy crimson triangular front inlays
    crown_specs = [
        (0.0, 0.32, 0.0, 0.0, 0.135, 0.21),
        (-0.20, 0.25, 0.0, 32.0, 0.108, 0.165),
        (0.20, 0.25, 0.0, -32.0, 0.108, 0.165),
    ]
    for idx, (cx, cy, cz, rz, rad, h) in enumerate(crown_specs):
        finish_mesh(f'BB_Crown_{idx}', bm_cyl(rad, 0.016, h, segs=4, axis='Y', bevel=0.006),
                    m_yellow, bb, loc=(cx, cy, cz), rot_deg=(0, 45, rz), scale=(1.0, 1.0, 0.56))
        finish_mesh(f'BB_CrownRed_{idx}', bm_cyl(rad * 0.60, 0.010, h * 0.62, segs=3, axis='Y'),
                    m_red, bb, loc=(cx, cy - 0.012, cz + 0.056), rot_deg=(0, 0, rz), scale=(1.0, 1.0, 0.28))

    # Glossy jet-black oval eyes WITH double sparkle catchlights + cute coral cheek blushes!
    for side in (-1, 1):
        ex = side * 0.095
        finish_mesh('BB_Eye', bm_sphere(0.044, 18, 12, sx=0.90, sy=1.10, sz=0.45, offset=(ex, 0.082, 0.246)), m_black, bb)
        finish_mesh('BB_EyeSpecBig', bm_sphere(0.013, 10, 8, offset=(ex - 0.012, 0.098, 0.264)), m_white, bb)
        finish_mesh('BB_EyeSpecTiny', bm_sphere(0.006, 8, 6, offset=(ex + 0.012, 0.068, 0.262)), m_white, bb)
        finish_mesh('BB_Blush', bm_sphere(0.038, 14, 10, sx=1.25, sy=0.68, sz=0.22, offset=(side * 0.175, 0.005, 0.225)), m_blush, bb)

    # CLEAN contoured happy mouth (FIXED black pill poke-through bug!):
    # Dark maroon recess strictly BEHIND the red lip contour, with cheeky curved tongue draping cleanly out!
    finish_mesh('BB_MouthInterior', bm_cyl(0.118, 0.118, 0.016, segs=24, axis='Z', offset=(0, -0.058, 0.258)),
                m_mouth_dark, bb, scale=(1.15, 0.56, 1.0))
    finish_mesh('BB_MouthLipRim', bm_torus(0.128, 0.022, 32, 12, axis='Z', offset=(0, -0.058, 0.268)),
                m_red, bb, scale=(1.15, 0.56, 0.65))
    # Smoothly curved red tongue draping cheekily down-right with subtle center crease!
    bm_t = bm_sphere(0.106, segs=24, rings=16, sx=0.72, sy=1.24, sz=0.30)
    for v in bm_t.verts:
        if v.co.y < 0:
            v.co.z += 0.042 * ((-v.co.y / 0.13) ** 1.2)
            v.co.x += 0.022 * (-v.co.y / 0.13)
        # Subtle center tongue dimple along front face
        if v.co.z > 0 and abs(v.co.x) < 0.022 and v.co.y > -0.07:
            v.co.z -= 0.008 * (1 - abs(v.co.x) / 0.022)
    finish_mesh('BB_Tongue', bm_t, m_red, bb, loc=(0.012, -0.145, 0.282), rot_deg=(16, 0, -10))

    # 3 Sculpted tapered curved sky-blue angel wing feathers (graceful blades, NOT hot-dog spheres!)
    wing_specs = [
        ([(0.24, 0.04, -0.02), (0.36, 0.11, -0.04), (0.48, 0.15, -0.06)], [(0.048, 0.020), (0.042, 0.016), (0.010, 0.006)]),
        ([(0.25, -0.03, -0.02), (0.39, -0.01, -0.04), (0.52, -0.02, -0.06)], [(0.046, 0.018), (0.040, 0.015), (0.010, 0.006)]),
        ([(0.24, -0.10, -0.02), (0.35, -0.13, -0.04), (0.45, -0.17, -0.06)], [(0.042, 0.016), (0.034, 0.014), (0.009, 0.005)]),
    ]
    for idx, (pts, rads) in enumerate(wing_specs):
        finish_mesh(f'BB_WingFeather_{idx}', bm_tube_curve(pts, rads, segs=14), m_wing, bb, subsurf=1)

    # Stubby yellow paw holding a chicken drumstick (the Chicken Love Club mascot on
    # Mule Love's jacket): white bone with knuckle ends, a plump roasted meat end.
    finish_mesh('BB_Hand', bm_sphere(0.088, 18, 12, sx=1.12, sy=0.95, sz=0.84, offset=(-0.31, -0.12, 0.06)), m_yellow, bb)
    finish_mesh('BB_DrumstickBone', bm_cyl(0.022, 0.022, 0.16, segs=14, axis='Y'),
                m_bone, bb, loc=(-0.33, -0.10, 0.08), rot_deg=(0, 0, 20))
    for kx in (-0.022, 0.022):
        finish_mesh('BB_DrumstickKnuckle', bm_sphere(0.026, 12, 8), m_bone, bb, loc=(-0.30 + kx, -0.19, 0.08))
    finish_mesh('BB_DrumstickMeat', bm_sphere(0.09, 20, 14, sx=0.85, sy=1.25, sz=0.85),
                m_meat, bb, loc=(-0.38, 0.05, 0.08), rot_deg=(0, 0, 20))

    # 2) Khun Aguero Agnis's Floating Suspendium Lighthouse Cube (clear of Bong Bong's blue wing!)
    lh = make_empty('KhunLighthouse', root, loc=(0.45, 0.58, -0.06), rot_deg=(24, -30, 16))
    s = 0.28
    finish_mesh('LH_Cube', bm_box(s, s, s, bevel=0.016), m_shinsu, lh)
    finish_mesh('LH_Core', bm_sphere(0.068, 20, 14), m_core, lh)
    finish_mesh('LH_HoloRing1', bm_torus(0.112, 0.006, 32, 8, axis='Y'), m_ring, lh, rot_deg=(28, 0, 22))
    finish_mesh('LH_HoloRing2', bm_torus(0.095, 0.005, 32, 8, axis='X'), m_ring, lh, rot_deg=(-32, 18, 0))
    hs = s * 0.506
    bar_r = 0.015
    for a in (-hs, hs):
        for b in (-hs, hs):
            finish_mesh('LH_BarX', bm_box(s + bar_r, bar_r, bar_r, offset=(0, a, b)), m_frame, lh)
            finish_mesh('LH_BarY', bm_box(bar_r, s + bar_r, bar_r, offset=(a, 0, b)), m_frame, lh)
            finish_mesh('LH_BarZ', bm_box(bar_r, bar_r, s + bar_r, offset=(a, b, 0)), m_frame, lh)
    # Crisp chamfered corner cubes on all 8 Lighthouse vertices
    for cx in (-hs, hs):
        for cy in (-hs, hs):
            for cz in (-hs, hs):
                finish_mesh('LH_Corner', bm_box(0.030, 0.030, 0.030, bevel=0.005, offset=(cx, cy, cz)), m_frame, lh)
    return root


# ==============================================================================
# 7. Codename: Kids Next Door (Music To Rot To — tv-left-on)
#    ICONIC KND RAINBOW MONKEYS PLUSH PAIR (exact fidelity to Numbuh 3's show art!):
#    Coral-Pink/Red Rainbow Monkey + Companion Sky-Blue Rainbow Monkey snuggled beside it,
#    each with big round monkey ears, pastel muzzle, wide happy U-smile, curly monkey tail,
#    and the UNMISTAKABLE 5-BAND RAINBOW ARC ON A STEM ON TOP OF ITS HEAD!
# ==============================================================================
def build_single_rainbow_monkey(prefix, parent, fur_hex, muzzle_hex, belly_hex,
                                loc=(0, 0, 0), rot_deg=(0, 0, 0), scale=(1, 1, 1)):
    rm = make_empty(prefix, parent, loc=loc, rot_deg=rot_deg, scale=scale)
    m_fur = mat(f'{prefix}_Fur', fur_hex, roughness=0.72, coat=0.04)
    m_muzzle = mat(f'{prefix}_Muzzle', muzzle_hex, roughness=0.68)
    m_belly = mat(f'{prefix}_Belly', belly_hex, roughness=0.70)
    m_nose = mat('RM_PinkNose', '#f47ea8', roughness=0.38, coat=0.22)
    m_eye = mat('RM_EyeBlack', '#101014', roughness=0.14, coat=0.70)
    m_spec = mat('RM_EyeSpec', '#ffffff', roughness=0.08, emission='#ffffff', emission_strength=0.7)
    m_smile = mat('RM_SmileDark', '#1c1418', roughness=0.45)
    m_stem = mat('RM_RainbowStem', '#362d38', roughness=0.52)

    # Plump sitting plush body + cute oval lighter belly patch
    finish_mesh(f'{prefix}_Torso', bm_sphere(0.22, segs=28, rings=18, sx=0.96, sy=1.08, sz=0.90, offset=(0, 0.21, 0)), m_fur, rm)
    finish_mesh(f'{prefix}_Belly', bm_sphere(0.155, segs=22, rings=14, sx=0.90, sy=0.95, sz=0.45, offset=(0, 0.20, 0.145)), m_belly, rm)

    # Cute sitting stubby plush legs & cheerful outstretched plush arms with pastel paw pads
    for side in (-1, 1):
        # Sitting feet resting flat on y = 0
        finish_mesh(f'{prefix}_Leg_{side}', bm_sphere(0.095, 18, 12, sx=0.92, sy=0.78, sz=1.35),
                    m_fur, rm, loc=(side * 0.135, 0.072, 0.12), rot_deg=(0, side * -18, 0))
        finish_mesh(f'{prefix}_FootPad_{side}', bm_sphere(0.068, 14, 10, sx=0.86, sy=0.72, sz=0.35),
                    m_muzzle, rm, loc=(side * 0.165, 0.072, 0.228), rot_deg=(0, side * -18, 0))
        # Cute stubby plush arms raised playfully out to the sides
        finish_mesh(f'{prefix}_Arm_{side}', bm_sphere(0.082, 18, 12, sx=1.35, sy=0.82, sz=0.82),
                    m_fur, rm, loc=(side * 0.23, 0.28, 0.06), rot_deg=(0, side * -12, side * 18))
        finish_mesh(f'{prefix}_Paw_{side}', bm_sphere(0.056, 14, 10, sx=0.95, sy=0.82, sz=0.82),
                    m_muzzle, rm, loc=(side * 0.315, 0.305, 0.085))

    # Big playful curly upturned monkey tail swept smoothly behind & up to the side!
    tail_pts = [
        (0.0, 0.12, -0.17), (0.14, 0.16, -0.22), (0.28, 0.28, -0.18),
        (0.35, 0.44, -0.10), (0.30, 0.56, -0.06), (0.21, 0.54, -0.05),
    ]
    finish_mesh(f'{prefix}_Tail', bm_tube_curve(tail_pts, [0.036, 0.034, 0.032, 0.030, 0.028, 0.024], segs=12),
                m_fur, rm, subsurf=1)

    # Oversized round plush Rainbow Monkey head!
    head = make_empty(f'{prefix}_Head', rm, loc=(0, 0.50, 0.02), rot_deg=(-4, 0, 0))
    finish_mesh(f'{prefix}_HeadBall', bm_sphere(0.245, segs=30, rings=20, sx=1.06, sy=0.96, sz=0.96), m_fur, head)

    # HUGE signature flat-round monkey side ears with pastel inner ear circles (matching 3rainbowmky.jpg!)
    for side in (-1, 1):
        finish_mesh(f'{prefix}_EarOuter_{side}', bm_cyl(0.135, 0.135, 0.058, segs=26, axis='Z', bevel=0.024),
                    m_fur, head, loc=(side * 0.275, 0.04, -0.02), rot_deg=(0, side * -12, 0))
        finish_mesh(f'{prefix}_EarInner_{side}', bm_cyl(0.082, 0.082, 0.022, segs=22, axis='Z', bevel=0.008),
                    m_muzzle, head, loc=(side * 0.275, 0.04, 0.008), rot_deg=(0, side * -12, 0))

    # Signature pastel lower-face / muzzle mask (rounded heart-like wide oval across lower face)
    finish_mesh(f'{prefix}_Muzzle', bm_sphere(0.185, segs=26, rings=16, sx=1.18, sy=0.76, sz=0.52, offset=(0, -0.058, 0.162)),
                m_muzzle, head)
    # Cute glossy oval pink monkey nose right in the center of the muzzle!
    finish_mesh(f'{prefix}_Nose', bm_sphere(0.038, 16, 12, sx=1.22, sy=0.78, sz=0.55, offset=(0, -0.015, 0.256)),
                m_nose, head)

    # Wide joyful smooth cartoon U-smile curved cleanly across the lower muzzle!
    smile_pts = []
    for i in range(13):
        t = (i / 12.0) * 2.0 - 1.0  # -1..+1
        sx = t * 0.118
        sy = -0.102 + 0.062 * (t * t)
        sz = 0.252 - 0.030 * (t * t)
        smile_pts.append((sx, sy, sz))
    finish_mesh(f'{prefix}_Smile', bm_tube_curve(smile_pts, 0.011, segs=10), m_smile, head)

    # Iconic tall vertical glossy black oval cartoon eyes + bright sparkle highlights!
    for side in (-1, 1):
        finish_mesh(f'{prefix}_Eye_{side}', bm_sphere(0.044, 16, 12, sx=0.64, sy=1.42, sz=0.45),
                    m_eye, head, loc=(side * 0.074, 0.068, 0.214), rot_deg=(-8, side * 14, 0))
        finish_mesh(f'{prefix}_EyeSpec_{side}', bm_sphere(0.012, 10, 8),
                    m_spec, head, loc=(side * 0.074 - 0.008, 0.092, 0.234))

    # THE SIGNATURE KND DETAIL: 5-band Rainbow Arc perched on a thin antenna-stem right on top of the head!
    rb = make_empty(f'{prefix}_HeadRainbow', head, loc=(0, 0.225, 0.01), rot_deg=(0, 0, -6))
    finish_mesh(f'{prefix}_RainbowStem', bm_cyl(0.012, 0.012, 0.13, segs=12, axis='Y', offset=(0, 0.065, 0)), m_stem, rb)
    bands = [
        ('Red', '#ff3338', 0.145, 0.170),
        ('Orange', '#ff9422', 0.122, 0.147),
        ('Yellow', '#ffe22b', 0.099, 0.124),
        ('Green', '#36d658', 0.076, 0.101),
        ('Blue', '#3498ff', 0.054, 0.078),
    ]
    for bname, bhex, r_in, r_out in bands:
        mb = mat(f'RM_Band_{bname}', bhex, roughness=0.28, coat=0.25, emission=bhex, emission_strength=0.12)
        finish_mesh(f'{prefix}_Arc_{bname}',
                    bm_arc_band(r_in, r_out, 0.036, start_deg=8, end_deg=172, segs=22),
                    mb, rb, loc=(0, 0.095, 0))
    return rm


def build_prop_knd():
    root = make_empty('Prop_tv_left_on')
    # Pair of adorable KND Rainbow Monkeys snuggled happily together (exact tribute to Numbuh 3's plushies!)
    # 1) Hero Coral-Red / Hot-Pink Rainbow Monkey sitting slightly left
    build_single_rainbow_monkey(
        'RM_Pink', root,
        fur_hex='#ee4878', muzzle_hex='#ffdce6', belly_hex='#ffbdd2',
        loc=(-0.15, 0.0, 0.02), rot_deg=(0, 12, 0), scale=(0.92, 0.92, 0.92),
    )
    # 2) Companion Sky-Blue Rainbow Monkey snuggled happily to the right-front!
    build_single_rainbow_monkey(
        'RM_Blue', root,
        fur_hex='#3c9eff', muzzle_hex='#d8f0ff', belly_hex='#a8dcff',
        loc=(0.28, 0.0, 0.08), rot_deg=(0, -18, 0), scale=(0.68, 0.68, 0.68),
    )
    return root


# ==============================================================================
# 8. Super Mario 64 / Princess Peach (Tune In — castle-baile)
#    Plump Smooth Radiant Golden Power Star (zero eye-clipping!) hovering over
#    Princess Peach's Regal Gold Crown resting solidly on a Crimson Velvet Cushion!
# ==============================================================================
def build_prop_mario64():
    root = make_empty('Prop_castle_baile')
    m_star = mat('SM64PowerStarGold', '#ffd224', roughness=0.20, metallic=0.58, coat=0.40, emission='#ffbf12', emission_strength=0.18)
    m_crown = mat('PeachCrownGold', '#f8c22c', roughness=0.22, metallic=0.78, coat=0.30)
    m_eye = mat('SM64StarEye', '#101014', roughness=0.12, coat=0.75)
    m_spec = mat('SM64StarSpec', '#ffffff', roughness=0.06, emission='#ffffff', emission_strength=0.80)
    m_sapphire = mat('CrownSapphire', '#2466fa', roughness=0.10, metallic=0.18, coat=0.95)
    m_ruby = mat('CrownRuby', '#f24486', roughness=0.10, metallic=0.18, coat=0.95)
    m_velvet = mat('RoyalVelvet', '#8c162c', roughness=0.76, coat=0.04)
    m_cord = mat('RoyalGoldCord', '#e8ba42', roughness=0.34, metallic=0.72)

    # 1) Plush Royal Crimson Velvet Display Cushion resting solidly on y = 0
    cushion = make_empty('RoyalCushion', root)
    bm_pil = bm_box(0.58, 0.145, 0.58, bevel=0.056, segs=3, offset=(0, 0.072, 0))
    for v in bm_pil.verts:
        r2 = (v.co.x / 0.29) ** 2 + (v.co.z / 0.29) ** 2
        if v.co.y > 0.08:
            v.co.y += 0.038 * max(0.0, 1.0 - r2 * 0.72)
    finish_mesh('CushionBody', bm_pil, m_velvet, cushion, subsurf=1)
    cord_pts = [(-0.272, 0.070, -0.272), (0.272, 0.070, -0.272), (0.272, 0.070, 0.272), (-0.272, 0.070, 0.272), (-0.272, 0.070, -0.272)]
    finish_mesh('CushionCord', bm_tube_curve(cord_pts, 0.012, segs=10, cap=False), m_cord, cushion)
    for tx in (-0.276, 0.276):
        for tz in (-0.276, 0.276):
            finish_mesh('CushionTassel', bm_sphere(0.028, 12, 8, sx=1.1, sy=0.85, sz=1.1, offset=(tx, 0.048, tz)), m_cord, cushion)

    # 2) Regal Smooth Princess Peach Crown resting squarely on the velvet pillow (y = 0.14)
    crown = make_empty('PeachCrown', root, loc=(0, 0.145, 0), rot_deg=(0, 15, 0))
    # Thick rolled golden torus base molding rim
    finish_mesh('CrownBaseRim', bm_torus(0.228, 0.022, 36, 12, axis='Y', offset=(0, 0.016, 0)), m_crown, crown)
    # Smooth 32-segment curved scalloped golden crown wall with 4 graceful sweeping royal peaks!
    bm_c = bmesh.new()
    segs = 32
    r_bot, r_top, wall = 0.228, 0.285, 0.028
    b_out, t_out, b_in, t_in = [], [], [], []
    for i in range(segs):
        a = (i / segs) * math.tau
        # Smooth sweeping 4-peak sinusoidal scallop profile!
        peak = 0.145 * ((0.5 + 0.5 * math.cos(a * 4)) ** 1.65)
        h_top = 0.145 + peak
        ca, sa = math.cos(a), math.sin(a)
        b_out.append(bm_c.verts.new((ca * r_bot, 0.014, sa * r_bot)))
        t_out.append(bm_c.verts.new((ca * r_top, h_top, sa * r_top)))
        b_in.append(bm_c.verts.new((ca * (r_bot - wall), 0.014, sa * (r_bot - wall))))
        t_in.append(bm_c.verts.new((ca * (r_top - wall), h_top, sa * (r_top - wall))))
    for i in range(segs):
        j = (i + 1) % segs
        bm_c.faces.new((b_out[i], b_out[j], t_out[j], t_out[i]))
        bm_c.faces.new((b_in[j], b_in[i], t_in[i], t_in[j]))
        bm_c.faces.new((t_out[i], t_out[j], t_in[j], t_in[i]))
        bm_c.faces.new((b_in[i], b_in[j], b_out[j], b_out[i]))
    finish_mesh('CrownBody', bm_c, m_crown, crown, smooth=True)
    # 4 golden pearl finials topping the 4 royal crown peaks + 4 gold bezel-set oval Sapphire/Ruby jewels!
    for k in range(4):
        a = k * (math.pi * 0.5)
        ca, sa = math.cos(a), math.sin(a)
        finish_mesh(f'CrownFinial_{k}', bm_sphere(0.022, 14, 10, offset=(ca * (r_top - 0.012), 0.302, sa * (r_top - 0.012))), m_crown, crown)
        gem_mat = m_sapphire if k % 2 == 1 else m_ruby
        yaw_deg = math.degrees(math.atan2(ca, sa))
        finish_mesh(f'CrownBezel_{k}', bm_torus(0.048, 0.012, 24, 10, axis='Z'),
                    m_crown, crown, loc=(ca * 0.256, 0.105, sa * 0.256), rot_deg=(0, yaw_deg, 0), scale=(0.86, 1.16, 0.85))
        finish_mesh(f'CrownGem_{k}', bm_sphere(0.046, 16, 12, sx=0.80, sy=1.10, sz=0.58),
                    gem_mat, crown, loc=(ca * 0.264, 0.105, sa * 0.264), rot_deg=(0, yaw_deg, 0))

    # 3) Plump Smooth Radiant Golden Power Star (exact match to powerstar.png!) hovering above the crown!
    # Keep node name 'N64PowerStar' so hero.js animates its gentle spin & float!
    star = make_empty('N64PowerStar', root, loc=(0.0, 0.72, 0.0), rot_deg=(-4, -10, 4))
    bm_s = bmesh.new()
    outer_r, inner_r, depth = 0.39, 0.168, 0.155
    v_f = bm_s.verts.new((0, 0, depth))
    v_b = bm_s.verts.new((0, 0, -depth))
    mid_f, mid_b, perim = [], [], []
    for i in range(10):
        a = math.radians(90 + i * 36)
        r = outer_r if i % 2 == 0 else inner_r
        rm = r * 0.54
        dz = depth * (0.58 if i % 2 == 0 else 0.76)
        ca, sa = math.cos(a), math.sin(a)
        perim.append(bm_s.verts.new((ca * r, sa * r, 0)))
        mid_f.append(bm_s.verts.new((ca * rm, sa * rm, dz)))
        mid_b.append(bm_s.verts.new((ca * rm, sa * rm, -dz)))
    for i in range(10):
        j = (i + 1) % 10
        bm_s.faces.new((v_f, mid_f[i], mid_f[j]))
        bm_s.faces.new((mid_f[i], perim[i], perim[j], mid_f[j]))
        bm_s.faces.new((v_b, mid_b[j], mid_b[i]))
        bm_s.faces.new((mid_b[j], perim[j], perim[i], mid_b[i]))
    finish_mesh('PowerStarMesh', bm_s, m_star, star, smooth=True, subsurf=1)

    # Cleanly contoured glossy vertical oval Power Star eyes on both front & back faces (ZERO clipping!)
    for side in (1, -1):
        for ex in (-0.062, 0.062):
            tilt_y = -side * (16 if ex > 0 else -16)
            finish_mesh('StarEye', bm_sphere(0.034, 18, 12, sx=0.58, sy=1.78, sz=0.38),
                        m_eye, star, loc=(ex, 0.025, side * 0.122), rot_deg=(0, tilt_y, 0))
            finish_mesh('StarSpec', bm_sphere(0.011, 10, 8, sx=0.85, sy=1.35, sz=0.5),
                        m_spec, star, loc=(ex - 0.004 * side, 0.056, side * 0.136), rot_deg=(0, tilt_y, 0))
    return root


def render_previews(roots):
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 460
    scene.render.resolution_y = 460
    scene.render.film_transparent = False
    world = bpy.data.worlds.new('PreviewWorld')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.86, 0.89, 0.92, 1.0)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.85

    cam_data = bpy.data.cameras.new('PreviewCam')
    cam_data.lens = 56
    cam = bpy.data.objects.new('PreviewCam', cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    def add_light(name, loc, energy, color=(1, 1, 1), size=2.2):
        ld = bpy.data.lights.new(name, type='AREA')
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = B(*loc)
        direction = B(0, 0.44, 0) - lo.location
        lo.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    add_light('Key', (-2.4, 2.8, 3.4), 190, (1.0, 0.98, 0.95), 2.5)
    add_light('Fill', (2.8, 1.6, 2.6), 85, (0.92, 0.96, 1.0), 3.0)
    add_light('Rim', (0.6, 2.5, -2.6), 145, (1.0, 1.0, 1.0), 2.0)

    cam.location = B(0.24, 0.72, 2.48)
    cam.rotation_euler = (B(0.0, 0.44, 0.0) - cam.location).to_track_quat('-Z', 'Y').to_euler()

    for r in roots:
        for other in roots:
            hide = other is not r
            other.hide_render = hide
            for ch in other.children_recursive:
                ch.hide_render = hide
        scene.render.filepath = str(PREVIEW_DIR / f'{r.name}.png')
        bpy.ops.render.render(write_still=True)

    for r in roots:
        r.hide_render = False
        for ch in r.children_recursive:
            ch.hide_render = False
    bpy.data.objects.remove(cam, do_unlink=True)
    for obj in list(bpy.data.objects):
        if obj.type == 'LIGHT':
            bpy.data.objects.remove(obj, do_unlink=True)


def main():
    reset_scene()
    roots = [
        build_prop_doom(),
        build_prop_adventure_time(),
        build_prop_chowder(),
        build_prop_gintama(),
        build_prop_fma(),
        build_prop_tower_of_god(),
        build_prop_knd(),
        build_prop_mario64(),
    ]
    if '--preview' in ARGS:
        render_previews(roots)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT),
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=86,
    )
    print(f'PLAYLIST_PROPS_V2_EXPORTED {OUTPUT} ({OUTPUT.stat().st_size:,} bytes) props={[r.name for r in roots]}')


if __name__ == '__main__':
    main()
