"""확인용 렌더. 중립 조명(회색 하늘 + 해)과 점토 재질(MODE="clay") 또는 자리 표시 색(MODE="color")으로
여러 카메라에서 렌더하고, 끝나면 장면 설정(카메라, 하늘, 조명, 해상도, 재질 덮어쓰기)을 되돌린다.

globals로 줄 수 있는 값:
  OUT: 저장 폴더 (기본 art/review, git 제외)
  SHOTS: 렌더할 이름 목록 (기본 전부). 이름은 아래 SHOT_DEFS 또는 CAM_home / CAM_explore
  MODE: "clay" | "color"
  SIZE: (가로, 세로), SAMPLES: Cycles 샘플 수
"""

import math
import os
import time

import bpy

import lib
from lib import V3

OUT = globals().get("OUT", os.path.join(lib.ART, "review"))
MODE = globals().get("MODE", "clay")
SIZE = globals().get("SIZE", (1280, 736))
SAMPLES = globals().get("SAMPLES", 48)

# 이름: (카메라 위치, 바라보는 점, 세로 시야각°). 위치는 정자 로컬 three 좌표
SHOT_DEFS = {
    "gable": ((0.55, 1.70, 5.4), (0.0, 2.70, 1.6), 38),
    "corner_fl": ((-3.5, 1.65, 3.7), (-1.7, 1.75, 1.6), 42),
    "ceiling": ((0.95, 1.40, 0.95), (0.15, 3.15, -0.95), 62),
    "post_base": ((1.12, 0.60, 2.40), (1.68, 0.30, 1.58), 38),
    "lounge": ((0.15, 1.35, 0.75), (-1.25, 0.55, -1.0), 50),
    "chair": ((1.55, 1.05, 0.65), (0.62, 0.55, -0.22), 42),
    "step": ((1.35, 0.95, 3.9), (0.05, 0.10, 2.25), 42),
    "roof": ((4.7, 6.3, 5.3), (0.0, 2.9, 0.0), 42),
    "back": ((-1.7, 1.8, -6.3), (0.0, 1.7, -1.0), 48),
    "side_r": ((5.2, 1.7, 0.6), (1.7, 1.8, 0.0), 45),
    "apex": ((0.55, 3.25, 3.1), (0.0, 3.42, 2.05), 32),
    "deck": ((0.95, 0.72, 0.95), (0.35, 0.22, 0.15), 40),
    "chair_top": ((0.95, 1.15, 0.15), (0.62, 0.43, -0.20), 30),
    "firewood": ((-2.9, 1.2, 0.6), (-2.1, 0.45, -0.8), 40),
    "umbrella": ((1.0, 1.15, 2.7), (1.62, 0.62, 1.5), 40),
    "bench": ((3.6, 1.1, 1.4), (2.72, 0.35, 0.25), 40),
}
SHOTS = globals().get("SHOTS", ["CAM_home", "CAM_explore", *SHOT_DEFS])

scene = bpy.context.scene
view_layer = bpy.context.view_layer


def local_to_world(p):
    wx, wz = lib.pav_to_world(p[0], p[2])
    return wx, p[1], wz


def review_camera():
    cam = bpy.data.objects.get("REV_cam")
    if cam is None:
        cam = bpy.data.objects.new("REV_cam", bpy.data.cameras.new("REV_cam"))
        lib.collection("CAMS").objects.link(cam)
    return cam


def clay_material():
    mat = bpy.data.materials.get("REV_clay")
    if mat is None:
        mat = bpy.data.materials.new("REV_clay")
        mat.use_nodes = True
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (0.62, 0.61, 0.59, 1)
        bsdf.inputs["Roughness"].default_value = 0.55
    return mat


def review_world():
    w = bpy.data.worlds.get("REV_world")
    if w is None:
        w = bpy.data.worlds.new("REV_world")
        w.use_nodes = True
        bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
        bg.inputs["Color"].default_value = (0.55, 0.60, 0.68, 1)
        bg.inputs["Strength"].default_value = 0.9
    return w


def review_sun():
    sun = bpy.data.objects.get("REV_sun")
    if sun is None:
        sun = bpy.data.objects.new("REV_sun", bpy.data.lights.new("REV_sun", "SUN"))
        lib.collection("LIGHTS").objects.link(sun)
    sun.data.energy = 3.2
    sun.data.angle = math.radians(4)
    sun.data.color = (1.0, 0.95, 0.88)
    # 정자 앞 왼쪽 위에서 (탐험 카메라 쪽에서 비스듬히)
    d = V3(-0.45, 0.75, 0.55)
    yaw = lib.PAV_ROT
    dx = d.x * math.cos(yaw) - d.y * math.sin(yaw)
    dy = d.x * math.sin(yaw) + d.y * math.cos(yaw)
    from mathutils import Vector
    sun.rotation_euler = Vector((dx, dy, d.z)).to_track_quat("Z", "Y").to_euler()
    return sun


def jpeg_ok():
    ids = [i.identifier for i in bpy.types.ImageFormatSettings.bl_rna.properties["file_format"].enum_items]
    return "JPEG" if "JPEG" in ids else "PNG"


# ---------------------------------------------------------------- 저장해 둘 설정
saved = {
    "camera": scene.camera,
    "world": scene.world,
    "res": (scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage),
    "samples": scene.cycles.samples,
    "format": scene.render.image_settings.file_format,
    "filepath": scene.render.filepath,
    "override": view_layer.material_override,
    "hidden": {},
}
night = [o for o in bpy.data.objects if o.type == "LIGHT" and o.name != "REV_sun"]
os.makedirs(OUT, exist_ok=True)
done = []
try:
    for o in night:
        saved["hidden"][o.name] = o.hide_render
        o.hide_render = True
    sun = review_sun()
    sun.hide_render = False
    scene.world = review_world()
    if MODE == "clay":
        view_layer.material_override = clay_material()
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.cycles.samples = SAMPLES
    scene.render.image_settings.file_format = jpeg_ok()
    for name in SHOTS:
        t = time.time()
        if name.startswith("CAM_"):
            cam = bpy.data.objects[name]
        else:
            pos, target, fov = SHOT_DEFS[name]
            cam = review_camera()
            lib.camera("REV_cam", lib.collection("CAMS"), local_to_world(pos), local_to_world(target), fov_v=fov)
        scene.camera = cam
        ext = "jpg" if scene.render.image_settings.file_format == "JPEG" else "png"
        path = os.path.join(OUT, f"{name}_{MODE}.{ext}")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        done.append((name, round(time.time() - t, 1)))
finally:
    scene.camera = saved["camera"]
    scene.world = saved["world"]
    rx, ry, rp = saved["res"]
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = rx, ry, rp
    scene.cycles.samples = saved["samples"]
    scene.render.image_settings.file_format = saved["format"]
    scene.render.filepath = saved["filepath"]
    view_layer.material_override = saved["override"]
    for name, hid in saved["hidden"].items():
        bpy.data.objects[name].hide_render = hid
    sun_obj = bpy.data.objects.get("REV_sun")
    if sun_obj is not None:
        sun_obj.hide_render = True

print("review", OUT, done)
