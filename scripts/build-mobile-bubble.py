"""Build the compact, downward-pointing mobile speech bubble with Blender.

Run: blender --background --python scripts/build-mobile-bubble.py
The exported asset uses glTF coordinates: X right, Y up, Z toward the camera.
"""
from pathlib import Path
import math

import bpy


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "assets" / "mobile-bubble.glb"

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)


def material(name, color, roughness):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return result


ink = material("MobileBubbleInk", (0.013, 0.012, 0.016), 0.36)
cream = material("MobileBubbleCream", (1.0, 0.982, 0.94), 0.48)
face_material = material("MobileBubbleCanvas", (1.0, 0.982, 0.94), 0.65)

rig = bpy.data.objects.new("MobileBubbleRig", None)
bpy.context.collection.objects.link(rig)


def contour(width, height, radius, tail=None):
    """Counterclockwise outline in the exported asset's X/Y plane."""
    x = width / 2
    y = height / 2
    result = []
    corners = [(x - radius, y - radius, 0),
               (-x + radius, y - radius, 90),
               (-x + radius, -y + radius, 180),
               (x - radius, -y + radius, 270)]
    for index, (cx, cy, start) in enumerate(corners):
        for step in range(13):
            angle = math.radians(start + step * 90 / 12)
            result.append((cx + radius * math.cos(angle),
                           cy + radius * math.sin(angle) + 0.15))
        if index == 2 and tail:
            result.extend(tail)
    return result


def point(x, y, z):
    # Blender Z-up -> glTF Y-up is handled by the exporter.
    return (x, -z, y)


def solid(name, outline, back, front, surface, bevel):
    n = len(outline)
    vertices = [point(x, y, z) for z in (back, front) for x, y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.data.materials.append(surface)
    modifier = obj.modifiers.new("Soft molded edges", "BEVEL")
    modifier.width = bevel
    modifier.segments = 4
    modifier.affect = "EDGES"
    modifier.limit_method = "ANGLE"
    modifier.angle_limit = math.radians(30)
    normal = obj.modifiers.new("Weighted highlights", "WEIGHTED_NORMAL")
    normal.keep_sharp = True
    return obj


solid("MobileBubbleFrame", contour(3.6, 1.35, 0.20,
      [(0.68, -0.525), (0.97, -0.78), (1.08, -0.525)]),
      -0.075, 0.045, ink, 0.022)
solid("MobileBubbleInset", contour(3.44, 1.19, 0.13,
      [(0.73, -0.445), (0.95, -0.67), (1.00, -0.445)]),
      0.035, 0.080, cream, 0.012)

# A separate rounded face allows the application to replace its material with
# a CanvasTexture. UVs cover the complete canvas without stretching or cropping.
outline = contour(3.416, 1.166, 0.126)
mesh = bpy.data.meshes.new("MobileBubbleFaceMesh")
mesh.from_pydata([point(x, y, 0.081) for x, y in outline], [], [tuple(range(len(outline)))])
mesh.update()
uv = mesh.uv_layers.new(name="CanvasUV")
for loop in mesh.loops:
    x, y = outline[loop.vertex_index]
    # Blender exports glTF V flipped: the top edge becomes v=0, matching an
    # HTML canvas uploaded with THREE.CanvasTexture.flipY = false.
    uv.data[loop.index].uv = ((x + 1.708) / 3.416, (y + 0.433) / 1.166)
face = bpy.data.objects.new("MobileBubbleFace", mesh)
bpy.context.collection.objects.link(face)
face.parent = rig
face.data.materials.append(face_material)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format="GLB",
                          use_selection=True, export_yup=True, export_apply=True,
                          export_texcoords=True, export_normals=True,
                          export_materials="EXPORT", export_animations=False,
                          export_cameras=False, export_lights=False)
print(f"Wrote {OUTPUT}")
print("Shallow vending bubble: 3.6 x 1.62; face 3.416 x 1.166; center=(0,0.15,0.081)")
