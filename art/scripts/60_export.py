"""GLB와 layout.json 내보내기.

묶음(컬렉션)마다 GLB 하나. 노드는 월드 좌표로 나가므로 앱에서는 원점에 그대로 둔다.
OUT_DIR가 기본 art/export/. layout.json은 앱(src/features/scene/models/layout.json)이 잔디·반딧불이·비·조명 자리에 쓴다.

내보내기 전에 모든 묶음의 사본을 만든다 (모디파이어 적용, 월드 좌표, 원래 이름).
- 긴 모서리를 25cm 간격으로 나눈다: 꼭짓점 AO가 판 가운데에도 맺히게 (덩굴은 빼고)
- 짧은 거리 AO를 Cycles로 꼭짓점 색(COLOR_0)에 굽는다. 앱 재질은 vertexColors로 기본색에 곱한다.
  three의 aoMap은 간접광에만 걸려 등·달빛 같은 직접광에서는 틈이 밝게 뜨기 때문이다. 실행 중 비용은 0이다.
- 잎(점 속성 leaf_data가 있는 메시: 덩굴, 화분 식물)은 AO에 잎마다 다른 초록(어린 잎은 연하게)을 곱해 넣는다.
  잎 메시는 나누지 않는다. 꼭짓점 수가 원본과 같아야 leaf_data를 꼭짓점마다 옮길 수 있다.
원본은 굽는 동안 숨기고, 끝나면 사본을 지우고 이름과 표시를 되돌린다.
"""

import json
import math
import os
import random
import time

import bmesh
import bpy
import numpy as np

import lib
import params as P

# DESK: 홈 화면의 책상 세트, ROOM: 탐험 화면의 실내 소품 (라운지 의자·협탁, 27_room.py)
GROUPS = {"PAVILION": "pavilion", "VINES": "vines", "DESK": "desk", "ROOM": "room", "OUTDOOR": "outdoor"}
# 일부 묶음만 내보낼 때: ONLY = {"desk"} (나머지 GLB는 그대로 둔다. AO는 원본을 가리지 않은 다른 묶음도 받아 같은 값이 나온다)
ONLY = globals().get("ONLY")
if ONLY:
    GROUPS = {k: v for k, v in GROUPS.items() if v in ONLY}
OUT_DIR = globals().get("OUT_DIR", os.path.join(lib.ART, "export"))
LAYOUT_PATH = os.path.join(lib.REPO, "src/features/scene/models/layout.json")
BAKE_AO = globals().get("BAKE_AO", True)
AO_DISTANCE = 0.35  # 짧은 거리 AO (m): 접지, 틈, 부재 맞닿는 곳
AO_SAMPLES = globals().get("AO_SAMPLES", 48)
SPLIT = 0.25  # 긴 모서리를 나누는 간격 (m)

# 잎 초록 (선형 RGB): 오래된 잎은 짙고, 어린 잎은 연하고 노랗다
LEAF_OLD = [(0.020, 0.045, 0.016), (0.026, 0.052, 0.018), (0.017, 0.040, 0.020), (0.030, 0.050, 0.014)]
LEAF_YOUNG = (0.070, 0.105, 0.025)


def densify(me):
    bm = bmesh.new()
    bm.from_mesh(me)
    buckets = {}
    for e in bm.edges:
        n = math.ceil(e.calc_length() / SPLIT) - 1
        if n >= 1:
            buckets.setdefault(min(n, 24), []).append(e)
    for n, edges in sorted(buckets.items()):
        edges = [e for e in edges if e.is_valid]
        if edges:
            bmesh.ops.subdivide_edges(bm, edges=edges, cuts=n, use_grid_fill=True)
    bm.to_mesh(me)
    bm.free()


def make_copies():
    """묶음별 사본 목록. 원본은 이름 뒤에 __src를 붙이고 렌더에서 숨긴다"""
    dg = bpy.context.evaluated_depsgraph_get()
    tmp = lib.collection("EXPORT_TMP")
    lib.clear_collection(tmp)
    groups, originals = {}, []
    for col_name in GROUPS:
        objs = [o for o in bpy.data.collections[col_name].all_objects if o.type == "MESH" and not o.hide_render]
        copies = []
        for o in objs:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            me.transform(o.matrix_world)
            if col_name != "VINES" and "leaf_data" not in o.data.color_attributes:
                densify(me)
            name = o.name
            o.name = name + "__src"
            o.data.name = o.data.name + "__src"
            me.name = name
            c = bpy.data.objects.new(name, me)
            tmp.objects.link(c)
            copies.append(c)
            originals.append((o, name, o.hide_render))
            o.hide_render = True
        groups[col_name] = copies
    return groups, originals


def bake_ao(objs):
    scene = bpy.context.scene
    saved = (scene.render.engine, scene.cycles.samples, scene.world.light_settings.distance)
    scene.cycles.samples = AO_SAMPLES
    scene.world.light_settings.distance = AO_DISTANCE
    for o in objs:
        for a in list(o.data.color_attributes):
            o.data.color_attributes.remove(a)
        attr = o.data.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
        o.data.color_attributes.active_color = attr
        o.data.color_attributes.render_color_index = o.data.color_attributes.active_color_index
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    scene.render.engine, scene.cycles.samples, scene.world.light_settings.distance = saved
    # 너무 까맣지 않게 다듬는다: 0.32 ~ 1 (밤 장면이라 어두운 틈이 뭉개지지 않게)
    for o in objs:
        attr = o.data.color_attributes["AO"]
        c = np.zeros(len(attr.data) * 4, dtype=np.float32)
        attr.data.foreach_get("color", c)
        c = c.reshape(-1, 4)
        ao = np.clip(c[:, 0], 0, 1) ** 0.85
        ao = 0.32 + 0.68 * ao
        src = bpy.data.objects[o.name + "__src"].data
        if "leaf_data" in src.color_attributes:
            rng = random.Random(o.name)
            # 잎 하나 = 꼭짓점 묶음. leaf_data(나이, 무작위)로 잎마다 같은 색을 준다
            n_src = len(src.vertices)
            d = np.zeros(n_src * 4, dtype=np.float32)
            src.color_attributes["leaf_data"].data.foreach_get("color", d)
            d = d.reshape(-1, 4)
            age, rnd = d[:, 0], d[:, 1]
            old =np.array(LEAF_OLD, dtype=np.float32)[(rnd * len(LEAF_OLD)).astype(int) % len(LEAF_OLD)]
            young = np.array(LEAF_YOUNG, dtype=np.float32)
            t = (1 - np.clip(age, 0, 1))[:, None] ** 1.5
            tint = old * (1 - t) + young * t
            tint *= (0.85 + 0.3 * rnd)[:, None]
            # 잎 색이 1을 넘지 않게 정규화하고 재질 색(앱)이 밝기를 맡는다
            tint = tint / 0.11
            if len(tint) == len(ao):
                c[:, :3] = tint * ao[:, None]
            else:
                c[:, :3] = ao[:, None]
        else:
            c[:, :3] = ao[:, None]
        c[:, 3] = 1
        attr.data.foreach_set("color", c.ravel())


def export_objects(objs, file_stem):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(OUT_DIR, f"{file_stem}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
    )
    return path, len(objs)


def restore(originals):
    lib.clear_collection(bpy.data.collections["EXPORT_TMP"])
    bpy.data.collections.remove(bpy.data.collections["EXPORT_TMP"])
    for o, name, hid in originals:
        o.name = name
        o.data.name = o.data.name.replace("__src", "")
        o.hide_render = hid


def world(obj):
    """Blender 월드 위치 -> three 좌표 리스트"""
    p = obj.matrix_world.translation
    return [round(p.x, 4), round(p.z, 4), round(-p.y, 4)]


def layout():
    cx, cz = lib.pav_center()
    rot = lib.PAV_ROT

    def w(lx, lz):
        x, z = lib.pav_to_world(lx, lz)
        return [round(x, 4), round(z, 4)]

    clear = [
        # 데크·계단: 정자 회전을 따르는 사각형 (반폭 hx, hz)
        {"type": "rect", "center": w(0, 0), "rotY": rot, "hx": P.DECK_HX + 0.08, "hz": P.DECK_HZ + 0.08},
        {"type": "rect", "center": w(0, (P.STEP["z0"] + P.STEP["z1"]) / 2), "rotY": rot,
         "hx": (P.STEP["x1"] - P.STEP["x0"]) / 2 + 0.06, "hz": (P.STEP["z1"] - P.STEP["z0"]) / 2 + 0.06},
    ]
    for (x, z, sw, sd, _rot) in P.PATH_STONES:
        clear.append({"type": "circle", "center": w(x, z), "r": round(max(sw, sd) / 2 + 0.03, 3)})
    for (x, z) in P.GARDEN_LIGHTS:
        clear.append({"type": "circle", "center": w(x, z), "r": 0.13})
    # 덩굴 뿌리의 땅 덮는 무리
    for (x, z, r) in P.VINE_PATCHES:
        clear.append({"type": "circle", "center": w(x, z), "r": round(r + 0.05, 3)})
    b = P.BENCH
    clear.append({"type": "rect", "center": w(*b["pos"]), "rotY": rot, "hx": b["depth"] / 2 + 0.06,
                  "hz": b["len"] / 2 + 0.06})
    f = P.FIREWOOD
    clear.append({"type": "rect", "center": w(*f["pos"]), "rotY": rot, "hx": f["depth"] / 2 + 0.06,
                  "hz": f["len"] / 2 + 0.06})

    lamp = bpy.data.objects.get("LAMP_pendant")
    desk_lamp = bpy.data.objects.get("LAMP_desk")
    return {
        "_comment": "art/scripts/60_export.py가 만든다. 손으로 고치지 말 것 (params.py를 고치고 다시 내보낸다)",
        "pavilion": {
            "center": [round(cx, 4), round(cz, 4)],
            "rotY": round(rot, 6),
            "deck": {"hx": P.DECK_HX, "hz": P.DECK_HZ, "top": P.DECK_TOP},
            # 지붕 범위 (빗방울이 생기지 않는 곳): 처마·박공 끝
            "roof": {"hx": round(P.ROOF_EAVE_X + 0.03, 4), "hz": round(P.ROOF_GABLE_Z + 0.03, 4),
                     "ridgeY": round(P.ROOF_TOP_RIDGE, 4), "eaveY": round(P.ROOF_TOP_EAVE, 4)},
        },
        "mac": {"position": [lib.MAC_POS[0], round(P.MAC_Y, 4), lib.MAC_POS[2]], "rotY": round(lib.MAC_ROT, 6)},
        "lamps": {
            "pendant": world(lamp) if lamp else None,
            "desk": world(desk_lamp) if desk_lamp else None,
        },
        "clear": clear,
    }


os.makedirs(OUT_DIR, exist_ok=True)
bpy.context.view_layer.update()
t0 = time.time()
groups, originals = make_copies()
done = []
try:
    if BAKE_AO:
        bake_ao([o for objs in groups.values() for o in objs])
    t1 = time.time()
    for col_name, stem in GROUPS.items():
        done.append(export_objects(groups[col_name], stem))
finally:
    restore(originals)
data = layout()
os.makedirs(os.path.dirname(LAYOUT_PATH), exist_ok=True)
with open(LAYOUT_PATH, "w") as fp:
    json.dump(data, fp, indent=2, ensure_ascii=False)
    fp.write("\n")
for path, n in done:
    print(os.path.relpath(path, lib.REPO), n, "meshes", round(os.path.getsize(path) / 1e6, 2), "MB")
print("bake sec", round(t1 - t0, 1), "layout", os.path.relpath(LAYOUT_PATH, lib.REPO))
