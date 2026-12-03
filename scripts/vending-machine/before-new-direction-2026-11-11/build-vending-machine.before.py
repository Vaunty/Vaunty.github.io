"""Build the portfolio's sculpted vinyl-toy drink machine in Blender 5.2 (revamp 2026-11-11).

Run:  blender --background --python scripts/build-vending-machine.py -- [--preview] [--blend] [--labels]
      python scripts/build-vending-machine.py --validate      (checks the exported GLB, no Blender needed)
--labels repaints the six drawn label textures; by default the PNGs already in
scripts/vending-machine/textures are reused. --preview renders the inspection
shots into scripts/vending-machine/previews (the frog compositions need assets/mascot.glb).

Every coordinate in this file is written in glTF space (X right, Y up, Z toward
the viewer) and converted to Blender space only when a mesh is finalised, so the
exported file (export_yup) matches the numbers written here.

Physical design (proportions follow a real floor machine, roughly 1 : 1.8 : 0.8):
  * envelope 3.1 wide x 5.6 high x 2.54 deep (z -1.74 .. 0.80) plus the delivery sill to z 1.24
  * deep mint carcass (z -1.74 .. 0.30) on four chrome feet, charcoal crown with a lit marquee
  * 0.46-thick wrapping door (z 0.30 .. 0.76) with a full-height glass window on the left,
    a recessed control column on the right and a push-door delivery port below the window
  * window: five aluminium shelves, dispensing coils and 120 pieces of packed stock (eight drinks,
    three rows deep) in front of a warm backlit wall between two LED strips

Integration contract (consumed by src/vending-machine.js; coordinates CHANGED in this revamp):
  * root node VendingMachine; ScreenPanel 1.02 x 3.92 x 0.024 at (0.85, 0.06, 0.734), front z=.746.
    Its height is exactly eight button pitches (0.49) and it is centred on the column, so an
    8-row CSS grid over the projected panel lands one HTML label on each modelled button face.
  * Selection_<key> buttons stacked in one column at x=0.85,
    y = 1.775, 1.285, 0.795, 0.305, -0.185, -0.675, -1.165, -1.655 (KEYS order), faces 0.98 x 0.43, front z~.8395
  * DispensedDrink movable parent at the tray (-0.61, -1.98, 1.03) under the window; DispenseFlap and DisplayGlass kept
  * DrinkLibrary holds the eight Drink_<key> templates centred on their own origin,
    labels facing +Z; the runtime hides the library and clones the chosen template.
  * Drink_activity is the Yoo-hoo GLASS bottle (kind "bottle", removable Drink_activity_Cap);
    the frog's original carton lives in assets/mascot.glb and is untouched.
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
    for coll in list(bpy.data.collections):      # earlier builds leave empty VendingMachine.00x collections behind
        if not coll.objects and not coll.children:
            bpy.data.collections.remove(coll)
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
              spacing=1.0, face="front", resolution=3):
    """3D text converted to a mesh. face='front' reads along +Z; face='up' lies flat
    on an upward surface reading toward -Z."""
    curve = bpy.data.curves.new(name + "Glyphs", "FONT")
    curve.body = body
    if font is not None:
        curve.font = font
    curve.size = size
    curve.align_x = align
    curve.align_y = "CENTER"
    curve.resolution_u = resolution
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
    FONTS["rounded"] = load_font("ARLRDBD.TTF")        # rounded bold (also the Yoo-hoo wordmark stand-in)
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


def label_yoohoo(path):
    """Glass-bottle wrap in the same voice as the frog's carton art: yellow field,
    chocolate drip band, blue rounded 'yoo-hoo' with a white keyline and red swoosh."""
    s = LabelStudio("yoohoo")
    s.rect(0.5, 0.5, 1.0, 1.0, "#FFC524")
    drip = [(0.0, 1.0), (1.0, 1.0)]
    for i in range(40, -1, -1):
        u = i / 40
        drip.append((u, 0.835 + 0.045 * (0.5 + 0.5 * math.sin(u * 31.0)) + 0.025 * (0.5 + 0.5 * math.cos(u * 11.0 + 1.0))))
    s.poly(drip, "#8A4A12", 0.001)
    for u, v, r in ((0.09, 0.80, 0.022), (0.31, 0.77, 0.026), (0.58, 0.81, 0.018), (0.80, 0.76, 0.028), (0.95, 0.80, 0.016)):
        s.ellipse(u, v, r, r * 1.8, "#8A4A12", 0.002)
        s.ellipse(u, v - 0.05, r * 0.8, r * 0.9, "#8A4A12", 0.002)
    s.rect(0.5, 0.04, 1.0, 0.08, "#8A4A12", 0.001)
    for u, v, r in ((0.12, 0.10, 0.02), (0.44, 0.11, 0.024), (0.70, 0.095, 0.017), (0.90, 0.115, 0.022)):
        s.ellipse(u, v, r, r * 1.6, "#8A4A12", 0.002)
    # Wordmark in two halves with a drawn middle dot (the rounded font has no U+00B7 glyph).
    s.text("yoo", 0.455, 0.555, 0.32, FONTS["rounded"], "#1D43B2", 0.005, shear=0.06,
           outline=("#FFFFFF", 0.016), spacing=0.96, align="RIGHT")
    s.ellipse(0.5, 0.515, 0.030, 0.052, "#FFFFFF", 0.0045)
    s.ellipse(0.5, 0.515, 0.020, 0.034, "#1D43B2", 0.005)
    s.text("hoo", 0.545, 0.555, 0.32, FONTS["rounded"], "#1D43B2", 0.005, shear=0.06,
           outline=("#FFFFFF", 0.016), spacing=0.96, align="LEFT")
    s.stroke([(0.22, 0.345), (0.45, 0.335), (0.70, 0.35), (0.83, 0.38)], 0.018, "#E31E24", 0.004)
    s.text("Chocolate Drink", 0.5, 0.235, 0.085, FONTS["rounded"], "#6B3A12", 0.005, spacing=1.0)
    s.text("SHAKE WELL • SERVE COLD", 0.5, 0.17, 0.038, FONTS["bold"], "#6B3A12", 0.005, spacing=1.15)
    return s.render(path)


DRAWN_LABELS = {"security": (label_sprite, "sprite-label.png"), "industry": (label_coca_cola, "coca-cola-label.png"),
                "research_resume": (label_dr_pepper, "dr-pepper-label.png"),
                "projects": (label_mountain_dew, "mountain-dew-label.png"), "experience": (label_fanta, "fanta-label.png"),
                "activity": (label_yoohoo, "yoohoo-bottle-label.png")}
SUPPLIED_ATLASES = {"timeline": "bloxy-cola.png", "research": "witches-brew.png"}


def build_labels(reuse=True):
    """Load (or, with reuse=False, repaint) the six drawn labels and load the two supplied Roblox atlases."""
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
    for key, filename in SUPPLIED_ATLASES.items():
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
    MAT["mint"] = material("MintShell", "#55CBA0", roughness=0.28, coat=1.0, coat_roughness=0.05, specular=0.55)
    MAT["mint_dark"] = material("MintTrim", "#3AAE86", roughness=0.30, coat=0.9, coat_roughness=0.08)
    MAT["ivory"] = material("IvoryFascia", "#F4EFE2", roughness=0.40, coat=0.5, coat_roughness=0.12)
    MAT["charcoal"] = material("CharcoalSatin", "#262A30", roughness=0.46, coat=0.35, coat_roughness=0.18)
    MAT["charcoal_gloss"] = material("CharcoalGloss", "#1C1F24", roughness=0.22, coat=1.0, coat_roughness=0.04)
    MAT["rubber"] = material("RubberBlack", "#15181B", roughness=0.72, specular=0.35)
    MAT["white"] = material("WarmWhiteButton", "#FFFBF1", roughness=0.26, coat=0.9, coat_roughness=0.08)
    MAT["silver"] = material("BrushedSilver", "#C9CDD1", roughness=0.30, metallic=0.95)
    MAT["chrome"] = material("Chrome", "#E4E7EA", roughness=0.12, metallic=1.0)
    MAT["dark"] = material("DarkInterior", "#0D1014", roughness=0.75, specular=0.3)
    MAT["interior"] = material("CaseInterior", "#2B3036", roughness=0.62, specular=0.4)
    MAT["backlight"] = material("DisplayBacklight", "#FFF4E0", roughness=0.6, emission="#FFF0D2", emission_strength=0.75)
    MAT["glow"] = material("GlowStrip", "#FFFFFF", roughness=0.5, emission="#FFF6E6", emission_strength=2.2)
    MAT["marquee"] = material("MarqueeLight", "#FFF8EA", roughness=0.5, emission="#FFF3DC", emission_strength=0.45)
    MAT["screen"] = material("ScreenGlass", "#0A1418", roughness=0.08, coat=1.0, coat_roughness=0.03,
                             emission="#143B33", emission_strength=0.4)
    MAT["led"] = material("ReadyLED", "#CFFFC6", roughness=0.3, coat=1.0, emission="#5BFF7A", emission_strength=3.0)
    MAT["readout"] = material("ReadoutText", "#9CFFC8", roughness=0.4, emission="#7BFFB0", emission_strength=2.0)
    # Transparent parts carry dark bases: a white diffuse at low alpha still washes out whatever sits behind it.
    MAT["glass"] = material("DisplayGlass", "#0B1014", roughness=0.03, alpha=0.10, coat=0.0, specular=0.9)
    for key, color in ACCENTS.items():
        MAT["accent_" + key] = material("Accent_" + key, color, roughness=0.28, coat=1.0, coat_roughness=0.06)


# ---------------------------------------------------------------- cabinet layout (glTF space)
CAB_W = 3.1
BODY_Y0, BODY_Y1 = -2.60, 2.45
BODY_Z0, BODY_Z1 = -1.74, 0.30
DOOR_Z0, DOOR_Z1 = 0.30, 0.76
DOOR_INSET, DOOR_ROUND = 0.03, 0.10
CROWN_Y0, CROWN_TOP = 2.45, 2.80
CROWN_Z0, CROWN_Z1 = -1.76, 0.80
PLINTH_BOTTOM = -2.80                                   # feet reach the envelope floor
WINDOW = dict(cx=-0.61, cy=0.625, w=1.58, h=3.15, r=0.10)   # x -1.40 .. 0.18, y -0.95 .. 2.20
COLUMN = dict(cx=0.85, cy=-0.05, w=1.10, h=4.60, r=0.08)    # x 0.30 .. 1.40, y -2.35 .. 2.25
MOUTH = dict(cx=-0.61, cy=-1.825, w=1.50, h=0.95, r=0.12)   # x -1.36 .. 0.14, y -2.30 .. -1.35
BUTTON_X = 0.85
BUTTON_PITCH = 0.49
BUTTON_ROWS = [1.775, 1.285, 0.795, 0.305, -0.185, -0.675, -1.165, -1.655]
BUTTON_W, BUTTON_H = 0.98, 0.43
# ScreenPanel (HTML projection surface): exactly eight pitches tall, centred on the button column,
# so an eight-row CSS grid over the projected panel puts one label on each button face.
PANEL = dict(cx=BUTTON_X, cy=round((BUTTON_ROWS[0] + BUTTON_ROWS[-1]) / 2, 4), w=1.02, h=8 * BUTTON_PITCH)
READOUT_Y, COIN_Y, COIN_RETURN_Y = 2.135, -2.03, -2.24
TRAY_RIG = (-0.61, -1.98, 1.03)
CASE_BACK_Z, GLASS_Z = -0.22, 0.70
SHELF_TOPS = [1.60, 1.00, 0.40, -0.20, -0.80]                # five shelves on a 0.60 pitch
STOCK_SCALE = 0.47
STOCK_ROWS_Z = [0.42, 0.20, -0.02]
ROOT = None


def frame_outline(spec, grow=0.0):
    return rrect(spec["w"] + 2 * grow, spec["h"] + 2 * grow, spec["r"] + grow, seg=8, cx=spec["cx"], cy=spec["cy"])


def door_bmesh(outline, holes, z0, z1, outer_round, hole_fillet, back_round):
    """Thick door slab: generous round on the outer front edge, small fillet into
    the openings (chosen per edge by distance from the outer loop)."""
    bm = slab_bmesh(outline, z0, z1, holes=holes, front=0.0, back=0.0)
    w, h = CAB_W - 2 * DOOR_INSET, BODY_Y1 - BODY_Y0 - 2 * DOOR_INSET
    cy = (BODY_Y0 + BODY_Y1) / 2

    def sdf_of(e):
        mid = (e.verts[0].co + e.verts[1].co) / 2
        return rrect_sdf((mid.x, mid.y - cy), w, h, 0.26)
    front = _front_edges(bm, z1)
    bevel_edges(bm, [e for e in front if sdf_of(e) > -0.02], outer_round, 7)
    if hole_fillet > 0:
        bevel_edges(bm, [e for e in _front_edges(bm, z1) if sdf_of(e) <= -0.02], hole_fillet, 3)
    bevel_edges(bm, _front_edges(bm, z0), back_round, 2)
    return bm


def helix_bmesh(bm, center, z_start, z_end, turns, radius, wire, segs_per_turn=8, sides=4):
    """Append a dispensing coil (axis along Z) to bm; returns nothing."""
    cx, cy = center
    n = int(turns * segs_per_turn)
    rings = []
    for i in range(n + 1):
        t = i / n
        a = 2 * math.pi * turns * t
        z = z_start + (z_end - z_start) * t
        c = Vector((cx + radius * math.cos(a), cy + radius * math.sin(a), z))
        tangent = Vector((-radius * math.sin(a) * 2 * math.pi * turns, radius * math.cos(a) * 2 * math.pi * turns, z_end - z_start)).normalized()
        radial = Vector((math.cos(a), math.sin(a), 0.0))
        binormal = tangent.cross(radial).normalized()
        ring = []
        for k in range(sides):
            b = 2 * math.pi * k / sides
            ring.append(bm.verts.new(c + radial * (wire * math.cos(b)) + binormal * (wire * math.sin(b))))
        rings.append(ring)
    for i in range(n):
        for k in range(sides):
            kn = (k + 1) % sides
            bm.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))


def build_carcass():
    cy = (BODY_Y0 + BODY_Y1) / 2
    # Deep mint body: rounded in the front view (0.26) and generously rounded at the back (0.22).
    body = slab("CabinetBody", rrect(CAB_W, BODY_Y1 - BODY_Y0, 0.26, seg=10, cy=cy), BODY_Z0, BODY_Z1, MAT["mint"],
                front=0.05, back=0.22, segments=3, back_segments=7, parent=ROOT)
    # Carve the display and delivery cavities out of the solid carcass (the case tubes line them).
    cutters = [slab("WindowCut", frame_outline(WINDOW, 0.09), CASE_BACK_Z - 0.01, BODY_Z1 + 0.05, MAT["dark"]),
               slab("MouthCut", frame_outline(MOUTH, 0.09), -0.31, BODY_Z1 + 0.05, MAT["dark"])]
    for cutter in cutters:
        mod = body.modifiers.new(cutter.name, "BOOLEAN")
        mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", cutter
    evaluated_apply(body)
    for cutter in cutters:
        bpy.data.objects.remove(cutter, do_unlink=True)
    mark_smooth(body.data, 40)
    # Side identity: an ivory pillow panel, the door seam and a vent grille low at the back, both sides.
    for side in (-1, 1):
        tag = "R" if side > 0 else "L"
        panel = rrect(1.56, 4.0, 0.24, seg=6, cx=0.76, cy=-0.10)      # local (-z, y): z -1.54 .. 0.02
        inner, outer = CAB_W / 2 - 0.012, CAB_W / 2 + 0.022               # proud of the wall by 0.022
        slab(f"SidePanel_{tag}", panel, side * (inner if side > 0 else outer), side * (outer if side > 0 else inner),
             MAT["ivory"], front=0.018 if side > 0 else 0.0, back=0.0 if side > 0 else 0.018, segments=3,
             axes=("-z", "y", "x"), parent=ROOT)
        seam = rrect(0.022, BODY_Y1 - BODY_Y0 - 0.30, 0.008, seg=2, cx=-DOOR_Z0, cy=cy)
        slab(f"DoorSeam_{tag}", seam, side * (CAB_W / 2 - 0.006) if side > 0 else side * (CAB_W / 2 + 0.006),
             side * (CAB_W / 2 + 0.006) if side > 0 else side * (CAB_W / 2 - 0.006), MAT["charcoal"],
             axes=("-z", "y", "x"), parent=ROOT)
        for i in range(5):
            y = -1.50 - i * 0.08
            v_in, v_out = CAB_W / 2 - 0.004, CAB_W / 2 + 0.03
            slab(f"SideVent_{tag}{i}", rrect(0.42, 0.035, 0.015, seg=3, cx=1.20, cy=y),
                 side * (v_in if side > 0 else v_out), side * (v_out if side > 0 else v_in), MAT["charcoal"],
                 axes=("-z", "y", "x"), parent=ROOT)
    # Crown: full-depth glossy cap with a lit ivory marquee on its brow.
    crown = rrect(CAB_W, CROWN_Z1 - CROWN_Z0, 0.30, seg=8, cy=-(CROWN_Z0 + CROWN_Z1) / 2)
    slab("CrownBand", crown, CROWN_Y0, CROWN_TOP, MAT["charcoal_gloss"], front=0.10, back=0.03, segments=6,
         axes=("x", "-z", "y"), parent=ROOT)
    slab("MarqueePlate", rrect(2.50, 0.20, 0.07, seg=6), CROWN_Z1 - 0.004, CROWN_Z1 + 0.014, MAT["marquee"],
         front=0.006, segments=2, loc=(0, 2.59, 0), parent=ROOT)
    text_mesh("MarqueeText", "PICK A DRINK", 0.115, FONTS["rounded"], MAT["charcoal"], (0, 2.59, CROWN_Z1 + 0.014),
              extrude=0.014, spacing=1.08, parent=ROOT, resolution=3)
    # Four chrome feet with rubber pads; the body floats above them like the real cabinet.
    foot = [(0.0, PLINTH_BOTTOM, 0, 0), (0.115, PLINTH_BOTTOM, 0, 0), (0.115, PLINTH_BOTTOM + 0.03, 0, 0),
            (0.088, PLINTH_BOTTOM + 0.03, 1, 0), (0.088, BODY_Y0 + 0.02, 1, 0), (0.0, BODY_Y0 + 0.02, 1, 0)]
    for x in (-1.18, 1.18):
        for z, tag in ((-1.38, "B"), (-0.02, "F")):
            lathe(f"Foot_{'R' if x > 0 else 'L'}{tag}", foot, [MAT["rubber"], MAT["chrome"]], segments=24,
                  loc=(x, 0, z), parent=ROOT)
    return body


def build_door():
    cy = (BODY_Y0 + BODY_Y1) / 2
    outline = rrect(CAB_W - 2 * DOOR_INSET, BODY_Y1 - BODY_Y0 - 2 * DOOR_INSET, 0.26, seg=10, cy=cy)
    holes = [frame_outline(WINDOW), frame_outline(COLUMN), frame_outline(MOUTH)]
    bm = door_bmesh(outline, holes, DOOR_Z0, DOOR_Z1, DOOR_ROUND, 0.0, 0.03)

    def in_hole(f):
        c = f.calc_center_median()
        if not (DOOR_Z0 + 1e-4 < c.z < DOOR_Z1 - 1e-4):
            return False
        return any(rrect_sdf((c.x - s["cx"], c.y - s["cy"]), s["w"], s["h"], s["r"]) < 0.02 for s in (WINDOW, COLUMN, MOUTH))
    assign_material(bm, in_hole, 1)      # the 0.46-deep throats of the openings read as dark gaskets
    door = finish(bm, "DoorShell", [MAT["mint"], MAT["charcoal"]], parent=ROOT, sharp_angle=40)
    # Charcoal gasket frames sit proud of the door around the window and the delivery port.
    for name, spec in (("WindowFrame", WINDOW), ("MouthFrame", MOUTH)):
        slab(name, frame_outline(spec, 0.065), DOOR_Z1 + 0.002, DOOR_Z1 + 0.028, MAT["charcoal_gloss"],
             holes=[frame_outline(spec, -0.02)], front=0.012, segments=3, parent=ROOT)
    return door


def build_display():
    """Deep lit case behind the window: dark walls, warm back wall, LED strips,
    four aluminium shelves with coils, glass, and packed stock (see build_stock)."""
    slab("DisplayCase", frame_outline(WINDOW, 0.08), CASE_BACK_Z - 0.04, DOOR_Z0, MAT["interior"],
         holes=[frame_outline(WINDOW, 0.0)], parent=ROOT)
    slab("DisplayBacklight", frame_outline(WINDOW, 0.06), CASE_BACK_Z - 0.03, CASE_BACK_Z, MAT["backlight"], parent=ROOT)
    x0, x1 = WINDOW["cx"] - WINDOW["w"] / 2, WINDOW["cx"] + WINDOW["w"] / 2
    y0, y1 = WINDOW["cy"] - WINDOW["h"] / 2, WINDOW["cy"] + WINDOW["h"] / 2
    for tag, x in (("L", x0 + 0.03), ("R", x1 - 0.03)):
        slab(f"DisplayLED_{tag}", rrect(0.03, WINDOW["h"] - 0.12, 0.012, seg=3), 0.52, 0.56, MAT["glow"],
             loc=(x, WINDOW["cy"], 0), parent=ROOT)
    slab("DisplayLightBar", rrect(WINDOW["w"] - 0.16, 0.06, 0.02, seg=3, cx=WINDOW["cx"], cy=-0.34), y1 - 0.03, y1 + 0.02,
         MAT["glow"], axes=("x", "-z", "y"), parent=ROOT)
    coils = bmesh.new()
    columns = [x0 + 0.03 + 0.19 * (j + 0.5) for j in range(8)]
    for s, top in enumerate(SHELF_TOPS):
        depth = rrect(WINDOW["w"] - 0.04, 0.78, 0.015, seg=3, cx=WINDOW["cx"], cy=-0.19)   # z -0.20 .. 0.58
        slab(f"DisplayShelf_{s}", depth, top - 0.035, top, MAT["silver"], front=0.006, segments=2,
             axes=("x", "-z", "y"), parent=ROOT)
        slab(f"ShelfRail_{s}", rrect(WINDOW["w"] - 0.06, 0.075, 0.02, seg=3), 0.555, 0.60, MAT["ivory"], front=0.008,
             segments=2, loc=(WINDOW["cx"], top + 0.012, 0), parent=ROOT)
        for x in columns:
            helix_bmesh(coils, (x, top + 0.088), 0.50, -0.12, 3.0, 0.084, 0.008, segs_per_turn=6, sides=3)
    finish(coils, "ShelfCoils", MAT["silver"], parent=ROOT, sharp_angle=60)
    slab("DisplayGlass", frame_outline(WINDOW, -0.015), GLASS_Z - 0.005, GLASS_Z + 0.005, MAT["glass"], parent=ROOT)
    return columns


def build_control_column():
    cx = COLUMN["cx"]
    # Ivory plate recessed into the door; the charcoal ScreenPanel is the HTML projection surface.
    slab("ControlPlate", frame_outline(COLUMN, -0.004), 0.60, 0.720, MAT["ivory"], front=0.02, segments=3, parent=ROOT)
    panel = slab("ScreenPanel", rrect(PANEL["w"], PANEL["h"], 0.10, seg=8), -0.012, 0.012, MAT["charcoal"], front=0.01,
                 segments=2, loc=(PANEL["cx"], PANEL["cy"], 0.734), parent=ROOT)
    for index, key in enumerate(KEYS):
        x, y = BUTTON_X, BUTTON_ROWS[index]
        # Glossy well around each key, 0.43 tall on the 0.455 pitch: neighbours never overlap, so no coplanar fighting.
        slab(f"SelectionWell_{key}", rrect(BUTTON_W + 0.03, BUTTON_H + 0.03, 0.12, seg=5), 0.747, 0.761, MAT["charcoal_gloss"],
             holes=[rrect(BUTTON_W + 0.01, BUTTON_H + 0.01, 0.11, seg=5)], front=0.004, segments=2, loc=(x, y, 0), parent=ROOT)
        button = slab(f"Selection_{key}", rrect(BUTTON_W, BUTTON_H, 0.10, seg=7), 0.0, 0.075, MAT["white"], front=0.036,
                      segments=4, profile=0.62, loc=(x, y, 0.7645), parent=ROOT)
        slab(f"SelectionAccent_{key}", rrect(0.045, 0.24, 0.022, seg=4), 0.07, 0.088, MAT["accent_" + key],
             front=0.006, segments=2, loc=(-BUTTON_W / 2 + 0.075, 0, 0), parent=button)
        slab(f"SelectionLight_{key}", circle(0.026, 16), 0.07, 0.086, MAT["led"], front=0.006, segments=2,
             loc=(BUTTON_W / 2 - 0.075, 0, 0), parent=button)
    # Slim readout strip above the keypad, coin mech below it (the keys take the column's height).
    slab("ReadoutBezel", rrect(1.00, 0.16, 0.04, seg=6), 0.722, 0.748, MAT["charcoal_gloss"], front=0.008, segments=3,
         loc=(cx, READOUT_Y, 0), parent=ROOT)
    slab("ReadoutScreen", rrect(0.92, 0.09, 0.025, seg=4), 0.748, 0.752, MAT["screen"], loc=(cx, READOUT_Y, 0), parent=ROOT)
    text_mesh("ReadoutText", "READY", 0.052, FONTS["rounded"], MAT["readout"], (cx, READOUT_Y, 0.752), extrude=0.004,
              spacing=1.25, parent=ROOT, resolution=2)
    slab("CoinModule", rrect(0.66, 0.15, 0.04, seg=6), 0.722, 0.78, MAT["silver"], front=0.016, segments=3,
         loc=(cx, COIN_Y, 0), parent=ROOT)
    slab("CoinSlot", rrect(0.36, 0.028, 0.012, seg=4), 0.775, 0.784, MAT["dark"], loc=(cx - 0.06, COIN_Y, 0), parent=ROOT)
    slab("CoinLight", circle(0.02, 20), 0.775, 0.786, MAT["led"], loc=(cx + 0.24, COIN_Y, 0), parent=ROOT)
    slab("CoinReturn", circle(0.07, 32), 0.722, 0.76, MAT["charcoal_gloss"], front=0.012, segments=3,
         loc=(cx, COIN_RETURN_Y, 0), parent=ROOT)
    slab("CoinReturnCup", circle(0.05, 28), 0.70, 0.74, MAT["dark"], loc=(cx, COIN_RETURN_Y, 0), parent=ROOT)
    return panel


def build_delivery():
    """Delivery port under the window: dark cavity, glossy push door with a chrome
    handle, and the mint scoop sill the dispensed drink is presented on."""
    cx, cy = MOUTH["cx"], MOUTH["cy"]
    x0, x1 = cx - MOUTH["w"] / 2, cx + MOUTH["w"] / 2
    y0, y1 = cy - MOUTH["h"] / 2, cy + MOUTH["h"] / 2
    slab("MouthCase", frame_outline(MOUTH, 0.08), -0.30, DOOR_Z0, MAT["interior"],
         holes=[frame_outline(MOUTH, 0.0)], parent=ROOT)
    slab("MouthBack", frame_outline(MOUTH, 0.06), -0.33, -0.30, MAT["dark"], parent=ROOT)
    # Floor runs from the cavity out through the door to the scoop sill (z -0.28 .. 1.22).
    floor = rrect(MOUTH["w"] - 0.04, 1.50, (0.02, 0.02, 0.14, 0.14), seg=6, cx=cx, cy=-0.47)
    # Top at y0 + 0.019 = -2.281: a can centred on the rig (bottom rim y -2.280) stands on it with 1 mm of
    # clearance; bottles centred there sink into the 0.129-thick floor and never poke out below it.
    slab("TrayFloor", floor, y0 - 0.11, y0 + 0.019, MAT["charcoal"], front=0.02, segments=2, axes=("x", "-z", "y"), parent=ROOT)
    slab("TrayLip", rrect(MOUTH["w"] + 0.02, 0.14, 0.06, seg=6), 1.12, 1.24, MAT["mint"], front=0.05, back=0.04,
         segments=4, loc=(cx, y0 + 0.02, 0), parent=ROOT)
    text_mesh("TrayText", "GOOD CHOICE", 0.046, FONTS["rounded"], MAT["ivory"], (cx, y0 + 0.02, 1.242), extrude=0.006,
              spacing=1.15, parent=ROOT, resolution=2)
    for side, x in ((-1, x0 - 0.01), (1, x1 + 0.01)):
        cheek = rrect(0.50, 0.30, (0.02, 0.14, 0.03, 0.03), seg=6, cx=-0.99, cy=y0 + 0.17)
        slab(f"TrayCheek_{'R' if side > 0 else 'L'}", cheek, x - 0.03 if side > 0 else x - 0.03, x + 0.03,
             MAT["charcoal"], front=0.02, back=0.02, segments=3, axes=("-z", "y", "x"), parent=ROOT)
    hinge_y, hinge_z = y1 - 0.06, 0.62
    flap = slab("DispenseFlap", rrect(MOUTH["w"] - 0.08, MOUTH["h"] - 0.14, 0.06, seg=6, cy=-(MOUTH["h"] - 0.14) / 2),
                -0.014, 0.014, MAT["charcoal_gloss"], front=0.01, back=0.01, segments=2, loc=(cx, hinge_y, hinge_z),
                parent=ROOT)
    flap.rotation_euler.x = math.radians(12)
    text_mesh("PushText", "PUSH", 0.16, FONTS["rounded"], MAT["ivory"], (0, -0.36, 0.016), extrude=0.008,
              spacing=1.2, parent=flap, resolution=3)
    slab("FlapHandle", rrect(0.60, 0.07, 0.03, seg=5), 0.014, 0.05, MAT["chrome"], front=0.014, segments=3,
         loc=(0, -0.80, 0), parent=flap)
    rod = [(0.0, -(MOUTH["w"] - 0.02) / 2, 0, 0), (0.022, -(MOUTH["w"] - 0.02) / 2, 0, 0),
           (0.022, (MOUTH["w"] - 0.02) / 2, 0, 0), (0.0, (MOUTH["w"] - 0.02) / 2, 0, 0)]
    bm = lathe_bmesh(rod, 20)
    finish(bm, "FlapHinge", MAT["silver"], loc=(cx, hinge_y, hinge_z), rot=(0, 0, math.pi / 2), parent=ROOT)


def build_cabinet():
    build_carcass()
    build_door()
    build_display()
    panel = build_control_column()
    build_delivery()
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
    # Iconic glass Yoo-hoo: chocolate drink behind tinted glass, yellow wrap, painted metal twist cap.
    "activity": dict(name="Yoo-hoo", kind="glass", liquid="#3A2010", glass="#1A0E06", cap="#F2B705"),
}
CAN_R, CAN_H = 0.165, 0.60
BOTTLE_R, BOTTLE_H = 0.14, 0.85
GLASS_R, GLASS_H = 0.1525, 0.834
STOCK_SIZE = {"can": (2 * CAN_R, CAN_H), "bottle": (2 * BOTTLE_R, BOTTLE_H), "glass": (2 * GLASS_R, GLASS_H)}
TEMPLATES = {}
LITE = {}          # key -> (Mesh in glTF space, [materials]) for the packed display stock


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


def lite_mesh(name, profile, segments, u_offset, materials, rib=0.0):
    """Low-poly lathe kept as a glTF-space Mesh for instancing into the stock meshes."""
    bm = lathe_bmesh(profile, segments, u_offset, rib=rib)
    for f in bm.faces:
        f.material_index = min(f.material_index, len(materials) - 1)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me, materials


def build_can(key, spec, image, parent):
    atlas = spec.get("atlas", False)
    # Printed aluminium: a touch of metal under the clear coat so highlights read as a can, not paper.
    label = material(f"Label_{key}", "#FFFFFF", roughness=0.32, metallic=0.12, coat=0.7, coat_roughness=0.07,
                     specular=0.55, texture=image)
    u_offset = 0.75 if atlas else 0.5
    # Roblox atlases: label on the lower half (front at u=.75); every lid is real geometry.
    body = lathe(f"Drink_{key}_Body", can_profile(0.5 if atlas else 1.0), [label, MAT["silver"], MAT["silver"]],
                 segments=48, u_offset=u_offset, parent=parent)
    # Pierced lid panel over a dark interior: the opening is a real hole, not paint.
    slab(f"Drink_{key}_Inner", circle(0.133, 40), 0.246, 0.252, MAT["dark"], axes=("x", "-z", "y"), parent=parent)
    slab(f"Drink_{key}_Lid", circle(0.1375, 48), CAN_LID_Y - 0.003, CAN_LID_Y + 0.003, MAT["silver"],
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
    vtop = 0.5 if atlas else 1.0
    lite = [(0.000, -0.282, 1, 0), (0.140, -0.300, 1, 0), (0.165, -0.262, 0, 0.0), (0.165, 0.238, 1, vtop),
            (0.147, 0.278, 1, vtop), (0.156, 0.300, 1, vtop), (0.134, CAN_LID_Y, 1, vtop), (0.000, CAN_LID_Y, 1, 0)]
    LITE[key] = lite_mesh(f"Lite_{key}", lite, 12, u_offset, [label, MAT["silver"]])
    return dict(kind="can", name=spec["name"], diameter=2 * CAN_R, height=CAN_H, bodyRadius=CAN_R,
                rimRadius=0.156, grip=[0.0, -0.03, 0.0], spout=[0.0, 0.282, 0.105], spoutNormal=[0.0, 1.0, 0.0],
                capNode=None, tabNode=tab.name, bodyNode=body.name)


# 20 oz contour: petaloid base, waisted label zone, domed shoulder, support ring, two thread
# ridges under the cap and an open throat down to the fill line.
BOTTLE_SHELL = [
    (0.000, -0.425), (0.070, -0.425), (0.112, -0.418), (0.132, -0.400), (0.140, -0.370), (0.140, -0.250),
    (0.136, -0.230), (0.134, -0.150), (0.129, -0.090), (0.129, 0.000), (0.134, 0.050), (0.140, 0.090),
    (0.140, 0.200), (0.126, 0.255), (0.100, 0.295), (0.072, 0.325), (0.055, 0.345), (0.050, 0.356),
    (0.050, 0.386), (0.056, 0.389), (0.056, 0.394), (0.050, 0.397), (0.056, 0.400), (0.056, 0.405),
    (0.050, 0.408), (0.050, 0.412), (0.044, 0.412), (0.044, 0.352), (0.070, 0.312),
]
BOTTLE_FILL = [
    (0.000, -0.419), (0.068, -0.419), (0.108, -0.412), (0.127, -0.396), (0.134, -0.370), (0.134, -0.250),
    (0.130, -0.230), (0.128, -0.150), (0.123, -0.090), (0.123, 0.000), (0.128, 0.050), (0.134, 0.090),
    (0.134, 0.200), (0.120, 0.253), (0.094, 0.292), (0.066, 0.320), (0.040, 0.336), (0.000, 0.340),
]
BOTTLE_LABEL = [(0.141, -0.235, 0, 0.0), (0.139, -0.150, 0, 0.283), (0.134, -0.090, 0, 0.483),
                (0.134, 0.000, 0, 0.783), (0.139, 0.050, 0, 0.95), (0.141, 0.065, 0, 1.0)]
BOTTLE_CAP = [(0.000, 0.386, 0, 0), (0.062, 0.386, ("rib", 0), 0), (0.062, 0.420, ("rib", 0), 0),
              (0.056, 0.4265, 0, 0), (0.000, 0.4285, 0, 0)]


def build_bottle(key, spec, image, parent):
    plastic = material(f"Plastic_{key}", spec["plastic"], roughness=0.05, alpha=0.20, coat=1.0,
                       coat_roughness=0.03, specular=0.9)
    liquid = material(f"Liquid_{key}", spec["liquid"], roughness=0.12, coat=0.8, coat_roughness=0.05, specular=0.7)
    cap = material(f"Cap_{key}", spec["cap"], roughness=0.35, coat=0.5, coat_roughness=0.1)
    label = material(f"Label_{key}", "#FFFFFF", roughness=0.38, coat=0.5, coat_roughness=0.1, texture=image)
    body = lathe(f"Drink_{key}_Body", [(r, y, 0, 0) for r, y in BOTTLE_SHELL], plastic, segments=48, parent=parent,
                 sharp_angle=50)
    lathe(f"Drink_{key}_Liquid", [(r, y, 0, 0) for r, y in BOTTLE_FILL], liquid, segments=48, parent=parent, sharp_angle=50)
    lathe(f"Drink_{key}_Label", BOTTLE_LABEL, label, segments=48, parent=parent, sharp_angle=50)
    ring = [(0.051, 0.370, 0, 0), (0.064, 0.3725, 0, 0), (0.064, 0.3815, 0, 0), (0.051, 0.384, 0, 0)]
    lathe(f"Drink_{key}_Ring", ring, cap, segments=40, parent=parent)
    cap_obj = lathe(f"Drink_{key}_Cap", BOTTLE_CAP, cap, segments=40, rib=0.0035, parent=parent, sharp_angle=50)
    filled = material(f"Stock_{key}", spec["liquid"], roughness=0.14, coat=0.9, coat_roughness=0.04, specular=0.7)
    lite = [(0.000, -0.425, 0, 0), (0.115, -0.422, 0, 0), (0.140, -0.370, 0, 0), (0.140, -0.245, 0, 0),
            (0.141, -0.235, 1, 0.0), (0.134, -0.090, 1, 0.483), (0.141, 0.065, 1, 1.0),
            (0.140, 0.085, 0, 0), (0.140, 0.200, 0, 0), (0.105, 0.290, 0, 0), (0.054, 0.345, 0, 0), (0.050, 0.386, 0, 0),
            (0.062, 0.386, 2, 0), (0.062, 0.422, 2, 0), (0.000, 0.4285, 2, 0)]
    LITE[key] = lite_mesh(f"Lite_{key}", lite, 12, 0.5, [filled, label, cap])
    return dict(kind="bottle", name=spec["name"], diameter=2 * BOTTLE_R, height=BOTTLE_H, bodyRadius=BOTTLE_R,
                mouthRadius=0.05, grip=[0.0, -0.08, 0.0], spout=[0.0, 0.412, 0.0], spoutNormal=[0.0, 1.0, 0.0],
                capNode=cap_obj.name, capHeight=0.0425, tabNode=None, bodyNode=body.name)


# Stubby 15.5 oz glass: straight body, soft shoulder, short neck with a crown lip, open throat.
GLASS_SHELL = [
    (0.000, -0.400), (0.080, -0.400), (0.125, -0.393), (0.145, -0.375), (0.150, -0.340), (0.150, 0.100),
    (0.146, 0.150), (0.130, 0.205), (0.100, 0.255), (0.072, 0.295), (0.058, 0.325), (0.056, 0.345),
    (0.056, 0.362), (0.064, 0.366), (0.064, 0.376), (0.056, 0.380), (0.056, 0.400), (0.046, 0.400),
    (0.046, 0.300), (0.095, 0.262),
]
GLASS_FILL = [
    (0.000, -0.394), (0.078, -0.394), (0.120, -0.387), (0.140, -0.370), (0.145, -0.340), (0.145, 0.100),
    (0.141, 0.150), (0.125, 0.205), (0.096, 0.255), (0.068, 0.295), (0.052, 0.320), (0.040, 0.332), (0.000, 0.334),
]
GLASS_LABEL = [(GLASS_R, -0.26, 0, 0.0), (GLASS_R, 0.08, 0, 1.0)]
GLASS_CAP = [(0.000, 0.380, 0, 0), (0.066, 0.380, ("rib", 0), 0), (0.066, 0.426, ("rib", 0), 0),
             (0.060, 0.432, 0, 0), (0.000, 0.434, 0, 0)]


def build_glass_bottle(key, spec, image, parent):
    glass = material(f"Glass_{key}", spec["glass"], roughness=0.04, alpha=0.30, coat=1.0, coat_roughness=0.02, specular=1.0)
    liquid = material(f"Liquid_{key}", spec["liquid"], roughness=0.25, coat=0.3, coat_roughness=0.1, specular=0.5)
    cap = material(f"Cap_{key}", spec["cap"], roughness=0.30, metallic=0.55, coat=0.4, coat_roughness=0.08)
    label = material(f"Label_{key}", "#FFFFFF", roughness=0.42, coat=0.35, coat_roughness=0.12, texture=image)
    body = lathe(f"Drink_{key}_Body", [(r, y, 0, 0) for r, y in GLASS_SHELL], glass, segments=48, parent=parent, sharp_angle=50)
    lathe(f"Drink_{key}_Liquid", [(r, y, 0, 0) for r, y in GLASS_FILL], liquid, segments=48, parent=parent, sharp_angle=50)
    lathe(f"Drink_{key}_Label", GLASS_LABEL, label, segments=48, parent=parent, sharp_angle=50)
    cap_obj = lathe(f"Drink_{key}_Cap", GLASS_CAP, cap, segments=40, rib=0.003, parent=parent, sharp_angle=50)
    dark = material(f"Stock_{key}", "#24130A", roughness=0.10, coat=1.0, coat_roughness=0.03, specular=0.9)
    lite = [(0.000, -0.400, 0, 0), (0.085, -0.400, 0, 0), (0.140, -0.380, 0, 0), (0.150, -0.340, 0, 0),
            (0.150, -0.265, 0, 0), (GLASS_R, -0.26, 1, 0.0), (GLASS_R, 0.08, 1, 1.0), (0.150, 0.085, 0, 0),
            (0.150, 0.100, 0, 0), (0.130, 0.205, 0, 0), (0.100, 0.255, 0, 0), (0.072, 0.295, 0, 0),
            (0.056, 0.345, 0, 0), (0.056, 0.380, 0, 0), (0.066, 0.380, 2, 0), (0.066, 0.428, 2, 0), (0.000, 0.434, 2, 0)]
    LITE[key] = lite_mesh(f"Lite_{key}", lite, 12, 0.5, [dark, label, cap])
    return dict(kind="bottle", name=spec["name"], diameter=2 * GLASS_R, height=GLASS_H, bodyRadius=GLASS_R,
                mouthRadius=0.046, grip=[0.0, -0.08, 0.0], spout=[0.0, 0.400, 0.0], spoutNormal=[0.0, 1.0, 0.0],
                capNode=cap_obj.name, capHeight=0.054, tabNode=None, bodyNode=body.name)


def build_drinks(images):
    """Eight branded templates inside the hidden DrinkLibrary, each centred on its origin."""
    library = empty("DrinkLibrary", (0, 0.0, -1.0), parent=ROOT)   # inside the solid carcass: never visible in renders
    builders = {"can": build_can, "bottle": build_bottle, "glass": build_glass_bottle}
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


def append_mesh(bm, me, scale, loc):
    n0 = len(bm.verts)
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    new = bm.verts[n0:]
    bmesh.ops.scale(bm, vec=(scale, scale, scale), verts=new)
    bmesh.ops.translate(bm, vec=loc, verts=new)


def build_stock(columns):
    """96 pieces of packed display stock: eight columns per shelf (order rotated per
    shelf), three rows deep, joined into one mesh per drink so the whole window
    costs about twenty draw calls."""
    acc = {}
    for s, top in enumerate(SHELF_TOPS):
        for j, x in enumerate(columns):
            key = KEYS[(j + 2 * s) % len(KEYS)]
            me, _ = LITE[key]
            lo = min(v.co.y for v in me.vertices)
            bm = acc.setdefault(key, bmesh.new())
            for z in STOCK_ROWS_Z:
                append_mesh(bm, me, STOCK_SCALE, (x, top + 0.004 - lo * STOCK_SCALE, z))
    for key in KEYS:
        finish(acc[key], f"Stock_{key}", LITE[key][1], parent=ROOT, sharp_angle=45)
    for key in KEYS:
        bpy.data.meshes.remove(LITE[key][0])


def build_dispensed():
    dispensed = empty("DispensedDrink", TRAY_RIG, parent=ROOT)
    clone_template("timeline", "DispensedDefault", (0, 0, 0), 1.0, dispensed)
    return dispensed


# ---------------------------------------------------------------- consolidation (draw calls / nodes)
def join_objects(name, objects, parent, sharp_angle=40.0):
    """Merge static meshes into one object with one material slot per distinct
    material, in `parent` space. Fewer nodes and draw calls, identical pixels."""
    objects = [o for o in objects if o is not None]
    if not objects:
        return None
    bpy.context.view_layer.update()      # objects made since the last depsgraph pass still carry stale world matrices
    materials = []
    bm = bmesh.new()
    bm.loops.layers.uv.verify()
    base = parent.matrix_world.inverted() if parent else Matrix.Identity(4)
    for obj in objects:
        slot_map = []
        for m in obj.data.materials:
            if m not in materials:
                materials.append(m)
            slot_map.append(materials.index(m))
        n0, f0 = len(bm.verts), len(bm.faces)
        bm.from_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bmesh.ops.transform(bm, matrix=base @ obj.matrix_world, verts=bm.verts[n0:])
        for f in bm.faces[f0:]:
            f.material_index = slot_map[f.material_index] if f.material_index < len(slot_map) else 0
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in materials:
        me.materials.append(m)
    joined = bpy.data.objects.new(name, me)
    COLLECTION.objects.link(joined)
    joined.parent = parent
    mark_smooth(me, sharp_angle)
    for obj in objects:
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if data.users == 0:
            bpy.data.meshes.remove(data)
    return joined


def consolidate():
    """Collapse the unanimated cabinet into a handful of multi-material meshes.
    Contract nodes (ScreenPanel, Selection_*, DispenseFlap, DisplayGlass, DispensedDrink,
    DrinkLibrary and the drink parts) stay separately addressable."""
    O = bpy.data.objects

    def grab(prefix):
        return [o for o in O if o.name.startswith(prefix) and o.parent == ROOT]
    join_objects("SideTrim", grab("SidePanel_") + grab("SideVent_") + grab("DoorSeam_"), ROOT)
    join_objects("Feet", grab("Foot_"), ROOT)
    join_objects("Crown", [O["CrownBand"], O["MarqueePlate"], O["MarqueeText"]], ROOT)
    join_objects("DisplayShelves", grab("DisplayShelf_") + grab("ShelfRail_") + [O["ShelfCoils"]], ROOT, 60.0)
    join_objects("DisplayLights", grab("DisplayLED_") + [O["DisplayLightBar"], O["DisplayBacklight"]], ROOT)
    join_objects("CabinetCases", [O["DisplayCase"], O["MouthCase"], O["MouthBack"]], ROOT)
    join_objects("SelectionWells", grab("SelectionWell_"), ROOT)
    join_objects("DoorTrim", [O["WindowFrame"], O["MouthFrame"], O["ReadoutBezel"], O["CoinReturn"]], ROOT)
    join_objects("Readout", [O["ReadoutScreen"], O["ReadoutText"]], ROOT)
    join_objects("CoinMech", [O["CoinModule"], O["FlapHinge"], O["CoinSlot"], O["CoinLight"], O["CoinReturnCup"]], ROOT)
    join_objects("DeliveryTray", [O["TrayFloor"], O["TrayCheek_L"], O["TrayCheek_R"], O["TrayLip"], O["TrayText"]], ROOT)
    # Button decorations and flap furniture travel with their animated parents: bake them in.
    for key in KEYS:
        bake_children(O[f"Selection_{key}"])
    bake_children(O["DispenseFlap"])


def bake_children(target, sharp_angle=40.0):
    """Merge a node's mesh children into its own mesh, in its local space; the node keeps
    its name, transform and parent, so runtime animation of the node is unchanged."""
    children = [c for c in target.children if c.type == "MESH"]
    if not children:
        return target
    bpy.context.view_layer.update()      # see join_objects: the flap's text and handle were baked at the origin without this
    materials = list(target.data.materials)
    bm = bmesh.new()
    bm.loops.layers.uv.verify()
    bm.from_mesh(target.data)
    inv = target.matrix_world.inverted()
    for child in children:
        slot_map = []
        for m in child.data.materials:
            if m not in materials:
                materials.append(m)
            slot_map.append(materials.index(m))
        n0, f0 = len(bm.verts), len(bm.faces)
        bm.from_mesh(child.data)
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bmesh.ops.transform(bm, matrix=inv @ child.matrix_world, verts=bm.verts[n0:])
        for f in bm.faces[f0:]:
            f.material_index = slot_map[f.material_index] if f.material_index < len(slot_map) else 0
    me = bpy.data.meshes.new(target.data.name + "Baked")
    bm.to_mesh(me)
    bm.free()
    for m in materials:
        me.materials.append(m)
    old = target.data
    target.data = me
    mark_smooth(me, sharp_angle)
    for child in children:
        data = child.data
        bpy.data.objects.remove(child, do_unlink=True)
        if data.users == 0:
            bpy.data.meshes.remove(data)
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return target


# ---------------------------------------------------------------- assembly
MASCOT = ROOT_DIR / "assets" / "mascot.glb"
STUDIO = {}


def build_all(reuse_labels=True):
    """Fresh scene -> complete VendingMachine hierarchy (carcass, door, lit display with
    packed stock, control column, delivery port, library, dispensed default)."""
    global SCENE, COLLECTION, ROOT
    SCENE = reset_scene()
    COLLECTION = bpy.data.collections.new("VendingMachine")
    SCENE.collection.children.link(COLLECTION)
    load_fonts()
    images = build_labels(reuse=reuse_labels)
    build_materials()
    ROOT = empty("VendingMachine")
    build_carcass()
    build_door()
    columns = build_display()
    build_control_column()
    build_delivery()
    build_drinks(images)
    build_stock(columns)
    build_dispensed()
    consolidate()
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



# -- runtime-faithful composition: hero.js camera + vending-machine.js fitCabinetInView, ported.
FOV_DEG, NEAR = 32.0, 0.5
MASCOT_BOX = ((-1.29, -0.82, -0.9), (1.32, 1.42, 1.28))
POSE = dict(yaw=-0.40, pitch=0.08, yaw_range=0.045, pitch_range=0.025)


def hero_camera(aspect, rect):
    """Frame MASCOT_BOX into rect (fractions, y from the top) exactly like hero.js resize()."""
    x0, x1, y0, y1 = rect
    (ax, ay, _), (bx, by, _) = MASCOT_BOX
    bw, bh = bx - ax, by - ay
    half_h = max(bh / (2 * (y1 - y0)), bw / (2 * (x1 - x0) * aspect))
    cx, cy = (ax + bx) / 2, (ay + by) / 2
    target = Vector((cx - ((x0 + x1) - 1) * half_h * aspect, cy - (1 - (y0 + y1)) * half_h, 0.35))
    elev = math.radians(6)
    dist = half_h / math.tan(math.radians(FOV_DEG) / 2)
    pos = Vector((target.x, target.y + math.sin(elev) * dist, target.z + math.cos(elev) * dist))
    cam = STUDIO["camera"]
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle_y = math.radians(FOV_DEG)
    cam.data.clip_start, cam.data.clip_end = NEAR, 200
    cam.location = B(*pos)
    cam.rotation_euler = (Vector(B(*target)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    return dist


def cabinet_bounds_gltf():
    """Visible cabinet bounds in rig-local glTF space (library and dispensed drink hidden at runtime)."""
    dg = bpy.context.evaluated_depsgraph_get()
    skip = set()
    for name in ("DrinkLibrary", "DispensedDrink"):
        obj = bpy.data.objects.get(name)
        if obj:
            skip.update(o.name for o in tree(obj))
    inv = ROOT.matrix_world.inverted()
    lo, hi = [math.inf] * 3, [-math.inf] * 3
    for obj in tree(ROOT):
        if obj.type != "MESH" or obj.name in skip:
            continue
        ev = obj.evaluated_get(dg)
        for corner in ev.bound_box:
            p = inv @ (obj.matrix_world @ Vector(corner))
            g = (p.x, p.z, -p.y)
            lo = [min(a, b) for a, b in zip(lo, g)]
            hi = [max(a, b) for a, b in zip(hi, g)]
    return lo, hi


def fit_cabinet(lo, hi, rect, aspect, distance, align_top=False):
    center = Vector([(a + b) / 2 for a, b in zip(lo, hi)])
    corners = [Vector((x, y, z)) - center for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
    points = []
    for yaw in (-POSE["yaw_range"], 0.0, POSE["yaw_range"]):
        for pitch in (-POSE["pitch_range"], 0.0, POSE["pitch_range"]):
            m = Matrix.Rotation(POSE["yaw"] + yaw, 3, "Y") @ Matrix.Rotation(POSE["pitch"] + pitch, 3, "X")
            points.extend(m @ c for c in corners)
    f = 1 / math.tan(math.radians(FOV_DEG) / 2)
    p0, p5 = f / aspect, f
    x0, x1, y0, y1 = rect
    left, right, top, bottom = x0 * 2 - 1, x1 * 2 - 1, 1 - y0 * 2, 1 - y1 * 2

    def allowed(scale):
        ax0, ax1, ay0, ay1 = -math.inf, math.inf, -math.inf, math.inf
        for p in points:
            depth = distance - scale * p.z
            if depth <= NEAR:
                return None
            ax0 = max(ax0, left * depth / p0 - scale * p.x)
            ax1 = min(ax1, right * depth / p0 - scale * p.x)
            ay0 = max(ay0, bottom * depth / p5 - scale * p.y)
            ay1 = min(ay1, top * depth / p5 - scale * p.y)
        return (ax0, ax1, ay0, ay1) if ax0 <= ax1 and ay0 <= ay1 else None
    low, high = 0.0, (distance - NEAR) / max(p.z for p in points)
    for _ in range(36):
        mid = (low + high) / 2
        if allowed(mid):
            low = mid
        else:
            high = mid
    scale = low * 0.995
    sp = allowed(scale)
    anchor = Vector(((sp[0] + sp[1]) / 2, sp[3] if align_top else (sp[2] + sp[3]) / 2, -distance))
    return scale, anchor, center


def place_cabinet(scale, anchor_cam, center_g):
    """Pose the rig like vending-machine.js applyPresentation (camera basis x local yaw/pitch)."""
    cam = STUDIO["camera"]
    cam_rot = cam.matrix_world.to_3x3()
    anchor_world = cam.matrix_world @ anchor_cam
    # three.js: rig = cameraBasis * Euler(pitch, yaw, 0, 'YXZ') in Y-up axes. The cabinet mesh is stored in
    # Blender axes (glTF (x, y, z) -> (x, -z, y)), so undo that conversion between the camera basis and the
    # pose, otherwise the cabinet's up axis points down the lens and the camera sees the crown.
    local = Matrix.Rotation(POSE["yaw"], 3, "Y") @ Matrix.Rotation(POSE["pitch"], 3, "X")
    rot = cam_rot @ local @ GLTF_TO_BLENDER.to_3x3().inverted()
    ROOT.rotation_euler = rot.to_euler()
    ROOT.scale = (scale, scale, scale)
    ROOT.location = anchor_world - rot @ (Vector(B(*center_g)) * scale)
    bpy.context.view_layer.update()


def reset_cabinet():
    ROOT.location = (0, 0, 0)
    ROOT.rotation_euler = (0, 0, 0)
    ROOT.scale = (1, 1, 1)
    bpy.context.view_layer.update()


BUBBLE_RATIO = 0.44        # compactBubbleHeight() / BUBBLE_SHAPE.width in hero.js (181 px reserve at 390 wide)


def runtime_stage(width, phone):
    """hero.js resize()/pickLayout() with the index.html stage heights: the .vending-hero stage is
    580 px tall on desktop and clamp(500px, 150vw, 580px) on phones, plus the intro extension the
    runtime adds so the bubble, machine and frog fit. Returns (stage size, frog rect, machine rect)."""
    machine_height = width * .575 * 5.6 / 3
    frog_height = width * .62 * 2.24 / 2.61
    if phone:
        base = min(580.0, max(500.0, 1.5 * width))
        reserve = .94 * width * BUBBLE_RATIO + 20
        height = base + max(0.0, math.ceil(reserve + max(machine_height, .75 * machine_height + frog_height) + 24 - base))
        frog_top = (reserve + machine_height * .75) / height
        frog = (.37, .99, frog_top - .02, min(.96, frog_top + frog_height / height - .02))
        machine = (.005, .66, reserve / height, .95)
    else:
        base = 580.0
        shift = max(0.0, math.ceil(width * .42 * BUBBLE_RATIO + 20 - .40 * base))
        height = base + shift
        frog = (.53, .98, (.40 * base + shift) / height, (.94 * base + shift) / height)
        machine = (.035, .48, .025 * base / height, .95 * base / height)
    return (width, int(round(height))), frog, machine


def composition(width, phone, mult=1):
    size, frog, machine = runtime_stage(width, phone)
    return size, mult, frog, machine, phone


COMPOSITIONS = {
    # name: (stage pixel size, render scale, frog rect, machine rect, align_top)  -- actual runtime stages
    "composition-desktop": composition(1440, False),            # 1440 x 634 stage
    "composition-phone": composition(390, True, 2),             # 390 x 726 stage, rendered at 2x
    "composition-phone-1x": composition(390, True),             # the real pixel size on a 390 px phone
    "composition-320": composition(320, True, 2),               # 320 x 604 stage, rendered at 2x
    "composition-320-1x": composition(320, True),
}


def render_compositions(out_dir, samples, names=None):
    """The original frog at the origin, the cabinet fitted into the runtime rect at dist+2."""
    out = {}
    lo, hi = cabinet_bounds_gltf()
    # The runtime keeps DispensedDrink hidden until a selection, so the idle compositions do too.
    dispensed = [o for o in tree(bpy.data.objects["DispensedDrink"])]
    for o in dispensed:
        o.hide_render = True
    import_frog(1.0, (0.0, 0.0, 0.0))
    try:
        for name, (size, mult, frog_rect, machine_rect, align_top) in COMPOSITIONS.items():
            if names and name not in names:
                continue
            aspect = size[0] / size[1]
            dist = hero_camera(aspect, frog_rect)
            scale, anchor, center = fit_cabinet(lo, hi, machine_rect, aspect, dist + 2, align_top)
            place_cabinet(scale, anchor, center)
            out[name] = render_png(out_dir / f"{name}.png", (size[0] * mult, size[1] * mult), samples)
            out[name + ".fit"] = {"scale": round(scale, 4), "distance": round(dist + 2, 3)}
    finally:
        for o in dispensed:
            o.hide_render = False
        reset_cabinet()
        remove_frog()
    return out


def render_held_lineup(out_dir, samples):
    """Every template scaled by the runtime grip rule (drink-pose.js fitDrink) next to the
    frog's ORIGINAL carton, so finish and detail can be judged at in-hand size."""
    import_frog(1.0, (0.0, 0.0, 4.0))
    library = bpy.data.objects["DrinkLibrary"]
    saved = {o.name: (o.location.copy(), o.scale.copy()) for o in tree(library)}
    try:
        dg = bpy.context.evaluated_depsgraph_get()
        box = bpy.data.objects["Box"].evaluated_get(dg)
        pts = [box.matrix_world @ Vector(c) for c in box.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.z for p in pts), -max(p.y for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.z for p in pts), -min(p.y for p in pts)))
        W, H = hi.x - lo.x, hi.y - lo.y
        library.location = B(0, 0, 0)
        x = hi.x + 0.30
        for key in KEYS:
            info = TEMPLATES[key]["drink"]
            bottle = info["kind"] == "bottle"
            s = min(W * (0.81 if bottle else 0.92) / info["diameter"], H * (1.92 if bottle else 1.55) / info["height"])
            TEMPLATES[key].scale = (s, s, s)
            TEMPLATES[key].location = B(x + info["diameter"] * s / 2, lo.y + info["height"] * s / 2, hi.z - 0.05)
            x += info["diameter"] * s + 0.16
        mid = (lo.x + x) / 2
        aim((mid, lo.y + 0.55, hi.z + 8.2), (mid, lo.y + 0.50, hi.z), lens=55)
        out = render_png(out_dir / "drinks-held-vs-carton.png", (2400, 900), samples)
        aim((mid + 0.4, lo.y + 2.4, hi.z + 5.6), (mid, lo.y + 0.55, hi.z), lens=50)
        out2 = render_png(out_dir / "drinks-held-tops.png", (2400, 900), samples)
    finally:
        for name, (loc, scl) in saved.items():
            bpy.data.objects[name].location = loc
            bpy.data.objects[name].scale = scl
        remove_frog()
    return [out, out2]


def render_previews(out_dir=PREVIEW_DIR, with_frog=True, samples=48):
    """Inspection renders. Library templates are fanned out and the frog is
    imported only for the shots that need them; everything is restored after."""
    out_dir = Path(out_dir)
    out = {}
    aim((4.4, 1.6, 11.8), (0.0, -0.1, -0.2), lens=60)
    out["cabinet"] = render_png(out_dir / "cabinet-three-quarter.png", (1200, 1500), samples)
    aim((-4.6, 1.4, -11.0), (0.0, -0.1, -0.2), lens=60)
    out["rear"] = render_png(out_dir / "cabinet-rear-three-quarter.png", (1200, 1500), samples)
    aim((0.0, 0.0, 14.0), (0.0, 0.0, 0.0), ortho=6.2)
    out["front"] = render_png(out_dir / "cabinet-front.png", (900, 1500), samples)
    aim((16.0, 0.0, -0.4), (0.0, 0.0, -0.4), ortho=6.2)
    out["side"] = render_png(out_dir / "cabinet-side.png", (900, 1500), samples)
    aim((2.4, 1.6, 4.2), (0.85, 0.2, 0.7), lens=70)
    out["panel"] = render_png(out_dir / "panel-closeup.png", (1300, 1000), samples)
    aim((1.3, -1.1, 3.6), (-0.6, -2.0, 0.75), lens=60)
    out["tray"] = render_png(out_dir / "tray-closeup.png", (1300, 1000), samples)
    aim((0.6, 1.9, 3.6), (-0.45, 0.7, 0.45), lens=60)
    out["display"] = render_png(out_dir / "display-closeup.png", (1300, 1300), samples)
    aim((3.2, -1.6, 3.4), (0.8, -2.2, -0.6), lens=60)
    out["feet"] = render_png(out_dir / "side-detail.png", (1300, 1000), samples)
    # Drinks: fan the library out in front of the cabinet, uncap the bottles, restore.
    library = bpy.data.objects["DrinkLibrary"]
    saved = {o.name: o.location.copy() for o in tree(library)}
    library.location = B(0.0, 0.25, 3.0)
    for index, key in enumerate(KEYS):
        TEMPLATES[key].location = B(-2.24 + index * 0.64, 0.0, 0.0)
    aim((0.0, 0.8, 12.0), (0.0, 0.15, 3.0), lens=55)
    out["lineup"] = render_png(out_dir / "drinks-lineup.png", (2000, 900), samples)
    caps = [bpy.data.objects[n] for n in ("Drink_projects_Cap", "Drink_experience_Cap", "Drink_activity_Cap")
            if n in bpy.data.objects]
    for cap in caps:
        cap.hide_render = True
    aim((0.2, 2.6, 7.6), (0.0, 0.3, 3.0), lens=40)
    out["tops"] = render_png(out_dir / "drinks-open-tops.png", (2000, 900), samples)
    aim((0.0, 0.8, 12.0), (0.0, 0.15, 3.0), lens=55)
    out["open"] = render_png(out_dir / "drinks-open-lineup.png", (2000, 900), samples)
    for cap in caps:
        cap.hide_render = False
    for name, loc in saved.items():
        bpy.data.objects[name].location = loc
    if with_frog and MASCOT.exists():
        out["held"] = render_held_lineup(out_dir, samples)
        out.update(render_compositions(out_dir, samples))
    return out


# ---------------------------------------------------------------- export + validation
def export_glb(path=OUTPUT):
    """Write the VendingMachine hierarchy only: Y-up, extras, embedded WebP textures."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    reset_cabinet()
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
                   "research_resume": ("Dr Pepper", "can"), "activity": ("Yoo-hoo", "bottle")}
# The contract is derived from the layout constants above so the validator always describes the built geometry.
CONTRACT = {
    "panel": {"translation": [PANEL["cx"], PANEL["cy"], 0.734],
              "lo": [-PANEL["w"] / 2, -PANEL["h"] / 2, -0.012], "hi": [PANEL["w"] / 2, PANEL["h"] / 2, 0.012]},
    "button_x": BUTTON_X, "button_rows": BUTTON_ROWS, "button_z": 0.7645,
    # button meshes carry their baked accent bar and LED (z 0.07 .. 0.088 above the base)
    "button_lo": [-BUTTON_W / 2, -BUTTON_H / 2, 0.0], "button_hi": [BUTTON_W / 2, BUTTON_H / 2, 0.088],
    "tray": list(TRAY_RIG), "envelope": [3.16, 5.6],          # side vents sit 0.03 proud of the 3.1 carcass
    "holes": [WINDOW, COLUMN, MOUTH],
    "door_front": DOOR_Z1,
}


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



def _accessor(gltf, data, bin_start, idx):
    """Decode one accessor into tuples (stdlib struct only)."""
    import struct
    acc = gltf["accessors"][idx]
    view = gltf["bufferViews"][acc["bufferView"]]
    fmt = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}[acc["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    size = struct.calcsize(fmt) * n
    start = bin_start + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", size)
    return [struct.unpack_from("<" + fmt * n, data, start + i * stride) for i in range(acc["count"])]


def _triangles(gltf, data, bin_start, mesh_index):
    for prim in gltf["meshes"][mesh_index]["primitives"]:
        pos = _accessor(gltf, data, bin_start, prim["attributes"]["POSITION"])
        if "indices" in prim:
            idx = [i[0] for i in _accessor(gltf, data, bin_start, prim["indices"])]
        else:
            idx = list(range(len(pos)))
        for t in range(0, len(idx) - 2, 3):
            yield pos[idx[t]], pos[idx[t + 1]], pos[idx[t + 2]]


def validate_glb(path=OUTPUT):
    """Parse the GLB (stdlib only) and check the runtime contract plus geometry sanity.
    Returns a report dict."""
    import struct
    path = Path(path)
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<III", data, 0)
    problems = []
    if magic != 0x46546C67 or version != 2 or length != len(data):
        problems.append("bad GLB header")
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20:20 + chunk_len])
    bin_start = 20 + chunk_len + 8
    nodes = gltf.get("nodes", [])
    names = [n.get("name", "") for n in nodes]
    dupes = sorted({n for n in names if names.count(n) > 1})
    if dupes:
        problems.append(f"duplicate node names {dupes}")
    index = {n.get("name"): i for i, n in enumerate(nodes)}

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
        c = CONTRACT["panel"]
        if not close(panel.get("translation", [0, 0, 0]), c["translation"]):
            problems.append(f"ScreenPanel translation {panel.get('translation')}")
        lo, hi = mesh_bounds(panel)
        if not (close(lo, c["lo"]) and close(hi, c["hi"])):
            problems.append(f"ScreenPanel bounds {lo} {hi}")
    for i, key in enumerate(KEYS):
        button = require(f"Selection_{key}")
        if not button:
            continue
        expect = [CONTRACT["button_x"], CONTRACT["button_rows"][i], CONTRACT["button_z"]]
        if not close(button.get("translation", [0, 0, 0]), expect):
            problems.append(f"Selection_{key} translation {button.get('translation')} != {expect}")
        lo, hi = mesh_bounds(button)
        if not (close(lo, CONTRACT["button_lo"]) and close(hi, CONTRACT["button_hi"])):
            problems.append(f"Selection_{key} bounds {lo} {hi}")
    tray = require("DispensedDrink")
    if tray and not close(tray.get("translation", [0, 0, 0]), CONTRACT["tray"]):
        problems.append(f"DispensedDrink translation {tray.get('translation')}")
    require("DispenseFlap")
    require("DisplayGlass")
    # The door really is open where the window, column and delivery port are cut.
    door = require("DoorShell")
    if door and "mesh" in door:
        sealed = 0
        for tri in _triangles(gltf, data, bin_start, door["mesh"]):
            if all(abs(p[2] - CONTRACT["door_front"]) < 1e-3 for p in tri):
                cx = sum(p[0] for p in tri) / 3
                cy = sum(p[1] for p in tri) / 3
                for h in CONTRACT["holes"]:
                    if rrect_sdf((cx - h["cx"], cy - h["cy"]), h["w"], h["h"], h["r"]) < -0.01:
                        sealed += 1
        if sealed:
            problems.append(f"{sealed} door faces seal an opening")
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
        subtree = {}
        stack = [index[f"Drink_{key}"]]
        while stack:
            i = stack.pop()
            subtree[nodes[i].get("name")] = nodes[i]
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
        # Metadata must describe the actual geometry.
        body = subtree.get(meta.get("bodyNode"))
        bb = mesh_bounds(body)
        if bb and all(isinstance(meta.get(f), (int, float)) for f in ("diameter", "height")):
            lo, hi = bb
            if abs((hi[0] - lo[0]) - meta["diameter"]) > 0.03 and kind != "bottle":
                problems.append(f"Drink_{key} diameter {meta['diameter']} vs body width {hi[0] - lo[0]:.3f}")
            if kind == "bottle":
                cap = subtree.get(meta.get("capNode"))
                cb = mesh_bounds(cap)
                top = max(hi[1], cb[1][1] if cb else hi[1])
                if abs((top - lo[1]) - meta["height"]) > 0.03:
                    problems.append(f"Drink_{key} height {meta['height']} vs geometry {top - lo[1]:.3f}")
                if abs(meta["spout"][1] - hi[1]) > 0.01:
                    problems.append(f"Drink_{key} spout y {meta['spout'][1]} is not the body lip {hi[1]:.3f}")
                if cb and abs((cb[1][1] - cb[0][1]) - meta.get("capHeight", 0)) > 0.01:
                    problems.append(f"Drink_{key} capHeight {meta.get('capHeight')} vs cap {cb[1][1] - cb[0][1]:.3f}")
                # Open throat: no body vertex near the axis above the fill line (a sealed dome would have one).
                sealed = 0
                for prim in gltf["meshes"][body["mesh"]]["primitives"]:
                    for p in _accessor(gltf, data, bin_start, prim["attributes"]["POSITION"]):
                        if p[1] > meta["spout"][1] - 0.12 and math.hypot(p[0], p[2]) < 0.02:
                            sealed += 1
                if sealed:
                    problems.append(f"Drink_{key} neck is sealed ({sealed} axis vertices)")
            else:
                if abs((hi[1] - lo[1]) - meta["height"]) > 0.03:
                    problems.append(f"Drink_{key} height {meta['height']} vs body {hi[1] - lo[1]:.3f}")
                lid = next((n for nm, n in subtree.items() if nm.endswith("_Lid")), None)
                if lid is None or "mesh" not in lid:
                    problems.append(f"Drink_{key} has no lid mesh")
                else:
                    covered = 0
                    for tri in _triangles(gltf, data, bin_start, lid["mesh"]):
                        cx = sum(p[0] for p in tri) / 3
                        cz = sum(p[2] for p in tri) / 3
                        if math.hypot(cx - 0.0, cz - 0.092) < 0.02:
                            covered += 1
                    if covered:
                        problems.append(f"Drink_{key} lid covers its opening ({covered} faces)")
                    tab = subtree.get(meta.get("tabNode"))
                    tb = mesh_bounds(tab)
                    if tb and not (tb[0][1] > meta["spout"][1] - 0.01 and tb[0][1] < meta["spout"][1] + 0.03):
                        problems.append(f"Drink_{key} tab sits at y {tb[0][1]:.3f}, lid at {meta['spout'][1]}")
            g = meta["grip"]
            if not (lo[0] - 0.01 <= g[0] <= hi[0] + 0.01 and lo[1] <= g[1] <= hi[1]):
                problems.append(f"Drink_{key} grip {g} outside body")
        drinks[key] = {k: meta.get(k) for k in ("name", "kind", "diameter", "height", "bodyRadius", "grip", "spout",
                                                  "capNode", "capHeight", "tabNode", "bodyNode")}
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
        ex, ey = CONTRACT["envelope"]
        if abs(size[0] - ex) > 0.06 or abs(size[1] - ey) > 0.06:
            problems.append(f"envelope {size[0]:.3f} x {size[1]:.3f} (expected ~{ex} x {ey})")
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
    prims = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            prims += 1
            if "indices" in prim:
                tris += gltf["accessors"][prim["indices"]]["count"] // 3
    draw_calls = sum(len(gltf["meshes"][n["mesh"]]["primitives"]) for n in nodes if "mesh" in n)
    return {"file": str(path), "bytes": len(data), "ok": not problems, "problems": problems,
            "nodes": len(nodes), "meshes": len(gltf.get("meshes", [])), "materials": len(gltf.get("materials", [])),
            "triangles": tris, "primitives": prims, "drawCalls": draw_calls,
            "images": [(i.get("name"), i.get("mimeType")) for i in images],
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
