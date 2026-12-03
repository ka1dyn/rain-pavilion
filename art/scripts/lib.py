"""Blender 스크립트 공통 도구.

좌표: 숫자는 three.js 기준(Y가 위)으로 적고, Blender(Z가 위)로는 V3()로 바꾼다.
  three (x, y, z) -> Blender (x, -z, y). glTF로 내보내면 다시 three 좌표가 된다.
  three의 y축 회전 θ = Blender의 z축 회전 θ.
"""

import math
import os

import bpy
import bmesh
from mathutils import Matrix, Vector

SCRIPTS = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(SCRIPTS)
REPO = os.path.dirname(ART)
TEX = os.path.join(ART, "textures")
PUBLIC = os.path.join(REPO, "public")


def V3(x, y, z):
    """three 좌표 -> Blender 좌표"""
    return Vector((x, -z, y))


# ---------------------------------------------------------------- 배치 (three 좌표, 미터)
# 맥북: 앱 Mac.tsx가 layout.json으로 받는 자리 (월드). 높이(y)는 옛 값이고 20_desk가 P.MAC_Y로 새 책상에 맞춘다.
# 11-23: 사용자가 Blender에서 옮긴 자리 (0.1837, -0.5487)에서 정자를 원점으로 옮긴 만큼(-0.13316, -0.43087) 같이 옮겼다. 회전은 그대로
MAC_POS = (0.0505, 0.74, -0.9796)
MAC_ROT = math.radians(110)

# 정자: 맥북 화면이 정자 정면(+z)을 보도록 20° 돌린다 (맥북 화면 방향이 +z에서 20° 돌아 있다).
PAV_ROT = math.radians(20)
# 정자 중심 (월드 x, z). 11-23: 탐험 카메라가 정자 중심을 축으로 돌도록 월드 원점에 맞췄다.
# 예전에는 옛 맥북 자리 (0.15, -0.4)가 정자 로컬 (0.30, -0.775)에 오도록 계산해 (0.1332, 0.4309)였다
PAV_CENTER = (0.0, 0.0)


def pav_center():
    """정자 중심 (월드 x, z)"""
    return PAV_CENTER


def pav_to_world(lx, lz):
    """정자 로컬 (x, z) -> 월드 (x, z)"""
    cx, cz = pav_center()
    c, s = math.cos(PAV_ROT), math.sin(PAV_ROT)
    return cx + lx * c + lz * s, cz - lx * s + lz * c


# ---------------------------------------------------------------- 컬렉션·객체
def collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def clear_collection(col):
    """컬렉션 안의 객체와, 다른 곳에서 쓰지 않는 메시를 지운다"""
    for obj in list(col.all_objects):
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if isinstance(data, bpy.types.Mesh) and data.users == 0:
            bpy.data.meshes.remove(data)
    for child in list(col.children):
        clear_collection(child)
        bpy.data.collections.remove(child)
    purge_orphan_meshes()


def purge_orphan_meshes():
    """어디에도 쓰이지 않는 메시를 지운다 (다시 실행할 때 이름 뒤에 .001이 붙지 않게)"""
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def new_object(name, mesh, col, parent=None):
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def empty(name, col, location=(0, 0, 0), rot_z=0.0, parent=None):
    obj = bpy.data.objects.get(name)
    if obj is None:
        obj = bpy.data.objects.new(name, None)
        col.objects.link(obj)
    obj.parent = parent
    obj.location = location
    obj.rotation_euler = (0, 0, rot_z)
    # matrix_world는 depsgraph가 갱신해야 바뀐다. 같은 실행 안에서 바로 쓰는 스크립트(덩굴 금지 구역 등)를 위해 갱신한다
    bpy.context.view_layer.update()
    return obj


# ---------------------------------------------------------------- 메시 만들기 (bmesh)
def bm_box(bm, size, center=(0, 0, 0), matrix=None):
    """Blender 좌표의 축 정렬 상자 (size = x, y, z 길이)"""
    geom = bmesh.ops.create_cube(bm, size=1.0)
    verts = geom["verts"]
    sx, sy, sz = size
    m = Matrix.Translation(center) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    if matrix is not None:
        m = matrix @ m
    bmesh.ops.transform(bm, matrix=m, verts=verts)
    return verts


def mesh_from_bm(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def add_bevel(obj, width=0.004, segments=2, angle=math.radians(40)):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = angle
    mod.harden_normals = True
    mod.miter_outer = "MITER_ARC"
    return mod


def shade_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


# ---------------------------------------------------------------- 지형 (terrain.ts와 같은 식)
GROUND_SIZE = 17  # lab store scene.groundSize
TERRAIN_Y = -0.03
TERRAIN_ROT = math.radians(50)
DISP_SCALE = 0.35
DISP_BIAS = -0.12
DISP_PATH = os.path.join(ART, "terrain/aerial_rocks_01_1k/aerial_rocks_01_disp_1k.png")  # 원본(16bit). 앱은 8bit로 줄인 public/textures/ground/aerial_rocks_disp.png를 쓴다


def terrain_layout(size=GROUND_SIZE):
    return {
        "size": size,
        "segments": min(256, round(128 * size / 15)),
        "repeat": 2 * size / 15,
    }


class Terrain:
    """useTerrainSampler와 같은 계산: 격자 꼭짓점 높이를 쌍선형 보간한다"""

    def __init__(self, size=GROUND_SIZE):
        self.layout = terrain_layout(size)
        img = bpy.data.images.load(DISP_PATH, check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        self.w, self.h = img.size
        px = img.pixels[:]
        # Blender 픽셀은 아래 줄부터, 캔버스(getImageData)는 위 줄부터다. 빨강 채널만 쓴다
        self.red = [px[i * 4] for i in range(self.w * self.h)]

    def texel(self, u, v):
        x = min(self.w - 1, max(0, math.floor(u * self.w)))
        y_top = min(self.h - 1, max(0, math.floor((1 - v) * self.h)))
        row = self.h - 1 - y_top
        # 캔버스는 8비트로 읽으므로 같은 값이 되게 반올림한다
        return round(self.red[row * self.w + x] * 255) / 255

    def vertex_height(self, i, j):
        n = self.layout["segments"]
        rep = self.layout["repeat"]
        u, v = i / n, j / n
        fu, fv = (u * rep) % 1.0, (v * rep) % 1.0
        return self.texel(fu, fv) * DISP_SCALE + DISP_BIAS + TERRAIN_Y

    def uv(self, x, z):
        c, s = math.cos(TERRAIN_ROT), math.sin(TERRAIN_ROT)
        size = self.layout["size"]
        lx = c * x - s * z
        lz = s * x + c * z
        return lx / size + 0.5, -lz / size + 0.5

    def height(self, x, z):
        """월드 (x, z) (three) -> 지형 표면 높이 y"""
        n = self.layout["segments"]
        u, v = self.uv(x, z)
        fx = min(n, max(0, u * n))
        fy = min(n, max(0, v * n))
        i = min(n - 1, math.floor(fx))
        j = min(n - 1, math.floor(fy))
        tx, ty = fx - i, fy - j
        h00 = self.vertex_height(i, j)
        h10 = self.vertex_height(i + 1, j)
        h01 = self.vertex_height(i, j + 1)
        h11 = self.vertex_height(i + 1, j + 1)
        return (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty

    def build_mesh(self, name="REF_terrain"):
        """three의 지형 메시(PlaneGeometry + 변위)와 같은 꼭짓점으로 만든다"""
        n = self.layout["segments"]
        size = self.layout["size"]
        c, s = math.cos(TERRAIN_ROT), math.sin(TERRAIN_ROT)
        bm = bmesh.new()
        grid = []
        for j in range(n + 1):
            row = []
            for i in range(n + 1):
                xp = i / n * size - size / 2
                yp = j / n * size - size / 2
                h = self.vertex_height(i, j)
                # 평면을 x축 -90° 눕히면 (xp, h, -yp), 그 뒤 y축 50° 회전 + y 이동
                lx, lz = xp, -yp
                wx = lx * c + lz * s
                wz = -lx * s + lz * c
                row.append(bm.verts.new(V3(wx, h, wz)))
            grid.append(row)
        for j in range(n):
            for i in range(n):
                bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        bm.normal_update()
        return mesh_from_bm(name, bm)


# ---------------------------------------------------------------- 카메라
def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def camera(name, col, pos, target, fov_v=50, shift_x=0.0, shift_y=0.0):
    cam = bpy.data.objects.get(name)
    if cam is None:
        data = bpy.data.cameras.new(name)
        cam = bpy.data.objects.new(name, data)
        col.objects.link(cam)
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle_y = math.radians(fov_v)
    cam.data.shift_x = shift_x
    cam.data.shift_y = shift_y
    cam.data.clip_start = 0.02
    cam.data.clip_end = 200
    cam.location = V3(*pos)
    look_at(cam, V3(*target))
    return cam


# 앱에서 읽은 카메라 자세 (맥북 y가 0.74일 때로 적는다: 앱 값에서 MAC_Y - 0.74 = 0.2154를 뺐다). 홈·화면 카메라는
# 맥북 화면 위치에서 계산되므로 맥북을 올리면 그만큼 같이 올라간다. 홈은 시야를 오른쪽으로 20% 민다 (viewShift) -> shift_x -0.2
# 11-23: 맥북을 옮기고 홈을 방위 1° / 거리 1.5 / 높이 0.2 / 시야 이동 0.22 / 위아래 패닝 0.01 (가로 화면)로 바꾼 뒤 앱에서 다시 읽었다.
#   예전 값: 홈 (-0.3451, 1.248, 1.0908) -> (0.0949, 0.909, -0.5513), 화면 (0.2144, 0.909, -0.2230)
# 11-23: 정자를 원점으로 옮기며 세 카메라 모두 같은 양(-0.13316, 0, -0.43087)만큼 옮겼다 (정자에 대한 자세는 그대로).
#   탐험 카메라는 앱에서 다시 맞췄다: 방위 51° / 높이 1.25 / 거리 10 / 좌우 패닝 -0.35 (정자 윤곽이 화면 가운데)
# 11-25: 홈을 책상 정면 멀리서 좁은 화각으로 다시 잡았다: 방위 -8° / 거리 2.3 / 높이 0.38 / 시야 이동 0 / 화각 26° /
#   세로 시야 이동 -0.08 (앱 viewShift.y, 장면이 아래로 내려가 하늘이 넓어진다 -> Blender shift_y +0.08, 세로 맞춤이라 화면 높이 단위).
#   예전 홈: (0.4987, 1.1373, 0.2796) -> (-0.0050, 0.9189, -1.1321), shift -0.22, 화각 50
# 값: (자리, 보는 점, 시야 이동 x(화면 너비 비율), 맥북 높이를 따라가는지, 세로 화각, 세로 시야 이동(화면 높이 비율))
CAMERAS = {
    "CAM_home": ((1.0745, 1.2989, 0.8984), (-0.0054, 0.9189, -1.1323), 0.0, True, 26, 0.08),
    "CAM_screen": ((0.1149, 0.9120, -0.8026), (-0.0046, 0.909, -1.1309), 0.0, True),
    "CAM_explore": ((6.0190, 1.25, 7.9890), (-0.2720, 1, 0.2200), 0.0, False),
}


def place_cameras(col, mac_y=MAC_POS[1]):
    dy = mac_y - MAC_POS[1]
    for name, (pos, target, shift, follows_mac, *rest) in CAMERAS.items():
        fov_v, shift_y = (rest + [50, 0.0][len(rest):])[:2]
        lift = dy if follows_mac else 0.0
        # 세로 맞춤(VERTICAL) 카메라의 shift는 화면 높이 단위다. three의 시야 이동은 화면 너비 비율이므로 비율을 곱한다
        r = bpy.context.scene.render
        aspect = r.resolution_x / r.resolution_y
        cam = camera(name, col, (pos[0], pos[1] + lift, pos[2]), (target[0], target[1] + lift, target[2]),
                     fov_v=fov_v, shift_x=shift * aspect, shift_y=shift_y)
        cam.parent = None


def home_view_extent(objs, aspects=(2.0, 2.4), parallax=0.05, max_verts=1500):
    """홈 카메라(CAM_home)에 걸리는지 본다. 앱 홈 자세는 세로 화각이 고정이라 창이 넓어질수록 옆이 더 보인다.
    물체마다, 화면 세로 범위 안에 드는 꼭짓점 중 가로로 가장 안쪽인 값을 화면 반폭 단위로 돌려준다
    {이름: {가로세로비: 값}}. 1보다 크면 화면 밖이고, 1 이하이면 그 비율의 창에서 보인다.
    parallax: 포인터를 따라 카메라가 옆으로 움직이는 양 (CameraControl HOME_PARALLAX.x). 양쪽 끝을 다 본다."""
    bpy.context.view_layer.update()
    cam = bpy.data.objects["CAM_home"]
    cm = cam.matrix_world
    right = cm.to_3x3() @ Vector((1, 0, 0))
    tv = math.tan(cam.data.angle_y / 2)
    sy = cam.data.shift_y * 2 * tv  # 세로 맞춤 카메라의 shift는 화면 높이 단위
    lo, hi = -tv + sy - 0.01, tv + sy + 0.01  # 위아래 시차(2.5cm)만큼 조금 넓게
    out = {}
    for o in objs:
        me = o.data
        n = len(me.vertices)
        step = max(1, n // max_verts)
        mw = o.matrix_world
        res = {a: 9.0 for a in aspects}
        for dx in (-parallax, parallax):
            inv = (Matrix.Translation(right * dx) @ cm).inverted()
            for i in range(0, n, step):
                q = inv @ (mw @ me.vertices[i].co)
                if q.z >= -1e-6:
                    continue
                x, y = q.x / -q.z, q.y / -q.z
                if not lo <= y <= hi:
                    continue
                for a in aspects:
                    res[a] = min(res[a], abs(x) / (tv * a))
        out[o.name] = {a: round(v, 3) for a, v in res.items()}
    return out


def report_home_view(objs, label, aspects=(2.0, 2.4)):
    """home_view_extent를 출력하고 홈 화면에 걸리는 물체를 경고한다"""
    ext = home_view_extent(objs, aspects)
    seen = {k: v for k, v in ext.items() if min(v.values()) <= 1.0}
    print(label, "home view (반폭 단위, 1보다 크면 화면 밖):", ext)
    for k, v in seen.items():
        print("WARNING in home view:", k, v)
    return ext
