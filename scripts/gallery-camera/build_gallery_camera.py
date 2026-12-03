"""Gallery camera: compact retro rangefinder for the Portfolio photo gallery.

Reproducible, isolated build. Two ways to run:

  1. Through the live Blender MCP bridge (how the shipped asset was made):
       blender -b --factory-startup --online-mode --python scripts/gallery-camera/start_bridge.py -- --port 9877
       python scripts/gallery-camera/mcp_call.py scripts/gallery-camera/run_via_mcp.py
  2. Standalone:
       blender -b --factory-startup --python scripts/gallery-camera/build_gallery_camera.py

Never opens or saves any existing .blend. Everything lives in a fresh empty
homefile inside a throwaway background process.

Conventions (Blender side): X = camera width (right), Z = up, lens points -Y.
glTF export (+Y up) therefore gives: front/lens = +Z, up = +Y, width = X,
which faces a default Three.js camera looking down -Z.
"""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

REPO = Path(__file__).resolve().parents[2]

GLB_PATH = REPO / "assets" / "gallery-camera.glb"
WEBP_PATH = REPO / "assets" / "gallery-camera.webp"
PREVIEW_DIR = REPO / "scripts" / "gallery-camera" / "previews"

LENS_SEGS = 64      # even, for knurling
DIAL_SEGS = 32

# ----------------------------------------------------------------------------
# Scene + materials
# ----------------------------------------------------------------------------

MAT_SPECS = [
    # name, base color (linear-ish sRGB hex), roughness, metallic
    ("MAT_SatinMetal", "#c9c9c4", 0.30, 1.0),
    ("MAT_Leatherette", "#151515", 0.78, 0.0),
    ("MAT_SatinBlack", "#1b1b1d", 0.40, 0.0),
    ("MAT_LensGlass", "#121a36", 0.04, 0.0),
    ("MAT_Frosted", "#d8d6cf", 0.55, 0.0),
    ("MAT_WarmAccent", "#d98a52", 0.30, 1.0),
]
METAL, LEATHER, BLACK, GLASS, FROST, WARM = range(len(MAT_SPECS))


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def reset_isolated_scene():
    bpy.ops.wm.read_homefile(use_empty=True, use_factory_startup=True)
    scene = bpy.context.scene
    scene.name = "GalleryCamera_Isolated"
    scene.unit_settings.system = "METRIC"
    coll = bpy.data.collections.new("COL_GalleryCamera")
    scene.collection.children.link(coll)
    return scene, coll


def make_materials():
    mats = []
    for name, col, rough, metal in MAT_SPECS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        rgb = hex_rgb(col)
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        m.diffuse_color = (*rgb, 1.0)
        m.roughness = rough
        m.metallic = metal
        mats.append(m)
    return mats


# ----------------------------------------------------------------------------
# Geometry helpers (bmesh, no operators -> works headless)
# ----------------------------------------------------------------------------

def rrect_pts(w, d, r, segs=6):
    """Rounded rectangle, CCW, centred on origin."""
    r = min(r, w / 2 - 1e-4, d / 2 - 1e-4)
    out = []
    corners = [(w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90),
               (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)]
    for cx, cy, a0 in corners:
        for i in range(segs + 1):
            a = math.radians(a0 + 90 * i / segs)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def bm_prism(bm, pts2d, a0, a1, mat, to3d):
    """Extrude a CCW 2D outline from a0 to a1; to3d(u, v, a) -> xyz."""
    lo = [bm.verts.new(to3d(u, v, a0)) for u, v in pts2d]
    hi = [bm.verts.new(to3d(u, v, a1)) for u, v in pts2d]
    n = len(pts2d)
    faces = [bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i])) for i in range(n)]
    faces.append(bm.faces.new(list(reversed(lo))))
    faces.append(bm.faces.new(hi))
    for f in faces:
        f.material_index = mat
    return faces


def z_prism(bm, pts2d, z0, z1, mat, cx=0.0, cy=0.0, rot=0.0):
    c, s = math.cos(rot), math.sin(rot)
    return bm_prism(bm, pts2d, z0, z1, mat,
                    lambda u, v, a: (cx + u * c - v * s, cy + u * s + v * c, a))


def y_slab(bm, cx, cz, w, h, r, y_back, y_front, mat, segs=4):
    """Rounded-rect plate in the XZ plane, extruded along Y."""
    return bm_prism(bm, rrect_pts(w, h, r, segs), y_back, y_front, mat,
                    lambda u, v, a: (cx + u, a, cz + v))


def bm_lathe(bm, axis, center, profile, mats, segs, knurl=None, knurl_amp=0.0):
    """Revolve a (radius, axial) profile. Bands keep unshared rings so every
    profile corner stays crisp. axis 'Y' (lens) or 'Z' (top dials).
    knurl: set of profile indices whose rings get alternating ridge radii.
    A trailing r == 0 point closes the shape with a centre fan."""
    knurl = knurl or set()
    c0, c1 = center

    def pos(r, a, i):
        if knurl_amp and i in knurl_cur:
            r = r + (knurl_amp if (i % 2 == 0) else 0.0)
        t = 2 * math.pi * i / segs
        if axis == "Y":
            return (c0 + r * math.cos(t), a, c1 + r * math.sin(t))
        return (c0 + r * math.cos(t), c1 + r * math.sin(t), a)

    for b in range(len(profile) - 1):
        (r0, a0), (r1, a1) = profile[b], profile[b + 1]
        mat = mats[b]
        if r1 == 0.0:
            ring = []
            for i in range(segs):
                knurl_cur = {i} if b in knurl else set()
                ring.append(bm.verts.new(pos(r0, a0, i)))
            centre = bm.verts.new(pos(0.0, a1, 0))
            for i in range(segs):
                f = bm.faces.new((ring[i], ring[(i + 1) % segs], centre))
                f.material_index = mat
            continue
        ra, rb = [], []
        for i in range(segs):
            knurl_cur = {i} if b in knurl else set()
            ra.append(bm.verts.new(pos(r0, a0, i)))
            knurl_cur = {i} if (b + 1) in knurl else set()
            rb.append(bm.verts.new(pos(r1, a1, i)))
        for i in range(segs):
            j = (i + 1) % segs
            f = bm.faces.new((ra[i], ra[j], rb[j], rb[i]))
            f.material_index = mat


def finish(name, bm, mats, coll, bevel=None, recalc=True, sharp_deg=None):
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    me.shade_smooth()
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    if bevel:
        width, segs = bevel
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = width
        mod.segments = segs
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
        mod.harden_normals = True
        mod.miter_outer = "MITER_ARC"
        apply_modifiers(obj)
    elif sharp_deg:
        me.set_sharp_from_angle(angle=math.radians(sharp_deg))
    return obj


def apply_modifiers(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    old = obj.data
    obj.modifiers.clear()
    obj.data = me
    me.name = old.name
    bpy.data.meshes.remove(old)


# ----------------------------------------------------------------------------
# The camera
# ----------------------------------------------------------------------------

W, D, R = 1.0, 0.258, 0.105        # leatherette body footprint
Z_BOT, Z_LEA0, Z_LEA1, Z_TOP = -0.275, -0.232, 0.118, 0.268
FRONT = -D / 2                      # -0.129
LENS_C = (0.0, -0.058)              # lens axis (x, z)


def build_camera(mats, coll):
    parts = []

    # Body: chrome bottom plate, black leatherette wrap, chrome top plate.
    bm = bmesh.new()
    z_prism(bm, rrect_pts(W + 0.006, D + 0.006, R + 0.003, 8), Z_BOT, Z_LEA0 + 0.002, METAL)
    parts.append(finish("SM_BottomPlate", bm, mats, coll, bevel=(0.010, 3)))

    bm = bmesh.new()
    z_prism(bm, rrect_pts(W, D, R, 8), Z_LEA0, Z_LEA1, LEATHER)
    parts.append(finish("SM_Leatherette", bm, mats, coll, bevel=(0.003, 2)))

    bm = bmesh.new()
    z_prism(bm, rrect_pts(W + 0.006, D + 0.006, R + 0.003, 8), Z_LEA1 - 0.002, Z_TOP, METAL)
    parts.append(finish("SM_TopPlate", bm, mats, coll, bevel=(0.016, 3)))

    # Lens barrel (revolved, points toward -Y).
    y = FRONT
    lens = [
        (0.172, y + 0.006),   # 0 inside body
        (0.172, -0.152),      # 1  mount ring side          METAL
        (0.158, -0.152),      # 2  mount step               METAL
        (0.158, -0.170),      # 3  barrel base              BLACK
        (0.160, -0.170),      # 4  knurl rise               BLACK
        (0.160, -0.240),      # 5  knurled focus ring       BLACK
        (0.150, -0.240),      # 6  step down                BLACK
        (0.150, -0.260),      # 7  aperture ring            METAL
        (0.144, -0.260),      # 8  step                     METAL
        (0.138, -0.322),      # 9  tapered front barrel     BLACK
        (0.143, -0.328),      # 10 warm lip chamfer         WARM
        (0.143, -0.338),      # 11 warm lip side            WARM
        (0.118, -0.338),      # 12 front name ring          BLACK
        (0.108, -0.330),      # 13 inner chamfer            BLACK
        (0.106, -0.300),      # 14 inner tube               BLACK
    ]
    lens_mats = [METAL, METAL, BLACK, BLACK, BLACK, BLACK, METAL, METAL, BLACK, WARM, WARM, BLACK, BLACK, BLACK]
    bm = bmesh.new()
    bm_lathe(bm, "Y", LENS_C, lens, lens_mats, LENS_SEGS, knurl={4, 5}, knurl_amp=0.0045)
    parts.append(finish("SM_LensBarrel", bm, mats, coll, recalc=False, sharp_deg=30))

    # Front element: shallow glass dome inside the barrel.
    dome = []
    rg, y0, bulge = 0.107, -0.300, 0.016
    for k in range(4):
        t = k / 4
        dome.append((rg * math.cos(t * math.pi / 2), y0 - bulge * math.sin(t * math.pi / 2)))
    dome.append((0.0, y0 - bulge))
    bm = bmesh.new()
    bm_lathe(bm, "Y", LENS_C, dome, [GLASS] * (len(dome) - 1), LENS_SEGS)
    parts.append(finish("SM_LensGlass", bm, mats, coll, recalc=False))

    # Viewfinder / rangefinder windows on the top-plate front.
    yf = FRONT - 0.003          # top plate front face
    bm = bmesh.new()
    for cx, w, h, inner in ((0.285, 0.160, 0.078, GLASS),   # viewfinder
                            (0.112, 0.062, 0.056, FROST),   # frame-line illuminator
                            (-0.300, 0.070, 0.058, GLASS)):  # rangefinder window
        y_slab(bm, cx, 0.194, w, h, 0.012, yf + 0.004, yf - 0.006, BLACK)
        y_slab(bm, cx, 0.194, w - 0.018, h - 0.018, 0.007, yf - 0.004, yf - 0.0068, inner)
    # Rear eyepiece.
    yb = -yf
    y_slab(bm, 0.285, 0.194, 0.078, 0.058, 0.014, yb - 0.004, yb + 0.010, BLACK)
    y_slab(bm, 0.285, 0.194, 0.054, 0.036, 0.008, yb + 0.006, yb + 0.0108, GLASS)
    parts.append(finish("SM_Windows", bm, mats, coll))

    # Warm maker's badge and small front controls.
    bm = bmesh.new()
    bm_lathe(bm, "Y", (-0.150, 0.194), [(0.019, yf + 0.002), (0.019, yf - 0.004), (0.0, yf - 0.004)],
             [WARM, WARM], 24)
    bm_lathe(bm, "Y", (0.212, -0.010), [(0.019, FRONT + 0.004), (0.019, FRONT - 0.014),
                                         (0.015, FRONT - 0.018), (0.0, FRONT - 0.018)],
             [METAL, METAL, METAL], 24)                       # lens release
    parts.append(finish("SM_FrontBits", bm, mats, coll, recalc=False, sharp_deg=35))
    bm = bmesh.new()
    y_slab(bm, -0.215, 0.050, 0.022, 0.060, 0.010, FRONT + 0.004, FRONT - 0.010, METAL)  # frame selector
    parts.append(finish("SM_FrameLever", bm, mats, coll, bevel=(0.003, 2)))

    # Top controls.
    zt = Z_TOP
    bm = bmesh.new()
    # shutter speed dial (knurled chrome)
    bm_lathe(bm, "Z", (-0.160, 0.004),
             [(0.050, zt - 0.004), (0.050, zt + 0.006), (0.060, zt + 0.006), (0.060, zt + 0.032),
              (0.054, zt + 0.036), (0.0, zt + 0.036)],
             [METAL, METAL, METAL, METAL, METAL], 64, knurl={2, 3}, knurl_amp=0.004)
    # shutter release: chrome collar + warm button
    bm_lathe(bm, "Z", (-0.335, -0.012),
             [(0.034, zt - 0.004), (0.034, zt + 0.026), (0.024, zt + 0.026), (0.021, zt + 0.026),
              (0.021, zt + 0.040), (0.016, zt + 0.044), (0.0, zt + 0.045)],
             [METAL, METAL, BLACK, WARM, WARM, WARM], DIAL_SEGS)
    # rewind knob
    bm_lathe(bm, "Z", (0.372, 0.004),
             [(0.034, zt - 0.004), (0.034, zt + 0.008), (0.050, zt + 0.008), (0.050, zt + 0.034),
              (0.044, zt + 0.038), (0.012, zt + 0.038), (0.012, zt + 0.046), (0.0, zt + 0.046)],
             [METAL, METAL, METAL, METAL, METAL, METAL, METAL], 56, knurl={2, 3}, knurl_amp=0.0035)
    parts.append(finish("SM_TopDials", bm, mats, coll, recalc=False, sharp_deg=35))

    # film advance lever pivoting on the shutter collar, black tip
    ang = math.atan2(0.150, 0.095)
    L = math.hypot(0.095, 0.150)
    bm = bmesh.new()
    pts = [(u + L / 2 - 0.01, v) for u, v in rrect_pts(L + 0.02, 0.024, 0.011, 4)]
    z_prism(bm, pts, zt + 0.014, zt + 0.021, METAL, cx=-0.335, cy=-0.012, rot=ang)
    parts.append(finish("SM_AdvanceLever", bm, mats, coll, bevel=(0.002, 2)))
    bm = bmesh.new()
    tip = (-0.335 + L * math.cos(ang), -0.012 + L * math.sin(ang))
    bm_lathe(bm, "Z", tip, [(0.013, zt + 0.006), (0.013, zt + 0.030), (0.010, zt + 0.033), (0.0, zt + 0.033)],
             [BLACK, BLACK, BLACK], 20)
    parts.append(finish("SM_LeverTip", bm, mats, coll, recalc=False, sharp_deg=35))

    # accessory shoe
    bm = bmesh.new()
    box = lambda w, d: rrect_pts(w, d, 0.003, 1)
    z_prism(bm, box(0.110, 0.092), zt - 0.003, zt + 0.007, METAL, cx=0.040, cy=0.004)
    for side in (-1, 1):
        z_prism(bm, box(0.110, 0.012), zt + 0.007, zt + 0.019, METAL, cx=0.040, cy=0.004 + side * 0.040)
        z_prism(bm, box(0.110, 0.024), zt + 0.015, zt + 0.019, METAL, cx=0.040, cy=0.004 + side * 0.030)
    parts.append(finish("SM_Shoe", bm, mats, coll, bevel=(0.0015, 1)))

    # strap lugs
    bm = bmesh.new()
    for side in (-1, 1):
        x0 = side * (W / 2 + 0.002)
        x1 = side * (W / 2 + 0.022)
        lug = rrect_pts(0.026, 0.026, 0.0125, 4)
        bm_prism(bm, lug, min(x0, x1), max(x0, x1), METAL, lambda u, v, a: (a, u, 0.170 + v))
    parts.append(finish("SM_Lugs", bm, mats, coll, sharp_deg=35))

    return parts


def join_and_center(parts):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    root = parts[0]
    with bpy.context.temp_override(active_object=root, object=root,
                                   selected_objects=parts, selected_editable_objects=parts):
        bpy.ops.object.join()
    root.name = "SM_GalleryCamera"
    root.data.name = "SM_GalleryCamera"
    # merge coincident verts per primitive without touching hard edges
    bm = bmesh.new()
    bm.from_mesh(root.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-12], context="FACES")
    bm.to_mesh(root.data)
    bm.free()
    # centre bounding box on origin
    vs = [v.co for v in root.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    c = (lo + hi) / 2
    root.data.transform(Matrix.Translation(-c))
    root.location = (0, 0, 0)
    root.data.update()
    return root


# ----------------------------------------------------------------------------
# Audit (asset-optimization gate)
# ----------------------------------------------------------------------------

def audit(obj):
    me = obj.data
    me.calc_loop_triangles()
    tris = len(me.loop_triangles)
    vs = [v.co for v in me.vertices]
    lo = [min(v[i] for v in vs) for i in range(3)]
    hi = [max(v[i] for v in vs) for i in range(3)]
    used = sorted({p.material_index for p in me.polygons})
    bm = bmesh.new()
    bm.from_mesh(me)
    loose_v = sum(1 for v in bm.verts if not v.link_faces)
    zero_f = sum(1 for f in bm.faces if f.calc_area() < 1e-10)
    bm.free()
    return {
        "object": obj.name,
        "tris": tris,
        "verts": len(me.vertices),
        "materials": [me.materials[i].name for i in used],
        "unused_slots": len(me.materials) - len(used),
        "loose_verts": loose_v,
        "zero_area_faces": zero_f,
        "scale": list(obj.scale),
        "location": list(obj.location),
        "bounds_blender_min": [round(x, 4) for x in lo],
        "bounds_blender_max": [round(x, 4) for x in hi],
        # glTF (+Y up): x' = x, y' = z, z' = -y
        "bounds_gltf_min": [round(lo[0], 4), round(lo[2], 4), round(-hi[1], 4)],
        "bounds_gltf_max": [round(hi[0], 4), round(hi[2], 4), round(-lo[1], 4)],
    }


# ----------------------------------------------------------------------------
# Export + render
# ----------------------------------------------------------------------------

def export_glb(obj, path):
    for o in bpy.context.view_layer.objects:
        o.select_set(o == obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=False,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
    )
    return path.stat().st_size


def setup_render(scene, obj, res=(320, 240), az_deg=-32.0, el_deg=17.0, lens_mm=70):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 160
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.filter_size = 1.2
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass

    world = bpy.data.worlds.new("WORLD_Studio")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs["Color"])
    nt.links.new(bg.outputs[0], out.inputs[0])
    ramp.color_ramp.elements[0].position = 0.42
    ramp.color_ramp.elements[0].color = (0.015, 0.015, 0.017, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.75, 0.72, 0.68, 1)
    bg.inputs["Strength"].default_value = 0.9

    def area(name, loc, energy, size, color=(1, 1, 1), size_y=None):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.color = color
        ld.shape = "RECTANGLE"
        ld.size = size
        ld.size_y = size_y or size
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        d = Vector((0, 0, 0)) - Vector(loc)
        lo.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        return lo

    area("LGT_Key", (-2.2, -2.6, 2.4), 260, 2.2, (1.0, 0.96, 0.90))
    area("LGT_Fill", (2.8, -1.6, 0.8), 70, 2.5, (0.88, 0.92, 1.0))
    area("LGT_Top", (0.3, 0.2, 2.6), 120, 3.0, size_y=0.8)
    area("LGT_Rim", (1.2, 2.6, 1.6), 320, 1.6, (1.0, 0.92, 0.82))

    cam_data = bpy.data.cameras.new("CAM_Product")
    cam_data.lens = lens_mm
    cam = bpy.data.objects.new("CAM_Product", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    az, el = math.radians(az_deg), math.radians(el_deg)
    direction = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.location = direction * 6.0
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    coords = []
    for v in obj.data.vertices:
        coords.extend(obj.matrix_world @ v.co)
    loc, _scale = cam.camera_fit_coords(dg, coords)
    loc = Vector(loc)
    # back off a little so the silhouette has breathing room (~7% margin)
    cam.location = loc + direction * (loc.length * 0.08)
    return cam, {"azimuth_deg": az_deg, "elevation_deg": el_deg, "lens_mm": lens_mm,
                 "location": [round(x, 4) for x in cam.location]}


def render_to(scene, path, fmt="WEBP", quality=92):
    s = scene.render.image_settings
    s.file_format = fmt
    s.color_mode = "RGBA"
    if fmt == "WEBP":
        s.quality = quality
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return Path(path).stat().st_size


def run(export=True, render=True, previews=True):
    scene, coll = reset_isolated_scene()
    mats = make_materials()
    parts = build_camera(mats, coll)
    cam_obj = join_and_center(parts)
    report = {"audit": audit(cam_obj)}
    if export:
        report["glb_bytes"] = export_glb(cam_obj, GLB_PATH)
    if render:
        _cam, pose = setup_render(scene, cam_obj)
        report["render_pose"] = pose
        report["webp_bytes"] = render_to(scene, WEBP_PATH)
        report["webp_res"] = [scene.render.resolution_x, scene.render.resolution_y]
    if previews:
        PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
        scene.cycles.samples = 64
        for name, az, el in (("front", 0.0, 4.0), ("right34", 32.0, 17.0), ("top", 0.0, 80.0), ("back34", 150.0, 18.0)):
            setup_render_view(scene, cam_obj, az, el, (360, 270))
            render_to(scene, PREVIEW_DIR / f"{name}.png", fmt="PNG")
    return report


def setup_render_view(scene, obj, az_deg, el_deg, res):
    cam = scene.camera
    scene.render.resolution_x, scene.render.resolution_y = res
    az, el = math.radians(az_deg), math.radians(el_deg)
    direction = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.location = direction * 6.0
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    coords = []
    for v in obj.data.vertices:
        coords.extend(obj.matrix_world @ v.co)
    loc, _ = cam.camera_fit_coords(dg, coords)
    loc = Vector(loc)
    cam.location = loc + direction * (loc.length * 0.08)


if __name__ == "__main__":
    import json
    print(json.dumps(run(), indent=2))
