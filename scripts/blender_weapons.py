"""
Vanguard Field V7.2 — Blender 4.0 Procedural 3D Weapon Generator
Generates 9 beveled, multi-part, UV-mapped tactical weapon rigs exported as GLB.

Coordinate convention:
  Helper functions accept gunPivot-local Three.js coords:
    +X = right, +Y = up, +Z = muzzle forward
  Converted to Blender Z-up coords (x, -z, y) so glTF export (export_yup=True)
  delivers exact (x, y, z) into Three.js.
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector, Euler

OUT_DIR = "/home/antigravity/assets/weapons"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, color, metallic=0.35, roughness=0.45):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def get_mats():
    return {
        "mat_receiver": make_material("mat_receiver", (0.20, 0.22, 0.24), 0.72, 0.36),
        "mat_polymer": make_material("mat_polymer", (0.22, 0.25, 0.19), 0.08, 0.62),
        "mat_gunmetal": make_material("mat_gunmetal", (0.34, 0.36, 0.39), 0.86, 0.28),
        "mat_darkMetal": make_material("mat_darkMetal", (0.11, 0.12, 0.13), 0.78, 0.42),
        "mat_rubber": make_material("mat_rubber", (0.09, 0.09, 0.10), 0.02, 0.84),
        "mat_brass": make_material("mat_brass", (0.76, 0.61, 0.27), 0.90, 0.26),
        "mat_accent": make_material("mat_accent", (0.78, 0.56, 0.18), 0.45, 0.38),
        "mat_emissive": make_material("mat_emissive", (0.95, 0.28, 0.16), 0.0, 0.20),
    }


def apply_triplanar_uv(bm, uv_scale=4.4):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if ax >= ay and ax >= az:
                loop[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
            elif ay >= ax and ay >= az:
                loop[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)
            else:
                loop[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)


def three_to_blender(x, y, z):
    return Vector((x, -z, y))


def new_mesh_obj(name, bm, mat, parent=None, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    apply_triplanar_uv(bm, 4.4)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


class WeaponBuilder:
    def __init__(self, idx, name, mats):
        self.idx = idx
        self.name = name
        self.mats = mats
        self.static_buckets = {}
        self.parts = {}
        self.locators = []
        self.root = bpy.data.objects.new(f"weapon_{idx}_{name}", None)
        bpy.context.collection.objects.link(self.root)

    def _get_bucket(self, mat_key):
        if mat_key not in self.static_buckets:
            self.static_buckets[mat_key] = bmesh.new()
        return self.static_buckets[mat_key]

    def _append_bm(self, target_bm, src_bm):
        tmp_mesh = bpy.data.meshes.new("_tmp_append")
        src_bm.to_mesh(tmp_mesh)
        src_bm.free()
        target_bm.from_mesh(tmp_mesh)
        bpy.data.meshes.remove(tmp_mesh)

    def add_bevel_box(self, w, h, d, mat_key, x, y, z, rx=0.0, ry=0.0, rz=0.0, bevel=0.0025, segs=2, target_bm=None):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=Vector((w, d, h)), verts=bm.verts)
        b_amt = min(bevel, min(w, h, d) * 0.28)
        if b_amt > 0.0002:
            bmesh.ops.bevel(
                bm,
                geom=list(bm.edges),
                offset=b_amt,
                offset_type='OFFSET',
                segments=segs,
                profile=0.55,
                affect='EDGES',
                clamp_overlap=True,
            )
        rot = Euler((rx, -rz, ry), 'XYZ').to_matrix().to_4x4()
        xf = Matrix.Translation(three_to_blender(x, y, z)) @ rot
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        dst = target_bm if target_bm is not None else self._get_bucket(mat_key)
        self._append_bm(dst, bm)

    def add_cyl_z(self, rt, rb, length, segs, mat_key, x, y, z, rx=0.0, ry=0.0, rz=0.0, target_bm=None):
        """Cylinder aligned along Three.js +Z (muzzle axis)."""
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=rb,
            radius2=rt,
            depth=length,
        )
        # Cone axis in Blender is +Z; rotate +90deg around X so +Z -> -Y (Three +Z forward)
        rot_axis = Matrix.Rotation(math.pi * 0.5, 4, 'X')
        rot = Euler((rx, -rz, ry), 'XYZ').to_matrix().to_4x4()
        xf = Matrix.Translation(three_to_blender(x, y, z)) @ rot @ rot_axis
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        dst = target_bm if target_bm is not None else self._get_bucket(mat_key)
        self._append_bm(dst, bm)

    def add_cyl_y(self, rt, rb, length, segs, mat_key, x, y, z, rx=0.0, ry=0.0, rz=0.0, target_bm=None):
        """Cylinder aligned along Three.js +Y (vertical grip axis)."""
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=rb,
            radius2=rt,
            depth=length,
        )
        rot = Euler((rx, -rz, ry), 'XYZ').to_matrix().to_4x4()
        xf = Matrix.Translation(three_to_blender(x, y, z)) @ rot
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        dst = target_bm if target_bm is not None else self._get_bucket(mat_key)
        self._append_bm(dst, bm)

    def add_picatinny_rail(self, z_start, z_end, y_top, width=0.022, step=0.018):
        length = z_end - z_start
        zc = (z_start + z_end) * 0.5
        self.add_bevel_box(width * 0.88, 0.005, length, "mat_darkMetal", 0.0, y_top - 0.0025, zc, bevel=0.0008, segs=1)
        z = z_start + 0.008
        while z < z_end - 0.006:
            self.add_bevel_box(width, 0.0038, 0.0085, "mat_darkMetal", 0.0, y_top + 0.0014, z, bevel=0.0005, segs=1)
            z += step

    def add_pistol_grip(self, y_top=0.012, z_top=-0.032, height=0.105, tilt_x=-0.30, mat_key="mat_rubber"):
        self.add_bevel_box(0.028, height, 0.044, mat_key, 0.0, y_top - height * 0.45, z_top - 0.014, rx=tilt_x, bevel=0.004, segs=2)
        self.add_bevel_box(0.030, 0.012, 0.048, "mat_darkMetal", 0.0, y_top - height * 0.90, z_top - 0.028, rx=tilt_x, bevel=0.002, segs=1)
        # Trigger guard + curved trigger
        self.add_bevel_box(0.014, 0.005, 0.056, "mat_darkMetal", 0.0, y_top - 0.024, z_top + 0.026, bevel=0.001, segs=1)
        self.add_bevel_box(0.014, 0.022, 0.005, "mat_darkMetal", 0.0, y_top - 0.013, z_top + 0.052, bevel=0.001, segs=1)
        self.add_bevel_box(0.006, 0.020, 0.007, "mat_accent", 0.0, y_top - 0.010, z_top + 0.024, rx=-0.32, bevel=0.001, segs=1)

    def add_muzzle_brake(self, y, z, r=0.013, length=0.054, ports=3):
        self.add_cyl_z(r * 0.95, r, length, 12, "mat_darkMetal", 0.0, y, z + length * 0.5)
        for i in range(ports):
            pz = z + 0.010 + i * ((length - 0.016) / max(1, ports))
            self.add_bevel_box(r * 2.15, r * 1.85, 0.0065, "mat_gunmetal", 0.0, y, pz, bevel=0.0012, segs=1)

    def start_part(self, part_name, px, py, pz, mat_key):
        bm = bmesh.new()
        self.parts[part_name] = {"bm": bm, "pos": (px, py, pz), "mat": mat_key}
        return bm

    def add_locator(self, loc_name, x, y, z):
        empty = bpy.data.objects.new(loc_name, None)
        empty.empty_display_type = 'PLAIN_AXES'
        empty.empty_display_size = 0.03
        empty.location = three_to_blender(x, y, z)
        empty.parent = self.root
        bpy.context.collection.objects.link(empty)
        self.locators.append(empty)
        return empty

    def finalize_and_export(self, filepath):
        for mat_key, bm in self.static_buckets.items():
            if len(bm.verts) == 0:
                bm.free()
                continue
            new_mesh_obj(f"static_{mat_key}", bm, self.mats[mat_key], parent=self.root, smooth=False)

        for part_name, info in self.parts.items():
            bm = info["bm"]
            px, py, pz = info["pos"]
            # Parts are authored around (0,0,0) in local coords and placed at (px, py, pz)
            obj = new_mesh_obj(part_name, bm, self.mats[info["mat"]], parent=self.root, smooth=False)
            obj.location = three_to_blender(px, py, pz)

        bpy.ops.object.select_all(action='DESELECT')
        self.root.select_set(True)
        for ch in self.root.children_recursive:
            ch.select_set(True)

        bpy.ops.export_scene.gltf(
            filepath=filepath,
            export_format='GLB',
            use_selection=True,
            export_yup=True,
            export_apply=False,
            export_texcoords=True,
            export_normals=True,
            export_materials='EXPORT',
        )
        tri_count = 0
        for ch in self.root.children_recursive:
            if ch.type == 'MESH':
                tri_count += sum(max(0, len(p.vertices) - 2) for p in ch.data.polygons)
        print(f"EXPORTED {filepath} | meshes={len([c for c in self.root.children_recursive if c.type == 'MESH'])} | tris={tri_count}")


def build_vx47(mats):
    wb = WeaponBuilder(0, "VX47", mats)
    # Beveled upper & lower receiver
    wb.add_bevel_box(0.044, 0.044, 0.245, "mat_receiver", 0.0, 0.044, 0.068, bevel=0.004, segs=2)
    wb.add_bevel_box(0.040, 0.036, 0.195, "mat_darkMetal", 0.0, 0.012, 0.052, bevel=0.003, segs=2)
    # Top rail + rear backup sight
    wb.add_picatinny_rail(-0.048, 0.312, 0.069, width=0.022, step=0.019)
    # Ventilated M-LOK handguard
    wb.add_bevel_box(0.042, 0.048, 0.195, "mat_polymer", 0.0, 0.042, 0.268, bevel=0.005, segs=2)
    for s in (-1, 1):
        for i in range(4):
            wb.add_bevel_box(0.005, 0.014, 0.028, "mat_darkMetal", s * 0.021, 0.042, 0.205 + i * 0.042, bevel=0.001, segs=1)
    # Angled foregrip
    wb.add_bevel_box(0.024, 0.054, 0.030, "mat_rubber", 0.0, -0.008, 0.248, rx=0.16, bevel=0.003, segs=2)
    # Fluted barrel + gas block + 3-port brake
    wb.add_cyl_z(0.010, 0.0115, 0.220, 12, "mat_gunmetal", 0.0, 0.046, 0.435)
    wb.add_bevel_box(0.020, 0.034, 0.028, "mat_darkMetal", 0.0, 0.056, 0.382, bevel=0.002, segs=1)
    wb.add_cyl_z(0.006, 0.006, 0.090, 8, "mat_gunmetal", 0.0, 0.062, 0.340)
    wb.add_bevel_box(0.005, 0.026, 0.008, "mat_accent", 0.0, 0.068, 0.382, bevel=0.001, segs=1)
    wb.add_muzzle_brake(0.046, 0.530, r=0.013, length=0.058, ports=3)
    # Pistol grip & crane stock
    wb.add_pistol_grip(y_top=0.010, z_top=-0.016, height=0.105, tilt_x=-0.28)
    wb.add_cyl_z(0.016, 0.017, 0.175, 10, "mat_darkMetal", 0.0, 0.040, -0.140)
    wb.add_bevel_box(0.042, 0.098, 0.138, "mat_polymer", 0.0, 0.028, -0.225, bevel=0.005, segs=2)
    wb.add_bevel_box(0.046, 0.112, 0.022, "mat_rubber", 0.0, 0.024, -0.300, bevel=0.004, segs=2)
    # Animated bolt & curved 30-rd magazine
    bolt_bm = wb.start_part("part_bolt", -0.024, 0.044, 0.118, "mat_gunmetal")
    wb.add_bevel_box(0.010, 0.018, 0.072, "mat_gunmetal", 0.0, 0.0, 0.0, bevel=0.0015, segs=1, target_bm=bolt_bm)
    wb.add_bevel_box(0.022, 0.010, 0.010, "mat_darkMetal", -0.010, 0.0, -0.012, bevel=0.0015, segs=1, target_bm=bolt_bm)
    mag_bm = wb.start_part("part_mag", 0.0, -0.058, 0.115, "mat_darkMetal")
    wb.add_bevel_box(0.029, 0.105, 0.058, "mat_darkMetal", 0.0, 0.022, -0.008, rx=-0.16, bevel=0.003, segs=2, target_bm=mag_bm)
    wb.add_bevel_box(0.029, 0.095, 0.058, "mat_darkMetal", 0.0, -0.048, 0.012, rx=-0.38, bevel=0.003, segs=2, target_bm=mag_bm)
    wb.add_bevel_box(0.034, 0.012, 0.064, "mat_polymer", 0.0, -0.090, 0.030, rx=-0.38, bevel=0.002, segs=1, target_bm=mag_bm)
    # Locators
    wb.add_locator("mount_optic", 0.0, 0.0785, 0.068)
    wb.add_locator("loc_eject", -0.028, 0.041, 0.118)
    wb.add_locator("loc_muzzle", 0.0, 0.046, 0.595)
    wb.add_locator("loc_hand_r", 0.004, -0.056, 0.052)
    wb.add_locator("loc_hand_l", -0.022, -0.016, 0.235)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_0.glb"))


def build_m8_breacher(mats):
    wb = WeaponBuilder(1, "M8_Breacher", mats)
    # Heavy chamfered shotgun receiver
    wb.add_bevel_box(0.046, 0.068, 0.215, "mat_receiver", 0.0, 0.040, 0.042, bevel=0.005, segs=2)
    wb.add_picatinny_rail(-0.042, 0.140, 0.076, width=0.023, step=0.020)
    # Side shell saddle (accent shells)
    for i in range(4):
        wb.add_cyl_y(0.0085, 0.0085, 0.048, 8, "mat_emissive", 0.029, 0.036, -0.012 + i * 0.022)
    # Ventilated barrel shroud & under-barrel tube mag
    wb.add_cyl_z(0.0155, 0.0165, 0.425, 14, "mat_gunmetal", 0.0, 0.056, 0.345)
    wb.add_bevel_box(0.034, 0.024, 0.265, "mat_darkMetal", 0.0, 0.062, 0.280, bevel=0.004, segs=2)
    wb.add_cyl_z(0.0135, 0.0135, 0.375, 12, "mat_darkMetal", 0.0, 0.022, 0.320)
    wb.add_cyl_z(0.018, 0.016, 0.046, 12, "mat_darkMetal", 0.0, 0.056, 0.562)
    # Pistol grip + solid tactical stock
    wb.add_pistol_grip(y_top=0.010, z_top=-0.048, height=0.100, tilt_x=-0.34)
    wb.add_bevel_box(0.038, 0.066, 0.195, "mat_polymer", 0.0, 0.010, -0.175, rx=0.14, bevel=0.005, segs=2)
    wb.add_bevel_box(0.044, 0.114, 0.024, "mat_rubber", 0.0, 0.006, -0.278, bevel=0.004, segs=2)
    # Animated ribbed pump forend
    pump_bm = wb.start_part("part_pump", 0.0, 0.016, 0.262, "mat_rubber")
    wb.add_bevel_box(0.048, 0.044, 0.155, "mat_rubber", 0.0, 0.0, 0.0, bevel=0.006, segs=2, target_bm=pump_bm)
    for i in range(6):
        wb.add_bevel_box(0.052, 0.046, 0.010, "mat_polymer", 0.0, 0.0, -0.056 + i * 0.022, bevel=0.0015, segs=1, target_bm=pump_bm)
    wb.add_locator("mount_optic", 0.0, 0.0808, 0.082)
    wb.add_locator("loc_eject", -0.026, 0.043, 0.055)
    wb.add_locator("loc_muzzle", 0.0, 0.056, 0.592)
    wb.add_locator("loc_hand_r", 0.004, -0.056, 0.020)
    wb.add_locator("loc_hand_l", -0.022, -0.005, 0.262)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_1.glb"))


def build_k9_pulse(mats):
    wb = WeaponBuilder(2, "K9_Pulse", mats)
    # Monolithic beveled SMG receiver
    wb.add_bevel_box(0.042, 0.062, 0.265, "mat_receiver", 0.0, 0.048, 0.046, bevel=0.005, segs=2)
    wb.add_bevel_box(0.036, 0.028, 0.180, "mat_polymer", 0.0, 0.008, 0.025, bevel=0.003, segs=2)
    wb.add_picatinny_rail(-0.065, 0.165, 0.081, width=0.021, step=0.018)
    # Integrated tactical suppressor shroud
    wb.add_cyl_z(0.019, 0.019, 0.175, 14, "mat_darkMetal", 0.0, 0.046, 0.258)
    wb.add_cyl_z(0.021, 0.021, 0.018, 12, "mat_gunmetal", 0.0, 0.046, 0.184)
    wb.add_cyl_z(0.013, 0.013, 0.016, 12, "mat_gunmetal", 0.0, 0.046, 0.348)
    # Folding PDW stock
    for s in (-1, 1):
        wb.add_cyl_z(0.0055, 0.0055, 0.180, 8, "mat_gunmetal", s * 0.018, 0.046, -0.175)
    wb.add_bevel_box(0.042, 0.092, 0.018, "mat_rubber", 0.0, 0.036, -0.268, bevel=0.003, segs=2)
    wb.add_pistol_grip(y_top=0.008, z_top=-0.034, height=0.098, tilt_x=-0.24)
    # Bolt & angled SMG stick mag
    bolt_bm = wb.start_part("part_bolt", -0.022, 0.056, 0.072, "mat_gunmetal")
    wb.add_bevel_box(0.010, 0.014, 0.055, "mat_gunmetal", 0.0, 0.0, 0.0, bevel=0.0015, segs=1, target_bm=bolt_bm)
    mag_bm = wb.start_part("part_mag", 0.0, -0.068, 0.068, "mat_darkMetal")
    wb.add_bevel_box(0.026, 0.155, 0.036, "mat_darkMetal", 0.0, 0.0, 0.0, rx=-0.12, bevel=0.0025, segs=2, target_bm=mag_bm)
    wb.add_bevel_box(0.030, 0.012, 0.042, "mat_accent", 0.0, -0.076, 0.009, rx=-0.12, bevel=0.0015, segs=1, target_bm=mag_bm)
    wb.add_locator("mount_optic", 0.0, 0.0865, 0.048)
    wb.add_locator("loc_eject", -0.026, 0.058, 0.072)
    wb.add_locator("loc_muzzle", 0.0, 0.046, 0.362)
    wb.add_locator("loc_hand_r", 0.004, -0.054, 0.022)
    wb.add_locator("loc_hand_l", -0.020, -0.010, 0.172)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_2.glb"))


def build_sr90(mats):
    wb = WeaponBuilder(3, "SR90", mats)
    bore_y = 0.064
    # Precision aluminum chassis + long rail
    wb.add_bevel_box(0.044, 0.052, 0.390, "mat_polymer", 0.0, bore_y - 0.022, 0.100, bevel=0.004, segs=2)
    wb.add_bevel_box(0.040, 0.040, 0.230, "mat_receiver", 0.0, bore_y + 0.002, 0.050, bevel=0.004, segs=2)
    wb.add_picatinny_rail(-0.045, 0.285, bore_y + 0.029, width=0.022, step=0.019)
    # Free-float fluted heavy barrel + dual-baffle brake
    wb.add_cyl_z(0.0115, 0.0145, 0.490, 14, "mat_gunmetal", 0.0, bore_y, 0.410)
    wb.add_bevel_box(0.026, 0.028, 0.088, "mat_darkMetal", 0.0, bore_y, 0.680, bevel=0.0025, segs=1)
    # Folded bipod legs
    for s in (-1, 1):
        wb.add_cyl_z(0.006, 0.006, 0.185, 8, "mat_darkMetal", s * 0.022, bore_y - 0.046, 0.335)
    # Adjustable cheek-riser sniper stock
    wb.add_bevel_box(0.038, 0.044, 0.250, "mat_polymer", 0.0, bore_y - 0.032, -0.215, bevel=0.004, segs=2)
    wb.add_bevel_box(0.036, 0.022, 0.120, "mat_rubber", 0.0, bore_y + 0.004, -0.215, bevel=0.003, segs=2)
    wb.add_bevel_box(0.044, 0.118, 0.026, "mat_rubber", 0.0, bore_y - 0.028, -0.345, bevel=0.004, segs=2)
    wb.add_pistol_grip(y_top=bore_y - 0.040, z_top=-0.042, height=0.102, tilt_x=-0.20)
    # Bolt handle & box magazine
    bolt_bm = wb.start_part("part_bolt", -0.024, bore_y + 0.002, 0.045, "mat_gunmetal")
    wb.add_cyl_z(0.010, 0.010, 0.110, 10, "mat_gunmetal", 0.020, 0.0, 0.0, target_bm=bolt_bm)
    wb.add_bevel_box(0.032, 0.008, 0.010, "mat_darkMetal", -0.012, -0.004, -0.020, bevel=0.001, segs=1, target_bm=bolt_bm)
    wb.add_cyl_y(0.010, 0.010, 0.020, 10, "mat_rubber", -0.026, -0.010, -0.020, target_bm=bolt_bm)
    mag_bm = wb.start_part("part_mag", 0.0, bore_y - 0.088, 0.118, "mat_darkMetal")
    wb.add_bevel_box(0.034, 0.105, 0.084, "mat_darkMetal", 0.0, 0.0, 0.0, bevel=0.003, segs=2, target_bm=mag_bm)
    wb.add_locator("mount_optic", 0.0, bore_y + 0.036, 0.125)
    wb.add_locator("loc_eject", -0.028, bore_y + 0.002, 0.095)
    wb.add_locator("loc_muzzle", 0.0, bore_y, 0.735)
    wb.add_locator("loc_hand_r", 0.004, -0.036, 0.030)
    wb.add_locator("loc_hand_l", -0.022, -0.004, 0.245)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_3.glb"))


def build_m249(mats):
    wb = WeaponBuilder(4, "M249_Valkyrie", mats)
    # Heavy LMG receiver + feed cover
    wb.add_bevel_box(0.068, 0.084, 0.300, "mat_receiver", 0.0, 0.042, 0.040, bevel=0.005, segs=2)
    wb.add_bevel_box(0.062, 0.026, 0.195, "mat_darkMetal", 0.0, 0.092, 0.025, bevel=0.004, segs=2)
    wb.add_picatinny_rail(-0.060, 0.110, 0.108, width=0.024, step=0.019)
    # Perforated heat shield & heavy barrel + carry handle
    wb.add_bevel_box(0.056, 0.058, 0.265, "mat_polymer", 0.0, 0.056, 0.305, bevel=0.006, segs=2)
    wb.add_cyl_z(0.012, 0.0135, 0.240, 12, "mat_gunmetal", 0.0, 0.056, 0.495)
    wb.add_muzzle_brake(0.056, 0.595, r=0.015, length=0.052, ports=3)
    wb.add_bevel_box(0.012, 0.042, 0.095, "mat_darkMetal", 0.024, 0.112, 0.245, bevel=0.002, segs=1)
    # Heavy LMG buttstock
    wb.add_bevel_box(0.048, 0.098, 0.235, "mat_polymer", 0.0, 0.026, -0.220, bevel=0.005, segs=2)
    wb.add_bevel_box(0.050, 0.116, 0.024, "mat_rubber", 0.0, 0.022, -0.342, bevel=0.004, segs=2)
    wb.add_pistol_grip(y_top=0.004, z_top=-0.036, height=0.102, tilt_x=-0.26)
    # Bolt & 200-round ammo drum pouch
    bolt_bm = wb.start_part("part_bolt", -0.040, 0.048, 0.055, "mat_gunmetal")
    wb.add_bevel_box(0.014, 0.020, 0.068, "mat_gunmetal", 0.0, 0.0, 0.0, bevel=0.002, segs=1, target_bm=bolt_bm)
    mag_bm = wb.start_part("part_mag", 0.0, -0.062, 0.092, "mat_polymer")
    wb.add_bevel_box(0.102, 0.122, 0.096, "mat_polymer", 0.0, 0.0, 0.0, bevel=0.008, segs=2, target_bm=mag_bm)
    wb.add_bevel_box(0.058, 0.024, 0.020, "mat_brass", 0.0, 0.064, 0.0, bevel=0.002, segs=1, target_bm=mag_bm)
    wb.add_locator("mount_optic", 0.0, 0.116, 0.020)
    wb.add_locator("loc_eject", -0.042, 0.048, 0.055)
    wb.add_locator("loc_muzzle", 0.0, 0.056, 0.655)
    wb.add_locator("loc_hand_r", 0.004, -0.056, 0.030)
    wb.add_locator("loc_hand_l", -0.030, -0.016, 0.250)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_4.glb"))


def build_mk14(mats):
    wb = WeaponBuilder(5, "MK14_EBR", mats)
    # Machined EBR chassis & full top rail
    wb.add_bevel_box(0.044, 0.048, 0.365, "mat_receiver", 0.0, 0.088, 0.130, bevel=0.004, segs=2)
    wb.add_bevel_box(0.048, 0.040, 0.240, "mat_darkMetal", 0.0, 0.056, 0.205, bevel=0.003, segs=2)
    wb.add_picatinny_rail(-0.020, 0.310, 0.115, width=0.022, step=0.019)
    # Heavy DMR barrel & flash hider
    wb.add_cyl_z(0.0105, 0.012, 0.330, 12, "mat_gunmetal", 0.0, 0.090, 0.455)
    wb.add_muzzle_brake(0.090, 0.605, r=0.0125, length=0.058, ports=2)
    # Telescoping EBR rods + cheek stock
    for s in (-1, 1):
        wb.add_cyl_z(0.006, 0.006, 0.205, 8, "mat_gunmetal", s * 0.020, 0.080, -0.155)
    wb.add_bevel_box(0.040, 0.088, 0.095, "mat_polymer", 0.0, 0.068, -0.255, bevel=0.004, segs=2)
    wb.add_bevel_box(0.044, 0.106, 0.022, "mat_rubber", 0.0, 0.060, -0.308, bevel=0.004, segs=2)
    wb.add_pistol_grip(y_top=0.052, z_top=-0.022, height=0.102, tilt_x=-0.26)
    bolt_bm = wb.start_part("part_bolt", -0.024, 0.094, 0.145, "mat_gunmetal")
    wb.add_bevel_box(0.012, 0.018, 0.086, "mat_gunmetal", 0.0, 0.0, 0.0, bevel=0.002, segs=1, target_bm=bolt_bm)
    mag_bm = wb.start_part("part_mag", 0.0, 0.002, 0.128, "mat_darkMetal")
    wb.add_bevel_box(0.032, 0.118, 0.066, "mat_darkMetal", 0.0, 0.0, 0.0, bevel=0.003, segs=2, target_bm=mag_bm)
    wb.add_locator("mount_optic", 0.0, 0.1225, 0.150)
    wb.add_locator("loc_eject", -0.026, 0.093, 0.145)
    wb.add_locator("loc_muzzle", 0.0, 0.090, 0.672)
    wb.add_locator("loc_hand_r", 0.004, -0.016, 0.045)
    wb.add_locator("loc_hand_l", -0.022, 0.028, 0.255)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_5.glb"))


def build_vector(mats):
    wb = WeaponBuilder(6, "VKR_Vector", mats)
    # Iconic Super-V angled magwell & upper housing
    wb.add_bevel_box(0.048, 0.048, 0.285, "mat_receiver", 0.0, 0.056, 0.062, bevel=0.004, segs=2)
    wb.add_bevel_box(0.046, 0.105, 0.096, "mat_polymer", 0.0, -0.008, 0.128, rx=-0.26, bevel=0.005, segs=2)
    wb.add_picatinny_rail(-0.062, 0.185, 0.082, width=0.021, step=0.018)
    # Shroud barrel
    wb.add_cyl_z(0.0165, 0.0165, 0.125, 12, "mat_darkMetal", 0.0, 0.046, 0.255)
    # Skeleton folding stock
    wb.add_bevel_box(0.024, 0.018, 0.215, "mat_darkMetal", 0.0, 0.066, -0.180, bevel=0.002, segs=1)
    wb.add_bevel_box(0.022, 0.016, 0.195, "mat_darkMetal", 0.0, 0.018, -0.175, rx=-0.16, bevel=0.002, segs=1)
    wb.add_bevel_box(0.036, 0.096, 0.020, "mat_rubber", 0.0, 0.036, -0.286, bevel=0.003, segs=2)
    wb.add_pistol_grip(y_top=0.026, z_top=-0.040, height=0.100, tilt_x=-0.26)
    bolt_bm = wb.start_part("part_bolt", -0.024, 0.052, 0.095, "mat_gunmetal")
    wb.add_bevel_box(0.012, 0.016, 0.048, "mat_gunmetal", 0.0, 0.0, 0.0, bevel=0.0015, segs=1, target_bm=bolt_bm)
    mag_bm = wb.start_part("part_mag", 0.0, -0.096, 0.108, "mat_darkMetal")
    wb.add_bevel_box(0.026, 0.155, 0.038, "mat_darkMetal", 0.0, 0.0, 0.0, rx=-0.26, bevel=0.0025, segs=2, target_bm=mag_bm)
    wb.add_locator("mount_optic", 0.0, 0.0832, 0.056)
    wb.add_locator("loc_eject", -0.026, 0.051, 0.095)
    wb.add_locator("loc_muzzle", 0.0, 0.046, 0.326)
    wb.add_locator("loc_hand_r", 0.004, -0.042, 0.010)
    wb.add_locator("loc_hand_l", -0.020, -0.026, 0.155)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_6.glb"))


def build_g18(mats):
    wb = WeaponBuilder(7, "G18_Tactical", mats)
    # Polymer pistol frame with under-barrel Picatinny rail
    wb.add_bevel_box(0.032, 0.026, 0.175, "mat_polymer", 0.0, 0.020, 0.012, bevel=0.003, segs=2)
    wb.add_bevel_box(0.030, 0.009, 0.068, "mat_darkMetal", 0.0, 0.004, 0.064, bevel=0.0015, segs=1)
    # Threaded barrel
    wb.add_cyl_z(0.0085, 0.0085, 0.058, 12, "mat_gunmetal", 0.0, 0.044, 0.106)
    wb.add_pistol_grip(y_top=0.016, z_top=-0.048, height=0.118, tilt_x=-0.30, mat_key="mat_polymer")
    # Reciprocating serrated slide
    bolt_bm = wb.start_part("part_bolt", 0.0, 0.044, 0.012, "mat_receiver")
    wb.add_bevel_box(0.033, 0.032, 0.176, "mat_receiver", 0.0, 0.0, 0.0, bevel=0.003, segs=2, target_bm=bolt_bm)
    for i in range(4):
        wb.add_bevel_box(0.035, 0.022, 0.0045, "mat_darkMetal", 0.0, 0.001, -0.070 + i * 0.009, bevel=0.0005, segs=1, target_bm=bolt_bm)
    # Extended grip magazine
    mag_bm = wb.start_part("part_mag", 0.0, -0.108, -0.066, "mat_darkMetal")
    wb.add_bevel_box(0.022, 0.095, 0.032, "mat_darkMetal", 0.0, 0.0, 0.0, rx=-0.30, bevel=0.002, segs=1, target_bm=mag_bm)
    wb.add_locator("mount_optic", 0.0, 0.0628, -0.036)
    wb.add_locator("loc_eject", -0.022, 0.053, 0.010)
    wb.add_locator("loc_muzzle", 0.0, 0.044, 0.145)
    wb.add_locator("loc_hand_r", 0.004, -0.044, -0.020)
    wb.add_locator("loc_hand_l", -0.018, -0.050, -0.015)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_7.glb"))


def build_scarh(mats):
    wb = WeaponBuilder(8, "SCAR_H", mats)
    # Tan monolithic beveled upper receiver
    wb.add_bevel_box(0.052, 0.062, 0.370, "mat_polymer", 0.0, 0.078, 0.092, bevel=0.005, segs=2)
    wb.add_bevel_box(0.046, 0.044, 0.220, "mat_receiver", 0.0, 0.032, 0.036, bevel=0.004, segs=2)
    wb.add_picatinny_rail(-0.082, 0.268, 0.111, width=0.023, step=0.019)
    # Vertical foregrip
    wb.add_cyl_y(0.0155, 0.017, 0.072, 10, "mat_rubber", 0.0, -0.028, 0.212)
    # Heavy 7.62 barrel + gas block + muzzle brake
    wb.add_cyl_z(0.011, 0.0125, 0.210, 12, "mat_gunmetal", 0.0, 0.068, 0.390)
    wb.add_bevel_box(0.026, 0.048, 0.046, "mat_darkMetal", 0.0, 0.078, 0.318, bevel=0.002, segs=1)
    wb.add_muzzle_brake(0.068, 0.490, r=0.013, length=0.060, ports=3)
    # Iconic SCAR boot stock
    wb.add_bevel_box(0.040, 0.088, 0.205, "mat_polymer", 0.0, 0.044, -0.212, bevel=0.006, segs=2)
    wb.add_bevel_box(0.042, 0.024, 0.130, "mat_polymer", 0.0, 0.098, -0.198, bevel=0.004, segs=2)
    wb.add_bevel_box(0.044, 0.118, 0.026, "mat_rubber", 0.0, 0.032, -0.326, bevel=0.004, segs=2)
    wb.add_pistol_grip(y_top=0.022, z_top=-0.036, height=0.104, tilt_x=-0.26)
    bolt_bm = wb.start_part("part_bolt", -0.028, 0.068, 0.064, "mat_gunmetal")
    wb.add_bevel_box(0.012, 0.018, 0.064, "mat_gunmetal", 0.0, 0.0, 0.0, bevel=0.0015, segs=1, target_bm=bolt_bm)
    wb.add_bevel_box(0.024, 0.010, 0.012, "mat_darkMetal", -0.012, 0.0, 0.0, bevel=0.0015, segs=1, target_bm=bolt_bm)
    mag_bm = wb.start_part("part_mag", 0.0, -0.074, 0.073, "mat_darkMetal")
    wb.add_bevel_box(0.036, 0.168, 0.074, "mat_darkMetal", 0.0, 0.0, 0.0, bevel=0.003, segs=2, target_bm=mag_bm)
    wb.add_bevel_box(0.042, 0.014, 0.084, "mat_polymer", 0.0, -0.086, 0.0, bevel=0.002, segs=1, target_bm=mag_bm)
    wb.add_locator("mount_optic", 0.0, 0.1138, 0.024)
    wb.add_locator("loc_eject", -0.026, 0.066, 0.064)
    wb.add_locator("loc_muzzle", 0.0, 0.068, 0.558)
    wb.add_locator("loc_hand_r", 0.004, -0.056, 0.068)
    wb.add_locator("loc_hand_l", -0.022, -0.032, 0.240)
    wb.finalize_and_export(os.path.join(OUT_DIR, "weapon_8.glb"))


def main():
    clear_scene()
    mats = get_mats()
    builders = [
        build_vx47,
        build_m8_breacher,
        build_k9_pulse,
        build_sr90,
        build_m249,
        build_mk14,
        build_vector,
        build_g18,
        build_scarh,
    ]
    for fn in builders:
        clear_scene()
        mats = get_mats()
        fn(mats)
    print("ALL 9 BLENDER WEAPON GLBS EXPORTED SUCCESSFULLY")


if __name__ == "__main__":
    main()
