"""GLB와 layout.json 내보내기.

묶음(컬렉션)마다 GLB 하나. 노드는 월드 좌표로 나가므로 앱에서는 원점에 그대로 둔다.
OUT_DIR가 기본 art/export/. 블록아웃 확인 때는 public/models/scene/에 바로 쓴다.
layout.json은 앱(src/features/scene/models/layout.json)이 잔디·반딧불이·비·조명 자리에 쓴다.
"""

import json
import math
import os

import bpy

import lib
import params as P

GROUPS = {"PAVILION": "pavilion", "VINES": "vines", "DESK": "desk", "OUTDOOR": "outdoor"}
OUT_DIR = globals().get("OUT_DIR", os.path.join(lib.ART, "export"))
LAYOUT_PATH = os.path.join(lib.REPO, "src/features/scene/models/layout.json")


def export_group(col_name, file_stem):
    col = bpy.data.collections[col_name]
    bpy.ops.object.select_all(action="DESELECT")
    meshes = [o for o in col.all_objects if o.type == "MESH" and not o.hide_render]
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    path = os.path.join(OUT_DIR, f"{file_stem}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=globals().get("TANGENTS", False),
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
    )
    return path, len(meshes)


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
done = [export_group(c, f) for c, f in GROUPS.items()]
data = layout()
os.makedirs(os.path.dirname(LAYOUT_PATH), exist_ok=True)
with open(LAYOUT_PATH, "w") as fp:
    json.dump(data, fp, indent=2, ensure_ascii=False)
    fp.write("\n")
for path, n in done:
    print(os.path.relpath(path, lib.REPO), n, "meshes", round(os.path.getsize(path) / 1e6, 2), "MB")
print("layout", os.path.relpath(LAYOUT_PATH, lib.REPO), data["lamps"], round(math.degrees(data["pavilion"]["rotY"]), 1))
