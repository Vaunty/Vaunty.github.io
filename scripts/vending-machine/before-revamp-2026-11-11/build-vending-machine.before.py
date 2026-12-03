"""Build the portfolio's premium vinyl-toy drink machine in Blender 5.2.

Run:  blender --background --python scripts/build-vending-machine.py -- [--preview] [--blend] [--labels]
      python scripts/build-vending-machine.py --validate      (checks the exported GLB, no Blender needed)
--labels repaints the five drawn label textures; by default the PNGs already in
scripts/vending-machine/textures are reused. --preview renders the inspection
shots into scripts/vending-machine/previews (the frog composition needs assets/mascot.glb).

Every coordinate in this file is written in glTF space (X right, Y up, Z toward
the viewer) and converted to Blender space only when a mesh is finalised, so the
exported file (export_yup) matches the numbers written here.

Integration contract (consumed by src/vending-machine.js, do not move):
  * root node VendingMachine; ScreenPanel 2.54 x 3.0 x 0.024 at (0, .3, .734), front z=.746
  * Selection_<key> buttons at x=+-.635, y=1.425/.675/-.075/-.825, faces 1.11 x .60, front z~.8395
  * DispensedDrink movable parent at the tray (0, -1.98, 1.03); DispenseFlap and DisplayGlass kept
  * DrinkLibrary holds the eight Drink_<key> templates centred on their own origin,
    labels facing +Z; the runtime hides the library and clones the chosen template.
"""
import json
import math
import os
import shutil
import sys
from pathlib import Path

try:
    import bmesh
    import bpy
    from mathutils import Euler, Matrix, Vector
    from mathutils.geometry import tessellate_polygon
except ImportError:  # plain CPython: only --validate is available
    bmesh = bpy = None

ROOT_DIR = Path(__file__).resolve().parents[1]
OUTPUT = ROOT_DIR / "assets" / "vending-machine.glb"
SRC_DIR = ROOT_DIR / "scripts" / "vending-machine"
TEX_DIR = SRC_DIR / "textures"
PREVIEW_DIR = SRC_DIR / "previews"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else (sys.argv[1:] if bpy is None else [])
FONT_DIR = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"

KEYS = ["timeline", "projects", "research", "security", "experience",
        "industry", "research_resume", "activity"]
# glTF -> Blender: (x, y, z) -> (x, -z, y)
GLTF_TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) if bpy else None


def B(x, y, z):
    return (x, -z, y)


def srgb(hex_color):
    """'#rrggbb' -> linear RGB tuple for Principled inputs."""
    h = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


# ---------------------------------------------------------------- scene reset
def reset_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.curves,
                 bpy.data.fonts, bpy.data.cameras, bpy.data.lights, bpy.data.node_groups):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)
    for scene in list(bpy.data.scenes):
        if scene.name.startswith("LabelStudio"):
            bpy.data.scenes.remove(scene)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


SCENE = None
COLLECTION = None


# ---------------------------------------------------------------- materials
def material(name, color, roughness=0.4, metallic=0.0, alpha=1.0, coat=0.0, coat_roughness=0.08,
             specular=0.5, emission=None, emission_strength=1.0, sheen=0.0, texture=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    base = srgb(color) if isinstance(color, str) else tuple(color)
    bsdf.inputs["Base Color"].default_value = (*base, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Alpha"].default_value = alpha
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    bsdf.inputs["Specular IOR Level"].default_value = specular
    bsdf.inputs["Sheen Weight"].default_value = sheen
    if emission:
        e = srgb(emission) if isinstance(emission, str) else tuple(emission)
        bsdf.inputs["Emission Color"].default_value = (*e, 1)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    else:
        bsdf.inputs["Emission Strength"].default_value = 0.0
    if texture is not None:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = texture
        tex.interpolation = "Linear"
        tex.location = (-400, 300)
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    mat.diffuse_color = (*base, alpha)
    mat.roughness = roughness
    mat.metallic = metallic
    if alpha < 1.0:
        mat.surface_render_method = "BLENDED"
        mat.use_transparency_overlap = True
        if hasattr(mat, "use_transparent_shadow"):  # EEVEE previews: glass must not shade the stock behind it
            mat.use_transparent_shadow = True
    return mat


# ---------------------------------------------------------------- 2D outlines
def rrect(w, h, r, seg=8, cx=0.0, cy=0.0):
    """Counter-clockwise rounded rectangle. r may be one radius or four
    (corner order: +x+y, -x+y, -x-y, +x-y)."""
    radii = list(r) if isinstance(r, (tuple, list)) else [r] * 4
    pts = []
    for (sx, sy, a0, rad) in ((1, 1, 0.0, radii[0]), (-1, 1, 0.5, radii[1]),
                              (-1, -1, 1.0, radii[2]), (1, -1, 1.5, radii[3])):
        rad = max(0.0, min(rad, w / 2 - 1e-6, h / 2 - 1e-6))
        ox, oy = sx * (w / 2 - rad), sy * (h / 2 - rad)
        n = seg if rad > 1e-6 else 0
        for i in range(n + 1):
            a = (a0 + 0.5 * (i / n if n else 0)) * math.pi
            pts.append((cx + ox + rad * math.cos(a), cy + oy + rad * math.sin(a)))
    out = []
    for p in pts:
        if not out or abs(p[0] - out[-1][0]) > 1e-9 or abs(p[1] - out[-1][1]) > 1e-9:
            out.append(p)
    if len(out) > 2 and abs(out[0][0] - out[-1][0]) < 1e-9 and abs(out[0][1] - out[-1][1]) < 1e-9:
        out.pop()
    return out


def circle(r, seg=32, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(2 * math.pi * i / seg), cy + r * math.sin(2 * math.pi * i / seg)) for i in range(seg)]


def rrect_sdf(p, w, h, r):
    qx, qy = abs(p[0]) - (w / 2 - r), abs(p[1]) - (h / 2 - r)
    return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r


def axis_matrix(axes):
    """Map local (x, y, z) onto glTF axes given as e.g. ('z', 'y', '-x')."""
    cols = []
    for a in axes:
        sign = -1.0 if a.startswith("-") else 1.0
        idx = "xyz".index(a[-1])
        v = [0.0, 0.0, 0.0]
        v[idx] = sign
        cols.append(v)
    m = Matrix.Identity(4)
    for i in range(3):
        for j in range(3):
            m[i][j] = cols[j][i]
    return m


# ---------------------------------------------------------------- mesh kit
def _front_edges(bm, z, cap_axis=2):
    """Edges separating a cap face lying in plane axis=z from a non-cap face."""
    def is_cap(f):
        return all(abs(v.co[cap_axis] - z) < 1e-5 for v in f.verts)
    return [e for e in bm.edges if len(e.link_faces) == 2 and is_cap(e.link_faces[0]) != is_cap(e.link_faces[1])]


def bevel_edges(bm, edges, width, segments=4, profile=0.5):
    if edges and width > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=width, segments=segments, profile=profile,
                        affect="EDGES", clamp_overlap=True, loop_slide=True)


def slab_bmesh(outline, z0, z1, holes=(), front=0.0, back=0.0, segments=4, profile=0.5,
               back_segments=3):
    """Solid extrusion of a 2D outline (with optional holes) from z0 to z1 in the
    local XY plane, with the front (z1) and back (z0) edge loops rounded."""
    loops = [list(outline)] + [list(reversed(h)) for h in holes]
    tris = tessellate_polygon([[(x, y, 0.0) for x, y in loop] for loop in loops])
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, z0)) for loop in loops for x, y in loop]
    for tri in tris:
        try:
            bm.faces.new([verts[i] for i in tri])
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.0), verts=bm.verts[:], edges=bm.edges[:])
    ret = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:], use_keep_orig=True)
    moved = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=moved, vec=(0, 0, z1 - z0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if front > 0:
        bevel_edges(bm, _front_edges(bm, z1), front, segments, profile)
    if back > 0:
        bevel_edges(bm, _front_edges(bm, z0), back, back_segments, profile)
    return bm


def assign_material(bm, predicate, index):
    for f in bm.faces:
        if predicate(f):
            f.material_index = index


def mark_smooth(me, sharp_angle=35.0):
    bm = bmesh.new()
    bm.from_mesh(me)
    limit = math.radians(sharp_angle)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) != 2:
            e.smooth = False
        else:
            e.smooth = e.calc_face_angle(0.0) <= limit
    bm.to_mesh(me)
    bm.free()


def finish(bm, name, materials, loc=(0, 0, 0), axes=None, rot=None, parent=None, sharp_angle=35.0):
    """Convert a glTF-space bmesh into a Blender object. `axes` permutes the local
    axes onto glTF axes first (see axis_matrix); `rot` is an extra glTF Euler."""
    if axes is not None:
        bmesh.ops.transform(bm, matrix=axis_matrix(axes), verts=bm.verts[:])
    if rot is not None:
        bmesh.ops.transform(bm, matrix=Euler(rot).to_matrix().to_4x4(), verts=bm.verts[:])
    bmesh.ops.transform(bm, matrix=GLTF_TO_BLENDER, verts=bm.verts[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in (materials if isinstance(materials, (list, tuple)) else [materials]):
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    COLLECTION.objects.link(obj)
    obj.location = B(*loc)
    obj.parent = parent
    mark_smooth(me, sharp_angle)
    return obj


def slab(name, outline, z0, z1, materials, holes=(), front=0.0, back=0.0, segments=4,
         profile=0.5, axes=None, loc=(0, 0, 0), parent=None, sharp_angle=35.0, back_segments=3):
    bm = slab_bmesh(outline, z0, z1, holes, front, back, segments, profile, back_segments)
    return finish(bm, name, materials, loc, axes, None, parent, sharp_angle)


def lathe_bmesh(profile, segments=48, u_offset=0.5, rib=0.0, polar=None):
    """Revolve a profile of (radius, y, material, v) points around +Y.
    Faces between point i and i+1 take point i's material index and interpolate v
    for the wrap UVs (u = u_offset + angle/2pi, so the label centre faces +Z).
    `polar` = {material_index: (cu, cv, k, phase, mirror)} maps those faces with a
    polar projection instead (lid/bottom circles of atlas textures).
    A material entry of ('rib', index) ripples that ring radially for ribbed caps."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings = []
    for (r, y, mat, v) in profile:
        ribbed = isinstance(mat, tuple)
        if r <= 1e-6:
            rings.append([bm.verts.new((0.0, y, 0.0))])
        else:
            ring = []
            for j in range(segments):
                a = 2 * math.pi * j / segments
                rr = r + (rib if j % 2 == 0 else -rib) if ribbed else r
                ring.append(bm.verts.new((rr * math.sin(a), y, rr * math.cos(a))))
            rings.append(ring)
    polar = polar or {}

    def uv_for(vert, j, mat_index, v):
        if mat_index in polar:
            cu, cv, k, phase, mirror = polar[mat_index]
            rad = math.hypot(vert.co.x, vert.co.z)
            a = math.atan2(vert.co.x, vert.co.z) + phase
            s = -1.0 if mirror else 1.0
            return (cu + s * k * rad * math.sin(a), cv + k * rad * math.cos(a))
        return (u_offset + j / segments, v)

    for i in range(len(profile) - 1):
        r0, y0, m0, v0 = profile[i]
        r1, y1, m1, v1 = profile[i + 1]
        mat_index = m0[1] if isinstance(m0, tuple) else m0
        ring0, ring1 = rings[i], rings[i + 1]
        for j in range(segments):
            jn = (j + 1) % segments
            if len(ring0) == 1 and len(ring1) == 1:
                continue
            if len(ring0) == 1:
                vs, js, vv = [ring0[0], ring1[jn], ring1[j]], [j + 0.5, j + 1, j], [v0, v1, v1]
            elif len(ring1) == 1:
                vs, js, vv = [ring0[j], ring0[jn], ring1[0]], [j, j + 1, j + 0.5], [v0, v0, v1]
            else:
                vs, js, vv = [ring0[j], ring0[jn], ring1[jn], ring1[j]], [j, j + 1, j + 1, j], [v0, v0, v1, v1]
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            f.material_index = mat_index
            for loop, jj, vvv in zip(f.loops, js, vv):
                loop[uv_layer].uv = uv_for(loop.vert, jj, mat_index, vvv)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def lathe(name, profile, materials, segments=48, u_offset=0.5, polar=None, rib=0.0,
          loc=(0, 0, 0), parent=None, sharp_angle=40.0):
    bm = lathe_bmesh(profile, segments, u_offset, rib=rib, polar=polar)
    return finish(bm, name, materials, loc, None, None, parent, sharp_angle)


def text_mesh(name, body, size, font, materials, loc, extrude=0.01, align="CENTER", parent=None,
              spacing=1.0, face="front"):
    """3D text converted to a mesh. face='front' reads along +Z; face='up' lies flat
    on an upward surface reading toward -Z."""
    curve = bpy.data.curves.new(name + "Glyphs", "FONT")
    curve.body = body
    if font is not None:
        curve.font = font
    curve.size = size
    curve.align_x = align
    curve.align_y = "CENTER"
    curve.resolution_u = 4
    curve.extrude = extrude / 2
    curve.space_character = spacing
    temp = bpy.data.objects.new(name + "Temp", curve)
    COLLECTION.objects.link(temp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(temp.evaluated_get(dg))
    bpy.data.objects.remove(temp, do_unlink=True)
    bpy.data.curves.remove(curve)
    # Blender text lies in local XY facing +Z (Blender). Facing glTF +Z means Blender -Y.
    if face == "front":
        me.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
    for m in (materials if isinstance(materials, (list, tuple)) else [materials]):
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    COLLECTION.objects.link(obj)
    obj.location = B(*loc)
    obj.parent = parent
    mark_smooth(me, 35.0)
    return obj


def load_font(filename, fallback=None):
    path = FONT_DIR / filename
    if path.exists():
        return bpy.data.fonts.load(str(path), check_existing=True)
    print(f"[fonts] missing {path}, using fallback")
    return fallback


def evaluated_apply(obj):
    """Bake every modifier of obj into its mesh (context-free)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    old = obj.data
    obj.modifiers.clear()
    obj.data = me
    me.name = old.name + "Baked"
    bpy.data.meshes.remove(old)
    return obj


# ---------------------------------------------------------------- label studio
class LabelStudio:
    """Flat 2D compositor: emission-only shapes and text under an orthographic
    camera, rendered with EEVEE in the 'Standard' view transform so the colours
    written here land unchanged in the texture. Coordinates are (u, v) in 0..1."""

    def __init__(self, name, width=1024, height=512):
        sc = bpy.data.scenes.new("LabelStudio_" + name)
        self.scene, self.name = sc, name
        sc.render.engine = "BLENDER_EEVEE"
        sc.eevee.taa_render_samples = 48
        sc.render.resolution_x, sc.render.resolution_y = width, height
        sc.render.resolution_percentage = 100
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGB"
        sc.view_settings.view_transform = "Standard"
        sc.view_settings.look = "None"
        sc.render.film_transparent = False
        self.aspect = width / height
        cam = bpy.data.cameras.new("LabelCam_" + name)
        cam.type = "ORTHO"
        cam.ortho_scale = 2.0 if width >= height else 2.0 * height / width
        self.camera = bpy.data.objects.new("LabelCam_" + name, cam)
        sc.collection.objects.link(self.camera)
        self.camera.location = (0, 0, 10)
        sc.camera = self.camera
        self.materials = {}
        self.objects = []

    def xy(self, u, v):
        return ((u * 2 - 1), (v * 2 - 1) / self.aspect)

    def emission(self, color):
        key = color if isinstance(color, str) else tuple(color)
        if key in self.materials:
            return self.materials[key]
        mat = bpy.data.materials.new(f"Label_{self.name}_{len(self.materials)}")
        mat.use_nodes = True
        tree = mat.node_tree
        for n in list(tree.nodes):
            tree.nodes.remove(n)
        emit = tree.nodes.new("ShaderNodeEmission")
        rgb = srgb(color) if isinstance(color, str) else tuple(color)
        emit.inputs["Color"].default_value = (*rgb, 1)
        emit.inputs["Strength"].default_value = 1.0
        out = tree.nodes.new("ShaderNodeOutputMaterial")
        tree.links.new(emit.outputs[0], out.inputs[0])
        self.materials[key] = mat
        return mat

    def _link(self, obj):
        self.scene.collection.objects.link(obj)
        self.objects.append(obj)
        return obj

    def poly(self, points, color, z=0.0):
        """Filled polygon from (u, v) points."""
        me = bpy.data.meshes.new("labelpoly")
        verts = [(*self.xy(u, v), 0.0) for u, v in points]
        me.from_pydata(verts, [], [list(range(len(verts)))])
        me.materials.append(self.emission(color))
        obj = bpy.data.objects.new("labelpoly", me)
        obj.location.z = z
        return self._link(obj)

    def rect(self, u, v, w, h, color, z=0.0, r=0.0, rot=0.0):
        pts = rrect(w * 2, h * 2 / self.aspect, r * 2 / self.aspect, seg=10)
        c, s = math.cos(rot), math.sin(rot)
        cx, cy = self.xy(u, v)
        verts = [(cx + x * c - y * s, cy + x * s + y * c, 0.0) for x, y in pts]
        me = bpy.data.meshes.new("labelrect")
        me.from_pydata(verts, [], [list(range(len(verts)))])
        me.materials.append(self.emission(color))
        obj = bpy.data.objects.new("labelrect", me)
        obj.location.z = z
        return self._link(obj)

    def ellipse(self, u, v, rw, rh, color, z=0.0, rot=0.0, seg=64):
        cx, cy = self.xy(u, v)
        c, s = math.cos(rot), math.sin(rot)
        verts = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            x, y = rw * 2 * math.cos(a), rh * 2 / self.aspect * math.sin(a)
            verts.append((cx + x * c - y * s, cy + x * s + y * c, 0.0))
        me = bpy.data.meshes.new("labelellipse")
        me.from_pydata(verts, [], [list(range(seg))])
        me.materials.append(self.emission(color))
        obj = bpy.data.objects.new("labelellipse", me)
        obj.location.z = z
        return self._link(obj)

    def stroke(self, points, width, color, z=0.0, cyclic=False):
        """Smooth bezier stroke through (u, v) points; width is a v-fraction."""
        curve = bpy.data.curves.new("labelstroke", "CURVE")
        curve.dimensions = "3D"
        curve.fill_mode = "FULL"
        curve.bevel_depth = width / self.aspect
        curve.bevel_resolution = 3
        curve.resolution_u = 24
        spline = curve.splines.new("BEZIER")
        spline.bezier_points.add(len(points) - 1)
        for bp, (u, v) in zip(spline.bezier_points, points):
            bp.co = (*self.xy(u, v), 0.0)
            bp.handle_left_type = bp.handle_right_type = "AUTO"
        spline.use_cyclic_u = cyclic
        curve.materials.append(self.emission(color))
        obj = bpy.data.objects.new("labelstroke", curve)
        obj.location.z = z
        return self._link(obj)

    def text(self, body, u, v, size, font, color, z=0.0, shear=0.0, outline=None, spacing=1.0,
             rot=0.0, align="CENTER", extrude=0.0):
        """Text whose cap height is roughly `size` (v-fraction of the texture).
        outline=(color, width) draws an expanded copy behind the glyphs."""
        objs = []
        layers = [(color, 0.0, z)]
        if outline:
            layers.insert(0, (outline[0], outline[1], z - 0.0005))
        for col, offset, zz in layers:
            curve = bpy.data.curves.new("labeltext", "FONT")
            curve.body = body
            if font is not None:
                curve.font = font
            curve.size = size * 2 / self.aspect
            curve.align_x = align
            curve.align_y = "CENTER"
            curve.shear = shear
            curve.offset = offset * 2 / self.aspect
            curve.space_character = spacing
            curve.resolution_u = 6
            curve.extrude = extrude
            curve.materials.append(self.emission(col))
            obj = bpy.data.objects.new("labeltext", curve)
            obj.location = (*self.xy(u, v), zz)
            obj.rotation_euler.z = rot
            objs.append(self._link(obj))
        return objs[-1]

    def render(self, path):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True, scene=self.scene.name)
        for obj in self.objects:
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Curve) or isinstance(data, bpy.types.TextCurve):
                bpy.data.curves.remove(data)
        cam = self.camera.data
        bpy.data.objects.remove(self.camera, do_unlink=True)
        bpy.data.cameras.remove(cam)
        for mat in self.materials.values():
            bpy.data.materials.remove(mat)
        bpy.data.scenes.remove(self.scene)
        image = bpy.data.images.load(str(path), check_existing=False)
        image.name = path.stem
        image.pack()
        return image


FONTS = {}


def load_fonts():
    FONTS["script"] = load_font("BRUSHSCI.TTF")        # Spencerian stand-in
    FONTS["cooper"] = load_font("COOPBL.TTF")          # chunky friendly serif
    FONTS["impact"] = load_font("impact.ttf")          # condensed bold
    FONTS["rounded"] = load_font("ARLRDBD.TTF")        # rounded bold
    FONTS["slab"] = load_font("ROCKEB.TTF")            # extra bold slab
    FONTS["black"] = load_font("ariblk.ttf")           # heavy sans
    FONTS["bold"] = load_font("arialbd.ttf")


def label_sprite(path):
    s = LabelStudio("sprite")
    s.rect(0.5, 0.5, 1.0, 1.0, "#1BAA4E")
    s.poly([(0.0, 0.0), (1.0, 0.0), (1.0, 0.34), (0.0, 0.5)], "#0F8A3C", 0.001)
    s.poly([(0.0, 1.0), (1.0, 1.0), (1.0, 0.84), (0.0, 0.94)], "#53D07A", 0.001)
    s.ellipse(0.5, 0.56, 0.235, 0.42, "#14994A", 0.002)
    s.text("Sprite", 0.5, 0.58, 0.30, FONTS["rounded"], "#FFFFFF", 0.004, shear=0.08,
           outline=("#0B2E6E", 0.012))
    s.ellipse(0.80, 0.78, 0.055, 0.11, "#F4D41F", 0.005, rot=0.4)
    s.ellipse(0.80, 0.78, 0.036, 0.072, "#C9E265", 0.006, rot=0.4)
    s.ellipse(0.80, 0.78, 0.012, 0.024, "#F4D41F", 0.007, rot=0.4)
    s.ellipse(0.205, 0.33, 0.045, 0.09, "#7FD43E", 0.005, rot=-0.6)
    s.text("LEMON-LIME", 0.5, 0.27, 0.085, FONTS["bold"], "#FFFFFF", 0.004, spacing=1.15)
    s.text("CRISP • CLEAN • REFRESHING", 0.5, 0.15, 0.045, FONTS["bold"], "#CDEFD9", 0.004, spacing=1.1)
    return s.render(path)


def label_coca_cola(path):
    s = LabelStudio("cocacola")
    s.rect(0.5, 0.5, 1.0, 1.0, "#F40009")
    s.rect(0.5, 0.95, 1.0, 0.05, "#C80007", 0.001)
    s.rect(0.5, 0.05, 1.0, 0.05, "#C80007", 0.001)
    s.text("Coca-Cola", 0.5, 0.58, 0.30, FONTS["script"], "#FFFFFF", 0.004, shear=0.0, spacing=0.97)
    s.stroke([(0.17, 0.36), (0.36, 0.30), (0.56, 0.32), (0.83, 0.43)], 0.034, "#FFFFFF", 0.003)
    s.stroke([(0.2, 0.31), (0.4, 0.255), (0.6, 0.275), (0.8, 0.37)], 0.012, "#FFFFFF", 0.003)
    s.text("ORIGINAL TASTE", 0.5, 0.185, 0.07, FONTS["bold"], "#FFFFFF", 0.004, spacing=1.25)
    s.text("CLASSIC", 0.5, 0.80, 0.055, FONTS["bold"], "#FFD9DB", 0.004, spacing=1.3)
    return s.render(path)


def label_dr_pepper(path):
    s = LabelStudio("drpepper")
    s.rect(0.5, 0.5, 1.0, 1.0, "#6B1526")
    s.ellipse(0.5, 0.55, 0.30, 0.40, "#7E1D32", 0.001)
    s.rect(0.5, 0.80, 0.26, 0.012, "#E9CFA3", 0.002)
    s.rect(0.5, 0.34, 0.26, 0.012, "#E9CFA3", 0.002)
    s.text("Dr Pepper", 0.5, 0.57, 0.24, FONTS["slab"], "#FFFFFF", 0.004, shear=0.14,
           outline=("#3E0712", 0.006), spacing=0.96)
    s.text("EST. 1885", 0.5, 0.24, 0.07, FONTS["bold"], "#F2DEC0", 0.004, spacing=1.3)
    s.text("23 FLAVORS", 0.5, 0.14, 0.055, FONTS["bold"], "#D9B98F", 0.004, spacing=1.2)
    s.text("ONE OF A KIND", 0.5, 0.88, 0.05, FONTS["bold"], "#E9CFA3", 0.004, spacing=1.3)
    return s.render(path)


def label_mountain_dew(path):
    s = LabelStudio("mountaindew")
    s.rect(0.5, 0.5, 1.0, 1.0, "#4FB82E")
    s.poly([(0.0, 0.18), (1.0, 0.42), (1.0, 0.70), (0.0, 0.46)], "#0E5C28", 0.001)
    s.stroke([(0.1, 0.30), (0.4, 0.34), (0.7, 0.42), (0.95, 0.52)], 0.03, "#B9F55F", 0.002)
    s.text("MTN DEW", 0.5, 0.57, 0.33, FONTS["impact"], "#FFFFFF", 0.004, shear=0.22,
           outline=("#E3122D", 0.010), spacing=0.95)
    s.text("CITRUS SODA", 0.5, 0.21, 0.08, FONTS["bold"], "#FFFFFF", 0.004, spacing=1.25)
    s.text("CHARGED", 0.5, 0.86, 0.06, FONTS["bold"], "#E8FFC4", 0.004, spacing=1.4)
    return s.render(path)


def label_fanta(path):
    s = LabelStudio("fanta")
    s.rect(0.5, 0.5, 1.0, 1.0, "#FF7A0F")
    s.ellipse(0.5, 0.5, 0.235, 0.46, "#FFB13B", 0.001)
    s.ellipse(0.5, 0.5, 0.215, 0.42, "#FFC65A", 0.002)
    s.ellipse(0.74, 0.80, 0.07, 0.07, "#2EA643", 0.003, rot=0.9)
    s.ellipse(0.69, 0.86, 0.05, 0.05, "#44BE4C", 0.004, rot=-0.6)
    s.text("Fanta", 0.5, 0.56, 0.32, FONTS["cooper"], "#1F2E8C", 0.005, shear=0.06,
           outline=("#FFFFFF", 0.014))
    s.text("ORANGE", 0.5, 0.235, 0.085, FONTS["black"], "#FFFFFF", 0.005, spacing=1.2)
    s.text("FRUIT FLAVORED SODA", 0.5, 0.12, 0.045, FONTS["bold"], "#FFE8C2", 0.005, spacing=1.1)
    return s.render(path)


DRAWN_LABELS = {"security": (label_sprite, "sprite-label.png"), "industry": (label_coca_cola, "coca-cola-label.png"),
                "research_resume": (label_dr_pepper, "dr-pepper-label.png"),
                "projects": (label_mountain_dew, "mountain-dew-label.png"), "experience": (label_fanta, "fanta-label.png")}


def build_labels(reuse=True):
    """Load (or, with reuse=False, repaint) the five drawn labels and load the three supplied atlases."""
    images = {}
    for key, (painter, filename) in DRAWN_LABELS.items():
        path = TEX_DIR / filename
        if reuse and path.exists():
            img = bpy.data.images.load(str(path), check_existing=False)
            img.name = path.stem
            img.pack()
            images[key] = img
        else:
            images[key] = painter(path)
    for key, filename in (("timeline", "bloxy-cola.png"), ("research", "witches-brew.png"),
                          ("activity", "yoohoo-label.webp")):
        path = TEX_DIR / filename
        if not path.exists():
            raise FileNotFoundError(f"missing label atlas {path}")
        img = bpy.data.images.load(str(path), check_existing=False)
        img.name = path.stem
        img.pack()
        images[key] = img
    return images


# ---------------------------------------------------------------- palette
MAT = {}
ACCENTS = {"timeline": "#F2691D", "projects": "#58B531", "research": "#C9CC1A", "security": "#1BAA4E",
           "experience": "#FF7A0F", "industry": "#F40009", "research_resume": "#7E1D32", "activity": "#FFC524"}


def build_materials():
    MAT["mint"] = material("MintShell", "#5ED0A3", roughness=0.30, coat=1.0, coat_roughness=0.06, specular=0.55)
    MAT["mint_dark"] = material("MintTrim", "#3DB388", roughness=0.32, coat=0.9, coat_roughness=0.08)
    MAT["ivory"] = material("IvoryFascia", "#F5F0E3", roughness=0.42, coat=0.45, coat_roughness=0.14)
    MAT["charcoal"] = material("CharcoalSatin", "#272B31", roughness=0.48, coat=0.35, coat_roughness=0.18)
    MAT["charcoal_gloss"] = material("CharcoalGloss", "#1E2126", roughness=0.26, coat=0.9, coat_roughness=0.05)
    MAT["white"] = material("WarmWhiteButton", "#FFFBF1", roughness=0.26, coat=0.9, coat_roughness=0.08)
    MAT["silver"] = material("BrushedSilver", "#C9CDD1", roughness=0.30, metallic=0.95)
    MAT["dark"] = material("DarkInterior", "#0D1014", roughness=0.75, specular=0.3)
    MAT["backlight"] = material("DisplayBacklight", "#FFF6E4", roughness=0.6, emission="#FFF1D6", emission_strength=0.55)
    MAT["glow"] = material("GlowStrip", "#FFFFFF", roughness=0.5, emission="#FFF4DC", emission_strength=2.5)
    MAT["led"] = material("ReadyLED", "#CFFFC6", roughness=0.3, coat=1.0, emission="#5BFF7A", emission_strength=3.0)
    # Transparent parts carry dark bases: a white diffuse at low alpha still washes out whatever sits behind it.
    MAT["glass"] = material("DisplayGlass", "#0B1014", roughness=0.03, alpha=0.10, coat=0.0, specular=0.9)
    MAT["acrylic"] = material("AcrylicFlap", "#5F7A86", roughness=0.05, alpha=0.22, coat=0.5, coat_roughness=0.03, specular=0.8)
    for key, color in ACCENTS.items():
        MAT["accent_" + key] = material("Accent_" + key, color, roughness=0.28, coat=1.0, coat_roughness=0.06)


# ---------------------------------------------------------------- cabinet
SHELL_W, SHELL_Y0, SHELL_Y1 = 3.0, -2.75, 2.61
SHELL_Z0, SHELL_Z1 = -0.56, 0.76
SHELL_R, RIM, POCKET_DEPTH = 0.32, 0.16, 0.14
POCKET_R = 0.21                                        # corner radius of the recess
LIP_ROUND, LIP_FILLET, BACK_ROUND = 0.11, 0.024, 0.11  # LIP_ROUND + LIP_FILLET < RIM: nothing clamps
FASCIA_Z0, FASCIA_Z1 = 0.615, 0.72
WINDOW = dict(cy=2.135, w=2.30, h=0.53, r=0.09)      # y 1.87 .. 2.40
MOUTH = dict(cy=-1.975, w=2.00, h=0.91, r=0.13)      # y -2.43 .. -1.52
BUTTON_ROWS = [1.425, 0.675, -0.075, -0.825]
BUTTON_X = 0.635
TRAY_RIG = (0.0, -1.98, 1.03)
CROWN_TOP, PLINTH_BOTTOM = 2.80, -2.80               # envelope: 3.0 wide x 5.6 high
SHELL_CY = (SHELL_Y0 + SHELL_Y1) / 2
SHELL_H = SHELL_Y1 - SHELL_Y0
ROOT = None


def shell_bmesh(outer, inner, z0, floor_z, z1):
    """Solid block whose front face is recessed to floor_z inside the lip between
    `outer` and `inner` (same point count, same corner order, so the lip is one
    clean quad ring). Explicit topology: the recess cannot be lost to an operator
    quirk and no stale face is left covering it."""
    bm = bmesh.new()
    vo0 = [bm.verts.new((x, y, z0)) for x, y in outer]
    vo1 = [bm.verts.new((x, y, z1)) for x, y in outer]
    vi1 = [bm.verts.new((x, y, z1)) for x, y in inner]
    vif = [bm.verts.new((x, y, floor_z)) for x, y in inner]
    n, m = len(outer), len(inner)
    for i in range(n):
        bm.faces.new((vo0[i], vo0[(i + 1) % n], vo1[(i + 1) % n], vo1[i]))
    for i in range(m):
        bm.faces.new((vi1[i], vif[i], vif[(i + 1) % m], vi1[(i + 1) % m]))
    bm.faces.new(list(reversed(vo0)))
    bm.faces.new(vif)
    if n == m:
        for i in range(n):
            bm.faces.new((vo1[i], vo1[(i + 1) % n], vi1[(i + 1) % n], vi1[i]))
    else:
        ring = vo1 + list(reversed(vi1))
        tris = tessellate_polygon([[(v.co.x, v.co.y, 0.0) for v in vo1],
                                   [(v.co.x, v.co.y, 0.0) for v in reversed(vi1)]])
        for tri in tris:
            try:
                bm.faces.new([ring[i] for i in tri])
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def build_shell():
    """Mint vinyl shell: a sculpted block with a RIM-wide lip around a recessed
    charcoal pocket that holds the fascia and control plate."""
    outer = rrect(SHELL_W, SHELL_H, SHELL_R, seg=10, cy=SHELL_CY)
    inner = rrect(SHELL_W - 2 * RIM, SHELL_H - 2 * RIM, POCKET_R, seg=10, cy=SHELL_CY)
    bm = shell_bmesh(outer, inner, SHELL_Z0, SHELL_Z1 - POCKET_DEPTH, SHELL_Z1)

    def sdf_of(e):
        mid = (e.verts[0].co + e.verts[1].co) / 2
        return rrect_sdf((mid.x, mid.y - SHELL_CY), SHELL_W, SHELL_H, SHELL_R)
    # Small fillet where the lip drops into the pocket, broad quarter-round on the
    # outside, generous round on the back edge. Recompute the loops between bevels.
    bevel_edges(bm, [e for e in _front_edges(bm, SHELL_Z1) if sdf_of(e) <= -RIM / 2], LIP_FILLET, 3)
    bevel_edges(bm, [e for e in _front_edges(bm, SHELL_Z1) if sdf_of(e) > -RIM / 2], LIP_ROUND, 8)
    bevel_edges(bm, _front_edges(bm, SHELL_Z0), BACK_ROUND, 6)

    def in_pocket(f):
        c = f.calc_center_median()
        return c.z < SHELL_Z1 - 0.045 and rrect_sdf((c.x, c.y - SHELL_CY), SHELL_W, SHELL_H, SHELL_R) < -RIM + 0.004
    assign_material(bm, in_pocket, 1)
    covered = [f for f in bm.faces if abs(f.calc_center_median().z - SHELL_Z1) < 1e-4
               and rrect_sdf((f.calc_center_median().x, f.calc_center_median().y - SHELL_CY), SHELL_W, SHELL_H, SHELL_R) < -RIM - 0.01]
    assert not covered, "pocket is covered"
    shell = finish(bm, "CabinetShell", [MAT["mint"], MAT["charcoal"]], parent=ROOT, sharp_angle=40)
    # Carve the lit display case and the delivery cubby straight into the shell.
    cutters = []
    for name, spec, z0 in (("WindowCut", WINDOW, 0.30), ("MouthCut", MOUTH, 0.18)):
        outline = rrect(spec["w"] + 0.04, spec["h"] + 0.04, spec["r"] + 0.02, seg=8, cy=spec["cy"])
        cutters.append(slab(name, outline, z0, 0.95, MAT["dark"]))
    for cutter in cutters:
        mod = shell.modifiers.new(cutter.name, "BOOLEAN")
        mod.operation, mod.solver, mod.object, mod.material_mode = "DIFFERENCE", "EXACT", cutter, "TRANSFER"
    evaluated_apply(shell)
    for cutter in cutters:
        bpy.data.objects.remove(cutter, do_unlink=True)
    mark_smooth(shell.data, 40)
    return shell


def build_cabinet():
    build_shell()
    # Crown band with the embossed marquee, and the plinth the cabinet stands on.
    crown = rrect(SHELL_W, SHELL_Z1 - SHELL_Z0, 0.34, seg=10, cy=-(SHELL_Z0 + SHELL_Z1) / 2)
    slab("CrownBand", crown, 2.58, CROWN_TOP, MAT["charcoal_gloss"], front=0.08, back=0.02, segments=6,
         axes=("x", "-z", "y"), parent=ROOT)
    slab("CrownStripe", rrect(2.6, 0.03, 0.015, seg=4), 0.755, 0.775, MAT["mint"], front=0.008, segments=2,
         loc=(0, 2.62, 0), parent=ROOT)
    text_mesh("MarqueeText", "PICK A DRINK", 0.12, FONTS["rounded"], MAT["ivory"], (0, 2.70, 0.766),
              extrude=0.016, spacing=1.08, parent=ROOT)
    plinth = rrect(SHELL_W - 0.10, SHELL_Z1 - SHELL_Z0 - 0.10, 0.26, seg=8, cy=-(SHELL_Z0 + SHELL_Z1) / 2)
    slab("Plinth", plinth, PLINTH_BOTTOM, -2.71, MAT["charcoal"], back=0.04, segments=4, axes=("x", "-z", "y"),
         parent=ROOT)

    # Continuous ivory fascia, recessed into the shell, with both cavities cut through it.
    fw, fh = SHELL_W - 2 * RIM - 0.04, SHELL_H - 2 * RIM - 0.04
    holes = [rrect(WINDOW["w"], WINDOW["h"], WINDOW["r"], seg=8, cy=WINDOW["cy"]),
             rrect(MOUTH["w"], MOUTH["h"], MOUTH["r"], seg=8, cy=MOUTH["cy"])]
    slab("Fascia", rrect(fw, fh, 0.17, seg=8, cy=SHELL_CY), FASCIA_Z0, FASCIA_Z1, MAT["ivory"], holes=holes,
         front=0.03, segments=5, parent=ROOT)

    # Display case: warm backlight panel, light bar, silver shelf, clean glass.
    slab("DisplayBacklight", rrect(WINDOW["w"] + 0.02, WINDOW["h"] + 0.02, 0.08, seg=6, cy=WINDOW["cy"]),
         0.305, 0.33, MAT["backlight"], parent=ROOT)
    slab("DisplayLightBar", rrect(WINDOW["w"] - 0.1, 0.08, 0.02, seg=3, cy=-0.64), WINDOW["cy"] + WINDOW["h"] / 2 - 0.02,
         WINDOW["cy"] + WINDOW["h"] / 2 + 0.03, MAT["glow"], axes=("x", "-z", "y"), parent=ROOT)
    slab("DisplayShelf", rrect(WINDOW["w"] + 0.02, 0.39, 0.02, seg=3, cy=-0.505), WINDOW["cy"] - WINDOW["h"] / 2 - 0.02,
         WINDOW["cy"] - WINDOW["h"] / 2 + 0.006, MAT["silver"], front=0.004, segments=2, axes=("x", "-z", "y"), parent=ROOT)
    slab("DisplayGlass", rrect(WINDOW["w"] - 0.02, WINDOW["h"] - 0.02, 0.08, seg=6, cy=WINDOW["cy"]), 0.695, 0.705,
         MAT["glass"], parent=ROOT)

    # Control plate (ScreenPanel contract node) and the eight pillow buttons.
    panel = slab("ScreenPanel", rrect(2.54, 3.0, 0.22, seg=8), -0.012, 0.012, MAT["charcoal"], front=0.01,
                 segments=2, loc=(0, 0.3, 0.734), parent=ROOT)
    for index, key in enumerate(KEYS):
        x, y = (-BUTTON_X if index % 2 == 0 else BUTTON_X), BUTTON_ROWS[index // 2]
        slab(f"SelectionSocket_{key}", rrect(1.19, 0.68, 0.19, seg=8), 0.740, 0.772, MAT["mint_dark"],
             holes=[rrect(1.13, 0.62, 0.16, seg=8)], front=0.012, segments=3, loc=(x, y, 0), parent=ROOT)
        button = slab(f"Selection_{key}", rrect(1.11, 0.60, 0.15, seg=8), 0.0, 0.075, MAT["white"], front=0.04,
                      segments=6, profile=0.62, loc=(x, y, 0.7645), parent=ROOT)
        slab(f"SelectionAccent_{key}", rrect(0.07, 0.38, 0.035, seg=6), 0.07, 0.088, MAT["accent_" + key],
             front=0.007, segments=3, loc=(-0.455, 0, 0), parent=button)
        slab(f"SelectionLight_{key}", circle(0.036, 24), 0.07, 0.086, MAT["led"], front=0.008, segments=3,
             loc=(0.455, 0, 0), parent=button)

    # Delivery mouth: glossy housing with a rounded sill, deep charcoal tray, clear hinged flap.
    cy = MOUTH["cy"]
    slab("MouthHousing", rrect(2.26, 1.17, 0.26, seg=8, cy=cy), 0.66, 0.79, MAT["charcoal_gloss"],
         holes=[rrect(MOUTH["w"] + 0.02, MOUTH["h"] + 0.02, MOUTH["r"] + 0.01, seg=8, cy=cy)], front=0.05,
         segments=6, profile=0.55, parent=ROOT)
    floor = rrect(2.24, 0.52, (0.02, 0.02, 0.12, 0.12), seg=6, cy=-0.96)
    slab("TrayFloor", floor, -2.525, -2.445, MAT["charcoal"], front=0.03, back=0.02, segments=4,
         axes=("x", "-z", "y"), parent=ROOT)
    slab("TrayLip", rrect(2.24, 0.10, 0.05, seg=6), 1.17, 1.23, MAT["mint"], front=0.022, back=0.022, segments=3,
         loc=(0, -2.40, 0), parent=ROOT)
    text_mesh("TrayText", "GOOD CHOICE", 0.048, FONTS["rounded"], MAT["ivory"], (0, -2.40, 1.232), extrude=0.006,
              spacing=1.15, parent=ROOT)
    for side in (-1, 1):
        cheek = rrect(0.50, 0.32, (0.02, 0.13, 0.03, 0.03), seg=6, cx=-0.97, cy=-2.29)
        slab(f"TrayCheek_{'R' if side > 0 else 'L'}", cheek, 1.04 if side > 0 else -1.10, 1.10 if side > 0 else -1.04,
             MAT["charcoal"], front=0.02, back=0.02, segments=3, axes=("-z", "y", "x"), parent=ROOT)
    hinge_y, hinge_z = MOUTH["cy"] + MOUTH["h"] / 2 - 0.05, 0.60
    flap = slab("DispenseFlap", rrect(1.96, 0.80, 0.05, seg=6, cy=-0.41), -0.012, 0.012, MAT["acrylic"], front=0.008,
                back=0.008, segments=2, loc=(0, hinge_y, hinge_z), parent=ROOT)
    flap.rotation_euler.x = math.radians(12)
    rod = [(0.0, -1.03, 0, 0), (0.022, -1.03, 0, 0), (0.022, 1.03, 0, 0), (0.0, 1.03, 0, 0)]
    bm = lathe_bmesh(rod, 20)
    finish(bm, "FlapHinge", MAT["silver"], loc=(0, hinge_y, hinge_z), rot=(0, 0, math.pi / 2), parent=ROOT)

    # Coin module and embossed instructions on the strip between the plate and the mouth.
    slab("CoinModule", rrect(0.56, 0.20, 0.05, seg=6), 0.70, 0.775, MAT["silver"], front=0.02, segments=3,
         loc=(0.78, -1.36, 0), parent=ROOT)
    slab("CoinSlot", rrect(0.34, 0.03, 0.012, seg=4), 0.77, 0.779, MAT["dark"], loc=(0.72, -1.36, 0), parent=ROOT)
    slab("CoinReturn", circle(0.036, 28), 0.77, 0.80, MAT["charcoal_gloss"], front=0.012, segments=3,
         loc=(0.97, -1.36, 0), parent=ROOT)
    text_mesh("InstructionText", "INSERT COIN - PICK A DRINK", 0.058, FONTS["rounded"], MAT["charcoal"],
              (-0.62, -1.36, 0.722), extrude=0.006, spacing=1.1, parent=ROOT)
    return panel


# ---------------------------------------------------------------- drinks
DRINKS = {
    "timeline": dict(name="Bloxy Cola", kind="can", atlas=True),
    "projects": dict(name="Mountain Dew", kind="bottle", liquid="#9FD83A", plastic="#4E7D1A", cap="#2C8A2E"),
    "research": dict(name="Witches Brew", kind="can", atlas=True),
    "security": dict(name="Sprite", kind="can"),
    "experience": dict(name="Fanta", kind="bottle", liquid="#FF8B1A", plastic="#A34E12", cap="#FF7A0F"),
    "industry": dict(name="Coca-Cola", kind="can"),
    "research_resume": dict(name="Dr Pepper", kind="can"),
    "activity": dict(name="Yoo-hoo", kind="carton"),
}
CAN_R, CAN_H = 0.165, 0.60
BOTTLE_R, BOTTLE_H = 0.14, 0.85
CARTON_W, CARTON_H, CARTON_D = 0.60, 0.60, 0.38
CARTON_STRAW = (-0.156, CARTON_H / 2, 0.072)
TEMPLATES = {}


def empty(name, loc=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    COLLECTION.objects.link(obj)
    obj.location = B(*loc)
    obj.parent = parent
    obj.empty_display_size = 0.2
    return obj


CAN_LID_Y = 0.282


def can_profile(vtop):
    """(radius, y, material, v): 0 label wrap, 1 silver rim/bottom, 2 lid roll.
    The lid panel itself is a separate pierced disc (see build_can)."""
    return [
        (0.000, -0.282, 1, 0), (0.095, -0.280, 1, 0), (0.128, -0.292, 1, 0), (0.140, -0.300, 1, 0),
        (0.152, -0.300, 1, 0), (0.160, -0.290, 1, 0), (0.165, -0.262, 0, 0.0),
        (0.165, 0.238, 1, vtop), (0.156, 0.262, 1, vtop), (0.147, 0.278, 1, vtop), (0.149, 0.287, 1, vtop),
        (0.156, 0.293, 1, vtop), (0.156, 0.300, 1, vtop), (0.147, 0.300, 1, vtop), (0.140, 0.292, 2, vtop),
        (0.134, CAN_LID_Y, 2, vtop),
    ]


def opening_outline(cz=0.092, rx=0.036, rz=0.038, seg=28):
    """Stay-tab opening in lid-local (x, y) where local y maps onto -Z: a soft
    teardrop centred cz toward the viewer, widest at the rim side."""
    pts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        pts.append((rx * math.cos(a) * (1 - 0.2 * math.sin(a)), -cz + rz * math.sin(a)))
    return pts


def build_can(key, spec, image, parent):
    atlas = spec.get("atlas", False)
    label = material(f"Label_{key}", "#FFFFFF", roughness=0.34, coat=0.6, coat_roughness=0.08, specular=0.5,
                     texture=image)
    # Roblox atlases: label on the lower half (front at u=.75); every lid is real geometry.
    body = lathe(f"Drink_{key}_Body", can_profile(0.5 if atlas else 1.0), [label, MAT["silver"], MAT["silver"]],
                 segments=56, u_offset=0.75 if atlas else 0.5, parent=parent)
    # Pierced lid panel over a dark interior: the opening is a real hole, not paint.
    slab(f"Drink_{key}_Inner", circle(0.133, 40), 0.246, 0.252, MAT["dark"], axes=("x", "-z", "y"), parent=parent)
    slab(f"Drink_{key}_Lid", circle(0.1375, 56), CAN_LID_Y - 0.003, CAN_LID_Y + 0.003, MAT["silver"],
         holes=[opening_outline()], axes=("x", "-z", "y"), parent=parent)
    # Pull tab: nose resting beside the opening, ring end lifted 7.5 degrees off the lid.
    tab_bm = slab_bmesh(rrect(0.070, 0.142, 0.030, seg=6, cy=0.028), 0.0, 0.006,
                        holes=[rrect(0.040, 0.052, 0.018, seg=6, cy=0.058)], front=0.002, segments=2)
    bmesh.ops.transform(tab_bm, matrix=axis_matrix(("x", "-z", "y")), verts=tab_bm.verts[:])
    bmesh.ops.transform(tab_bm, matrix=Matrix.Rotation(math.radians(7.5), 4, "X"), verts=tab_bm.verts[:])
    bmesh.ops.translate(tab_bm, verts=tab_bm.verts[:], vec=(0, CAN_LID_Y + 0.009, 0))
    tab = finish(tab_bm, f"Drink_{key}_Tab", MAT["silver"], parent=parent)
    slab(f"Drink_{key}_Rivet", circle(0.014, 20), CAN_LID_Y + 0.002, CAN_LID_Y + 0.019, MAT["silver"], front=0.004,
         segments=2, axes=("x", "-z", "y"), parent=parent)
    return dict(kind="can", name=spec["name"], diameter=2 * CAN_R, height=CAN_H, bodyRadius=CAN_R,
                rimRadius=0.156, grip=[0.0, -0.03, 0.0], spout=[0.0, 0.282, 0.105], spoutNormal=[0.0, 1.0, 0.0],
                capNode=None, tabNode=tab.name, bodyNode=body.name)


def build_bottle(key, spec, image, parent):
    plastic = material(f"Plastic_{key}", spec["plastic"], roughness=0.06, alpha=0.20, coat=1.0,
                       coat_roughness=0.03, specular=0.9)
    liquid = material(f"Liquid_{key}", spec["liquid"], roughness=0.12, coat=0.8, coat_roughness=0.05, specular=0.7)
    cap = material(f"Cap_{key}", spec["cap"], roughness=0.35, coat=0.5, coat_roughness=0.1)
    label = material(f"Label_{key}", "#FFFFFF", roughness=0.38, coat=0.5, coat_roughness=0.1, texture=image)
    shell = [
        (0.000, -0.410, 0, 0), (0.060, -0.418, 0, 0), (0.105, -0.425, 0, 0), (0.128, -0.418, 0, 0),
        (0.138, -0.395, 0, 0), (0.140, -0.330, 0, 0), (0.140, -0.240, 0, 0), (0.131, -0.190, 0, 0),
        (0.131, 0.020, 0, 0), (0.140, 0.070, 0, 0), (0.140, 0.190, 0, 0), (0.128, 0.240, 0, 0),
        (0.105, 0.285, 0, 0), (0.078, 0.315, 0, 0), (0.058, 0.335, 0, 0), (0.050, 0.350, 0, 0),
        (0.050, 0.372, 0, 0), (0.060, 0.374, 0, 0), (0.060, 0.384, 0, 0), (0.050, 0.386, 0, 0),
        (0.050, 0.412, 0, 0), (0.044, 0.412, 0, 0), (0.044, 0.352, 0, 0), (0.070, 0.312, 0, 0),
    ]
    body = lathe(f"Drink_{key}_Body", shell, plastic, segments=56, parent=parent, sharp_angle=50)
    fill = [
        (0.000, -0.404, 0, 0), (0.060, -0.411, 0, 0), (0.100, -0.417, 0, 0), (0.125, -0.408, 0, 0),
        (0.133, -0.380, 0, 0), (0.134, -0.330, 0, 0), (0.134, -0.240, 0, 0), (0.125, -0.190, 0, 0),
        (0.125, 0.020, 0, 0), (0.134, 0.070, 0, 0), (0.134, 0.190, 0, 0), (0.122, 0.240, 0, 0),
        (0.100, 0.283, 0, 0), (0.082, 0.300, 0, 0), (0.056, 0.322, 0, 0), (0.040, 0.338, 0, 0),
        (0.000, 0.342, 0, 0),
    ]
    lathe(f"Drink_{key}_Liquid", fill, liquid, segments=56, parent=parent, sharp_angle=50)
    band = [(0.1425, -0.235, 0, 0.0), (0.1335, -0.190, 0, 0.15), (0.1335, 0.020, 0, 0.85), (0.1425, 0.065, 0, 1.0)]
    lathe(f"Drink_{key}_Label", band, label, segments=56, parent=parent, sharp_angle=50)
    ring = [(0.051, 0.372, 0, 0), (0.063, 0.3745, 0, 0), (0.063, 0.3835, 0, 0), (0.051, 0.386, 0, 0)]
    lathe(f"Drink_{key}_Ring", ring, cap, segments=48, parent=parent)
    cap_profile = [(0.000, 0.386, 0, 0), (0.062, 0.386, ("rib", 0), 0), (0.062, 0.420, ("rib", 0), 0),
                   (0.056, 0.4265, 0, 0), (0.000, 0.4285, 0, 0)]
    cap_obj = lathe(f"Drink_{key}_Cap", cap_profile, cap, segments=48, rib=0.0035, parent=parent, sharp_angle=50)
    return dict(kind="bottle", name=spec["name"], diameter=2 * BOTTLE_R, height=BOTTLE_H, bodyRadius=BOTTLE_R,
                mouthRadius=0.05, grip=[0.0, -0.08, 0.0], spout=[0.0, 0.412, 0.0], spoutNormal=[0.0, 1.0, 0.0],
                capNode=cap_obj.name, capHeight=0.0425, tabNode=None, bodyNode=body.name)


def build_carton(key, spec, image, parent):
    paper = material(f"Carton_{key}", "#FFFFFF", roughness=0.62, coat=0.15, coat_roughness=0.3, specular=0.4,
                     texture=image)
    yellow = material(f"CartonFold_{key}", "#FFC524", roughness=0.62, coat=0.15, coat_roughness=0.3, specular=0.4)
    foil = MAT["silver"]
    w, h, d = CARTON_W / 2, CARTON_H / 2, CARTON_D / 2
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(CARTON_W, CARTON_H, CARTON_D), verts=bm.verts[:])
    regions = {"front": (0.0, 0.5, 0.47, 0.53), "side": (0.5, 0.34, 0.47, 0.53),
               "top": (0.0, 0.5, 0.15, 0.32), "bottom": (0.55, 0.40, 0.05, 0.37)}
    for f in bm.faces:
        n = f.normal
        if abs(n.y) > 0.5:
            u0, du, v0, dv = regions["top" if n.y > 0 else "bottom"]
            for loop in f.loops:
                p = loop.vert.co
                loop[uv_layer].uv = (u0 + (p.x / CARTON_W + 0.5) * du, v0 + ((-p.z if n.y > 0 else p.z) / CARTON_D + 0.5) * dv)
        else:
            u0, du, v0, dv = regions["front" if abs(n.z) > 0.5 else "side"]
            right = Vector((0, 1, 0)).cross(n)
            span = CARTON_W if abs(n.z) > 0.5 else CARTON_D
            for loop in f.loops:
                p = loop.vert.co
                loop[uv_layer].uv = (u0 + (p.dot(right) / span + 0.5) * du, v0 + (p.y / CARTON_H + 0.5) * dv)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.014, segments=3, profile=0.5, affect="EDGES", clamp_overlap=True)
    body = finish(bm, f"Drink_{key}_Body", paper, parent=parent, sharp_angle=40)
    # Folded top: centre seam fin and the two pressed-down ears on the short sides.
    slab(f"Drink_{key}_Seam", rrect(0.56, 0.012, 0.005, seg=3), h - 0.004, h + 0.022, yellow, front=0.004,
         segments=2, axes=("x", "-z", "y"), parent=parent)
    for side in (-1, 1):
        ear = [(0.0, h - 0.002), (-d + 0.02, h - 0.002), (0.0, h - 0.17), (d - 0.02, h - 0.002)]
        ear_pts = [(side * (-z), y) for z, y in ear]
        slab(f"Drink_{key}_Ear{'R' if side > 0 else 'L'}", ear_pts, side * w - 0.004, side * w + 0.010, yellow,
             front=0.004, segments=2, axes=("-z", "y", "x"), parent=parent)
    slab(f"Drink_{key}_StrawFoil", circle(0.034, 24), h - 0.002, h + 0.004, foil, front=0.002, segments=2,
         axes=("x", "-z", "y"), loc=(CARTON_STRAW[0], 0, CARTON_STRAW[2]), parent=parent)
    return dict(kind="carton", name=spec["name"], diameter=CARTON_W, height=CARTON_H, depth=CARTON_D,
                size=[CARTON_W, CARTON_H, CARTON_D], grip=[0.0, -0.05, 0.0],
                spout=[CARTON_STRAW[0], CARTON_STRAW[1] + 0.004, CARTON_STRAW[2]], spoutNormal=[0.0, 1.0, 0.0],
                strawHoleRadius=0.03, capNode=None, tabNode=None, bodyNode=body.name)


def build_drinks(images):
    """Eight branded templates inside the hidden DrinkLibrary, each centred on its origin."""
    library = empty("DrinkLibrary", (0, -0.35, 0.05), parent=ROOT)
    builders = {"can": build_can, "bottle": build_bottle, "carton": build_carton}
    for index, key in enumerate(KEYS):
        spec = DRINKS[key]
        template = empty(f"Drink_{key}", (-1.05 + index * 0.30, 0, 0), parent=library)
        info = builders[spec["kind"]](key, spec, images[key], template)
        info["key"] = key
        template["drink"] = info
        TEMPLATES[key] = template
    return library


def clone_template(key, name, loc, scale, parent):
    """Instance a template's meshes (shared mesh data, zero extra geometry)."""
    template = TEMPLATES[key]
    holder = empty(name, loc, parent=parent)
    holder.scale = (scale, scale, scale)
    for child in template.children:
        copy = child.copy()
        copy.name = f"{name}_{child.name.split('_', 2)[-1]}"
        copy.parent = holder
        COLLECTION.objects.link(copy)
    return holder


def build_display_and_dispensed():
    shelf_top = WINDOW["cy"] - WINDOW["h"] / 2 + 0.006
    scale = 0.5
    widths = {"can": 2 * CAN_R, "bottle": 2 * BOTTLE_R, "carton": CARTON_W}
    heights = {"can": CAN_H, "bottle": BOTTLE_H, "carton": CARTON_H}
    total = sum(widths[DRINKS[k]["kind"]] for k in KEYS) * scale
    usable = WINDOW["w"] - 0.24
    gap = (usable - total) / (len(KEYS) - 1)
    x = -usable / 2
    for key in KEYS:
        kind = DRINKS[key]["kind"]
        w = widths[kind] * scale
        clone_template(key, f"DisplayDrink_{key}", (x + w / 2, shelf_top + heights[kind] * scale / 2, 0.50), scale, ROOT)
        x += w + gap
    dispensed = empty("DispensedDrink", TRAY_RIG, parent=ROOT)
    clone_template("timeline", "DispensedDefault", (0, 0, 0), 1.0, dispensed)
    return dispensed


# ---------------------------------------------------------------- assembly
MASCOT = ROOT_DIR / "assets" / "mascot.glb"
STUDIO = {}


def build_all(reuse_labels=True):
    """Fresh scene -> complete VendingMachine hierarchy (cabinet, library, display, tray)."""
    global SCENE, COLLECTION, ROOT
    SCENE = reset_scene()
    COLLECTION = bpy.data.collections.new("VendingMachine")
    SCENE.collection.children.link(COLLECTION)
    load_fonts()
    images = build_labels(reuse=reuse_labels)
    build_materials()
    ROOT = empty("VendingMachine")
    build_cabinet()
    build_drinks(images)
    build_display_and_dispensed()
    return ROOT


def tree(obj):
    yield obj
    for child in obj.children:
        yield from tree(child)


# ---------------------------------------------------------------- previews
def studio_scene():
    """Camera plus lighting that mirrors hero.js (warm key upper-left-front, cool fill
    right, two rims behind) in a collection that is never exported."""
    sc = bpy.context.scene
    coll = bpy.data.collections.get("Studio") or bpy.data.collections.new("Studio")
    if coll.name not in sc.collection.children:
        sc.collection.children.link(coll)
    for obj in list(coll.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    cam = bpy.data.objects.new("PreviewCam", bpy.data.cameras.new("PreviewCam"))
    coll.objects.link(cam)
    sc.camera = cam

    def sun(name, direction, energy, color=(1, 1, 1), angle=6.0):
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy, ld.color, ld.angle = energy, color, math.radians(angle)
        lo = bpy.data.objects.new(name, ld)
        coll.objects.link(lo)
        lo.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()
        return lo
    sun("Key", B(-3.6, 4.6, 5.2), 3.6, (1.0, 0.953, 0.90), 8.0)
    sun("Fill", B(5.2, 1.3, 4.6), 0.9, (0.867, 0.91, 1.0), 25.0)
    sun("Rim", B(2.8, 3.6, -4.6), 1.6, (1, 1, 1), 10.0)
    sun("RimL", B(-3.4, 2.6, -3.8), 0.9, (0.94, 1.0, 0.94), 10.0)
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.86, 0.88, 0.90, 1)
        bg.inputs[1].default_value = 0.35
    sc.render.engine = "BLENDER_EEVEE"
    for attr, value in (("use_raytracing", True), ("use_shadows", True), ("use_fast_gi", False)):
        if hasattr(sc.eevee, attr):
            setattr(sc.eevee, attr, value)
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.resolution_percentage = 100
    STUDIO.update(camera=cam, collection=coll)
    return cam


def aim(loc, target, lens=50.0, ortho=None):
    """Point the preview camera (glTF coordinates in, Blender placement out)."""
    cam = STUDIO["camera"]
    cam.location = B(*loc)
    cam.rotation_euler = (Vector(B(*target)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cam.data.ortho_scale = ortho
    cam.data.lens = lens
    cam.data.clip_end = 200
    return cam


def render_png(path, size, samples=48, transparent=False):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.eevee.taa_render_samples = samples
    sc.render.film_transparent = transparent
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return str(path)


def import_frog(scale, loc):
    """Place the ORIGINAL mascot (assets/mascot.glb, read only) next to the cabinet.
    glTF coordinates in; the bubble and camera that ship with it are dropped."""
    before = {o.name for o in bpy.data.objects}
    bpy.ops.import_scene.gltf(filepath=str(MASCOT))
    new = [o for o in bpy.data.objects if o.name not in before]
    coll = bpy.data.collections.get("Frog") or bpy.data.collections.new("Frog")
    if coll.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(coll)
    rig = bpy.data.objects.new("FrogRig", None)
    coll.objects.link(rig)
    rig.location = B(*loc)
    rig.scale = (scale, scale, scale)
    for obj in new:
        if obj.name.startswith(("ChatBubble", "BubbleRig", "HeroCam")):
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        for c in list(obj.users_collection):
            c.objects.unlink(obj)
        coll.objects.link(obj)
        if obj.parent is None:
            obj.parent = rig
    return rig


def remove_frog():
    coll = bpy.data.collections.get("Frog")
    if coll:
        for obj in list(coll.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.collections.remove(coll)


def render_previews(out_dir=PREVIEW_DIR, with_frog=True, samples=48):
    """Inspection renders. Library templates are fanned out and the frog is
    imported only for the shots that need them; everything is restored after."""
    out = {}
    aim((3.6, 1.7, 10.8), (0.0, 0.0, 0.0), lens=60)
    out["cabinet"] = render_png(out_dir / "cabinet-three-quarter.png", (1200, 1500), samples)
    aim((0.0, 0.0, 14.0), (0.0, 0.0, 0.0), ortho=6.1)
    out["front"] = render_png(out_dir / "cabinet-front.png", (900, 1500), samples)
    aim((1.7, 1.5, 3.9), (0.15, 0.55, 0.6), lens=70)
    out["panel"] = render_png(out_dir / "panel-closeup.png", (1300, 1000), samples)
    aim((1.5, -1.0, 3.3), (0.0, -2.05, 0.75), lens=60)
    out["tray"] = render_png(out_dir / "tray-closeup.png", (1300, 1000), samples)
    aim((0.4, 2.5, 3.4), (0.0, 2.12, 0.55), lens=70)
    out["display"] = render_png(out_dir / "display-closeup.png", (1400, 700), samples)
    # Drinks: fan the library out in front of the cabinet, uncap one bottle, restore.
    library = bpy.data.objects["DrinkLibrary"]
    saved = {o.name: o.location.copy() for o in tree(library)}
    library.location = B(0.0, 0.25, 3.0)
    for index, key in enumerate(KEYS):
        TEMPLATES[key].location = B(-2.24 + index * 0.64, 0.0, 0.0)
    cap = bpy.data.objects.get("Drink_experience_Cap")
    hidden = []
    if cap:
        cap.hide_render = True
        hidden.append(cap)
    aim((0.0, 0.8, 12.0), (0.0, 0.15, 3.0), lens=55)
    out["lineup"] = render_png(out_dir / "drinks-lineup.png", (2000, 900), samples)
    aim((0.2, 2.6, 7.6), (0.0, 0.3, 3.0), lens=40)
    out["tops"] = render_png(out_dir / "drinks-tops.png", (2000, 900), samples)
    for obj in hidden:
        obj.hide_render = False
    for name, loc in saved.items():
        bpy.data.objects[name].location = loc
    if with_frog and MASCOT.exists():
        # Desktop (1440x900): cabinet fills the left 45%; the frog sits right at 1.3x.
        rig = import_frog(1.3, (4.82, -1.24, 0.3))
        aim((2.35, -0.07, 30.0), (2.35, -0.07, 0.0), ortho=9.69)
        out["desktop"] = render_png(out_dir / "composition-desktop.png", (1600, 1000), samples)
        aim((2.55, 0.0, 30.0), (2.55, 0.0, 0.0), ortho=12.4)
        out["poster"] = render_png(out_dir / "poster-candidate.png", (1600, 800), samples, transparent=True)
        # Phone (390x844): cabinet top-aligned under the bubble, enlarged frog by the lower tray.
        rig.scale = (1.23, 1.23, 1.23)
        rig.location = B(2.02, -3.07, 1.1)
        aim((1.08, -0.36, 30.0), (1.08, -0.36, 0.0), ortho=11.3)
        out["phone"] = render_png(out_dir / "composition-phone.png", (780, 1688), samples)
        remove_frog()
    return out


# ---------------------------------------------------------------- export + validation
def export_glb(path=OUTPUT):
    """Write the VendingMachine hierarchy only: Y-up, extras, embedded WebP textures."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    for obj in bpy.data.objects:
        obj.select_set(False)
    for obj in tree(ROOT):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = ROOT
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_extras=True,
        export_apply=True, export_image_format="WEBP", export_image_quality=90, export_materials="EXPORT",
        export_normals=True, export_texcoords=True, export_tangents=False, export_cameras=False,
        export_lights=False, export_animations=False, export_skins=False, export_morph=False,
        export_hierarchy_flatten_objs=False, export_import_convert_lighting_mode="SPEC")
    return path


def save_blend(path=SRC_DIR / "vending-machine.blend"):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True)
    return path


EXPECTED_DRINKS = {"timeline": ("Bloxy Cola", "can"), "projects": ("Mountain Dew", "bottle"),
                   "research": ("Witches Brew", "can"), "security": ("Sprite", "can"),
                   "experience": ("Fanta", "bottle"), "industry": ("Coca-Cola", "can"),
                   "research_resume": ("Dr Pepper", "can"), "activity": ("Yoo-hoo", "carton")}


def _quat_matrix(q):
    x, y, z, w = q
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]


def _node_matrix(node):
    if "matrix" in node:
        c = node["matrix"]
        return [[c[j * 4 + i] for j in range(4)] for i in range(4)]
    t = node.get("translation", [0, 0, 0])
    r = _quat_matrix(node.get("rotation", [0, 0, 0, 1]))
    s = node.get("scale", [1, 1, 1])
    return [[r[i][j] * s[j] for j in range(3)] + [t[i]] for i in range(3)] + [[0, 0, 0, 1]]


def _mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def _apply(m, p):
    return [sum(m[i][k] * (p[k] if k < 3 else 1.0) for k in range(4)) for i in range(3)]


def validate_glb(path=OUTPUT):
    """Parse the GLB (stdlib only) and check the runtime contract. Returns a report dict."""
    import struct
    path = Path(path)
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<III", data, 0)
    problems = []
    if magic != 0x46546C67 or version != 2 or length != len(data):
        problems.append("bad GLB header")
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20:20 + chunk_len])
    nodes = gltf.get("nodes", [])
    names = [n.get("name", "") for n in nodes]
    dupes = sorted({n for n in names if names.count(n) > 1})
    if dupes:
        problems.append(f"duplicate node names {dupes}")
    index = {n.get("name"): i for i, n in enumerate(nodes)}
    parent_of = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent_of[c] = i

    def require(name):
        if name not in index:
            problems.append(f"missing node {name}")
            return None
        return nodes[index[name]]

    def mesh_bounds(node):
        if node is None or "mesh" not in node:
            return None
        lo, hi = [math.inf] * 3, [-math.inf] * 3
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            acc = gltf["accessors"][prim["attributes"]["POSITION"]]
            lo = [min(a, b) for a, b in zip(lo, acc["min"])]
            hi = [max(a, b) for a, b in zip(hi, acc["max"])]
        return lo, hi

    def close(a, b, tol=0.003):
        return all(abs(x - y) <= tol for x, y in zip(a, b))

    root = require("VendingMachine")
    panel = require("ScreenPanel")
    if panel:
        if not close(panel.get("translation", [0, 0, 0]), [0, 0.3, 0.734]):
            problems.append(f"ScreenPanel translation {panel.get('translation')}")
        lo, hi = mesh_bounds(panel)
        if not (close(lo, [-1.27, -1.5, -0.012]) and close(hi, [1.27, 1.5, 0.012])):
            problems.append(f"ScreenPanel bounds {lo} {hi}")
    for i, key in enumerate(KEYS):
        button = require(f"Selection_{key}")
        if not button:
            continue
        expect = [-0.635 if i % 2 == 0 else 0.635, BUTTON_ROWS[i // 2], 0.7645]
        if not close(button.get("translation", [0, 0, 0]), expect):
            problems.append(f"Selection_{key} translation {button.get('translation')} != {expect}")
        lo, hi = mesh_bounds(button)
        if not (close(lo, [-0.555, -0.30, 0.0]) and close(hi, [0.555, 0.30, 0.075])):
            problems.append(f"Selection_{key} bounds {lo} {hi}")
    tray = require("DispensedDrink")
    if tray and not close(tray.get("translation", [0, 0, 0]), list(TRAY_RIG)):
        problems.append(f"DispensedDrink translation {tray.get('translation')}")
    require("DispenseFlap")
    require("DisplayGlass")
    library = require("DrinkLibrary")
    drinks = {}
    for key in KEYS:
        node = require(f"Drink_{key}")
        if node is None:
            continue
        if library and index[f"Drink_{key}"] not in library.get("children", []):
            problems.append(f"Drink_{key} is not a DrinkLibrary child")
        meta = (node.get("extras") or {}).get("drink")
        if not isinstance(meta, dict):
            problems.append(f"Drink_{key} has no extras.drink")
            continue
        name, kind = EXPECTED_DRINKS[key]
        if meta.get("name") != name or meta.get("kind") != kind or meta.get("key") != key:
            problems.append(f"Drink_{key} identity {meta.get('name')}/{meta.get('kind')}/{meta.get('key')}")
        for field in ("grip", "spout", "spoutNormal"):
            v = meta.get(field)
            if not (isinstance(v, list) and len(v) == 3 and all(isinstance(x, (int, float)) and math.isfinite(x) for x in v)):
                problems.append(f"Drink_{key}.{field} = {v}")
        for field in ("diameter", "height"):
            v = meta.get(field)
            if not (isinstance(v, (int, float)) and v > 0):
                problems.append(f"Drink_{key}.{field} = {v}")
        subtree = set()
        stack = [index[f"Drink_{key}"]]
        while stack:
            i = stack.pop()
            subtree.add(nodes[i].get("name"))
            stack.extend(nodes[i].get("children", []))
        for field in ("capNode", "tabNode", "bodyNode"):
            v = meta.get(field)
            if v not in (None, "") and v not in subtree:
                problems.append(f"Drink_{key}.{field} '{v}' is not a descendant")
            if v is not None and not isinstance(v, str):
                problems.append(f"Drink_{key}.{field} not serializable: {v!r}")
        if kind == "bottle" and not meta.get("capNode"):
            problems.append(f"Drink_{key} bottle lacks capNode")
        if kind == "can" and not meta.get("tabNode"):
            problems.append(f"Drink_{key} can lacks tabNode")
        if not meta.get("bodyNode"):
            problems.append(f"Drink_{key} lacks bodyNode")
        drinks[key] = {k: meta.get(k) for k in ("name", "kind", "diameter", "height", "grip", "spout",
                                                  "capNode", "tabNode", "bodyNode")}
    # World bounds of the whole hierarchy from accessor extents (library excluded: hidden at runtime).
    lo, hi = [math.inf] * 3, [-math.inf] * 3
    identity = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    stack = [(index["VendingMachine"], identity)] if root else []
    nonfinite = 0
    while stack:
        i, parent_m = stack.pop()
        node = nodes[i]
        m = _mat_mul(parent_m, _node_matrix(node))
        if node.get("name") == "DrinkLibrary":
            continue
        b = mesh_bounds(node)
        if b:
            for cx in (b[0][0], b[1][0]):
                for cy in (b[0][1], b[1][1]):
                    for cz in (b[0][2], b[1][2]):
                        p = _apply(m, [cx, cy, cz])
                        if not all(math.isfinite(v) for v in p):
                            nonfinite += 1
                        lo = [min(a, v) for a, v in zip(lo, p)]
                        hi = [max(a, v) for a, v in zip(hi, p)]
        stack.extend((c, m) for c in node.get("children", []))
    if nonfinite:
        problems.append(f"{nonfinite} non-finite transformed vertices")
    finite = all(math.isfinite(v) for v in lo + hi)
    if not finite:
        problems.append("hierarchy bounds not finite")
    else:
        size = [h - l for l, h in zip(lo, hi)]
        if abs(size[0] - 3.0) > 0.06 or abs(size[1] - 5.6) > 0.06:
            problems.append(f"envelope {size[0]:.3f} x {size[1]:.3f} (expected ~3.0 x 5.6)")
    for acc in gltf.get("accessors", []):
        for key in ("min", "max"):
            if key in acc and not all(math.isfinite(v) for v in acc[key]):
                problems.append("non-finite accessor bounds")
    images = gltf.get("images", [])
    if len(images) != 8:
        problems.append(f"{len(images)} images embedded (expected 8)")
    for img in images:
        if "bufferView" not in img:
            problems.append(f"image {img.get('name')} is not embedded")
    tris = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            if "indices" in prim:
                tris += gltf["accessors"][prim["indices"]]["count"] // 3
    return {"file": str(path), "bytes": len(data), "ok": not problems, "problems": problems,
            "nodes": len(nodes), "meshes": len(gltf.get("meshes", [])), "materials": len(gltf.get("materials", [])),
            "triangles": tris, "images": [(i.get("name"), i.get("mimeType")) for i in images],
            "bounds": [lo, hi] if finite else None, "extensions": gltf.get("extensionsUsed", []), "drinks": drinks}


def main():
    if "--validate" in ARGS or bpy is None:
        report = validate_glb(OUTPUT)
        print(json.dumps(report, indent=1))
        sys.exit(0 if report["ok"] else 1)
    build_all(reuse_labels="--labels" not in ARGS)
    studio_scene()
    if "--preview" in ARGS:
        print(json.dumps(render_previews(), indent=1))
    export_glb(OUTPUT)
    if "--blend" in ARGS:
        save_blend()
    print(json.dumps(validate_glb(OUTPUT), indent=1))


if __name__ == "__main__":
    main()
