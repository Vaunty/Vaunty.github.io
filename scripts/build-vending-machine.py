"""Build the portfolio's collectible drink machine in Blender 5.2 (new direction 2026-11-12).

Run:  blender --background --python scripts/build-vending-machine.py -- [--preview] [--blend] [--labels]
      python scripts/build-vending-machine.py --validate      (checks the exported GLB, no Blender needed)
--labels repaints the six drawn label textures; by default the PNGs already in
scripts/vending-machine/textures are reused. --preview renders the inspection
shots into scripts/vending-machine/previews (the frog compositions need assets/mascot.glb).

Every coordinate in this file is written in glTF space (X right, Y up, Z toward
the viewer) and converted to Blender space only when a mesh is finalised, so the
exported file (export_yup) matches the numbers written here.

Physical design (a graphite structural carcass wearing deep-red formed enamel panels):
  * envelope 3.66 wide x 5.60 high x 3.0 deep (z -1.825 .. 1.18): carcass z -1.80 .. 0.40,
    0.46-thick wrapping door z 0.40 .. 0.86, formed graphite top cap with a chrome belt line,
    recessed kick plate on four chrome levelling feet, pressed red side panels with hinge knuckles,
    finished service back (louvres, raised service panel with fasteners, cord grommet)
  * door: deeply inset stock window on the left (glass 0.24 behind the door face), a large
    2 x 4 key bank in a recessed pod on the right, readout / card-reader service recess above it,
    coin mechanism, coin return and key lock below it, a wide hinged PUSH delivery bay over a hollow cavity
  * window: four brushed shelves, dispensing coils and 60 pieces of large packed stock
    (eight drinks, five columns, three rows deep) in front of a warm backlit wall

Integration contract (consumed by src/vending-machine.js; coordinates CHANGED 2026-12-14 when the cabinet
was widened 0.50 for larger, more readable keys):
  * root node VendingMachine; ScreenPanel 1.72 x 1.53 x 0.024 at (0.75, -0.25, 0.788), front z=.80.
    It is EXACTLY the key-bank quad (keys sit 0.03 inside its edges), so the runtime's per-key
    face projection lands one HTML label / hit region on each modelled key face.
  * Selection_<key> keys in a 2-column x 4-row bank, row-major in KEYS order:
    columns x = 0.32, 1.18; rows y = 0.32, -0.06, -0.44, -0.82 (pitch 0.38); node z 0.80,
    faces 0.80 x 0.33, front face z 0.87 (mesh bounds z 0 .. 0.0715 incl. the inlaid accent/LED)
  * DispensedDrink movable parent at the tray (-0.55, -1.90, 1.00) in the wide pickup bay; DispenseFlap and DisplayGlass kept
  * DrinkLibrary holds the eight Drink_<key> templates centred on their own origin,
    labels facing +Z; the runtime hides the library and clones the chosen template.
  * Drink_activity is the Yoo-hoo GLASS bottle (kind "bottle", removable Drink_activity_Cap and a
    separate held-only Drink_activity_Straw described by sipStyle/strawNode/strawTip/strawNormal);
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
        "activity", "research_resume", "industry"]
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
    if not holes:
        # Holed caps stay triangulated: a dissolved n-gon snakes around the openings and the exporter's
        # n-gon triangulation then lays triangles across them (validator: 'door faces seal an opening').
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

    def circle(self, u, v, r, color, z=0.0, seg=48):
        """True circle in pixel space (r is a v-fraction radius)."""
        return self.ellipse(u, v, r / self.aspect, r, color, z, seg=seg)

    def star(self, u, v, r_outer, r_inner, points, color, z=0.0, rot=0.0):
        """True aspect-corrected cartoon starburst / sparkle polygon."""
        cx, cy = self.xy(u, v)
        verts = []
        n = points * 2
        for i in range(n):
            a = rot + 2 * math.pi * i / n
            r = r_outer if i % 2 == 0 else r_inner
            x = (r * 2 / self.aspect) * math.cos(a)
            y = (r * 2 / self.aspect) * math.sin(a)
            verts.append((cx + x, cy + y, 0.0))
        me = bpy.data.meshes.new("labelstar")
        me.from_pydata(verts, [], [list(range(n))])
        me.materials.append(self.emission(color))
        obj = bpy.data.objects.new("labelstar", me)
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
        outline=(color, width) stamps round-cap radial copies behind the glyphs so acute corners
        never produce Blender curve.offset miter spikes."""
        objs = []
        cx, cy = self.xy(u, v)

        def make_curve(col):
            curve = bpy.data.curves.new("labeltext", "FONT")
            curve.body = body
            if font is not None:
                curve.font = font
            curve.size = size * 2 / self.aspect
            curve.align_x = align
            curve.align_y = "CENTER"
            curve.shear = shear
            curve.space_character = spacing
            curve.resolution_u = 6
            curve.extrude = extrude
            curve.materials.append(self.emission(col))
            return curve

        if outline:
            out_col, out_w = outline
            rad = out_w * 2 / self.aspect
            out_curve = make_curve(out_col)
            rings = [(rad, 16 if out_w >= 0.015 else 12)]
            if out_w >= 0.020:
                rings.append((rad * 0.55, 8))
            for r_step, count in rings:
                for k in range(count):
                    ang = 2 * math.pi * k / count
                    obj = bpy.data.objects.new("labeltext_out", out_curve)
                    obj.location = (cx + r_step * math.cos(ang), cy + r_step * math.sin(ang), z - 0.0005)
                    obj.rotation_euler.z = rot
                    objs.append(self._link(obj))

        fill_curve = make_curve(color)
        obj = bpy.data.objects.new("labeltext", fill_curve)
        obj.location = (cx, cy, z)
        obj.rotation_euler.z = rot
        objs.append(self._link(obj))
        return objs[-1]

    def render(self, path):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True, scene=self.scene.name)
        datas = []
        seen_data = set()
        for obj in self.objects:
            d = obj.data
            if d is not None and d.as_pointer() not in seen_data:
                seen_data.add(d.as_pointer())
                datas.append(d)
            bpy.data.objects.remove(obj, do_unlink=True)
        for data in datas:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, (bpy.types.Curve, bpy.types.TextCurve)):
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
    """Cartoony high-contrast Sprite wrap (1024x512, seamless 360-deg emerald-lime waves,
    zesty lemon-lime starburst, 3-layer comic 'Sprite' wordmark, fizzy bubbles & sparkles)."""
    s = LabelStudio("sprite", 1024, 512)
    # Full-bleed vibrant emerald field + seamless periodic top/bottom wave ribbons
    s.rect(0.5, 0.5, 1.0, 1.0, "#10AD4D", 0.0)
    bot_wave = [(0.0, 0.0), (1.0, 0.0)]
    for i in range(120, -1, -1):
        u = i / 120
        v = 0.25 + 0.055 * math.sin(u * 2 * math.pi * 2.0 - 0.5) + 0.025 * math.cos(u * 2 * math.pi * 4.0)
        bot_wave.append((u, v))
    s.poly(bot_wave, "#087D38", 0.0008)

    top_wave = [(0.0, 1.0), (1.0, 1.0)]
    for i in range(120, -1, -1):
        u = i / 120
        v = 0.855 + 0.042 * math.sin(u * 2 * math.pi * 2.0 + 0.9)
        top_wave.append((u, v))
    s.poly(top_wave, "#4CE063", 0.0008)

    # Seamless lime-zest energy ribbon sweeping across the belly of the can
    band_hi, band_lo = [], []
    for i in range(121):
        u = i / 120
        vc = 0.48 + 0.095 * math.sin(u * 2 * math.pi + 0.35)
        w = 0.145 + 0.03 * math.cos(u * 2 * math.pi * 2.0)
        band_hi.append((u, vc + w))
        band_lo.append((u, vc - w))
    s.poly(band_hi + list(reversed(band_lo)), "#24C959", 0.0012)

    # Central glowing lemon-lime cartoon medallion & splash burst behind the wordmark
    s.ellipse(0.50, 0.54, 0.255, 0.355, "#0B9142", 0.0018, rot=0.08)
    s.star(0.50, 0.54, 0.34, 0.24, 14, "#7CE835", 0.0020, rot=0.14)
    s.ellipse(0.50, 0.54, 0.215, 0.295, "#19B852", 0.0024, rot=0.08)

    # Iconic cartoon lemon & lime citrus duo perched upper-right & lower-left
    # Yellow lemon slice + glossy rind highlight
    s.circle(0.705, 0.725, 0.118, "#FFFFFF", 0.0032)
    s.circle(0.705, 0.725, 0.104, "#FFE11A", 0.0035)
    s.circle(0.705, 0.725, 0.072, "#FFF37A", 0.0038)
    s.circle(0.705, 0.725, 0.026, "#FFE11A", 0.0041)
    s.ellipse(0.688, 0.755, 0.015, 0.026, "#FFFFFF", 0.0044, rot=0.5)
    # Zesty lime droplet cluster lower-left
    s.circle(0.285, 0.385, 0.092, "#FFFFFF", 0.0032)
    s.circle(0.285, 0.385, 0.079, "#7AE627", 0.0035)
    s.circle(0.285, 0.385, 0.050, "#B8FA57", 0.0038)
    s.ellipse(0.272, 0.405, 0.012, 0.020, "#FFFFFF", 0.0042, rot=0.45)

    # Crisp 3-layer tilted comic 'Sprite' wordmark
    rot = 0.085
    # Layer 1: deep navy comic drop shadow
    s.text("Sprite", 0.506, 0.545, 0.315, FONTS["rounded"], "#061B4D", 0.0052, shear=0.10,
           outline=("#061B4D", 0.024), spacing=0.96, rot=rot)
    # Layer 2: bold Sprite royal-blue sticker keyline + crisp snow-white letters
    s.text("Sprite", 0.498, 0.562, 0.315, FONTS["rounded"], "#FFFFFF", 0.0068, shear=0.10,
           outline=("#0E3B9E", 0.024), spacing=0.96, rot=rot)
    # Iconic lemon-yellow sparkle bursting right over the 'i' dot
    s.star(0.558, 0.695, 0.055, 0.022, 6, "#FFE619", 0.0078, rot=0.25)
    s.circle(0.558, 0.695, 0.018, "#FFFFFF", 0.0082)

    # Energetic carbonation bubbles & 4-point cartoon sparkles wrapping the whole can
    bubbles = [
        (0.08, 0.62, 0.032, "#C8FFDF"), (0.14, 0.74, 0.022, "#FFFFFF"), (0.17, 0.46, 0.028, "#8EF558"),
        (0.22, 0.68, 0.036, "#D8FFEA"), (0.25, 0.24, 0.024, "#92F564"), (0.35, 0.79, 0.024, "#FFFFFF"),
        (0.62, 0.32, 0.026, "#D4FFE8"), (0.76, 0.44, 0.034, "#B8FF9E"), (0.81, 0.63, 0.024, "#FFFFFF"),
        (0.86, 0.34, 0.030, "#8EF558"), (0.91, 0.71, 0.028, "#D8FFEA"), (0.94, 0.50, 0.020, "#FFFFFF"),
    ]
    for bu, bv, br, bc in bubbles:
        s.circle(bu, bv, br, bc, 0.0046)
        s.circle(bu - br * 0.14, bv + br * 0.28, br * 0.30, "#FFFFFF", 0.0050)
    for su, sv, sr in ((0.12, 0.33, 0.042), (0.31, 0.72, 0.038), (0.77, 0.80, 0.045), (0.88, 0.56, 0.038)):
        s.star(su, sv, sr, sr * 0.32, 4, "#FFFFFF", 0.0054)

    # Clean bottom copy (pure geometry dots — zero missing Unicode glyphs!)
    s.text("LEMON-LIME", 0.50, 0.275, 0.095, FONTS["black"], "#FFFFFF", 0.0068,
           outline=("#074F24", 0.011), spacing=1.12)
    s.text("CRISP", 0.375, 0.145, 0.056, FONTS["bold"], "#E3FFEC", 0.0068, spacing=1.10)
    s.circle(0.438, 0.145, 0.011, "#FFE11A", 0.0068)
    s.text("CLEAN", 0.500, 0.145, 0.056, FONTS["bold"], "#E3FFEC", 0.0068, spacing=1.10)
    s.circle(0.564, 0.145, 0.011, "#FFE11A", 0.0068)
    s.text("FRESH", 0.625, 0.145, 0.056, FONTS["bold"], "#E3FFEC", 0.0068, spacing=1.10)
    return s.render(path)


def label_coca_cola(path):
    """Cartoony glossy Coca-Cola wrap (1024x512, lush cherry-crimson full bleed, seamless 360-deg
    dynamic white ribbon wave, gleaming script wordmark with comic drop shadow, fizz sparkles)."""
    s = LabelStudio("cocacola", 1024, 512)
    # Full-bleed iconic Coke crimson with rich cherry sheen bands top & bottom
    s.rect(0.5, 0.5, 1.0, 1.0, "#EA0010", 0.0)
    s.rect(0.5, 0.945, 1.0, 0.11, "#B8000B", 0.0008)
    s.rect(0.5, 0.055, 1.0, 0.11, "#B8000B", 0.0008)
    # Crisp silver-white metallic accent pinstripes near rim
    s.rect(0.5, 0.885, 1.0, 0.012, "#FFD5D8", 0.0014)
    s.rect(0.5, 0.115, 1.0, 0.012, "#FFD5D8", 0.0014)
    # Warm glossy central studio-glow oval behind the front emblem
    s.ellipse(0.50, 0.54, 0.30, 0.36, "#FF1C24", 0.0012)
    s.ellipse(0.50, 0.56, 0.20, 0.25, "#FF3338", 0.0015)

    # Seamless 360-degree iconic Dynamic Ribbon wave (exact periodic match at u=0 and u=1!)
    ribbon1_hi, ribbon1_lo = [], []
    ribbon2_hi, ribbon2_lo = [], []
    for i in range(161):
        u = i / 160
        phase = (u - 0.5) * 2.0 * math.pi
        v1 = 0.355 + 0.072 * math.sin(phase - 0.35) + 0.020 * math.cos(2.0 * phase)
        w1 = 0.026 + 0.012 * math.cos(phase - 0.1)
        ribbon1_hi.append((u, v1 + w1))
        ribbon1_lo.append((u, v1 - w1))
        v2 = 0.308 + 0.062 * math.sin(phase - 0.55) + 0.016 * math.cos(2.0 * phase)
        w2 = 0.011 + 0.005 * math.sin(phase + 0.5)
        ribbon2_hi.append((u, v2 + w2))
        ribbon2_lo.append((u, v2 - w2))
    s.poly(ribbon1_hi + list(reversed(ribbon1_lo)), "#FFFFFF", 0.0032)
    s.poly(ribbon2_hi + list(reversed(ribbon2_lo)), "#FFE3E5", 0.0028)

    # Playful cartoon carbonation fizz bubbles & 4-point glints dancing along the wave
    for bu, bv, br, bc in (
        (0.10, 0.56, 0.028, "#FF7D85"), (0.16, 0.68, 0.020, "#FFD1D4"), (0.21, 0.44, 0.024, "#FFFFFF"),
        (0.27, 0.72, 0.022, "#FF9CA2"), (0.31, 0.27, 0.018, "#FFD1D4"), (0.69, 0.75, 0.022, "#FFD1D4"),
        (0.75, 0.64, 0.030, "#FF8A91"), (0.80, 0.46, 0.024, "#FFFFFF"), (0.86, 0.68, 0.020, "#FFD1D4"),
        (0.91, 0.48, 0.026, "#FF7D85"),
    ):
        s.circle(bu, bv, br, bc, 0.0038)
        s.circle(bu - br * 0.14, bv + br * 0.28, br * 0.32, "#FFFFFF", 0.0042)
    for su, sv, sr in ((0.24, 0.61, 0.038), (0.76, 0.56, 0.042), (0.14, 0.25, 0.032), (0.88, 0.27, 0.034)):
        s.star(su, sv, sr, sr * 0.30, 4, "#FFFFFF", 0.0045)

    # Gleaming iconic 'Coca-Cola' script wordmark with deep cherry comic drop shadow
    rot = 0.04
    s.text("Coca-Cola", 0.506, 0.578, 0.325, FONTS["script"], "#6E0007", 0.0052, shear=0.03,
           outline=("#6E0007", 0.012), spacing=0.96, rot=rot)
    s.text("Coca-Cola", 0.499, 0.594, 0.325, FONTS["script"], "#FFFFFF", 0.0068, shear=0.03,
           outline=("#FFF5F5", 0.004), spacing=0.96, rot=rot)

    # Crisp badge headers
    s.star(0.405, 0.805, 0.022, 0.009, 4, "#FFE0E2", 0.0064)
    s.text("CLASSIC", 0.50, 0.805, 0.068, FONTS["black"], "#FFFFFF", 0.0064,
           outline=("#8A0009", 0.008), spacing=1.28)
    s.star(0.595, 0.805, 0.022, 0.009, 4, "#FFE0E2", 0.0064)
    s.text("ORIGINAL TASTE", 0.50, 0.195, 0.076, FONTS["black"], "#FFFFFF", 0.0064,
           outline=("#8A0009", 0.009), spacing=1.18)
    return s.render(path)


def label_dr_pepper(path):
    """Cartoony rich cherry-burgundy Dr Pepper wrap (1024x512, full-bleed metallic burgundy +
    champagne-gold trim, tilted signature oval crest, 3-layer comic 'Dr Pepper' wordmark & '23' badge)."""
    s = LabelStudio("drpepper", 1024, 512)
    # Full-bleed rich glossy cherry-burgundy with dark wine metallic end trims & champagne gold pinstripes
    s.rect(0.5, 0.5, 1.0, 1.0, "#7C1028", 0.0)
    s.rect(0.5, 0.942, 1.0, 0.116, "#4C0716", 0.0008)
    s.rect(0.5, 0.058, 1.0, 0.116, "#4C0716", 0.0008)
    s.rect(0.5, 0.878, 1.0, 0.015, "#F5D799", 0.0014)
    s.rect(0.5, 0.122, 1.0, 0.015, "#F5D799", 0.0014)

    # Seamless subtle diagonal cherry-fizz sheen ribbons wrapping 360 degrees
    for shift, col, z in ((0.0, "#961834", 0.0010), (0.5, "#670C20", 0.0009)):
        hi, lo = [], []
        for i in range(121):
            u = i / 120
            v = 0.50 + 0.16 * math.sin((u + shift) * 2.0 * math.pi)
            hi.append((u, v + 0.11))
            lo.append((u, v - 0.11))
        s.poly(hi + list(reversed(lo)), col, z)

    # Signature tilted Dr Pepper cartoon oval crest with crisp white & warm champagne-gold keyline
    rot = 0.095
    s.ellipse(0.506, 0.520, 0.258, 0.345, "#3A0410", 0.0022, rot=rot)
    s.ellipse(0.500, 0.538, 0.255, 0.342, "#FFFFFF", 0.0026, rot=rot)
    s.ellipse(0.500, 0.538, 0.242, 0.318, "#8F1430", 0.0030, rot=rot)
    s.ellipse(0.500, 0.538, 0.228, 0.292, "#A61A3A", 0.0033, rot=rot)
    # Crisp gold accent bars framing the logo inside the oval
    s.rect(0.492, 0.700, 0.19, 0.015, "#F7DC9C", 0.0040, rot=rot)
    s.rect(0.508, 0.376, 0.19, 0.015, "#F7DC9C", 0.0040, rot=rot)

    # 3-layer chunky tilted 'Dr Pepper' wordmark
    s.text("Dr Pepper", 0.507, 0.526, 0.245, FONTS["slab"], "#2A020B", 0.0052, shear=0.14,
           outline=("#2A020B", 0.020), spacing=0.95, rot=rot)
    s.text("Dr Pepper", 0.499, 0.544, 0.245, FONTS["slab"], "#FFFFFF", 0.0068, shear=0.14,
           outline=("#450514", 0.015), spacing=0.95, rot=rot)

    # Iconic golden '23' cartoon seal badge tucked upper-right of the oval
    s.circle(0.718, 0.735, 0.098, "#3A0410", 0.0054)
    s.circle(0.714, 0.745, 0.095, "#FFFFFF", 0.0058)
    s.circle(0.714, 0.745, 0.082, "#F6D587", 0.0062)
    s.text("23", 0.714, 0.742, 0.110, FONTS["black"], "#680A20", 0.0070, rot=-0.10, spacing=0.92)

    # Sparkling cherry-champagne fizz bubbles & stars
    for bu, bv, br, bc in (
        (0.11, 0.64, 0.028, "#D44864"), (0.16, 0.42, 0.024, "#F5D799"), (0.21, 0.72, 0.022, "#FFE5EC"),
        (0.25, 0.30, 0.026, "#C93855"), (0.78, 0.46, 0.030, "#D44864"), (0.83, 0.62, 0.022, "#F5D799"),
        (0.88, 0.36, 0.026, "#FFE5EC"), (0.92, 0.68, 0.020, "#D44864"),
    ):
        s.circle(bu, bv, br, bc, 0.0042)
        s.circle(bu - br * 0.14, bv + br * 0.26, br * 0.30, "#FFFFFF", 0.0046)
    for su, sv, sr in ((0.22, 0.54, 0.036), (0.79, 0.29, 0.036), (0.12, 0.28, 0.030), (0.89, 0.54, 0.032)):
        s.star(su, sv, sr, sr * 0.30, 4, "#F7DC9C", 0.0048)

    s.text("EST. 1885", 0.50, 0.282, 0.068, FONTS["black"], "#FFF0CC", 0.0068,
           outline=("#3A0410", 0.009), spacing=1.20)
    s.text("23 FLAVORS", 0.50, 0.148, 0.056, FONTS["bold"], "#F5D799", 0.0068, spacing=1.20)
    s.text("ONE OF A KIND", 0.50, 0.778, 0.052, FONTS["bold"], "#FFF0CC", 0.0068, spacing=1.20)
    return s.render(path)


def label_mountain_dew(path):
    """Cartoony high-energy Mountain Dew bottle wrap (1024x378, matching 2.71:1 bottle wrap aspect,
    seamless neon-lime & forest-emerald lightning bands, 3-layer comic 'MTN DEW' sticker emblem)."""
    s = LabelStudio("mountaindew", 1024, 378)
    # Full-bleed punchy Dew emerald base with seamless jagged citrus wave bands wrapping 360 deg
    s.rect(0.5, 0.5, 1.0, 1.0, "#1FB82E", 0.0)
    top_zig = [(0.0, 1.0), (1.0, 1.0)]
    for i in range(160, -1, -1):
        u = i / 160
        v = 0.84 + 0.048 * math.sin(u * 2 * math.pi * 5.0) + 0.025 * math.cos(u * 2 * math.pi * 10.0)
        top_zig.append((u, v))
    s.poly(top_zig, "#0C6322", 0.0009)

    bot_zig = [(0.0, 0.0), (1.0, 0.0)]
    for i in range(160, -1, -1):
        u = i / 160
        v = 0.17 + 0.048 * math.sin(u * 2 * math.pi * 5.0 + 1.4) + 0.022 * math.cos(u * 2 * math.pi * 10.0)
        bot_zig.append((u, v))
    s.poly(bot_zig, "#0C6322", 0.0009)

    # Seamless electric highlighter-lime energy stripe sweeping around the bottle
    stripe_hi, stripe_lo = [], []
    for i in range(161):
        u = i / 160
        vc = 0.44 + 0.11 * math.sin((u - 0.5) * 2.0 * math.pi + 0.2)
        stripe_hi.append((u, vc + 0.085))
        stripe_lo.append((u, vc - 0.085))
    s.poly(stripe_hi + list(reversed(stripe_lo)), "#0A4F1C", 0.0014)

    neon_hi, neon_lo = [], []
    for i in range(161):
        u = i / 160
        vc = 0.36 + 0.10 * math.sin((u - 0.5) * 2.0 * math.pi + 0.2)
        neon_hi.append((u, vc + 0.028))
        neon_lo.append((u, vc - 0.028))
    s.poly(neon_hi + list(reversed(neon_lo)), "#C8FF29", 0.0020)

    # Jagged comic starburst crest framing the central 'MTN DEW' logo
    s.star(0.50, 0.54, 0.42, 0.28, 12, "#C8FF29", 0.0026, rot=0.12)
    s.star(0.50, 0.54, 0.37, 0.24, 12, "#0B5C20", 0.0030, rot=0.12)

    # Iconic 3-layer comic 'MTN DEW' wordmark (deep shadow + fiery Dew-red sticker outline + white)
    rot = 0.075
    s.text("MTN DEW", 0.506, 0.540, 0.415, FONTS["impact"], "#062B10", 0.0046, shear=0.20,
           outline=("#062B10", 0.028), spacing=0.94, rot=rot)
    s.text("MTN DEW", 0.499, 0.562, 0.415, FONTS["impact"], "#FFFFFF", 0.0064, shear=0.20,
           outline=("#EB1626", 0.024), spacing=0.94, rot=rot)

    # Electric neon-lime speed swoosh right under 'MTN DEW'
    s.stroke([(0.30, 0.325), (0.49, 0.352), (0.70, 0.415)], 0.028, "#C8FF29", 0.0054)

    # Fizzy citrus splash bubbles & comic sparkles
    for bu, bv, br, bc in (
        (0.08, 0.55, 0.036, "#C8FF29"), (0.14, 0.68, 0.024, "#FFFFFF"), (0.20, 0.42, 0.030, "#7EF233"),
        (0.26, 0.64, 0.026, "#D8FF6B"), (0.74, 0.68, 0.028, "#D8FF6B"), (0.80, 0.46, 0.034, "#C8FF29"),
        (0.87, 0.64, 0.026, "#FFFFFF"), (0.93, 0.44, 0.032, "#7EF233"),
    ):
        s.circle(bu, bv, br, bc, 0.0042)
        s.circle(bu - br * 0.14, bv + br * 0.25, br * 0.30, "#FFFFFF", 0.0046)
    for su, sv, sr in ((0.18, 0.72, 0.048), (0.31, 0.77, 0.042), (0.71, 0.76, 0.046), (0.85, 0.34, 0.044)):
        s.star(su, sv, sr, sr * 0.32, 4, "#EAFF85", 0.0052)

    s.text("CITRUS SODA", 0.50, 0.185, 0.108, FONTS["black"], "#FFFFFF", 0.0068,
           outline=("#063312", 0.013), spacing=1.18)
    s.text("CHARGED", 0.50, 0.875, 0.082, FONTS["black"], "#D8FF61", 0.0068,
           outline=("#063312", 0.011), spacing=1.28)
    return s.render(path)


def label_fanta(path):
    """Cartoony juicy Fanta Orange bottle wrap (1024x378, matching 2.71:1 bottle wrap aspect,
    full-bleed tangerine splash waves, plump glossy cartoon orange disc, bright twin green leaves,
    and chunky 3-layer royal-blue 'Fanta' sticker wordmark)."""
    s = LabelStudio("fanta", 1024, 378)
    # Full-bleed juicy tangerine base with seamless rolling mango/blood-orange splash waves
    s.rect(0.5, 0.5, 1.0, 1.0, "#FF7A00", 0.0)
    top_wave = [(0.0, 1.0), (1.0, 1.0)]
    for i in range(160, -1, -1):
        u = i / 160
        v = 0.85 + 0.055 * math.sin(u * 2 * math.pi * 3.0 + 0.6) + 0.022 * math.cos(u * 2 * math.pi * 6.0)
        top_wave.append((u, v))
    s.poly(top_wave, "#E65200", 0.0009)

    bot_wave = [(0.0, 0.0), (1.0, 0.0)]
    for i in range(160, -1, -1):
        u = i / 160
        v = 0.16 + 0.055 * math.sin(u * 2 * math.pi * 3.0 + 2.2) + 0.020 * math.cos(u * 2 * math.pi * 6.0)
        bot_wave.append((u, v))
    s.poly(bot_wave, "#E65200", 0.0009)

    # Bright sunlit mango swirl wrapping smoothly around the bottle
    swirl_hi, swirl_lo = [], []
    for i in range(161):
        u = i / 160
        vc = 0.50 + 0.095 * math.sin((u - 0.5) * 2.0 * math.pi)
        swirl_hi.append((u, vc + 0.145))
        swirl_lo.append((u, vc - 0.145))
    s.poly(swirl_hi + list(reversed(swirl_lo)), "#FF9E1A", 0.0014)

    # Iconic plump glossy cartoon orange circle behind 'Fanta' (lifted slightly so bottom tag sits cleanly below)
    s.circle(0.50, 0.56, 0.405, "#FFFFFF", 0.0020)
    s.circle(0.50, 0.56, 0.382, "#FF990D", 0.0024)
    s.circle(0.50, 0.56, 0.335, "#FFBE2E", 0.0028)
    s.circle(0.50, 0.58, 0.265, "#FFD454", 0.0031)
    # Glossy white comic highlight crescent upper-left of the orange
    s.ellipse(0.410, 0.745, 0.018, 0.068, "#FFF4C2", 0.0034, rot=-0.62)

    # Playful twin tapered green cartoon citrus leaves perched upper-right with crisp white sticker rim
    s.ellipse(0.628, 0.815, 0.058, 0.078, "#FFFFFF", 0.0038, rot=0.78)
    s.ellipse(0.628, 0.815, 0.046, 0.062, "#1FA838", 0.0041, rot=0.78)
    s.ellipse(0.632, 0.826, 0.024, 0.026, "#59DE54", 0.0044, rot=0.78)
    s.ellipse(0.582, 0.875, 0.042, 0.058, "#FFFFFF", 0.0046, rot=-0.52)
    s.ellipse(0.582, 0.875, 0.032, 0.045, "#35C444", 0.0049, rot=-0.52)

    # 3-layer chunky tilted royal-blue 'Fanta' comic sticker wordmark
    rot = 0.085
    s.text("Fanta", 0.506, 0.576, 0.415, FONTS["cooper"], "#0B1659", 0.0052, shear=0.06,
           outline=("#0B1659", 0.034), spacing=0.95, rot=rot)
    s.text("Fanta", 0.499, 0.598, 0.415, FONTS["cooper"], "#1833B5", 0.0068, shear=0.06,
           outline=("#FFFFFF", 0.034), spacing=0.95, rot=rot)

    # Juicy orange splash droplets & sparkling fizz bubbles around the wrap
    for bu, bv, br, bc in (
        (0.08, 0.56, 0.038, "#FFD147"), (0.14, 0.70, 0.026, "#FFFFFF"), (0.19, 0.42, 0.034, "#FFAE24"),
        (0.25, 0.66, 0.032, "#FFE580"), (0.29, 0.30, 0.024, "#FFFFFF"), (0.71, 0.34, 0.028, "#FFE580"),
        (0.76, 0.62, 0.034, "#FFD147"), (0.82, 0.40, 0.028, "#FFFFFF"), (0.88, 0.66, 0.036, "#FFAE24"),
        (0.94, 0.46, 0.024, "#FFE580"),
    ):
        s.circle(bu, bv, br, bc, 0.0040)
        s.circle(bu - br * 0.14, bv + br * 0.25, br * 0.30, "#FFFFFF", 0.0044)
    for su, sv, sr in ((0.16, 0.28, 0.044), (0.31, 0.78, 0.042), (0.74, 0.79, 0.044), (0.86, 0.28, 0.040)):
        s.star(su, sv, sr, sr * 0.32, 4, "#FFF7CC", 0.0048)

    s.text("ORANGE", 0.50, 0.278, 0.118, FONTS["black"], "#FFFFFF", 0.0068,
           outline=("#142785", 0.016), spacing=1.14)
    s.text("ORANGE SODA", 0.50, 0.082, 0.068, FONTS["black"], "#FFF5D6", 0.0068,
           outline=("#9C3300", 0.010), spacing=1.16)
    return s.render(path)


def label_yoohoo(path):
    """Cartoony glass-bottle wrap matching the frog's iconic Yoo-hoo box art (yoohoo-label.webp)
    and real bottle layout: vibrant sunshine yellow, chunky playful chocolate splash waves with
    organic Gaussian drip lobes, detached plump droplets and glossy caramel highlight ovals, huge
    tilted lowercase 'yoo' + drawn circular dot + 'hoo' bubble wordmark with fat white cartoon
    sticker outline & navy drop shadow, punchy red swoosh, clean 'Shake It!' and bold
    'Chocolate Drink'. 1024 x 336 matches the taller 0.330 wrap (~3.08 : 1)."""
    s = LabelStudio("yoohoo", 1024, 336)
    asp = s.aspect
    # Bright sunny golden-yellow field with a warm lighter-yellow center highlight band
    s.rect(0.5, 0.5, 1.0, 1.0, "#FFD814", 0.0)
    s.ellipse(0.5, 0.52, 0.34, 0.42, "#FFE648", 0.0004)
    choc = "#6B3410"
    choc_hi = "#B87032"

    def drop(u, v, r, z=0.0022, col=choc):
        s.ellipse(u, v, r / asp, r, col, z)

    # Chunky cartoon top chocolate splash wave with plump organic hanging drip lobes
    # (lifted across front u in [0.27, 0.73] so 'Shake It!' and 'yoo·hoo' breathe cleanly)
    top_drips = ((0.06, 0.135, 0.022), (0.145, 0.095, 0.019), (0.235, 0.115, 0.020),
                 (0.765, 0.120, 0.021), (0.86, 0.140, 0.023), (0.945, 0.095, 0.019))
    top = [(0.0, 1.0), (1.0, 1.0)]
    for i in range(160, -1, -1):
        u = i / 160
        front_lift = 0.072 * math.exp(-((u - 0.5) / 0.22) ** 2)
        wave = (0.825 + front_lift
                + 0.036 * math.sin(u * 26.0 + 0.4)
                + 0.018 * math.cos(u * 50.0 + 1.2))
        for uc, amp, sig in top_drips:
            wave -= amp * math.exp(-((u - uc) / sig) ** 2)
        top.append((u, max(0.56, min(0.96, wave))))
    s.poly(top, choc, 0.0012)

    # Plump rounded teardrop tips & tiny floating splash dots (zero thin wire sticks!)
    for u, v, r in ((0.06, 0.655, 0.026), (0.145, 0.715, 0.021), (0.235, 0.695, 0.023),
                    (0.765, 0.695, 0.024), (0.86, 0.648, 0.027), (0.945, 0.715, 0.021),
                    (0.105, 0.615, 0.014), (0.19, 0.665, 0.012), (0.815, 0.635, 0.015),
                    (0.905, 0.585, 0.016), (0.315, 0.855, 0.014), (0.685, 0.860, 0.014)):
        drop(u, v, r, 0.0020)
    # Creamy glossy caramel highlight blobs inside top chocolate wave (signature yoohoo-label.webp touch!)
    for u, v, rw, rh in ((0.08, 0.90, 0.018, 0.023), (0.20, 0.92, 0.016, 0.020),
                         (0.38, 0.94, 0.016, 0.020), (0.52, 0.945, 0.018, 0.020),
                         (0.66, 0.935, 0.016, 0.019), (0.80, 0.91, 0.018, 0.023),
                         (0.92, 0.90, 0.017, 0.021)):
        s.ellipse(u, v, rw, rh, choc_hi, 0.0024)

    # Chunky cartoon bottom chocolate splash wave rising up with organic splash lobes
    bot_drips = ((0.09, 0.115, 0.022), (0.21, 0.095, 0.020),
                 (0.79, 0.110, 0.022), (0.91, 0.100, 0.021))
    bottom = [(0.0, 0.0), (1.0, 0.0)]
    for i in range(160, -1, -1):
        u = i / 160
        front_dip = 0.055 * math.exp(-((u - 0.5) / 0.24) ** 2)
        wave = (0.165 - front_dip
                + 0.034 * math.sin(u * 28.0 + 1.8)
                + 0.018 * math.cos(u * 54.0 + 0.5))
        for uc, amp, sig in bot_drips:
            wave += amp * math.exp(-((u - uc) / sig) ** 2)
        bottom.append((u, max(0.05, min(0.38, wave))))
    s.poly(bottom, choc, 0.0012)
    for u, v, r in ((0.09, 0.315, 0.022), (0.21, 0.285, 0.019), (0.79, 0.305, 0.022), (0.91, 0.295, 0.020),
                    (0.15, 0.275, 0.014), (0.31, 0.215, 0.013), (0.69, 0.220, 0.014), (0.85, 0.315, 0.015)):
        drop(u, v, r, 0.0020)
    for u, v, rw, rh in ((0.06, 0.08, 0.017, 0.021), (0.24, 0.09, 0.018, 0.021),
                         (0.42, 0.06, 0.016, 0.019), (0.58, 0.06, 0.017, 0.019),
                         (0.76, 0.09, 0.018, 0.021), (0.94, 0.08, 0.017, 0.021)):
        s.ellipse(u, v, rw, rh, choc_hi, 0.0024)

    # Clean, energetic 'Shake It!' in clear sunny yellow upper-left
    s.text("Shake It!", 0.355, 0.760, 0.105, FONTS["script"], "#E6221A", 0.0055, rot=0.17,
           outline=("#FFF59D", 0.012))

    # Iconic chunky tilted lowercase 'yoo' + true circular dot + 'hoo' wordmark
    # (ARLRDBD.TTF lacks the Unicode middle dot glyph, so draw the round dot as pure geometry!)
    rot = 0.115
    gap = 0.056  # half-gap in scene units along tilted baseline
    du = gap * math.cos(rot) * 0.5
    dv = gap * math.sin(rot) * asp * 0.5

    def wordmark(cx, cy, col, out_col, out_w, z_text, z_dot):
        s.text("yoo", cx - du, cy - dv, 0.455, FONTS["rounded"], col, z_text, shear=0.07,
               outline=(out_col, out_w), spacing=0.90, rot=rot, align="RIGHT")
        s.text("hoo", cx + du, cy + dv, 0.455, FONTS["rounded"], col, z_text, shear=0.07,
               outline=(out_col, out_w), spacing=0.90, rot=rot, align="LEFT")
        drop(cx, cy - 0.012, 0.044 + out_w, z_dot - 0.0005, out_col)
        drop(cx, cy - 0.012, 0.044, z_dot, col)

    # Layer 1: dark navy comic drop shadow behind the sticker outline
    wordmark(0.506, 0.510, "#0B245C", "#0B245C", 0.036, 0.0040, 0.0042)
    # Layer 2: vibrant royal blue bubble letters + fat crisp white sticker keyline
    wordmark(0.500, 0.530, "#124BC4", "#FFFFFF", 0.038, 0.0062, 0.0064)

    # Punchy tilted red cartoon swoosh underneath 'yoo·hoo'
    s.stroke([(0.34, 0.325), (0.49, 0.352), (0.64, 0.398)], 0.026, "#E6221A", 0.0050)

    # Crisp bold 'Chocolate Drink' tucked cleanly below the swoosh (exact yoohoo-label.webp voice!)
    s.text("Chocolate", 0.545, 0.255, 0.104, FONTS["rounded"], "#5E2B0C", 0.0060,
           outline=("#FFE648", 0.012))
    s.text("Drink", 0.545, 0.160, 0.100, FONTS["rounded"], "#5E2B0C", 0.0060,
           outline=("#FFE648", 0.012))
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
    # Structure: graphite satin carcass and glossier graphite pods; skin: deep red formed enamel under a hard clear
    # coat; hardware: brushed steel and chrome; lettering: warm off-white. Transparent parts carry dark bases so a
    # low alpha never washes out what sits behind them.
    MAT["graphite"] = material("GraphiteSatin", "#2B2E33", roughness=0.44, coat=0.35, coat_roughness=0.16, specular=0.5)
    MAT["graphite_gloss"] = material("GraphiteGloss", "#1B1E22", roughness=0.20, coat=1.0, coat_roughness=0.04)
    MAT["enamel"] = material("RedEnamel", "#9C1C26", roughness=0.17, coat=1.0, coat_roughness=0.035, specular=0.6)
    MAT["brushed"] = material("BrushedSteel", "#B8BDC3", roughness=0.36, metallic=0.92)
    MAT["chrome"] = material("Chrome", "#E8EBEE", roughness=0.10, metallic=1.0)
    MAT["cream"] = material("WarmWhite", "#F3EBDB", roughness=0.40, coat=0.4, coat_roughness=0.12)
    MAT["key"] = material("KeyCap", "#182028", roughness=0.18, coat=1.0, coat_roughness=0.05, specular=0.8)
    MAT["rubber"] = material("RubberBlack", "#15181B", roughness=0.72, specular=0.35)
    MAT["silver"] = material("BrushedSilver", "#C9CDD1", roughness=0.30, metallic=0.95)
    MAT["can_silver"] = material("CanSilver", "#E5E9EF", roughness=0.20, metallic=0.84, coat=0.9, coat_roughness=0.05, specular=0.75)
    MAT["dark"] = material("DarkInterior", "#0D1014", roughness=0.75, specular=0.3)
    MAT["interior"] = material("CaseInterior", "#2B3036", roughness=0.62, specular=0.4)
    MAT["backlight"] = material("DisplayBacklight", "#FFF4E0", roughness=0.6, emission="#FFF0D2", emission_strength=0.75)
    MAT["glow"] = material("GlowStrip", "#FFFFFF", roughness=0.5, emission="#FFF6E6", emission_strength=2.2)
    MAT["screen"] = material("ScreenGlass", "#0A1418", roughness=0.08, coat=1.0, coat_roughness=0.03,
                             emission="#143B33", emission_strength=0.4)
    MAT["led"] = material("ReadyLED", "#CFFFC6", roughness=0.3, coat=1.0, emission="#5BFF7A", emission_strength=3.0)
    MAT["amber"] = material("AmberLED", "#FFE2A8", roughness=0.3, coat=1.0, emission="#FFB13B", emission_strength=2.5)
    MAT["readout"] = material("ReadoutText", "#9CFFC8", roughness=0.4, emission="#7BFFB0", emission_strength=2.0)
    MAT["glass"] = material("DisplayGlass", "#0B1014", roughness=0.03, alpha=0.10, coat=0.0, specular=0.9)
    for key, color in ACCENTS.items():
        MAT["accent_" + key] = material("Accent_" + key, color, roughness=0.28, coat=1.0, coat_roughness=0.06)


# ---------------------------------------------------------------- cabinet layout (glTF space)
CAB_W = 3.60                                                # graphite carcass, x +-1.80 (widened 0.50 for a larger key bank)
BODY_Y0, BODY_Y1 = -2.72, 2.45                              # carcass; the cap sits on it, the feet hang under it
BODY_Z0, BODY_Z1 = -1.80, 0.40
DOOR_Z0, DOOR_Z1 = 0.40, 0.86                               # 0.46-thick wrapping door
DOOR_Y0, DOOR_Y1 = -2.42, 2.445                             # door bottom edge sits on the recessed kick plate
DOOR_INSET, DOOR_ROUND = 0.035, 0.10                        # seam reveal around the door, outer front round
CAP_Y0, CAP_TOP = 2.45, 2.80                                # formed graphite top cap
CAP_W, CAP_Z0, CAP_Z1 = 3.636, -1.80, 0.86                  # flush with the door face; the chrome belt is the widest point (3.66)
BELT_Y, BELT_H, BELT_PROUD = 2.45, 0.036, 0.012
KICK_Y1, KICK_Z = -2.42, 0.72                               # kick plate zone y -2.72 .. -2.42, set back 0.14 from the door
FLOOR_Y = -2.80                                             # feet reach the envelope floor
SIDE_OUT = CAB_W / 2 + 0.012                                # red side panel outer face (pressed field +0.012, stripe +0.017)
WINDOW = dict(cx=-1.00, cy=0.60, w=1.40, h=3.00, r=0.10)    # x -1.70 .. -0.30, y -0.90 .. 2.10
BANK = dict(cx=0.75, cy=-0.25, w=1.72, h=1.53)              # the key bank = ScreenPanel quad, x -0.11 .. 1.61, y -1.015 .. 0.515
BANK_HOLE = dict(cx=0.75, cy=-0.25, w=1.82, h=1.63, r=0.08) # pod recess cut through the door around the bank, y -1.065 .. 0.565
SERVICE = dict(cx=0.75, cy=1.495, w=1.60, h=1.21, r=0.08)   # readout + card reader recess, x -0.05 .. 1.55, y 0.89 .. 2.10
MOUTH = dict(cx=-0.80, cy=-1.75, w=1.80, h=0.90, r=0.10)    # wide pickup bay x -1.70 .. 0.10 (window-aligned left edge), y -2.20 .. -1.30
# Large, readable keys (2026-12-14 accessibility pass): 0.80 x 0.33 faces (0.06 column gap, 0.05 row gap, 0.03 inside
# the bank edges). The extra width all goes into the keys (labels are width-limited); the rows keep the frog's
# pressing band: a lower bottom row leaves the pressing forearm pointing down at the key instead of rising to it,
# and a higher top row pushes the reaching sleeve into the head.
BUTTON_COLS = [0.32, 1.18]
BUTTON_ROWS = [0.32, -0.06, -0.44, -0.82]
BUTTON_PITCH = 0.38
BUTTON_W, BUTTON_H = 0.80, 0.33
BUTTON_TRAVEL = 0.07                                        # key cap depth: node at z PANEL_Z1, face at PANEL_Z1 + 0.07
BUTTONS = [(x, y) for y in BUTTON_ROWS for x in BUTTON_COLS]   # row-major: KEYS[i] sits at BUTTONS[i]
PANEL_Z1 = 0.80                                             # ScreenPanel front face (the keys stand on it)
PANEL = dict(cx=BANK["cx"], cy=BANK["cy"], w=BANK["w"], h=BANK["h"])
READOUT_Y, CARD_Y, COIN_Y, COIN_RETURN_Y = 1.93, 1.30, -1.40, -1.92
LOCK_X = BANK["cx"] + 0.70                                  # key lock beside the coin return, inside the pod's width
CASE_BACK_Z, GLASS_Z = -0.34, 0.62
SHELF_TOPS = [1.42, 0.70, -0.02, -0.74]                     # four shelves on a 0.72 pitch
SHELF_Z0, SHELF_Z1 = -0.30, 0.52
STOCK_SCALE = 0.70                                          # cans 0.42 x 0.23, bottles 0.60 x 0.20 on a 0.268 column pitch
STOCK_ROWS_Z = [0.38, 0.12, -0.14]
STOCK_COLUMNS = 5
# Floor top y0 + 0.019 = -2.181; a can centred on the rig (bottom rim 0.282 below its centre) stands on it with 1 mm clearance.
# The served drink lands right of the bay's centre, 1.73 from the right key column: the frog's sidestep from those
# keys to the tray then stays four steps (its click-to-unlock budget); centred under the window it took five or six.
TRAY_RIG = (-0.55, -1.90, 1.00)
ROOT = None


def frame_outline(spec, grow=0.0):
    return rrect(spec["w"] + 2 * grow, spec["h"] + 2 * grow, spec["r"] + grow, seg=8, cx=spec["cx"], cy=spec["cy"])


def door_bmesh(outline, holes, z0, z1, outer_round, hole_fillet, back_round, w, h, cy):
    """Thick door slab: generous round on the outer front edge, small fillet into
    the openings (chosen per edge by distance from the outer loop)."""
    bm = slab_bmesh(outline, z0, z1, holes=holes, front=0.0, back=0.0)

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


def plan_outline(w, depth, z_center, radii, seg=8):
    """Rounded rectangle in the plan (x, -z) plane for slabs extruded along Y (axes x, -z, y).
    Corner order: (+x back), (-x back), (-x front), (+x front)."""
    return rrect(w, depth, radii, seg=seg, cy=-z_center)


def build_carcass():
    """Graphite structural carcass: a plan-view slab (soft 0.16 rounds at the back, tight at the door seam) with
    the window and delivery cavities carved out, a kick plate set back under the door, four chrome levelling feet,
    deep-red pressed side panels with a brushed speed line, chrome hinge knuckles, the formed top cap with its
    chrome belt line and small warm-white lettering, and a finished service back."""
    body = slab("CabinetBody", plan_outline(CAB_W, BODY_Z1 - BODY_Z0, (BODY_Z0 + BODY_Z1) / 2, (0.16, 0.16, 0.05, 0.05)),
                BODY_Y0, BODY_Y1, MAT["graphite"], front=0.012, back=0.03, segments=2, back_segments=3,
                axes=("x", "-z", "y"), parent=ROOT)
    cutters = [slab("WindowCut", frame_outline(WINDOW, 0.09), CASE_BACK_Z - 0.05, BODY_Z1 + 0.05, MAT["dark"]),
               slab("MouthCut", frame_outline(MOUTH, 0.09), -0.41, BODY_Z1 + 0.05, MAT["dark"])]
    for cutter in cutters:
        mod = body.modifiers.new(cutter.name, "BOOLEAN")
        mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", cutter
    evaluated_apply(body)
    for cutter in cutters:
        bpy.data.objects.remove(cutter, do_unlink=True)
    mark_smooth(body.data, 40)
    # Kick plate zone under the door, set back 0.14 so the enamel door reads as sitting on a base.
    slab("KickPlate", plan_outline(CAB_W - 0.10, KICK_Z - (BODY_Z1 - 0.02), (BODY_Z1 - 0.02 + KICK_Z) / 2, (0.0, 0.0, 0.06, 0.06), seg=4),
         BODY_Y0, KICK_Y1 - 0.005, MAT["graphite"], axes=("x", "-z", "y"), parent=ROOT)
    slab("KickStrip", rrect(CAB_W - 0.30, 0.10, 0.02, seg=3, cy=(BODY_Y0 + KICK_Y1) / 2), KICK_Z, KICK_Z + 0.014, MAT["brushed"],
         front=0.004, segments=2, parent=ROOT)
    foot = [(0.0, FLOOR_Y, 0, 0), (0.09, FLOOR_Y, 0, 0), (0.09, FLOOR_Y + 0.022, 0, 0), (0.07, FLOOR_Y + 0.022, 1, 0),
            (0.07, BODY_Y0 + 0.02, 1, 0), (0.0, BODY_Y0 + 0.02, 1, 0)]
    for x in (-(CAB_W / 2 - 0.33), CAB_W / 2 - 0.33):
        for z, tag in ((-1.45, "B"), (0.50, "F")):
            lathe(f"Foot_{'R' if x > 0 else 'L'}{tag}", foot, [MAT["rubber"], MAT["chrome"]], segments=20, loc=(x, 0, z), parent=ROOT)
    # Pressed enamel side panels (both sides): panel, raised inner field, brushed speed line.
    for side in (-1, 1):
        tag = "R" if side > 0 else "L"

        def layer(name, outline, inner, outer, mat, round_out, segs):
            if side > 0:
                return slab(name, outline, inner, outer, mat, front=round_out, segments=segs, axes=("-z", "y", "x"), parent=ROOT)
            return slab(name, outline, -outer, -inner, mat, back=round_out, back_segments=segs, axes=("-z", "y", "x"), parent=ROOT)
        layer(f"SidePanel_{tag}", rrect(1.94, 4.60, 0.16, seg=6, cx=0.65, cy=0.0), CAB_W / 2 - 0.012, SIDE_OUT, MAT["enamel"], 0.016, 4)
        layer(f"SideField_{tag}", rrect(1.62, 3.90, 0.12, seg=6, cx=0.65, cy=-0.05), SIDE_OUT - 0.002, SIDE_OUT + 0.012, MAT["enamel"], 0.010, 3)
        layer(f"SideStripe_{tag}", rrect(1.62, 0.045, 0.012, seg=2, cx=0.65, cy=1.55), SIDE_OUT + 0.010, SIDE_OUT + 0.017, MAT["brushed"], 0.003, 2)
    knuckle = [(0.0, -0.30, 0, 0), (0.042, -0.30, 0, 0), (0.042, 0.30, 0, 0), (0.0, 0.30, 0, 0)]
    for y in (1.55, -1.55):
        lathe(f"HingeKnuckle_{'T' if y > 0 else 'B'}", knuckle, MAT["chrome"], segments=18, loc=(CAB_W / 2 - 0.02, y, DOOR_Z0 + 0.22), parent=ROOT)
    # Formed top cap: big 0.15 round on the top edge, a shallow pressed recess in its top, chrome belt line beneath.
    cap = slab("CapShell", plan_outline(CAP_W, CAP_Z1 - CAP_Z0, (CAP_Z0 + CAP_Z1) / 2, (0.24, 0.24, 0.16, 0.16)),
               CAP_Y0, CAP_TOP, MAT["graphite"], front=0.15, back=0.012, segments=7, back_segments=2, axes=("x", "-z", "y"), parent=ROOT)
    recess = slab("CapRecessCut", plan_outline(CAP_W - 0.70, CAP_Z1 - CAP_Z0 - 0.70, (CAP_Z0 + CAP_Z1) / 2, 0.14, seg=6),
                  CAP_TOP - 0.018, CAP_TOP + 0.10, MAT["dark"], axes=("x", "-z", "y"))
    mod = cap.modifiers.new("Recess", "BOOLEAN")
    mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", recess
    evaluated_apply(cap)
    bpy.data.objects.remove(recess, do_unlink=True)
    mark_smooth(cap.data, 40)
    zc = (CAP_Z0 + CAP_Z1) / 2
    slab("BeltLine", plan_outline(CAP_W + 2 * BELT_PROUD, CAP_Z1 - CAP_Z0 + 2 * BELT_PROUD, zc, (0.252, 0.252, 0.172, 0.172)),
         BELT_Y - BELT_H / 2, BELT_Y + BELT_H / 2, MAT["chrome"],
         holes=[plan_outline(CAP_W - 0.02, CAP_Z1 - CAP_Z0 - 0.02, zc, (0.23, 0.23, 0.15, 0.15))],
         front=0.004, back=0.004, segments=2, back_segments=2, axes=("x", "-z", "y"), parent=ROOT)
    text_mesh("CapText", "PICK A DRINK", 0.075, FONTS["rounded"], MAT["cream"], (0, 2.545, CAP_Z1), extrude=0.010,
              spacing=1.3, parent=ROOT, resolution=2)
    # Service back: raised service panel with four fasteners, a louvred vent and a cord grommet.
    slab("BackService", rrect(CAB_W - 1.20, 2.10, 0.06, seg=4, cy=-0.95), BODY_Z0 - 0.012, BODY_Z0 + 0.01, MAT["graphite"],
         back=0.006, back_segments=2, parent=ROOT)
    screw = [(0.0, 0.0, 0, 0), (0.03, 0.0, 0, 0), (0.03, 0.008, 0, 0), (0.022, 0.013, 0, 0), (0.0, 0.015, 0, 0)]
    fx = CAB_W / 2 - 0.70
    for i, (x, y) in enumerate(((-fx, -1.95), (fx, -1.95), (-fx, 0.05), (fx, 0.05))):
        finish(lathe_bmesh(screw, 16), f"Fastener_{i}", MAT["chrome"], loc=(x, y, BODY_Z0 - 0.010), rot=(-math.pi / 2, 0, 0), parent=ROOT)
    for i in range(7):
        slab(f"BackLouvre_{i}", rrect(CAB_W - 1.10, 0.06, 0.02, seg=3, cy=2.05 - i * 0.11), BODY_Z0 - 0.015, BODY_Z0 + 0.01, MAT["graphite_gloss"],
             back=0.006, back_segments=2, parent=ROOT)
    grommet = [(0.0, 0.0, 0, 0), (0.055, 0.0, 0, 0), (0.055, 0.016, 0, 0), (0.035, 0.02, 0, 0), (0.0, 0.02, 0, 0)]
    finish(lathe_bmesh(grommet, 16), "BackGrommet", MAT["rubber"], loc=(CAB_W / 2 - 0.40, -2.45, BODY_Z0 + 0.002), rot=(-math.pi / 2, 0, 0), parent=ROOT)
    return body


def build_door():
    """Deep-red formed enamel door with four openings (window, key pod, service recess, delivery port) whose
    0.46-deep throats read as graphite gaskets; gloss gasket frames and brushed bezels sit proud of the enamel."""
    cy = (DOOR_Y0 + DOOR_Y1) / 2
    w, h = CAB_W - 2 * DOOR_INSET, DOOR_Y1 - DOOR_Y0
    outline = rrect(w, h, 0.14, seg=8, cy=cy)
    holes = [frame_outline(WINDOW), frame_outline(BANK_HOLE), frame_outline(SERVICE), frame_outline(MOUTH)]
    bm = door_bmesh(outline, holes, DOOR_Z0, DOOR_Z1, DOOR_ROUND, 0.0, 0.03, w, h, cy)

    def in_hole(f):
        c = f.calc_center_median()
        if not (DOOR_Z0 + 1e-4 < c.z < DOOR_Z1 - 1e-4):
            return False
        return any(rrect_sdf((c.x - s["cx"], c.y - s["cy"]), s["w"], s["h"], s["r"]) < 0.02 for s in (WINDOW, BANK_HOLE, SERVICE, MOUTH))
    assign_material(bm, in_hole, 1)
    door = finish(bm, "DoorShell", [MAT["enamel"], MAT["graphite"]], parent=ROOT, sharp_angle=40)
    for name, spec, grow, mat in (("WindowFrame", WINDOW, 0.075, MAT["graphite_gloss"]), ("MouthFrame", MOUTH, 0.065, MAT["graphite_gloss"]),
                                  ("BankBezel", BANK_HOLE, 0.05, MAT["brushed"]), ("ServiceBezel", SERVICE, 0.05, MAT["brushed"])):
        slab(name, frame_outline(spec, grow), DOOR_Z1 + 0.002, DOOR_Z1 + 0.03, mat, holes=[frame_outline(spec, -0.02)],
             front=0.012, segments=3, parent=ROOT)
    return door


def build_display():
    """Deep lit case behind the window: dark walls, warm back wall, LED strips, four brushed shelves with
    price rails and coils, glass set 0.24 behind the door face, and packed stock (see build_stock)."""
    slab("DisplayCase", frame_outline(WINDOW, 0.08), CASE_BACK_Z - 0.04, DOOR_Z0, MAT["interior"],
         holes=[frame_outline(WINDOW, 0.0)], parent=ROOT)
    slab("DisplayBacklight", frame_outline(WINDOW, 0.06), CASE_BACK_Z - 0.03, CASE_BACK_Z, MAT["backlight"], parent=ROOT)
    x0, x1 = WINDOW["cx"] - WINDOW["w"] / 2, WINDOW["cx"] + WINDOW["w"] / 2
    y0, y1 = WINDOW["cy"] - WINDOW["h"] / 2, WINDOW["cy"] + WINDOW["h"] / 2
    for tag, x in (("L", x0 + 0.055), ("R", x1 - 0.055)):
        slab(f"DisplayLED_{tag}", rrect(0.03, WINDOW["h"] - 0.12, 0.012, seg=3), 0.55, 0.59, MAT["glow"],
             loc=(x, WINDOW["cy"], 0), parent=ROOT)
    slab("DisplayLightBar", rrect(WINDOW["w"] - 0.16, 0.06, 0.02, seg=3, cx=WINDOW["cx"], cy=-0.30), y1 - 0.03, y1 + 0.02,
         MAT["glow"], axes=("x", "-z", "y"), parent=ROOT)
    coils = bmesh.new()
    pitch = (WINDOW["w"] - 0.06) / STOCK_COLUMNS
    columns = [x0 + 0.03 + pitch * (j + 0.5) for j in range(STOCK_COLUMNS)]
    for s, top in enumerate(SHELF_TOPS):
        depth = rrect(WINDOW["w"] - 0.04, SHELF_Z1 - SHELF_Z0, 0.015, seg=3, cx=WINDOW["cx"], cy=-(SHELF_Z0 + SHELF_Z1) / 2)
        slab(f"DisplayShelf_{s}", depth, top - 0.035, top, MAT["brushed"], front=0.006, segments=2,
             axes=("x", "-z", "y"), parent=ROOT)
        slab(f"ShelfRail_{s}", rrect(WINDOW["w"] - 0.06, 0.075, 0.02, seg=3), SHELF_Z1 - 0.02, SHELF_Z1 + 0.025, MAT["cream"], front=0.008,
             segments=2, loc=(WINDOW["cx"], top + 0.012, 0), parent=ROOT)
        for x in columns:
            helix_bmesh(coils, (x, top + 0.128), SHELF_Z1 - 0.06, SHELF_Z0 + 0.16, 3.0, 0.124, 0.009, segs_per_turn=6, sides=3)
    finish(coils, "ShelfCoils", MAT["silver"], parent=ROOT, sharp_angle=60)
    slab("DisplayGlass", frame_outline(WINDOW, -0.02), GLASS_Z - 0.005, GLASS_Z + 0.005, MAT["glass"], parent=ROOT)
    return columns


def build_control_column():
    """Right-hand controls: a recessed pod carrying the 2 x 4 key bank (ScreenPanel = the bank quad),
    a service recess with the readout and card reader above it, coin mech, coin return and key lock below."""
    cx = BANK["cx"]
    slab("PodBack", frame_outline(BANK_HOLE, -0.004), 0.56, PANEL_Z1 - 0.024, MAT["graphite"], parent=ROOT)
    panel = slab("ScreenPanel", rrect(PANEL["w"], PANEL["h"], 0.05, seg=6), -0.012, 0.012, MAT["graphite_gloss"], front=0.006,
                 segments=2, loc=(PANEL["cx"], PANEL["cy"], PANEL_Z1 - 0.012), parent=ROOT)
    for index, key in enumerate(KEYS):
        x, y = BUTTONS[index]
        button = slab(f"Selection_{key}", rrect(BUTTON_W, BUTTON_H, 0.06, seg=5), 0.0, BUTTON_TRAVEL, MAT["key"], front=0.022,
                      segments=3, profile=0.70, loc=(x, y, PANEL_Z1), parent=ROOT)
        # Status LED (top right), 1.5 mm proud so the pressed contact stays the key face (side accent bars removed
        # so glowing bold colored key text owns the full key face cleanly).
        slab(f"SelectionLight_{key}", circle(0.016, 14), BUTTON_TRAVEL - 0.004, BUTTON_TRAVEL + 0.0015, MAT["led"],
             loc=(BUTTON_W / 2 - 0.065, BUTTON_H / 2 - 0.055, 0), parent=button)
    # Service recess: graphite plate 0.12 behind the door face carrying the readout and a brushed card reader.
    slab("ServiceBack", frame_outline(SERVICE, -0.004), 0.56, 0.74, MAT["graphite"], parent=ROOT)
    slab("ReadoutBezel", rrect(1.30, 0.22, 0.05, seg=5), 0.74, 0.78, MAT["graphite_gloss"], front=0.010, segments=3,
         loc=(cx, READOUT_Y, 0), parent=ROOT)
    slab("ReadoutScreen", rrect(1.22, 0.12, 0.03, seg=4), 0.78, 0.784, MAT["screen"], loc=(cx, READOUT_Y, 0), parent=ROOT)
    text_mesh("ReadoutText", "READY", 0.068, FONTS["rounded"], MAT["readout"], (cx, READOUT_Y, 0.784), extrude=0.004,
              spacing=1.25, parent=ROOT, resolution=2)
    slab("CardReader", rrect(0.92, 0.50, 0.04, seg=5), 0.74, DOOR_Z1, MAT["brushed"], front=0.014, segments=3,
         loc=(cx, CARD_Y, 0), parent=ROOT)
    slab("CardSlot", rrect(0.56, 0.022, 0.01, seg=3), DOOR_Z1 - 0.006, DOOR_Z1 + 0.004, MAT["dark"], loc=(cx, CARD_Y + 0.13, 0), parent=ROOT)
    slab("CardLight", circle(0.018, 16), DOOR_Z1 - 0.002, DOOR_Z1 + 0.006, MAT["amber"], loc=(cx + 0.36, CARD_Y - 0.14, 0), parent=ROOT)
    text_mesh("CardText", "TAP · INSERT", 0.038, FONTS["bold"], MAT["cream"], (cx - 0.06, CARD_Y - 0.14, DOOR_Z1 + 0.003),
              extrude=0.004, spacing=1.2, parent=ROOT, resolution=2)
    # Coin mechanism, coin return and key lock on the enamel below the pod.
    slab("CoinModule", rrect(0.86, 0.18, 0.04, seg=5), DOOR_Z1 - 0.02, DOOR_Z1 + 0.04, MAT["brushed"], front=0.014, segments=3,
         loc=(cx, COIN_Y, 0), parent=ROOT)
    slab("CoinSlot", rrect(0.42, 0.026, 0.01, seg=3), DOOR_Z1 + 0.036, DOOR_Z1 + 0.046, MAT["dark"], loc=(cx - 0.08, COIN_Y, 0), parent=ROOT)
    slab("CoinLight", circle(0.018, 16), DOOR_Z1 + 0.036, DOOR_Z1 + 0.048, MAT["led"], loc=(cx + 0.32, COIN_Y, 0), parent=ROOT)
    slab("CoinReturn", circle(0.095, 32), DOOR_Z1 - 0.02, DOOR_Z1 + 0.026, MAT["graphite_gloss"], holes=[circle(0.07, 28)],
         front=0.012, segments=3, loc=(cx, COIN_RETURN_Y, 0), parent=ROOT)
    slab("CoinReturnCup", circle(0.068, 28), DOOR_Z1 - 0.06, DOOR_Z1 + 0.012, MAT["dark"], loc=(cx, COIN_RETURN_Y, 0), parent=ROOT)
    slab("LockBody", circle(0.046, 20), DOOR_Z1 - 0.02, DOOR_Z1 + 0.034, MAT["chrome"], front=0.010, segments=3,
         loc=(LOCK_X, COIN_RETURN_Y, 0), parent=ROOT)
    slab("LockKeyway", rrect(0.010, 0.044, 0.004, seg=2), DOOR_Z1 + 0.030, DOOR_Z1 + 0.038, MAT["dark"], loc=(LOCK_X, COIN_RETURN_Y, 0), parent=ROOT)
    return panel


def build_delivery():
    """Wide delivery bay under the window: hollow dark cavity, glossy PUSH flap hinged 0.16 inside the door throat
    with a chrome handle, and the brushed scoop sill the dispensed drink is presented on."""
    cx, cy = MOUTH["cx"], MOUTH["cy"]
    x0, x1 = cx - MOUTH["w"] / 2, cx + MOUTH["w"] / 2
    y0, y1 = cy - MOUTH["h"] / 2, cy + MOUTH["h"] / 2
    slab("MouthCase", frame_outline(MOUTH, 0.08), -0.36, DOOR_Z0, MAT["interior"], holes=[frame_outline(MOUTH, 0.0)], parent=ROOT)
    slab("MouthBack", frame_outline(MOUTH, 0.06), -0.39, -0.36, MAT["dark"], parent=ROOT)
    # Floor runs from the cavity out through the door to the scoop sill (z -0.34 .. 1.18).
    floor = rrect(MOUTH["w"] - 0.04, 1.52, (0.02, 0.02, 0.12, 0.12), seg=6, cx=cx, cy=-0.42)
    slab("TrayFloor", floor, y0 - 0.11, y0 + 0.019, MAT["graphite"], front=0.02, segments=2, axes=("x", "-z", "y"), parent=ROOT)
    slab("TrayLip", rrect(MOUTH["w"] + 0.02, 0.13, 0.05, seg=6), 1.08, 1.18, MAT["brushed"], front=0.04, back=0.03,
         segments=4, loc=(cx, y0 + 0.02, 0), parent=ROOT)
    text_mesh("TrayText", "THANK YOU", 0.040, FONTS["rounded"], MAT["graphite_gloss"], (cx, y0 + 0.02, 1.182), extrude=0.006,
              spacing=1.2, parent=ROOT, resolution=2)
    for side, x in ((-1, x0 - 0.01), (1, x1 + 0.01)):
        cheek = rrect(0.34, 0.28, (0.02, 0.12, 0.03, 0.03), seg=6, cx=-1.01, cy=y0 + 0.16)
        slab(f"TrayCheek_{'R' if side > 0 else 'L'}", cheek, x - 0.03, x + 0.03, MAT["graphite"], front=0.02, back=0.02,
             segments=3, axes=("-z", "y", "x"), parent=ROOT)
    hinge_y, hinge_z = y1 - 0.05, DOOR_Z1 - 0.16
    flap = slab("DispenseFlap", rrect(MOUTH["w"] - 0.08, MOUTH["h"] - 0.08, 0.05, seg=6, cy=-(MOUTH["h"] - 0.08) / 2),
                -0.014, 0.014, MAT["graphite_gloss"], front=0.01, back=0.01, segments=2, loc=(cx, hinge_y, hinge_z), parent=ROOT)
    flap.rotation_euler.x = math.radians(12)
    text_mesh("PushText", "PUSH", 0.15, FONTS["rounded"], MAT["cream"], (0, -0.33, 0.016), extrude=0.008,
              spacing=1.2, parent=flap, resolution=3)
    slab("FlapHandle", rrect(0.66, 0.06, 0.028, seg=5), 0.014, 0.046, MAT["chrome"], front=0.012, segments=3,
         loc=(0, -0.64, 0), parent=flap)
    rod = [(0.0, -(MOUTH["w"] - 0.02) / 2, 0, 0), (0.02, -(MOUTH["w"] - 0.02) / 2, 0, 0),
           (0.02, (MOUTH["w"] - 0.02) / 2, 0, 0), (0.0, (MOUTH["w"] - 0.02) / 2, 0, 0)]
    finish(lathe_bmesh(rod, 16), "FlapHinge", MAT["silver"], loc=(cx, hinge_y, hinge_z), rot=(0, 0, math.pi / 2), parent=ROOT)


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
    # Electric neon-lime citrus soda in bright crystal-tinted green PET + vibrant Dew cap
    "projects": dict(name="Mountain Dew", kind="bottle", liquid="#C6FF2B", plastic="#A8F558", cap="#1EC438"),
    "research": dict(name="Witches Brew", kind="can", atlas=True),
    "security": dict(name="Sprite", kind="can"),
    # Luminous sunlit tangerine soda in crystal-clear glossy PET + juicy orange cap
    "experience": dict(name="Fanta", kind="bottle", liquid="#FF7D12", plastic="#FFF7EB", cap="#FF6B00"),
    "industry": dict(name="Coca-Cola", kind="can"),
    "research_resume": dict(name="Dr Pepper", kind="can"),
    # Iconic cartoony glass Yoo-hoo: warm creamy chocolate inside crystal-clear glass, bright sunny yellow wrap & cap.
    "activity": dict(name="Yoo-hoo", kind="glass", liquid="#7E451B", glass="#F0F8FF", cap="#FFD814"),
}
CAN_R, CAN_H = 0.165, 0.60
BOTTLE_R, BOTTLE_H = 0.14, 0.85
GLASS_R, GLASS_H = 0.160, 0.800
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
    # Printed aluminium: glossier satin-enamel finish on the real carbonated cans so colors pop cleanly.
    label = material(f"Label_{key}", "#FFFFFF",
                     roughness=0.32 if atlas else 0.22,
                     metallic=0.12 if atlas else 0.14,
                     coat=0.7 if atlas else 0.90,
                     coat_roughness=0.07 if atlas else 0.05,
                     specular=0.55 if atlas else 0.70, texture=image)
    alu = MAT["silver"] if atlas else MAT["can_silver"]
    u_offset = 0.75 if atlas else 0.5
    # Roblox atlases: label on the lower half (front at u=.75); every lid is real geometry.
    body = lathe(f"Drink_{key}_Body", can_profile(0.5 if atlas else 1.0), [label, alu, alu],
                 segments=48, u_offset=u_offset, parent=parent)
    # Pierced lid panel over a dark interior: the opening is a real hole, not paint.
    slab(f"Drink_{key}_Inner", circle(0.133, 40), 0.246, 0.252, MAT["dark"], axes=("x", "-z", "y"), parent=parent)
    slab(f"Drink_{key}_Lid", circle(0.1375, 48), CAN_LID_Y - 0.003, CAN_LID_Y + 0.003, alu,
         holes=[opening_outline()], axes=("x", "-z", "y"), parent=parent)
    # Pull tab: nose resting beside the opening, ring end lifted 7.5 degrees off the lid.
    tab_bm = slab_bmesh(rrect(0.070, 0.142, 0.030, seg=6, cy=0.028), 0.0, 0.006,
                        holes=[rrect(0.040, 0.052, 0.018, seg=6, cy=0.058)], front=0.002, segments=2)
    bmesh.ops.transform(tab_bm, matrix=axis_matrix(("x", "-z", "y")), verts=tab_bm.verts[:])
    bmesh.ops.transform(tab_bm, matrix=Matrix.Rotation(math.radians(7.5), 4, "X"), verts=tab_bm.verts[:])
    bmesh.ops.translate(tab_bm, verts=tab_bm.verts[:], vec=(0, CAN_LID_Y + 0.009, 0))
    tab = finish(tab_bm, f"Drink_{key}_Tab", alu, parent=parent)
    slab(f"Drink_{key}_Rivet", circle(0.014, 20), CAN_LID_Y + 0.002, CAN_LID_Y + 0.019, alu, front=0.004,
         segments=2, axes=("x", "-z", "y"), parent=parent)
    vtop = 0.5 if atlas else 1.0
    lite = [(0.000, -0.282, 1, 0), (0.140, -0.300, 1, 0), (0.165, -0.262, 0, 0.0), (0.165, 0.238, 1, vtop),
            (0.147, 0.278, 1, vtop), (0.156, 0.300, 1, vtop), (0.134, CAN_LID_Y, 1, vtop), (0.000, CAN_LID_Y, 1, 0)]
    LITE[key] = lite_mesh(f"Lite_{key}", lite, 12, u_offset, [label, alu])
    return dict(kind="can", name=spec["name"], diameter=2 * CAN_R, height=CAN_H, bodyRadius=CAN_R,
                rimRadius=0.156, grip=[0.0, -0.03, 0.0], spout=[0.0, 0.282, 0.105], spoutNormal=[0.0, 1.0, 0.0],
                capNode=None, tabNode=tab.name, bodyNode=body.name)


# Cartoony plump 20 oz soda contour (exact 0.28 x 0.85 contract envelope, 0.05 mouth, grip y=-0.08):
# rounded chunky petaloid base cushion, tactile contoured waist grooves framing a taller glossy label
# wrap (-0.238 .. +0.082), fuller domed soda shoulder, crisp neck flange, twin threads, and open throat.
BOTTLE_SHELL = [
    (0.000, -0.425), (0.058, -0.425), (0.108, -0.416), (0.132, -0.394), (0.140, -0.358),
    (0.140, -0.260), (0.135, -0.244), (0.137, -0.232), (0.135, -0.155), (0.131, -0.080),
    (0.134, 0.005), (0.137, 0.072), (0.135, 0.086), (0.140, 0.108), (0.140, 0.192),
    (0.135, 0.232), (0.122, 0.268), (0.102, 0.300), (0.078, 0.326), (0.058, 0.346),
    (0.050, 0.358), (0.060, 0.362), (0.060, 0.368), (0.050, 0.371),
    (0.050, 0.386), (0.056, 0.389), (0.056, 0.394), (0.050, 0.397), (0.056, 0.400), (0.056, 0.405),
    (0.050, 0.408), (0.050, 0.412), (0.044, 0.412), (0.044, 0.352), (0.072, 0.312),
]
BOTTLE_FILL = [
    (0.000, -0.417), (0.058, -0.417), (0.103, -0.408), (0.126, -0.388), (0.133, -0.356),
    (0.133, -0.260), (0.128, -0.244), (0.130, -0.232), (0.128, -0.155), (0.124, -0.080),
    (0.127, 0.005), (0.130, 0.072), (0.128, 0.086), (0.133, 0.108), (0.133, 0.192),
    (0.128, 0.230), (0.115, 0.264), (0.095, 0.295), (0.078, 0.312), (0.064, 0.315),
    (0.042, 0.310), (0.000, 0.308),
]
BOTTLE_LABEL = [
    (0.1395, -0.238, 0, 0.0), (0.1375, -0.155, 0, 0.259), (0.1335, -0.080, 0, 0.494),
    (0.1365, 0.005, 0, 0.759), (0.1395, 0.072, 0, 0.969), (0.1395, 0.082, 0, 1.0),
]
BOTTLE_CAP = [(0.000, 0.386, 0, 0), (0.062, 0.386, ("rib", 0), 0), (0.062, 0.420, ("rib", 0), 0),
              (0.056, 0.4265, 0, 0), (0.000, 0.4285, 0, 0)]


def build_bottle(key, spec, image, parent):
    plastic = material(f"Plastic_{key}", spec["plastic"], roughness=0.04, alpha=0.16, coat=1.0,
                       coat_roughness=0.02, specular=1.0)
    liquid = material(f"Liquid_{key}", spec["liquid"], roughness=0.14, coat=0.9, coat_roughness=0.04, specular=0.8)
    cap = material(f"Cap_{key}", spec["cap"], roughness=0.24, coat=0.8, coat_roughness=0.06)
    label = material(f"Label_{key}", "#FFFFFF", roughness=0.26, coat=0.70, coat_roughness=0.07, texture=image)
    body = lathe(f"Drink_{key}_Body", [(r, y, 0, 0) for r, y in BOTTLE_SHELL], plastic, segments=48, parent=parent,
                 sharp_angle=50)
    lathe(f"Drink_{key}_Liquid", [(r, y, 0, 0) for r, y in BOTTLE_FILL], liquid, segments=48, parent=parent, sharp_angle=50)
    lathe(f"Drink_{key}_Label", BOTTLE_LABEL, label, segments=48, parent=parent, sharp_angle=50)
    ring = [(0.051, 0.371, 0, 0), (0.064, 0.3735, 0, 0), (0.064, 0.382, 0, 0), (0.051, 0.3845, 0, 0)]
    lathe(f"Drink_{key}_Ring", ring, cap, segments=40, parent=parent)
    cap_obj = lathe(f"Drink_{key}_Cap", BOTTLE_CAP, cap, segments=40, rib=0.0035, parent=parent, sharp_angle=50)
    filled = material(f"Stock_{key}", spec["liquid"], roughness=0.14, coat=0.95, coat_roughness=0.03, specular=0.85)
    lite = [(0.000, -0.425, 0, 0), (0.110, -0.416, 0, 0), (0.140, -0.358, 0, 0), (0.140, -0.252, 0, 0),
            (0.1395, -0.238, 1, 0.0), (0.1335, -0.080, 1, 0.494), (0.1395, 0.082, 1, 1.0),
            (0.140, 0.105, 0, 0), (0.140, 0.195, 0, 0), (0.102, 0.300, 0, 0), (0.058, 0.346, 0, 0), (0.050, 0.386, 0, 0),
            (0.062, 0.386, 2, 0), (0.062, 0.422, 2, 0), (0.000, 0.4285, 2, 0)]
    LITE[key] = lite_mesh(f"Lite_{key}", lite, 12, 0.5, [filled, label, cap])
    return dict(kind="bottle", name=spec["name"], diameter=2 * BOTTLE_R, height=BOTTLE_H, bodyRadius=BOTTLE_R,
                mouthRadius=0.05, grip=[0.0, -0.08, 0.0], spout=[0.0, 0.412, 0.0], spoutNormal=[0.0, 1.0, 0.0],
                capNode=cap_obj.name, capHeight=0.0425, tabNode=None, bodyNode=body.name)


# Cartoony plump glass Yoo-hoo bottle (preserving the exact 0.32 x 0.80 contract envelope, 0.062 inner
# mouth opening, and real hollow walls): fuller rounded milk-bottle shoulder, taller glossy sunny label
# wrap (-0.265 .. +0.065), chunky rolled glass mouth lip, thick crystal-clear glass base cushion, and
# creamy glossy chocolate fill rising generously to y = 0.235 inside the curved shoulder.
GLASS_RIM_Y, GLASS_CAP_Y0, GLASS_CAP_Y1 = 0.392, 0.362, 0.400
GLASS_SHELL = [
    (0.000, -0.400), (0.045, -0.400), (0.128, -0.386), (0.150, -0.364), (0.158, -0.335),
    (0.160, -0.295), (0.160, 0.085), (0.158, 0.115), (0.151, 0.150), (0.140, 0.185),
    (0.125, 0.218), (0.107, 0.248), (0.090, 0.276), (0.080, 0.298), (0.076, 0.318),
    (0.081, 0.326), (0.081, 0.334), (0.076, 0.340), (0.076, 0.364),
    (0.085, 0.371), (0.086, 0.382), (0.081, 0.390), (0.072, 0.392), (0.062, 0.392),
    (0.062, 0.358), (0.064, 0.298), (0.077, 0.272), (0.094, 0.242), (0.112, 0.210),
    (0.128, 0.178), (0.141, 0.144), (0.149, 0.110), (0.151, 0.085), (0.151, -0.295),
    (0.145, -0.336), (0.120, -0.350), (0.060, -0.354), (0.000, -0.354),
]
GLASS_FILL = [
    (0.000, -0.353), (0.060, -0.353), (0.119, -0.349), (0.144, -0.335), (0.150, -0.295), (0.150, 0.085),
    (0.148, 0.110), (0.140, 0.144), (0.127, 0.178), (0.111, 0.210), (0.097, 0.233), (0.095, 0.236),
    (0.084, 0.231), (0.052, 0.228), (0.000, 0.227),
]
GLASS_LABEL = [(GLASS_R + 0.0018, -0.265, 0, 0.0), (GLASS_R + 0.0018, 0.065, 0, 1.0)]
GLASS_CAP = [(0.078, GLASS_CAP_Y0, ("rib", 0), 0), (0.088, GLASS_CAP_Y0, ("rib", 0), 0), (0.088, 0.391, ("rib", 0), 0),
             (0.082, 0.398, 0, 0), (0.072, GLASS_CAP_Y1, 0, 0), (0.000, GLASS_CAP_Y1, 0, 0)]


def build_straw(name, mat, liquid_mat, parent, outer_r=0.035, liquid_r=0.0255, sides=24):
    """High-resolution smooth clear-plastic bent drinking straw matching the Yoo-hoo carton straw's
    exact single-walled FrontSide optical clarity, plus a concentric inner chocolate liquid column
    (child `<name>Liquid`) with monotonic 0..1 UV.x along the upper liquid span so hero.js drives
    the exact same animated chocolate rise, swirling streaks, meniscus highlight, gulp pulses, and
    bubble sputter during sipping.

    Solves straight lengths analytically so the mouthpiece ends at the exact contract tip
    [0.0, 0.5888, -0.1597] and unit direction [0.0, 0.6691, -0.7431] while clearing the 0.062
    inner glass neck cleanly. Returns (straw_obj, tip, tip_direction) in glTF space."""
    base = Vector((0.0, -0.330, 0.084))
    exit_ = Vector((0.0, GLASS_RIM_Y, -0.017))
    d1 = (exit_ - base).normalized()
    theta1 = math.atan2(-d1.z, d1.y)              # lean toward -Z, measured from vertical
    target_tip = Vector((0.0, 0.5888, -0.1597))
    d2 = Vector((0.0, 0.6691, -0.7431)).normalized()
    theta2 = math.atan2(-d2.z, d2.y)
    bend_r, bend_steps = 0.060, 20

    # Exact arc displacement of a circular elbow of radius bend_r from theta1 -> theta2.
    arc_delta = Vector((0.0,
                        bend_r * (math.sin(theta2) - math.sin(theta1)),
                        -bend_r * (math.cos(theta1) - math.cos(theta2))))
    rhs = target_tip - exit_ - arc_delta
    det = d1.y * d2.z - d2.y * d1.z
    l1 = (rhs.y * d2.z - d2.y * rhs.z) / det
    l2 = (d1.y * rhs.z - rhs.y * d1.z) / det
    assert l1 > 0.02 and l2 > 0.05, f"degenerate straw solve l1={l1:.4f} l2={l2:.4f}"

    # Sample smooth centerline frames (point, unit_tangent) along shaft -> elbow -> mouthpiece.
    frames = []
    shaft_end = exit_ + d1 * l1
    shaft_steps = 28
    for i in range(shaft_steps + 1):
        frames.append((base.lerp(shaft_end, i / shaft_steps), d1.copy()))
    # Circular elbow arc center lies perpendicular to d1 toward -Z.
    n1 = Vector((0.0, -math.sin(theta1), -math.cos(theta1)))
    arc_center = shaft_end + n1 * bend_r
    for i in range(1, bend_steps + 1):
        a = theta1 + (theta2 - theta1) * i / bend_steps
        radial = Vector((0.0, math.sin(a), math.cos(a)))
        tan = Vector((0.0, math.cos(a), -math.sin(a)))
        frames.append((arc_center + radial * bend_r, tan))
    bend_end = frames[-1][0]
    mouth_steps = 12
    for i in range(1, mouth_steps + 1):
        p = bend_end.lerp(target_tip, i / mouth_steps)
        frames.append((target_tip.copy() if i == mouth_steps else p, d2.copy()))

    # 1. Single-walled open smooth clear-plastic tube matching Mascot's Straw topology (no double-wall
    #    alpha haze over the inner chocolate column; open ends at base & mouthpiece; outward normals).
    bm = bmesh.new()
    outer_rings = []
    x_axis = Vector((1.0, 0.0, 0.0))
    for c, t in frames:
        v = t.cross(x_axis).normalized()
        u = v.cross(t).normalized()
        outer_rings.append([
            bm.verts.new(c + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * outer_r)
            for k in range(sides)
        ])
    for (r0, (c0, _)), (r1, (c1, _)) in zip(zip(outer_rings, frames), zip(outer_rings[1:], frames[1:])):
        mid_c = (c0 + c1) * 0.5
        for k in range(sides):
            kn = (k + 1) % sides
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - mid_c) < 0:
                f.normal_flip()
    # Convert directly to Blender mesh without recalc_face_normals flipping open-tube winding.
    bmesh.ops.transform(bm, matrix=GLTF_TO_BLENDER, verts=bm.verts[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    straw_obj = bpy.data.objects.new(name, me)
    COLLECTION.objects.link(straw_obj)
    straw_obj.parent = parent
    mark_smooth(me, 55.0)

    # 2. Concentric inner chocolate liquid column (UV.x = 0..1 from submerged y=0.05 to mouthpiece - 0.002),
    # matching the Yoo-hoo carton Liquid's physical UV density (~0.58 span, t_box ~ 0.25 at meniscus y=0.200).
    cum = [0.0]
    for (p0, _), (p1, _) in zip(frames, frames[1:]):
        cum.append(cum[-1] + (p1 - p0).length)
    total_len = cum[-1]

    def sample_frame(s):
        s = max(0.0, min(total_len, s))
        lo_i, hi_i = 0, len(cum) - 1
        while lo_i + 1 < hi_i:
            mid = (lo_i + hi_i) // 2
            if cum[mid] <= s:
                lo_i = mid
            else:
                hi_i = mid
        seg = max(cum[hi_i] - cum[lo_i], 1e-12)
        f = (s - cum[lo_i]) / seg
        p = frames[lo_i][0].lerp(frames[hi_i][0], f)
        t = frames[lo_i][1].lerp(frames[hi_i][1], f).normalized()
        return p, t

    liq_start_y, meniscus_y = 0.085, 0.233
    s_start = (liq_start_y - base.y) / d1.y
    s_meniscus = (meniscus_y - base.y) / d1.y
    s_end = total_len - 0.002
    liq_span = s_end - s_start
    t_box = (s_meniscus - s_start) / liq_span

    lbm = bmesh.new()
    uv_layer = lbm.loops.layers.uv.new("UVMap")
    liq_sides, liq_steps = 20, 140
    liq_rings, liq_us = [], []
    for i in range(liq_steps + 1):
        u_arc = i / liq_steps
        c, t = sample_frame(s_start + u_arc * liq_span)
        v = t.cross(x_axis).normalized()
        u = v.cross(t).normalized()
        ring = [lbm.verts.new(c + (u * math.cos(2 * math.pi * k / liq_sides) + v * math.sin(2 * math.pi * k / liq_sides)) * liquid_r)
                for k in range(liq_sides)]
        liq_rings.append(ring)
        liq_us.append(u_arc)
    for (r0, u0), (r1, u1) in zip(zip(liq_rings, liq_us), zip(liq_rings[1:], liq_us[1:])):
        for k in range(liq_sides):
            kn = (k + 1) % liq_sides
            f = lbm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            for loop, uu in zip(f.loops, (u0, u0, u1, u1)):
                loop[uv_layer].uv = (uu, 0.5)
    cap_bot = lbm.faces.new(list(reversed(liq_rings[0])))
    for loop in cap_bot.loops:
        loop[uv_layer].uv = (0.0, 0.5)
    cap_top = lbm.faces.new(liq_rings[-1])
    for loop in cap_top.loops:
        loop[uv_layer].uv = (1.0, 0.5)
    bmesh.ops.recalc_face_normals(lbm, faces=lbm.faces[:])
    liq_obj = finish(lbm, f"{name}Liquid", liquid_mat, parent=straw_obj, sharp_angle=55)
    liq_obj["strawLiquid"] = True
    liq_obj["t_box"] = round(t_box, 6)
    liq_obj["t_mouth"] = 0.96
    return straw_obj, tuple(target_tip), tuple(d2)


def build_glass_bottle(key, spec, image, parent):
    glass = material(f"Glass_{key}", spec["glass"], roughness=0.04, alpha=0.16, coat=1.0, coat_roughness=0.02, specular=1.0)
    liquid = material(f"Liquid_{key}", spec["liquid"], roughness=0.15, coat=0.85, coat_roughness=0.05, specular=0.75)
    cap = material(f"Cap_{key}", spec["cap"], roughness=0.22, metallic=0.15, coat=0.85, coat_roughness=0.06)
    label = material(f"Label_{key}", "#FFFFFF", roughness=0.26, coat=0.65, coat_roughness=0.08, texture=image)
    straw_mat = material(f"Straw_{key}", "#F7FBFF", roughness=0.12, alpha=0.30, coat=0.85, coat_roughness=0.05, specular=0.9)
    straw_liq_mat = material(f"StrawLiquid_{key}", "#52260D", roughness=0.14, coat=0.75, coat_roughness=0.08, specular=0.6)
    body = lathe(f"Drink_{key}_Body", [(r, y, 0, 0) for r, y in GLASS_SHELL], glass, segments=48, parent=parent, sharp_angle=50)
    lathe(f"Drink_{key}_Liquid", [(r, y, 0, 0) for r, y in GLASS_FILL], liquid, segments=48, parent=parent, sharp_angle=50)
    lathe(f"Drink_{key}_Label", GLASS_LABEL, label, segments=48, parent=parent, sharp_angle=50)
    cap_obj = lathe(f"Drink_{key}_Cap", GLASS_CAP, cap, segments=40, rib=0.0025, parent=parent, sharp_angle=50)
    straw, tip, normal = build_straw(f"Drink_{key}_Straw", straw_mat, straw_liq_mat, parent)
    dark = material(f"Stock_{key}", "#7A421A", roughness=0.14, coat=1.0, coat_roughness=0.03, specular=0.9)
    lite = [(0.000, -0.400, 0, 0), (0.045, -0.400, 0, 0), (0.128, -0.386, 0, 0), (0.158, -0.335, 0, 0), (0.160, -0.295, 0, 0),
            (0.160, -0.270, 0, 0), (GLASS_R + 0.0018, -0.265, 1, 0.0), (GLASS_R + 0.0018, 0.065, 1, 1.0), (0.160, 0.072, 0, 0),
            (0.160, 0.085, 0, 0), (0.151, 0.150, 0, 0), (0.125, 0.218, 0, 0), (0.090, 0.276, 0, 0), (0.076, 0.318, 0, 0),
            (0.076, GLASS_CAP_Y0, 0, 0), (0.088, GLASS_CAP_Y0, 2, 0), (0.088, 0.391, 2, 0),
            (0.072, GLASS_CAP_Y1, 2, 0), (0.000, GLASS_CAP_Y1, 2, 0)]
    LITE[key] = lite_mesh(f"Lite_{key}", lite, 12, 0.5, [dark, label, cap])
    return dict(kind="bottle", name=spec["name"], diameter=2 * GLASS_R, height=GLASS_H, bodyRadius=GLASS_R,
                mouthRadius=0.062, grip=[0.0, -0.10, 0.0], spout=[0.0, GLASS_RIM_Y, 0.0], spoutNormal=[0.0, 1.0, 0.0],
                capNode=cap_obj.name, capHeight=round(GLASS_CAP_Y1 - GLASS_CAP_Y0, 4), tabNode=None, bodyNode=body.name,
                sipStyle="straw", strawNode=straw.name, strawTip=[round(c, 4) for c in tip],
                strawNormal=[round(c, 4) for c in normal])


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
    """Instance a template's meshes recursively (shared mesh data, zero extra geometry)."""
    template = TEMPLATES[key]
    holder = empty(name, loc, parent=parent)
    holder.scale = (scale, scale, scale)
    def copy_children(src, dst):
        for child in src.children:
            copy = child.copy()
            copy.name = f"{name}_{child.name.split('_', 2)[-1]}"
            copy.parent = dst
            COLLECTION.objects.link(copy)
            copy_children(child, copy)
    copy_children(template, holder)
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
    Contract nodes (DoorShell, ScreenPanel, Selection_*, DispenseFlap, DisplayGlass, DispensedDrink,
    DrinkLibrary and the drink parts) stay separately addressable."""
    O = bpy.data.objects

    def grab(prefix):
        return [o for o in O if o.name.startswith(prefix) and o.parent == ROOT]
    join_objects("CabinetShell", [O["CabinetBody"], O["KickPlate"], O["KickStrip"], O["BackService"], O["BackGrommet"]]
                 + grab("BackLouvre_") + grab("Fastener_"), ROOT)
    join_objects("TopCap", [O["CapShell"], O["BeltLine"], O["CapText"]], ROOT)
    join_objects("SidePanels", grab("SidePanel_") + grab("SideField_") + grab("SideStripe_") + grab("HingeKnuckle_"), ROOT)
    join_objects("Feet", grab("Foot_"), ROOT)
    join_objects("DisplayShelves", grab("DisplayShelf_") + grab("ShelfRail_") + [O["ShelfCoils"]], ROOT, 60.0)
    join_objects("DisplayLights", grab("DisplayLED_") + [O["DisplayLightBar"], O["DisplayBacklight"]], ROOT)
    join_objects("CabinetCases", [O["DisplayCase"], O["MouthCase"], O["MouthBack"], O["PodBack"], O["ServiceBack"]], ROOT)
    join_objects("DoorTrim", [O["WindowFrame"], O["MouthFrame"], O["BankBezel"], O["ServiceBezel"], O["CoinReturn"], O["LockBody"]], ROOT)
    join_objects("Readout", [O["ReadoutBezel"], O["ReadoutScreen"], O["ReadoutText"], O["CardReader"], O["CardSlot"],
                             O["CardLight"], O["CardText"]], ROOT)
    join_objects("CoinMech", [O["CoinModule"], O["CoinSlot"], O["CoinLight"], O["CoinReturnCup"], O["LockKeyway"], O["FlapHinge"]], ROOT)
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


def fit_cabinet_ratio(lo, hi, rect, aspect, distance, frog_distance, ratio=1.5):
    """Scale the cabinet so its projected height is `ratio` x the original frog's projected height
    (MASCOT_BOX at frog_distance), centre it on the rect horizontally and stand it on the rect's bottom edge.
    Root owns the final runtime framing; this is the agreed 1.5 : 1 relationship for review renders."""
    center = Vector([(a + b) / 2 for a, b in zip(lo, hi)])
    corners = [Vector((x, y, z)) - center for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
    m = Matrix.Rotation(POSE["yaw"], 3, "Y") @ Matrix.Rotation(POSE["pitch"], 3, "X")
    points = [m @ c for c in corners]
    frog_h = MASCOT_BOX[1][1] - MASCOT_BOX[0][1]
    rot_h = max(p.y for p in points) - min(p.y for p in points)
    scale = ratio * frog_h * distance / (frog_distance * rot_h)
    t = math.tan(math.radians(FOV_DEG) / 2)
    x0, x1, y0, y1 = rect
    cx_ndc, bottom_ndc = (x0 + x1) - 1, 1 - 2 * y1
    anchor = Vector((cx_ndc * distance * t * aspect, bottom_ndc * distance * t - scale * min(p.y for p in points), -distance))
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
    # The runtime keeps DispensedDrink hidden until a selection, so the idle compositions do too (straw hidden: stock state).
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
            scale, anchor, center = fit_cabinet_ratio(lo, hi, machine_rect, aspect, dist + 2, dist)
            place_cabinet(scale, anchor, center)
            out[name] = render_png(out_dir / f"{name}.png", (size[0] * mult, size[1] * mult), samples)
            out[name + ".fit"] = {"scale": round(scale, 4), "distance": round(dist + 2, 3)}
    finally:
        for o in dispensed:
            o.hide_render = False
        reset_cabinet()
        remove_frog()
    return out


def held_state(on):
    """Render flags only (nothing exported): on=True shows the served presentation (bottles uncapped, the
    Yoo-hoo straw visible); on=False the stocked one (capped, straw hidden), which is also the saved state."""
    for name in ("Drink_projects_Cap", "Drink_experience_Cap", "Drink_activity_Cap"):
        obj = bpy.data.objects.get(name)
        if obj:
            obj.hide_render = on
    straw = bpy.data.objects.get("Drink_activity_Straw")
    if straw:
        for obj in tree(straw):
            obj.hide_render = not on


def carton_bounds_gltf():
    """World glTF bounds of the imported frog's ORIGINAL carton (Box)."""
    dg = bpy.context.evaluated_depsgraph_get()
    box = bpy.data.objects["Box"].evaluated_get(dg)
    pts = [box.matrix_world @ Vector(c) for c in box.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.z for p in pts), -max(p.y for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.z for p in pts), -min(p.y for p in pts)))
    return lo, hi


def render_held_lineup(out_dir, samples):
    """Every template scaled by the runtime grip rule (drink-pose.js fitDrink) next to the
    frog's ORIGINAL carton, so finish and detail can be judged at in-hand size (served state)."""
    import_frog(1.0, (0.0, 0.0, 4.0))
    library = bpy.data.objects["DrinkLibrary"]
    saved = {o.name: (o.location.copy(), o.scale.copy()) for o in tree(library)}
    try:
        held_state(True)
        lo, hi = carton_bounds_gltf()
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
        aim((mid, lo.y + 0.55, hi.z + 9.6), (mid, lo.y + 0.50, hi.z), lens=55)
        out = render_png(out_dir / "drinks-held-vs-carton.png", (2400, 900), samples)
        aim((mid + 0.4, lo.y + 2.6, hi.z + 6.6), (mid, lo.y + 0.55, hi.z), lens=50)
        out2 = render_png(out_dir / "drinks-held-tops.png", (2400, 900), samples)
    finally:
        for name, (loc, scl) in saved.items():
            bpy.data.objects[name].location = loc
            bpy.data.objects[name].scale = scl
        held_state(False)
        remove_frog()
    return [out, out2]


def render_glass_sheet(out_dir, samples):
    """The glass Yoo-hoo as stocked (capped, no straw) and as served (open, straw) beside the frog's
    ORIGINAL carton at the runtime held scale, plus a high view down the open neck."""
    import_frog(1.0, (0.0, 0.0, 4.0))
    library = bpy.data.objects["DrinkLibrary"]
    saved = {o.name: (o.location.copy(), o.scale.copy()) for o in tree(library)}
    clone = None
    try:
        lo, hi = carton_bounds_gltf()
        W, H = hi.x - lo.x, hi.y - lo.y
        info = TEMPLATES["activity"]["drink"]
        s = min(W * 0.81 / info["diameter"], H * 1.92 / info["height"])
        held_state(False)
        library.location = B(0, 0, 0)
        template = TEMPLATES["activity"]
        x_t = hi.x + 0.35 + info["diameter"] * s / 2
        template.scale = (s, s, s)
        template.location = B(x_t, lo.y + info["height"] * s / 2, hi.z - 0.05)
        x_c = x_t + info["diameter"] * s + 0.35
        clone = clone_template("activity", "GlassServedPreview", (x_c, lo.y + info["height"] * s / 2, hi.z - 0.05), s, None)
        for child in clone.children:
            if child.name.endswith("_Cap"):
                child.hide_render = True
            if child.name.endswith("_Straw"):
                child.hide_render = False
        mid = (lo.x + x_c + info["diameter"] * s / 2) / 2
        aim((mid, lo.y + 0.55, hi.z + 7.4), (mid, lo.y + 0.50, hi.z), lens=60)
        out = render_png(out_dir / "glass-yoohoo-stock-vs-served.png", (2000, 1000), samples)
        aim((mid + 0.35, lo.y + 2.3, hi.z + 4.4), (mid, lo.y + 0.60, hi.z), lens=50)
        out2 = render_png(out_dir / "glass-yoohoo-open-neck.png", (2000, 1000), samples)
    finally:
        if clone is not None:
            for child in list(clone.children):
                bpy.data.objects.remove(child, do_unlink=True)
            bpy.data.objects.remove(clone, do_unlink=True)
        for name, (loc, scl) in saved.items():
            bpy.data.objects[name].location = loc
            bpy.data.objects[name].scale = scl
        held_state(False)
        remove_frog()
    return [out, out2]


PREVIEW_SHOTS = [
    # key, file, size, camera (glTF coordinates)
    ("cabinet", "cabinet-three-quarter.png", (1200, 1500), dict(loc=(4.6, 1.7, 11.6), target=(0.0, -0.1, -0.2), lens=60)),
    ("rear", "cabinet-rear-three-quarter.png", (1200, 1500), dict(loc=(-4.6, 1.4, -11.0), target=(0.0, -0.1, -0.2), lens=60)),
    ("front", "cabinet-front.png", (1000, 1500), dict(loc=(0.0, 0.0, 14.0), target=(0.0, 0.0, 0.0), ortho=6.2)),
    ("side", "cabinet-side.png", (900, 1500), dict(loc=(16.0, 0.0, -0.4), target=(0.0, 0.0, -0.4), ortho=6.2)),
    ("back", "cabinet-back.png", (1000, 1500), dict(loc=(0.0, 0.0, -14.0), target=(0.0, 0.0, 0.0), ortho=6.2)),
    ("top", "cabinet-top.png", (1000, 1000), dict(loc=(0.0, 14.0, 2.0), target=(0.0, 0.0, -0.3), ortho=4.0)),
    ("underside", "cabinet-underside.png", (1000, 1000), dict(loc=(0.0, -14.0, 2.0), target=(0.0, 0.0, -0.3), ortho=4.0)),
    ("panel", "panel-closeup.png", (1300, 1000), dict(loc=(3.0, 0.8, 5.0), target=(0.75, -0.3, 0.8), lens=60)),
    ("tray", "tray-closeup.png", (1300, 1000), dict(loc=(1.1, -0.9, 3.9), target=(-0.75, -1.85, 0.8), lens=55)),
    ("display", "display-closeup.png", (1300, 1300), dict(loc=(0.25, 1.9, 3.8), target=(-0.85, 0.6, 0.4), lens=60)),
    ("feet", "side-detail.png", (1300, 1000), dict(loc=(3.65, -1.5, 3.2), target=(1.15, -2.3, -0.5), lens=60)),
    ("orbit-low", "cabinet-orbit-low.png", (1200, 1200), dict(loc=(-5.0, -4.5, 9.0), target=(0.0, -0.4, 0.0), lens=55)),
    ("orbit-high", "cabinet-orbit-high.png", (1200, 1200), dict(loc=(6.0, 6.0, -7.0), target=(0.0, 0.2, 0.0), lens=55)),
]


def render_previews(out_dir=PREVIEW_DIR, with_frog=True, samples=48, names=None):
    """Inspection renders. Library templates are fanned out and the frog is
    imported only for the shots that need them; everything is restored after."""
    out_dir = Path(out_dir)
    out = {}
    held_state(False)
    for key, filename, size, cam in PREVIEW_SHOTS:
        if names and key not in names:
            continue
        aim(cam["loc"], cam["target"], lens=cam.get("lens", 50.0), ortho=cam.get("ortho"))
        out[key] = render_png(out_dir / filename, size, samples)
    if names and not any(k in names for k in ("lineup", "tops", "open", "held", "glass", "compositions")):
        return out
    # Drinks: fan the library out in front of the cabinet, uncap the bottles, restore.
    library = bpy.data.objects["DrinkLibrary"]
    saved = {o.name: o.location.copy() for o in tree(library)}
    library.location = B(0.0, 0.25, 3.0)
    for index, key in enumerate(KEYS):
        TEMPLATES[key].location = B(-2.24 + index * 0.64, 0.0, 0.0)
    if not names or "lineup" in names:
        aim((0.0, 0.8, 12.0), (0.0, 0.15, 3.0), lens=55)
        out["lineup"] = render_png(out_dir / "drinks-lineup.png", (2000, 900), samples)
    if not names or "tops" in names or "open" in names:
        held_state(True)
        aim((0.2, 2.6, 7.6), (0.0, 0.3, 3.0), lens=32)
        out["tops"] = render_png(out_dir / "drinks-open-tops.png", (2000, 900), samples)
        aim((0.0, 0.8, 12.0), (0.0, 0.15, 3.0), lens=55)
        out["open"] = render_png(out_dir / "drinks-open-lineup.png", (2000, 900), samples)
        held_state(False)
    for name, loc in saved.items():
        bpy.data.objects[name].location = loc
    if with_frog and MASCOT.exists():
        if not names or "held" in names:
            out["held"] = render_held_lineup(out_dir, samples)
        if not names or "glass" in names:
            out["glass"] = render_glass_sheet(out_dir, samples)
        if not names or "compositions" in names:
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
    "panel": {"translation": [PANEL["cx"], PANEL["cy"], PANEL_Z1 - 0.012],
              "lo": [-PANEL["w"] / 2, -PANEL["h"] / 2, -0.012], "hi": [PANEL["w"] / 2, PANEL["h"] / 2, 0.012]},
    "buttons": BUTTONS, "button_z": PANEL_Z1,
    # key meshes carry their inlaid accent bar and LED (1.5 mm proud of the 0.07 face)
    "button_lo": [-BUTTON_W / 2, -BUTTON_H / 2, 0.0], "button_hi": [BUTTON_W / 2, BUTTON_H / 2, BUTTON_TRAVEL + 0.0015],
    "tray": list(TRAY_RIG), "envelope": [CAP_W + 2 * BELT_PROUD, 5.6],  # chrome belt line x +-1.83, feet to y -2.80, cap to 2.80
    "holes": [WINDOW, BANK_HOLE, SERVICE, MOUTH],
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
        expect = [*CONTRACT["buttons"][i], CONTRACT["button_z"]]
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
            straw_name = meta.get("strawNode")
            if meta.get("sipStyle") == "straw" or straw_name:
                straw = subtree.get(straw_name) if isinstance(straw_name, str) else None
                if meta.get("sipStyle") != "straw" or straw is None:
                    problems.append(f"Drink_{key} straw metadata incomplete (sipStyle {meta.get('sipStyle')!r}, strawNode {straw_name!r})")
                elif straw_name in (meta.get("capNode"), meta.get("bodyNode"), f"Drink_{key}") or "mesh" not in straw:
                    problems.append(f"Drink_{key}.strawNode '{straw_name}' is not a separate mesh accessory")
                else:
                    ok = True
                    for field in ("strawTip", "strawNormal"):
                        v = meta.get(field)
                        if not (isinstance(v, list) and len(v) == 3 and all(isinstance(x, (int, float)) and math.isfinite(x) for x in v)):
                            problems.append(f"Drink_{key}.{field} = {v}")
                            ok = False
                    if ok and not any(meta["strawNormal"]):
                        problems.append(f"Drink_{key}.strawNormal is zero")
                    sb = mesh_bounds(straw)
                    if ok and sb:
                        if sb[1][1] < hi[1] + 0.05:
                            problems.append(f"Drink_{key} straw top {sb[1][1]:.3f} does not rise above the mouth {hi[1]:.3f}")
                        if sb[0][1] > lo[1] + 0.15:
                            problems.append(f"Drink_{key} straw bottom {sb[0][1]:.3f} is not down inside the bottle")
                        tip = meta["strawTip"]
                        if not all(sb[0][i] - 0.02 <= tip[i] <= sb[1][i] + 0.02 for i in range(3)):
                            problems.append(f"Drink_{key}.strawTip {tip} is outside the straw bounds {sb}")
                        if abs(meta["spout"][1] - hi[1]) > 0.01:
                            problems.append(f"Drink_{key} spout must stay the glass mouth, not the straw")
            g = meta["grip"]
            if not (lo[0] - 0.01 <= g[0] <= hi[0] + 0.01 and lo[1] <= g[1] <= hi[1]):
                problems.append(f"Drink_{key} grip {g} outside body")
        drinks[key] = {k: meta.get(k) for k in ("name", "kind", "diameter", "height", "bodyRadius", "grip", "spout",
                                                  "capNode", "capHeight", "tabNode", "bodyNode", "sipStyle", "strawNode", "strawTip", "strawNormal")}
    # World bounds of the whole hierarchy from accessor extents (library excluded: hidden at runtime).
    lo, hi = [math.inf] * 3, [-math.inf] * 3
    identity = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    stack = [(index["VendingMachine"], identity)] if root else []
    nonfinite = 0
    visible_tris = 0            # everything except the hidden DrinkLibrary (DispensedDrink counted: shown while serving)
    while stack:
        i, parent_m = stack.pop()
        node = nodes[i]
        m = _mat_mul(parent_m, _node_matrix(node))
        if node.get("name") == "DrinkLibrary":
            continue
        if "mesh" in node:
            for prim in gltf["meshes"][node["mesh"]]["primitives"]:
                if "indices" in prim:
                    visible_tris += gltf["accessors"][prim["indices"]]["count"] // 3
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
            "triangles": tris, "visibleTriangles": visible_tris, "primitives": prims, "drawCalls": draw_calls,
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
