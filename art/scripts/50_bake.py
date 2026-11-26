"""라이트맵 재료 굽기 (Cycles). 45_lightmap_uv.py 다음에 실행하고, 55_compose.py가 합성한다.

조명 자체는 굽지 않는다. 앱(three)과 똑같은 식으로 합성하려고 면마다 필요한 값만 굽는다.
  normal   월드 법선 (0~1로 인코딩)
  position 월드 위치 (Blender 좌표)
  ao       짧은 거리 AO (0.35m, 60_export.py의 꼭짓점 AO와 같은 거리)
  flags    R = bake_noshadow, G = bake_cap / 2 (35_consolidate.py가 적은 face 속성)
  vis_pendant, vis_desk  등마다 그림자 가림 비율 = 그림자 켠 직접 확산광 / 그림자 끈 직접 확산광
그림자 가림만 Cycles에 맡기므로 감쇠(decay 1.8, distance)나 단위를 Cycles에 맞출 필요가 없다.
갓·전구·펜던트 줄(bake_noshadow 면)은 그림자 광선에 투명하다. 앱에서도 이 부품은 그림자를 드리우지 않았다.

결과: art/bake/<묶음>/<패스>.exr (선형 float). ONLY = {"DESK"}, PASSES = {"ao"}처럼 일부만 다시 구울 수 있다.
"""

import os
import time

import bpy

import lib
import params as P

ONLY = globals().get("ONLY")
GROUPS = {k: v for k, v in P.LIGHTMAP.items() if not ONLY or k in ONLY}
ALL_PASSES = ("normal", "position", "flags", "ao", "vis_pendant", "vis_desk")
PASSES = globals().get("PASSES") or ALL_PASSES
OUT = os.path.join(lib.ART, "bake")
SAMPLES = {"normal": 1, "position": 1, "flags": 1, "ao": 64, "vis": globals().get("VIS_SAMPLES", 128)}
SCENE_GROUPS = ("PAVILION", "VINES", "DESK", "ROOM", "OUTDOOR")
LAMPS = {"vis_pendant": "LAMP_pendant", "vis_desk": "LAMP_desk"}
AO_DISTANCE = 0.35


def bake_material():
    """굽는 동안 묶음 메시 전부에 씌우는 재질: 흰 확산 + (그림자 광선에 투명한 면) + 플래그 발광"""
    m = bpy.data.materials.get("BAKE_lm") or bpy.data.materials.new("BAKE_lm")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    n = nt.nodes.new
    out = n("ShaderNodeOutputMaterial")
    diff = n("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1, 1, 1, 1)
    noshadow = n("ShaderNodeAttribute")
    noshadow.attribute_type = "GEOMETRY"
    noshadow.attribute_name = "bake_noshadow"
    cap = n("ShaderNodeAttribute")
    cap.attribute_type = "GEOMETRY"
    cap.attribute_name = "bake_cap"
    half = n("ShaderNodeMath")
    half.operation = "MULTIPLY"
    half.inputs[1].default_value = 0.5
    nt.links.new(cap.outputs["Fac"], half.inputs[0])
    rgb = n("ShaderNodeCombineColor")
    nt.links.new(noshadow.outputs["Fac"], rgb.inputs["Red"])
    nt.links.new(half.outputs[0], rgb.inputs["Green"])
    rgb.name = "flags_rgb"
    # 월드 법선 (셰이딩 법선: 부드러운 면·사용자 법선 포함)을 0~1로 인코딩
    geo = n("ShaderNodeNewGeometry")
    enc = n("ShaderNodeVectorMath")
    enc.name = "normal_enc"
    enc.operation = "MULTIPLY_ADD"
    enc.inputs[1].default_value = (0.5, 0.5, 0.5)
    enc.inputs[2].default_value = (0.5, 0.5, 0.5)
    nt.links.new(geo.outputs["Normal"], enc.inputs[0])
    emit = n("ShaderNodeEmission")
    emit.name = "flags_emit"
    emit.inputs["Strength"].default_value = 0.0  # EMIT 패스(normal, flags)에서만 1 (다른 패스에서 빛이 되지 않게)
    add = n("ShaderNodeAddShader")
    nt.links.new(diff.outputs[0], add.inputs[0])
    nt.links.new(emit.outputs[0], add.inputs[1])
    path = n("ShaderNodeLightPath")
    fac = n("ShaderNodeMath")
    fac.operation = "MULTIPLY"
    nt.links.new(noshadow.outputs["Fac"], fac.inputs[0])
    nt.links.new(path.outputs["Is Shadow Ray"], fac.inputs[1])
    clear = n("ShaderNodeBsdfTransparent")
    mix = n("ShaderNodeMixShader")
    nt.links.new(fac.outputs[0], mix.inputs["Fac"])
    nt.links.new(add.outputs[0], mix.inputs[1])
    nt.links.new(clear.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    img = n("ShaderNodeTexImage")
    img.name = "bake_target"
    nt.nodes.active = img
    return m


def emit_source(mat, source):
    """EMIT 패스로 구울 값: "normal" 또는 "flags" """
    nt = mat.node_tree
    src = nt.nodes["normal_enc"].outputs[0] if source == "normal" else nt.nodes["flags_rgb"].outputs["Color"]
    nt.links.new(src, nt.nodes["flags_emit"].inputs["Color"])


def override_materials(mat):
    """묶음 메시의 재질 슬롯을 굽는 재질로 바꾼다. 되돌릴 목록을 돌려준다"""
    saved = []
    for g in SCENE_GROUPS:
        for o in bpy.data.collections[g].all_objects:
            if o.type != "MESH":
                continue
            for i, s in enumerate(o.material_slots):
                saved.append((o, i, s.link, s.material))
                s.link = "OBJECT"
                s.material = mat
            if not o.material_slots:
                o.data.materials.append(mat)
                saved.append((o, -1, None, None))
    return saved


def restore_materials(saved):
    for o, i, link, mat in reversed(saved):
        if i < 0:
            o.data.materials.pop()
            continue
        s = o.material_slots[i]
        s.material = None
        s.link = link
        if link == "OBJECT":
            s.material = mat


def target_image(name, res):
    img = bpy.data.images.get(name)
    if img and (img.size[0] != res or not img.is_float):
        bpy.data.images.remove(img)
        img = None
    if img is None:
        img = bpy.data.images.new(name, res, res, alpha=False, float_buffer=True)
    img.colorspace_settings.is_data = True
    return img


def save_exr(img, path):
    img.filepath_raw = path
    img.file_format = "OPEN_EXR"
    img.save()


def run_bake(kind, objs, res, **kw):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type=kind, margin=P.LIGHTMAP_PAD, margin_type="EXTEND", use_clear=True,
                        target="IMAGE_TEXTURES", uv_layer="Lightmap", **kw)


def bake_group(col_name, cfg, mat):
    res = cfg["res"]
    objs = [o for o in bpy.data.collections[col_name].all_objects
            if o.type == "MESH" and not o.hide_render and "Lightmap" in o.data.uv_layers]
    out_dir = os.path.join(OUT, col_name.lower())
    os.makedirs(out_dir, exist_ok=True)
    img = target_image(f"BAKE_{col_name}", res)
    mat.node_tree.nodes["bake_target"].image = img
    scene = bpy.context.scene
    emit = mat.node_tree.nodes["flags_emit"].inputs["Strength"]
    lights = [o for o in bpy.data.objects if o.type == "LIGHT"]
    times = {}
    for p in PASSES:
        t0 = time.time()
        if p in ("normal", "flags"):
            scene.cycles.samples = SAMPLES[p]
            emit_source(mat, p)
            emit.default_value = 1.0
            try:
                run_bake("EMIT", objs, res)
            finally:
                emit.default_value = 0.0
            save_exr(img, os.path.join(out_dir, f"{p}.exr"))
        elif p == "position":
            scene.cycles.samples = SAMPLES["position"]
            run_bake("POSITION", objs, res)
            save_exr(img, os.path.join(out_dir, "position.exr"))
        elif p == "ao":
            scene.cycles.samples = SAMPLES["ao"]
            scene.world.light_settings.distance = AO_DISTANCE
            run_bake("AO", objs, res)
            save_exr(img, os.path.join(out_dir, "ao.exr"))
        elif p in LAMPS:
            lamp = bpy.data.objects[LAMPS[p]]
            scene.cycles.samples = SAMPLES["vis"]
            for o in lights:
                o.hide_render = o is not lamp
            for shadow, stem in ((True, f"{p}_on"), (False, f"{p}_off")):
                lamp.data.use_shadow = shadow
                run_bake("DIFFUSE", objs, res, pass_filter={"DIRECT"})
                save_exr(img, os.path.join(out_dir, f"{stem}.exr"))
            lamp.data.use_shadow = True
        times[p] = round(time.time() - t0, 1)
    print(f"{col_name}: {len(objs)} 오브젝트, {res}px, 초 {times}")


def main():
    scene = bpy.context.scene
    lights = [o for o in bpy.data.objects if o.type == "LIGHT"]
    saved_scene = dict(engine=scene.render.engine, samples=scene.cycles.samples, world=scene.world,
                       ao=scene.world.light_settings.distance if scene.world else None,
                       lights={o.name: (o.hide_render, o.data.use_shadow) for o in lights},
                       denoise=scene.cycles.use_denoising)
    try:
        scene.render.engine = "CYCLES"
    except TypeError as e:
        raise RuntimeError(f"Cycles가 필요합니다: {e}")
    # 직접광 패스에 하늘빛이 섞이지 않게 검은 월드를 쓴다 (AO 거리 설정만 남긴다)
    black = bpy.data.worlds.get("BAKE_world") or bpy.data.worlds.new("BAKE_world")
    black.use_nodes = True
    bg = next(n for n in black.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Strength"].default_value = 0.0
    scene.world = black
    scene.cycles.use_denoising = False
    mat = bake_material()
    saved = override_materials(mat)
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    try:
        for col_name, cfg in GROUPS.items():
            bake_group(col_name, cfg, mat)
    finally:
        restore_materials(saved)
        scene.render.engine = saved_scene["engine"]
        scene.cycles.samples = saved_scene["samples"]
        scene.cycles.use_denoising = saved_scene["denoise"]
        scene.world = saved_scene["world"]
        for o in lights:
            o.hide_render, o.data.use_shadow = saved_scene["lights"][o.name]


main()
