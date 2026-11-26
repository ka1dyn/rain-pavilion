"""장면 기본 설정: 단위, 컬렉션, 참고 지형과 맥북, three와 같은 카메라·조명, 렌더 설정.

여러 번 실행해도 된다 (있는 것은 다시 만든다).
"""

import math
import os

import bpy

import lib
import params as P
from lib import V3

scene = bpy.context.scene

# 기본 큐브·조명·카메라
for name in ("Cube", "Light", "Camera"):
    obj = bpy.data.objects.get(name)
    if obj is not None:
        bpy.data.objects.remove(obj, do_unlink=True)

scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

REF = lib.collection("REF")
CAMS = lib.collection("CAMS")
LIGHTS = lib.collection("LIGHTS")
for name in ("PAVILION", "VINES", "DESK", "ROOM", "OUTDOOR"):
    lib.collection(name)

# ---------------------------------------------------------------- 참고 지형
old = bpy.data.objects.get("REF_terrain")
if old is not None:
    bpy.data.objects.remove(old, do_unlink=True)
terrain = lib.Terrain()
me = terrain.build_mesh()
t_obj = lib.new_object("REF_terrain", me, REF)
lib.shade_smooth(t_obj)
mat = bpy.data.materials.get("REF_ground") or bpy.data.materials.new("REF_ground")
mat.use_nodes = True
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (0.035, 0.04, 0.035, 1)
bsdf.inputs["Roughness"].default_value = 0.8
me.materials.append(mat)

# ---------------------------------------------------------------- 참고 맥북 (Mac.tsx + Test.tsx와 같은 변환)
# 높이는 처음부터 새 책상 윗면 (params.MAC_Y). 덩굴 금지 구역이 홈 카메라를 쓰므로 카메라도 같이 맞춘다
mac_root = lib.empty("REF_mac", REF, V3(lib.MAC_POS[0], P.MAC_Y, lib.MAC_POS[2]), lib.MAC_ROT)
mac_scale = lib.empty("REF_mac_scale", REF, parent=mac_root)
mac_scale.scale = (0.15, 0.15, 0.15)
mac_prim = lib.empty("REF_mac_prim", REF, V3(0, 0.1, 0), math.radians(-90), parent=mac_scale)
if not mac_prim.children:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(lib.PUBLIC, "models/macbook/macbook_fix.glb"))
    imported = [o for o in bpy.data.objects if o not in before]
    for o in imported:
        for c in o.users_collection:
            c.objects.unlink(o)
        REF.objects.link(o)
        if o.parent is None:
            o.parent = mac_prim

# ---------------------------------------------------------------- 카메라 (앱에서 읽은 값, 세로 FOV 50°)
lib.place_cameras(CAMS, P.MAC_Y)
scene.camera = bpy.data.objects["CAM_home"]

# 앱 캔버스 비율 (1710 x 981)
scene.render.resolution_x = 1710
scene.render.resolution_y = 981
scene.render.resolution_percentage = 100

# ---------------------------------------------------------------- 조명 (DirectLights.tsx와 같은 색·세기)
def light(name, kind):
    obj = bpy.data.objects.get(name)
    if obj is None:
        data = bpy.data.lights.new(name, kind)
        obj = bpy.data.objects.new(name, data)
        LIGHTS.objects.link(obj)
    return obj


def srgb(hexstr):
    """'#rrggbb' -> 선형 RGB"""
    out = []
    for i in (1, 3, 5):
        c = int(hexstr[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


# 달: 방위 -143°, 고도 18.5° (constants.ts setMoonDir). three 방향광 세기 = Blender 태양 세기(조도)
az, el = math.radians(-143), math.radians(18.5)
moon_dir = V3(math.cos(el) * math.cos(az), math.sin(el), math.cos(el) * math.sin(az))
moon = light("SUN_moon", "SUN")
moon.data.color = srgb("#9fb4ff")
moon.data.energy = 1.6
moon.data.angle = math.radians(0.5)
moon.rotation_euler = moon_dir.to_track_quat("Z", "Y").to_euler()

# 등: three 점광원 세기 4 (cd) -> Blender 와트 = 4π × 4. 자리는 2단계에서 펜던트로 옮긴다
lamp = light("LAMP_pendant", "POINT")
lamp.data.color = srgb("#ffb36b")
lamp.data.energy = 4 * math.pi * 4
lamp.data.shadow_soft_size = 0.05
lamp.location = V3(0, 2.3, 0)

# 하늘빛: three hemisphere (#1d2a4d 위, #05070a 아래, 0.35). 배경 복사휘도 = 조도 / π
world = scene.world or bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputWorld")
bg = nt.nodes.new("ShaderNodeBackground")
geo = nt.nodes.new("ShaderNodeTexCoord")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
ramp = nt.nodes.new("ShaderNodeValToRGB")
nt.links.new(geo.outputs["Generated"], sep.inputs[0])
# Generated 좌표는 방향 벡터라 z가 -1~1이다 -> 0~1로
mapr = nt.nodes.new("ShaderNodeMapRange")
mapr.inputs["From Min"].default_value = -1
mapr.inputs["From Max"].default_value = 1
nt.links.new(sep.outputs["Z"], mapr.inputs["Value"])
nt.links.new(mapr.outputs["Result"], ramp.inputs["Fac"])
ramp.color_ramp.elements[0].color = (*srgb("#05070a"), 1)
ramp.color_ramp.elements[1].color = (*srgb("#1d2a4d"), 1)
nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
bg.inputs["Strength"].default_value = 0.35 / math.pi
nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

# ---------------------------------------------------------------- 렌더 (Cycles, Metal GPU)
try:
    scene.render.engine = "CYCLES"
except TypeError as e:
    print("엔진 설정 실패:", e)
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:  # noqa: BLE001
    print("GPU 설정 실패:", e)
scene.cycles.samples = 64
scene.cycles.use_denoising = True
# 보기 변환 목록은 동적 enum이라 미리 읽을 수 없다. 넣어 보고 안 되면 오류 메시지에 목록이 나온다
try:
    scene.view_settings.view_transform = "AgX"
except TypeError as e:
    print("보기 변환 설정 실패:", e)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(lib.ART, "rain-pavilion.blend"))
print("setup ok", terrain.layout, "devices", [d.name for d in prefs.devices if d.use])
