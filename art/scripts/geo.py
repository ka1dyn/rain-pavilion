"""형상 도우미: 판재·각재를 bmesh에 쌓는다.

block(): 원점(최소 모서리)과 세 축(U = 긴 방향, V, W)으로 정한 육면체.
  UV는 미터 단위로 넣는다 (UV 1 = 1m). 결이 긴 방향(U)을 따라가도록 면마다 U를 먼저 쓴다.
  offset으로 조각마다 텍스처 자리를 바꿔서 판재끼리 무늬가 겹치지 않게 한다.
재질은 객체의 슬롯 번호로 넣는다 (Part가 슬롯 이름을 관리한다).
"""

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import lib

# 면 순서: 꼭짓점 번호(i, j, k 비트), 바깥 법선 축
_FACES = {
    "w-": ((0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)),
    "w+": ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)),
    "v-": ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)),
    "v+": ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)),
    "u-": ((0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)),
    "u+": ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)),
}
# 면마다 UV에 쓸 두 축 (법선 축을 뺀 나머지, U가 있으면 U를 먼저)
_UV_AXES = {"w-": (0, 1), "w+": (0, 1), "v-": (0, 2), "v+": (0, 2), "u-": (1, 2), "u+": (1, 2)}


class Part:
    """객체 하나에 쌓을 bmesh와 재질 슬롯"""

    def __init__(self, name, col, parent=None, seed=1):
        self.name = name
        self.col = col
        self.parent = parent
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.mats = []
        self.rng = random.Random(seed)

    def slot(self, mat_name):
        if mat_name not in self.mats:
            self.mats.append(mat_name)
        return self.mats.index(mat_name)

    def rand_offset(self):
        return (self.rng.uniform(0, 7), self.rng.uniform(0, 7))

    def block(self, origin, U, V, W, size, mat, offset=None, face_mats=None, skip=()):
        """origin: Blender 좌표 최소 모서리, U/V/W: 단위 방향(오른손), size: (lu, lv, lw)"""
        o = Vector(origin)
        axes = (Vector(U).normalized(), Vector(V).normalized(), Vector(W).normalized())
        corners = {}
        for i in (0, 1):
            for j in (0, 1):
                for k in (0, 1):
                    corners[(i, j, k)] = o + axes[0] * (i * size[0]) + axes[1] * (j * size[1]) + axes[2] * (k * size[2])
        return self.hexa(corners, axes, mat, offset=offset, face_mats=face_mats, skip=skip)

    def hexa(self, corners, axes, mat, offset=None, face_mats=None, skip=()):
        """꼭짓점 8개((i, j, k) -> Blender 좌표)로 육면체를 만든다. 비스듬히 자른 살 같은 모양용.
        axes = UV를 잴 세 방향 (U가 결 방향). 면 방향은 (i, j, k)가 오른손 순서라고 가정한다."""
        if offset is None:
            offset = self.rand_offset()
        o = corners[(0, 0, 0)]
        verts = {key: self.bm.verts.new(co) for key, co in corners.items()}
        default = self.slot(mat)
        for key, idx in _FACES.items():
            if key in skip:
                continue
            f = self.bm.faces.new([verts[t] for t in idx])
            fm = (face_mats or {}).get(key)
            f.material_index = self.slot(fm) if fm else default
            a, b = _UV_AXES[key]
            for loop in f.loops:
                d = loop.vert.co - o
                loop[self.uv].uv = (d.dot(axes[a]) + offset[0], d.dot(axes[b]) + offset[1])
        return verts

    def box3(self, x0, x1, y0, y1, z0, z1, mat, long="x", top=None, bottom=None, **kw):
        """정자 로컬 three 좌표의 축 정렬 상자. long = 결 방향 (x, y, z).
        top/bottom: three 위(+y)·아래(-y) 면에만 다른 재질을 줄 때."""
        dirs = {
            "x": (Vector((1, 0, 0)), x1 - x0),
            "y": (Vector((0, 0, 1)), y1 - y0),
            "z": (Vector((0, -1, 0)), z1 - z0),
        }
        # 순환 순서만 쓴다 (오른손 좌표계라 면이 바깥을 본다)
        order = {"x": "xyz", "y": "yzx", "z": "zxy"}[long]
        (U, lu), (V, lv), (W, lw) = (dirs[a] for a in order)
        y_face = "uvw"[order.index("y")]
        face_mats = dict(kw.pop("face_mats", None) or {})
        if top:
            face_mats[y_face + "+"] = top
        if bottom:
            face_mats[y_face + "-"] = bottom
        return self.block(lib.V3(x0, y0, z0), U, V, W, (lu, lv, lw), mat, face_mats=face_mats, **kw)

    def cone(self, base, axis, r0, r1, length, mat, segments=32, caps=True, offset=None):
        """원뿔대(원통). base에서 axis 방향으로 length. UV는 미터 단위 원통 투영"""
        axis = Vector(axis).normalized()
        rot = axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
        m = Matrix.Translation(Vector(base) + axis * (length / 2)) @ rot
        res = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=segments, radius1=r0,
                                    radius2=r1, depth=length, matrix=m)
        faces = {f for v in res["verts"] for f in v.link_faces}
        idx = self.slot(mat)
        if offset is None:
            offset = self.rand_offset()
        inv = m.inverted()
        ravg = (r0 + r1) / 2
        for f in faces:
            f.material_index = idx
            cap = abs(f.normal.dot(axis)) > 0.9
            for loop in f.loops:
                lp = inv @ loop.vert.co
                if cap:
                    u, v = lp.x, lp.y
                else:
                    u = (math.atan2(lp.y, lp.x) + math.pi) * ravg
                    v = lp.z + length / 2
                    # 이음매에서 UV가 거꾸로 돌지 않게, 면 중심 각도와 반대편이면 한 바퀴 더한다
                    c = inv @ f.calc_center_median()
                    if abs((math.atan2(c.y, c.x) + math.pi) * ravg - u) > math.pi * ravg:
                        u += 2 * math.pi * ravg if u < math.pi * ravg else -2 * math.pi * ravg
                loop[self.uv].uv = (v + offset[0], u + offset[1])
        return res["verts"]

    def finish(self, smooth=False):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(placeholder(m))
        obj = lib.new_object(self.name, me, self.col, self.parent)
        if smooth:
            lib.shade_smooth(obj)
        return obj


# 1단계 자리 표시 재질. 40_materials.py가 같은 이름의 노드 트리를 다시 만든다.
PLACEHOLDER_COLORS = {
    "M_charred": (0.025, 0.024, 0.023),
    "M_rafter": (0.42, 0.30, 0.19),
    "M_ceiling": (0.50, 0.38, 0.25),
    "M_deck": (0.30, 0.18, 0.10),
    "M_zinc": (0.10, 0.11, 0.115),
    "M_concrete": (0.30, 0.30, 0.29),
    "M_walnut": (0.16, 0.09, 0.05),
    "M_oak": (0.45, 0.32, 0.20),
    "M_cushion": (0.42, 0.36, 0.28),
    "M_brass": (0.60, 0.45, 0.20),
    "M_ceramic": (0.65, 0.62, 0.56),
    "M_book_a": (0.08, 0.14, 0.11),
    "M_book_b": (0.30, 0.10, 0.07),
    "M_paper": (0.80, 0.77, 0.70),
    "M_leather": (0.22, 0.12, 0.07),
    "M_steel_black": (0.02, 0.02, 0.02),
    "M_linen": (0.75, 0.70, 0.60),
    "M_stone": (0.20, 0.20, 0.19),
    "M_bench": (0.33, 0.30, 0.26),
    "M_umbrella": (0.30, 0.05, 0.04),
    "M_bark": (0.15, 0.09, 0.05),
    "M_endgrain": (0.45, 0.32, 0.20),
    "E_lamp": (1.0, 0.75, 0.45),
    "E_light": (1.0, 0.75, 0.45),
}


def placeholder(name):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        col = PLACEHOLDER_COLORS.get(name, (0.5, 0.5, 0.5))
        bsdf.inputs["Base Color"].default_value = (*col, 1)
        bsdf.inputs["Roughness"].default_value = 0.6
        if name.startswith("E_"):
            bsdf.inputs["Emission Color"].default_value = (*col, 1)
            bsdf.inputs["Emission Strength"].default_value = 6.0
        mat.diffuse_color = (*col, 1)
    return mat


def deg(a):
    return math.radians(a)
