"""사물 하나 = 오브젝트 하나 (베이크 준비 1).

묶음(PAVILION, VINES, DESK, ROOM, OUTDOOR)의 모든 메시에 모디파이어를 적용하고,
params.THINGS 표대로 부품 오브젝트를 하나로 합친다. 재질 슬롯은 그대로 남는다.
- UV 이름을 UVMap으로 맞춘다 (담요는 Float2였다). 이름이 다르면 합칠 때 UV 층이 둘로 갈린다.
- 합치기 전에 부품마다 face 속성을 적는다: bake_noshadow(빛을 가리지 않음), bake_cap(받는 직접광 상한 묶음).
  params.BAKE_NO_SHADOW, params.BAKE_CAP. 50_bake.py가 읽는다.
- 다시 실행해도 된다: 이미 합친 사물은 건너뛴다.
드로우콜은 재질별로 앱에 들어가기 전(scripts/optimize-models.mjs)에서 더 합친다.
"""

import bpy

import params as P

GROUPS = ("PAVILION", "VINES", "DESK", "ROOM", "OUTDOOR")


def meshes(col_name):
    return [o for o in bpy.data.collections[col_name].all_objects if o.type == "MESH"]


def apply_modifiers(o, dg):
    if not o.modifiers:
        return False
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = o.data
    o.modifiers.clear()
    o.data = me
    me.name = old.name
    if old.users == 0:
        bpy.data.meshes.remove(old)
    return True


def unify_uv(o):
    uvs = o.data.uv_layers
    if len(uvs) and uvs[0].name != "UVMap":
        uvs[0].name = "UVMap"


def mark(o):
    """베이크용 face 속성 (합친 뒤에도 면마다 남는다). 합친 오브젝트에 다시 적지 않게 표시해 둔다"""
    me = o.data
    for attr, value in (("bake_noshadow", float(o.name in P.BAKE_NO_SHADOW)), ("bake_cap", float(P.BAKE_CAP.get(o.name, 0)))):
        a = me.attributes.get(attr) or me.attributes.new(attr, "FLOAT", "FACE")
        a.data.foreach_set("value", [value] * len(me.polygons))
    o["_marked"] = True


def join(target, names):
    objs = [bpy.data.objects.get(n) for n in names]
    if any(o is None for o in objs):
        missing = [n for n, o in zip(names, objs) if o is None]
        if bpy.data.objects.get(target) and all(n not in bpy.data.objects for n in names[1:]):
            return None  # 이미 합쳤다
        raise RuntimeError(f"{target}: 없는 오브젝트 {missing}")
    main = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=main, object=main, selected_objects=objs,
                                       selected_editable_objects=objs):
            bpy.ops.object.join()
    main.name = target
    main.data.name = target
    return main


bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
applied = 0
for g in GROUPS:
    for o in meshes(g):
        applied += apply_modifiers(o, dg)
        unify_uv(o)
        if not o.get("_marked"):
            mark(o)

before = {g: len(meshes(g)) for g in GROUPS}
done = []
for target, names in P.THINGS.items():
    if join(target, names):
        done.append(target)
after = {g: len(meshes(g)) for g in GROUPS}
print("모디파이어 적용", applied, "개, 합친 사물", len(done))
for g in GROUPS:
    print(f"  {g}: {before[g]} -> {after[g]} 오브젝트")
