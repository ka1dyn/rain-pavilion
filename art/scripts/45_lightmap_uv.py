"""라이트맵 UV (베이크 준비 3). 40_optimize.py 다음에 실행한다.

묶음(params.LIGHTMAP)마다 오브젝트 전부의 두 번째 UV `Lightmap`(glTF TEXCOORD_1)을 한 아틀라스에 편다.
- Smart UV Project -> 섬 크기 고르게(텍셀 밀도 같게) -> 오브젝트별 weight 배율 -> Pack Islands (회전 허용, 여백 LIGHTMAP_PAD px)
- 발광 면(재질 E_*)은 라이트맵을 쓰지 않는다. 넓이 0인 한 점으로 모아 베이크에 끼지 않게 한다.
- 잎 메시(leaf_data)는 꼭짓점 색에 굽으므로 빼고, 결 텍스처용 첫 UV(UVMap)는 그대로 둔다.
ONLY = {"DESK"}처럼 일부 묶음만 다시 펼 수 있다.
"""

import math

import bmesh
import bpy

import params as P

UV = "Lightmap"
ONLY = globals().get("ONLY")
GROUPS = {k: v for k, v in P.LIGHTMAP.items() if not ONLY or k in ONLY}


def targets(col_name):
    return [o for o in bpy.data.collections[col_name].all_objects
            if o.type == "MESH" and not o.hide_render and "leaf_data" not in o.data.attributes]


def ensure_layer(o):
    uvs = o.data.uv_layers
    lm = uvs.get(UV) or uvs.new(name=UV)
    uvs.active = lm
    # glTF는 첫 UV를 TEXCOORD_0으로 쓴다. 렌더용 UV는 결 텍스처 UV로 둔다
    uvs["UVMap"].active_render = True


def unwrap(col_name, cfg):
    objs = targets(col_name)
    for o in objs:
        ensure_layer(o)
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    glow = {}
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data)
        mats = [s.material.name if s.material else "" for s in o.material_slots]
        glow[o.name] = set()
        for f in bm.faces:
            is_glow = mats and mats[f.material_index].startswith("E_")
            f.select = not is_glow
            if is_glow:
                glow[o.name].add(f.index)
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    for o in objs:
        w = cfg["weight"].get(o.name, 1.0)
        bm = bmesh.from_edit_mesh(o.data)
        layer = bm.loops.layers.uv[UV]
        for f in bm.faces:
            for loop in f.loops:
                if f.index in glow[o.name]:
                    loop[layer].uv = (0.999, 0.999)  # 넓이 0인 점: 굽지 않는다
                elif w != 1.0:
                    loop[layer].uv *= math.sqrt(w)  # 넓이(텍셀 수)가 w배
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION",
                            margin=P.LIGHTMAP_PAD / cfg["res"], shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    return objs


for col_name, cfg in GROUPS.items():
    objs = unwrap(col_name, cfg)
    print(f"{col_name}: {len(objs)} 오브젝트 -> {UV} {cfg['res']}px")
