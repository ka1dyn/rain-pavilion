"""GLB와 layout.json 내보내기 (라이트맵 베이크 뒤).

묶음(컬렉션)마다 GLB 하나 (art/export/), 사물마다 GLB 하나 (art/models/, 따로 모아 두는 최적화 모델).
노드는 월드 좌표로 나가므로 앱에서는 원점에 그대로 둔다. layout.json은 앱이 잔디·반딧불이·비·조명 자리에 쓴다.

내보내기 전에 모든 묶음의 사본을 만든다 (모디파이어 적용, 월드 좌표, 원래 이름). 원본은 굽는 동안 숨기고 끝나면 되돌린다.
- 라이트맵 묶음(params.LIGHTMAP)의 메시: 조명·그림자·AO는 라이트맵(50_bake.py, 55_compose.py)에 있다.
  두 번째 UV `Lightmap`을 TEXCOORD_1로 내보내고 꼭짓점 색은 넣지 않는다 (재질 색은 scripts/optimize-models.mjs가 넣는다).
- 실시간 메시 (덩굴 묶음 전부, params.REALTIME = 지붕): 앱이 실시간 조명(Phong·잎 셰이더)으로 그린다 (11-27).
  예전처럼 COLOR_0 = AO' (잎이면 × 잎 색)만 넣고 라이트맵 UV를 뺀다. 지붕은 긴 모서리를 25cm로 나눠 AO가 판 가운데에도 맺히게 한다.
- 꼭짓점에 굽는 메시 (덩굴 밖의 잎 메시 = 점 속성 leaf_data: 책상 화분, 상자 선반 화분):
  COLOR_0 = AO' × 조도 E × (잎이면 잎 색) / scale. 조도는 앱과 같은 식(bakelight.py, params.BAKE_LIGHTS)이고,
  등 그림자 가림은 등 쪽으로 쏜 광선(VIS_RAYS개, 등 반지름 안에서 흩뜨림)으로 구한다. 잎은 양면이라 앞뒤를 같이 받는다.
  AO는 Cycles로 꼭짓점에 굽는다 (짧은 거리 0.35m). scale은 묶음·재질마다 bake.json "vertex"에 적는다 (앱 재질 색에 곱한다).
  잎 메시는 꼭짓점 수가 원본과 같아야 leaf_data를 꼭짓점마다 옮길 수 있다 (나누지 않는다).
"""

import json
import math
import os
import random
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import bakelight as BL
import lib
import params as P

# DESK: 홈 화면의 책상 세트, ROOM: 탐험 화면의 실내 소품 (라운지 의자·협탁, 27_room.py)
GROUPS = {"PAVILION": "pavilion", "VINES": "vines", "DESK": "desk", "ROOM": "room", "OUTDOOR": "outdoor"}
# 일부 묶음만 내보낼 때: ONLY = {"desk"} (나머지 GLB는 그대로 둔다)
ONLY = globals().get("ONLY")
if ONLY:
    GROUPS = {k: v for k, v in GROUPS.items() if v in ONLY}
OUT_DIR = globals().get("OUT_DIR", os.path.join(lib.ART, "export"))
MODELS_DIR = globals().get("MODELS_DIR", os.path.join(lib.ART, "models"))
LAYOUT_PATH = os.path.join(lib.REPO, "src/features/scene/models/layout.json")
BAKE_JSON = os.path.join(lib.REPO, "src/features/scene/models/bake.json")
BAKE_AO = globals().get("BAKE_AO", True)
AO_DISTANCE = 0.35  # 짧은 거리 AO (m): 접지, 틈, 부재 맞닿는 곳
AO_SAMPLES = globals().get("AO_SAMPLES", 48)
VIS_RAYS = globals().get("VIS_RAYS", 6)  # 꼭짓점마다 등 하나에 쏘는 그림자 광선 수
CLIP = 99.5  # 꼭짓점 색 scale: 재질마다 이 백분위를 1로 둔다
SPLIT = 0.25  # 실시간 메시의 긴 모서리를 나누는 간격 (m)

# 잎 초록 (선형 RGB): 오래된 잎은 짙고, 어린 잎은 연하고 노랗다
LEAF_OLD = [(0.020, 0.045, 0.016), (0.026, 0.052, 0.018), (0.017, 0.040, 0.020), (0.030, 0.050, 0.014)]
LEAF_YOUNG = (0.070, 0.105, 0.025)


def is_leaf(o):
    return "leaf_data" in o.data.attributes


def is_realtime(o, col_name):
    return col_name == "VINES" or o.name in P.REALTIME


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
    groups, originals, realtime = {}, [], set()
    for col_name in GROUPS:
        objs = [o for o in bpy.data.collections[col_name].all_objects if o.type == "MESH" and not o.hide_render]
        copies = []
        for o in objs:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            me.transform(o.matrix_world)
            if is_realtime(o, col_name):
                if "Lightmap" in me.uv_layers:
                    me.uv_layers.remove(me.uv_layers["Lightmap"])
                if col_name != "VINES" and not is_leaf(o):
                    densify(me)
                realtime.add(o.name)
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
    return groups, originals, realtime


def vertex_lit(groups, realtime):
    """꼭짓점에 조명을 굽는 사본 {묶음: [사본]}: 실시간이 아닌 잎 메시"""
    return {g: [c for c in cs if c.name not in realtime and is_leaf(c)] for g, cs in groups.items()}


def write_ao_colors(objs):
    """실시간 메시: COLOR_0 = AO' (잎이면 × 잎 색). 앱 실시간 재질이 vertexColors로 기본색에 곱한다"""
    for o in objs:
        attr = o.data.color_attributes["AO"]
        c = np.zeros(len(attr.data) * 4, dtype=np.float32)
        attr.data.foreach_get("color", c)
        c = c.reshape(-1, 4)
        ao = BL.ao_curve(c[:, 0], P.BAKE_LIGHTS["ao"])
        rgb = np.repeat(ao[:, None], 3, axis=1)
        if "leaf_data" in bpy.data.objects[o.name + "__src"].data.attributes:
            rgb = rgb * leaf_tint(o, len(rgb))
        c[:, :3] = rgb
        c[:, 3] = 1
        attr.data.foreach_set("color", c.ravel())


def noshadow_hit(obj, face):
    a = obj.data.attributes.get("bake_noshadow")
    return a is not None and face < len(a.data) and a.data[face].value > 0.5


def lamp_visibility(points, normals, lamp_obj, max_dist, two_sided):
    """점마다 등 쪽으로 광선 VIS_RAYS개를 쏴 가리지 않은 비율. 갓·전구(bake_noshadow 면)는 지나간다"""
    scene = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    lp = lamp_obj.matrix_world.translation
    radius = lamp_obj.data.shadow_soft_size
    rng = random.Random(7)
    jitter = [Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * radius for _ in range(VIS_RAYS)]
    vis = np.ones(len(points), np.float32)
    for i, (p, n) in enumerate(zip(points, normals)):
        p, n = Vector(p), Vector(n)
        to = lp - p
        if to.length > max_dist:
            continue
        side = 1.0 if (not two_sided or n.dot(to) >= 0) else -1.0
        origin0 = p + n * (0.002 * side)
        free = 0
        for j in jitter:
            target = lp + j
            origin = origin0
            for _ in range(8):  # 지나갈 수 있는 면(갓)을 넘어 계속 본다
                d = target - origin
                dist = d.length
                hit, loc, _hn, face, obj, _m = scene.ray_cast(dg, origin, d / dist, distance=dist - 1e-4)
                if not hit:
                    free += 1
                    break
                if not noshadow_hit(obj.original if hasattr(obj, "original") else obj, face):
                    break
                origin = loc + d / dist * 1e-4
        vis[i] = free / VIS_RAYS
    return vis


def vertex_irradiance(srcs):
    """원본(숨기기 전)에서 꼭짓점 조도 E를 계산한다 {이름: (N, 3)}. 사본과 꼭짓점 순서가 같다"""
    B = P.BAKE_LIGHTS
    dg = bpy.context.evaluated_depsgraph_get()
    out = {}
    for o in srcs:
        me = o.evaluated_get(dg).data
        mw = o.matrix_world
        nm = mw.to_3x3().inverted_safe().transposed()
        pts = np.array([tuple(mw @ v.co) for v in me.vertices], np.float32)
        nrm = np.array([tuple((nm @ v.normal).normalized()) for v in me.vertices], np.float32)
        two = "leaf_data" in o.data.attributes
        e = BL.hemi(nrm, B["hemi"], two_sided=two) + BL.moon(nrm, B["moon"], two_sided=two)
        for key in ("pendant", "desk"):
            cfg = B[key]
            lamp = bpy.data.objects[cfg["lamp"]]
            vis = lamp_visibility(pts, nrm, lamp, cfg["distance"], two)
            e += BL.lamp(pts, nrm, np.array(lamp.matrix_world.translation, np.float32), cfg, vis=vis, two_sided=two)
        out[o.name] = e
    return out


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


def leaf_tint(o, n):
    """잎 하나 = 꼭짓점 묶음. leaf_data(나이, 무작위)로 잎마다 같은 색을 준다 (색이 1을 넘지 않게 정규화)"""
    src = bpy.data.objects[o.name + "__src"].data
    d = np.zeros(len(src.vertices) * 4, dtype=np.float32)
    src.color_attributes["leaf_data"].data.foreach_get("color", d)
    d = d.reshape(-1, 4)
    age, rnd = d[:, 0], d[:, 1]
    old = np.array(LEAF_OLD, dtype=np.float32)[(rnd * len(LEAF_OLD)).astype(int) % len(LEAF_OLD)]
    young = np.array(LEAF_YOUNG, dtype=np.float32)
    t = (1 - np.clip(age, 0, 1))[:, None] ** 1.5
    tint = old * (1 - t) + young * t
    tint *= (0.85 + 0.3 * rnd)[:, None]
    tint = tint / 0.11
    return tint if len(tint) == n else np.ones((n, 3), np.float32)


def write_vertex_colors(objs, irr):
    """COLOR_0 = AO' × E × 잎 색. 재질마다 scale로 나눠 0~1에 담는다 {재질: scale}"""
    cols = {}
    for o in objs:
        attr = o.data.color_attributes["AO"]
        c = np.zeros(len(attr.data) * 4, dtype=np.float32)
        attr.data.foreach_get("color", c)
        c = c.reshape(-1, 4)
        ao = BL.ao_curve(c[:, 0], P.BAKE_LIGHTS["ao"])
        rgb = ao[:, None] * irr[o.name]
        if "leaf_data" in bpy.data.objects[o.name + "__src"].data.attributes:  # 사본의 leaf_data는 bake_ao가 지웠다
            rgb = rgb * leaf_tint(o, len(rgb))
        mat = o.material_slots[0].material.name
        cols.setdefault(mat, []).append((o, rgb))
    scales = {}
    for mat, items in cols.items():
        allv = np.concatenate([rgb.max(-1) for _, rgb in items])
        s = float(np.ceil(np.percentile(allv, CLIP) * 100) / 100) or 1.0
        scales[mat] = s
        for o, rgb in items:
            c = np.ones((len(rgb), 4), np.float32)
            c[:, :3] = np.clip(rgb / s, 0, 1)
            o.data.color_attributes["AO"].data.foreach_set("color", c.ravel())
    return scales


def export_objects(objs, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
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
        export_all_vertex_colors=False,
        export_attributes=False,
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
os.makedirs(MODELS_DIR, exist_ok=True)
bpy.context.view_layer.update()
t0 = time.time()
srcs = [o for g in GROUPS for o in bpy.data.collections[g].all_objects
        if o.type == "MESH" and not o.hide_render and is_leaf(o) and not is_realtime(o, g)]
irr = vertex_irradiance(srcs)
t1 = time.time()
groups, originals, realtime = make_copies()
done, scales = [], {}
try:
    lit = vertex_lit(groups, realtime)
    live = [c for cs in groups.values() for c in cs if c.name in realtime]
    for g, copies in groups.items():
        for c in copies:
            if c not in lit[g] and c.name not in realtime:  # 라이트맵 메시: 꼭짓점 색 없음
                for a in list(c.data.color_attributes):
                    c.data.color_attributes.remove(a)
    lit_all = [c for cs in lit.values() for c in cs]
    if BAKE_AO and (lit_all or live):
        bake_ao(lit_all + live)
    write_ao_colors(live)
    for g, copies in lit.items():
        if copies:
            scales[GROUPS[g]] = write_vertex_colors(copies, irr)
    t2 = time.time()
    for col_name, stem in GROUPS.items():
        done.append(export_objects(groups[col_name], os.path.join(OUT_DIR, f"{stem}.glb")))
        for c in groups[col_name]:
            export_objects([c], os.path.join(MODELS_DIR, f"{c.name}.glb"))
finally:
    restore(originals)
data = layout()
os.makedirs(os.path.dirname(LAYOUT_PATH), exist_ok=True)
with open(LAYOUT_PATH, "w") as fp:
    json.dump(data, fp, indent=2, ensure_ascii=False)
    fp.write("\n")
bake = json.load(open(BAKE_JSON)) if os.path.exists(BAKE_JSON) else {}
vert = bake.setdefault("vertex", {})
vert["_comment"] = "60_export.py: 꼭짓점 색 값 1이 뜻하는 AO' × 조도 (묶음 -> 재질). 앱이 재질 색에 곱한다"
for stem in GROUPS.values():  # 내보낸 묶음은 새 값으로 바꾼다 (실시간으로 돌린 덩굴의 옛 값이 남지 않게)
    vert.pop(stem, None)
vert.update(scales)
with open(BAKE_JSON, "w") as fp:
    json.dump(bake, fp, indent=2, ensure_ascii=False)
    fp.write("\n")
for path, n in done:
    print(os.path.relpath(path, lib.REPO), n, "meshes", round(os.path.getsize(path) / 1e6, 2), "MB")
print("vertex light sec", round(t1 - t0, 1), "ao sec", round(t2 - t1, 1), "scales", scales)
