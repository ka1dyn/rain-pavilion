"""면 줄이기 (베이크 준비 2). 35_consolidate.py 다음에 실행한다.

라이트맵 UV(45)를 만들기 전에 Blender에서 줄인다. 굽고 나서 gltf-transform simplify로 줄이면 라이트맵 UV가 깨진다.
1. 가려진 아랫면 지우기: 아래(-Z)를 보는 면 중, 바로 밑에 받치는 면이 있거나(3mm 안) 다른 덩어리 속에 묻힌 면.
   나사 머리 밑면, 머그·화분·발매트·패드 밑면, 디딤돌·계단 돌의 땅속 면 같은 것들이다.
2. params.DECIMATE 표의 사물은 Decimate(collapse)로 목표 삼각형 수까지 줄인다.
잎 메시(leaf_data)는 건드리지 않는다 (꼭짓점 수가 원본과 같아야 잎 색을 옮길 수 있다).
"""

import bmesh
import bpy
from mathutils import Vector

import params as P

GROUPS = ("PAVILION", "VINES", "DESK", "ROOM", "OUTDOOR")
DOWN = Vector((0, 0, -1))
REST = 0.003  # 받침 면까지 이 거리 안이면 가려진 면


def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def is_leaf(o):
    return "leaf_data" in o.data.attributes


def hidden_bottoms(o, dg, scene):
    """가려진 아랫면 인덱스"""
    mw = o.matrix_world
    nm = mw.to_3x3().inverted_safe().transposed()
    out = []
    for f in o.data.polygons:
        n = (nm @ f.normal).normalized()
        if n.z > -0.95:
            continue
        c = mw @ f.center
        hit, loc, hn, _i, _obj, _m = scene.ray_cast(dg, c + DOWN * 0.0002, DOWN, distance=0.5)
        if not hit:
            continue
        # 받침 면(위를 봄)이 바로 밑에 있거나, 처음 만난 면이 아래를 봄 = 덩어리 속에 묻힘
        if ((loc - c).length <= REST and hn.z > 0.5) or hn.z < -0.5:
            out.append(f.index)
    return out


def delete_faces(o, idx):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in idx], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()


def decimate(o, target):
    n = tris(o)
    if n <= target:
        return n
    m = o.modifiers.new("DEC", "DECIMATE")
    m.decimate_type = "COLLAPSE"
    m.ratio = target / n
    m.use_collapse_triangulate = True
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_apply(modifier=m.name)
    return tris(o)


bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
scene = bpy.context.scene
report = {}
for g in GROUPS:
    objs = [o for o in bpy.data.collections[g].all_objects if o.type == "MESH" and not o.hide_render]
    before = sum(tris(o) for o in objs)
    removed = 0
    hidden = {o.name: hidden_bottoms(o, dg, scene) for o in objs if not is_leaf(o)}
    for o in objs:
        idx = hidden.get(o.name)
        if idx:
            delete_faces(o, idx)
            removed += len(idx)
    for o in objs:
        if o.name in P.DECIMATE:
            print(f"  {o.name}: {tris(o)} -> {decimate(o, P.DECIMATE[o.name])}")
    report[g] = (before, sum(tris(o) for o in objs), removed)
for g, (a, b, r) in report.items():
    print(f"{g}: {a} -> {b} 삼각형 (가려진 아랫면 {r}개 지움)")
print("합계", sum(v[0] for v in report.values()), "->", sum(v[1] for v in report.values()))
