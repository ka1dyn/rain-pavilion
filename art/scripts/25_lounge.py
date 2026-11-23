"""라운지 의자와 협탁 (핵심 실내 소품): 왼쪽 뒤 모서리, 살창 앞.

- 의자: 참나무 틀(가는 다리, 넓고 둥근 팔걸이, 뒤로 누운 등받이 틀), 가죽 방석 2개(파이핑, 부푼 면, 앉은 자국, 단추).
  왼쪽(+x) 팔걸이에 울 담요를 걸친다. 담요는 Blender 옷감 시뮬레이션으로 늘어뜨린 뒤 메시로 굳힌다.
- 협탁: 참나무 원탁, 다리 셋과 둥근 가로대. 위에 찻주전자(대나무 손잡이), 찻잔, 펼쳐서 엎어 둔 책.
좌표: LOUNGE_root(의자 아래 바닥 가운데, 앉는 사람이 +z를 본다) 기준 three 좌표. DESK 컬렉션에 넣는다.
20_desk.py 다음에 실행한다 (DESK 컬렉션을 비우지 않는다).
"""

import math

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

import geo
import lib
import params as P
from lib import V3

col = lib.collection("DESK")
for o in [o for o in col.objects if o.name.startswith(("LOUNGE_", "TABLE_"))]:
    bpy.data.objects.remove(o, do_unlink=True)
lib.purge_orphan_meshes()
pav = bpy.data.objects["PAV_root"]
UP = Vector((0, 0, 1))
X = V3(1, 0, 0)
Z = V3(0, 0, 1)
lp = P.LOUNGE
root = lib.empty("LOUNGE_root", col, V3(lp["pos"][0], P.DECK_TOP, lp["pos"][1]), math.radians(lp["rot_deg"]),
                 parent=pav)


def hexa_member(part, a0, a1, half0, half1, mat):
    """두 끝 중심 a0 -> a1 (three)의 네모 부재. half: 끝마다 (x 반폭, 나머지 반폭). 가늘어지는 다리용"""
    a0, a1 = V3(*a0), V3(*a1)
    axis = (a1 - a0).normalized()
    side = X if abs(axis.dot(X)) < 0.9 else Z
    nrm = axis.cross(side).normalized()
    side = nrm.cross(axis).normalized()
    corners = {}
    for i, (c, (hx_, hz_)) in enumerate(((a0, half0), (a1, half1))):
        for j, sj in enumerate((-1, 1)):
            for k, sk in enumerate((-1, 1)):
                corners[(i, j, k)] = c + side * (sj * hx_) + nrm * (sk * hz_)
    part.hexa(corners, (axis, side, nrm), mat)


def prism_xz(part, outline, y0, y1, mat, grain):
    """평면 윤곽 [(x, z)]를 y0~y1로 세운 판 (팔걸이)"""
    n = len(outline)
    verts = [V3(x, y0, z) for x, z in outline] + [V3(x, y1, z) for x, z in outline]
    faces = [list(range(n - 1, -1, -1)), list(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j, n + i])
    _, made = part.faces(verts, faces, mat, grain=grain)
    bmesh.ops.recalc_face_normals(part.bm, faces=made)


# ---------------------------------------------------------------- 의자 틀 (참나무)
frame = geo.Part("LOUNGE_frame", col, root, seed=501)
XS = 0.335  # 옆 틀 가운데
ARM_Y0, ARM_Y1 = 0.527, 0.553
for sx in (-1, 1):
    x = sx * XS
    hexa_member(frame, (x, 0.0, 0.31), (x, ARM_Y0 + 0.004, 0.29), (0.016, 0.016), (0.020, 0.020), "M_oak")  # 앞다리
    hexa_member(frame, (x, 0.0, -0.36), (x, ARM_Y0 + 0.004, -0.285), (0.016, 0.016), (0.019, 0.019), "M_oak")  # 뒷다리
    # 팔걸이: 앞끝이 둥근 넓은 판
    w = 0.036
    outline = [(x - w, -0.33), (x + w, -0.33)]
    zc = 0.37 - w
    for k in range(13):
        a = math.pi * k / 12
        outline.append((x + w * math.cos(a), zc + w * math.sin(a)))
    prism_xz(frame, outline, ARM_Y0, ARM_Y1, "M_oak", Z)
    frame.tube([V3(x, 0.12, 0.30), V3(x, 0.12, -0.35)], 0.011, "M_oak", sides=14, caps=False)  # 옆 아래 가로대
# 좌판 틀 (앞뒤 가로대): 방석이 얹힌다
frame.box3(-XS + 0.02, XS - 0.02, 0.20, 0.25, 0.27, 0.30, "M_oak", long="x")
frame.box3(-XS + 0.02, XS - 0.02, 0.17, 0.22, -0.345, -0.315, "M_oak", long="x")
# 등받이 틀: 뒤로 15° 누운 기둥 둘 + 위 가로대(살짝 휨) + 아래 가로대
BX = 0.29
b0, b1 = (0.20, -0.31), (0.84, -0.48)  # (y, z) 아래 -> 위
for sx in (-1, 1):
    hexa_member(frame, (sx * BX, b0[0], b0[1]), (sx * BX, b1[0], b1[1]), (0.017, 0.020), (0.017, 0.018), "M_oak")
    # 등받이 기둥을 옆 틀 뒷다리에 잇는 짧은 가로 부재
    frame.box3(min(sx * BX, sx * XS), max(sx * BX, sx * XS), 0.30, 0.34, -0.345, -0.315, "M_oak", long="x")
segs = 12
for i in range(segs):
    corners = {}
    for ii, f in enumerate((i / segs, (i + 1) / segs)):
        u = -1 + 2 * f
        bow = 0.025 * (1 - u * u)
        for kk, (y, zoff) in enumerate(((b1[0] - 0.075, 0.0), (b1[0] - 0.005, 0.0))):
            t_ = (y - b0[0]) / (b1[0] - b0[0])
            zb = b0[1] + (b1[1] - b0[1]) * t_ - 0.02 - bow
            for jj, zz in enumerate((zb, zb + 0.026)):
                corners[(ii, jj, kk)] = V3(u * (BX + 0.012), y, zz)
    frame.hexa(corners, (X, Z, UP), "M_oak", offset=(i * 0.05, 0))
frame_obj = frame.finish()
lib.add_bevel(frame_obj, width=0.004, segments=3)

# ---------------------------------------------------------------- 가죽 방석
cush = geo.Part("LOUNGE_cushions", col, root, seed=511)
# 방석 로컬 축: x = 폭, y = 깊이(뒤쪽이 +), z = 두께(위). 좌판은 앞이 조금 높다
m_seat = (Matrix.Translation(V3(0, 0.305, 0.0)) @ Matrix.Rotation(math.radians(-5), 4, "X"))
cush.pillow(m_seat, (0.585, 0.58, 0.11), "M_lounge_leather", res=0.012, round_r=0.032,
            bulge=(0.006, 0.006, 0.016), dents=[(0.0, 0.12, 0.014, 0.13), (0.0, -0.25, 0.006, 0.10)],
            seed=1, piping="M_lounge_leather")
# 등받이 방석: 앞(로컬 z)이 앉는 사람 쪽, 15° 뒤로 눕는다. 단추 셋
tilt = math.radians(15)
ax_y = V3(0, math.cos(tilt), -math.sin(tilt))
ax_z = V3(0, math.sin(tilt), math.cos(tilt))
m_back = Matrix((
    (1, ax_y.x, ax_z.x, 0), (0, ax_y.y, ax_z.y, 0), (0, ax_y.z, ax_z.z, 0), (0, 0, 0, 1),
))
m_back = Matrix.Translation(V3(0, 0.575, -0.335)) @ m_back
cush.pillow(m_back, (0.565, 0.50, 0.09), "M_lounge_leather", res=0.012, round_r=0.03, bulge=(0.005, 0.005, 0.012),
            buttons=[(-0.42, 0.22), (0.42, 0.22), (0.0, -0.18)], seed=2, piping="M_lounge_leather")
cush_obj = cush.finish()


# ---------------------------------------------------------------- 울 담요 (옷감 시뮬레이션)
def drape_blanket(colliders):
    L_, W_ = 1.10, 0.48  # 걸치는 길이(팔걸이를 가로질러), 접은 폭(팔걸이 방향)
    nx, ny = 56, 26
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.verify()
    bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=0.5, calc_uvs=True)
    for f in bm.faces:
        for lo in f.loops:
            u, v = lo[uvl].uv
            lo[uvl].uv = (u * L_, v * W_)
    arm_top = ARM_Y1 + 0.014
    for v in bm.verts:
        x = v.co.x * L_
        y = v.co.y * W_
        # 팔걸이 위에서 양쪽으로 살짝 처진 채로 시작한다 (시뮬레이션이 짧아지게)
        v.co = Vector((XS + x, y - 0.02, arm_top - 0.25 * x * x))
    me = bpy.data.meshes.new("LOUNGE_blanket")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(geo.placeholder("M_wool"))
    obj = lib.new_object("LOUNGE_blanket", me, col, root)
    lib.shade_smooth(obj)
    floor_me = bpy.data.meshes.new("TMP_floor")
    floor_me.from_pydata([(-2, -2, 0.0), (2, -2, 0.0), (2, 2, 0.0), (-2, 2, 0.0)], [], [(0, 1, 2, 3)])
    floor = lib.new_object("TMP_floor", floor_me, col, root)
    added = []
    try:
        for o in [*colliders, floor]:
            m = o.modifiers.new("Collision", "COLLISION")
            o.collision.thickness_outer = 0.004
            o.collision.cloth_friction = 20.0
            added.append((o, m))
        mod = obj.modifiers.new("Cloth", "CLOTH")
        cs = mod.settings
        cs.quality = 8
        cs.mass = 0.35
        cs.air_damping = 2.0
        cs.tension_stiffness = 15
        cs.compression_stiffness = 15
        cs.shear_stiffness = 6
        cs.bending_stiffness = 0.6
        mod.collision_settings.distance_min = 0.004
        mod.collision_settings.collision_quality = 3
        mod.collision_settings.use_self_collision = False
        frames = 70
        mod.point_cache.frame_start = 1
        mod.point_cache.frame_end = frames
        scene = bpy.context.scene
        for f in range(1, frames + 1):
            scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        new_me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        obj.modifiers.remove(mod)
        old = obj.data
        obj.data = new_me
        bpy.data.meshes.remove(old)
        new_me.name = "LOUNGE_blanket"
        scene.frame_set(1)
    finally:
        for o, m in added:
            if o.name in bpy.data.objects and m.name in o.modifiers:
                o.modifiers.remove(m)
        bpy.data.objects.remove(floor, do_unlink=True)
        bpy.data.meshes.remove(floor_me)
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.007
    sol.offset = 0.0
    sub = obj.modifiers.new("Subdivision", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    lib.shade_smooth(obj)
    return obj


blanket = drape_blanket([frame_obj, cush_obj])

# ---------------------------------------------------------------- 협탁 + 찻주전자, 찻잔, 엎어 둔 책
st = P.SIDE_TABLE
troot = lib.empty("TABLE_root", col, V3(st["pos"][0], P.DECK_TOP, st["pos"][1]), math.radians(-12), parent=pav)
table = geo.Part("TABLE_wood", col, troot, seed=521)
R_T, H_T = st["d"] / 2, st["h"]
table.lathe([(0.0, H_T - 0.022), (R_T - 0.012, H_T - 0.022), (R_T - 0.003, H_T - 0.018), (R_T, H_T - 0.010),
             (R_T - 0.002, H_T - 0.003), (R_T - 0.010, H_T), (0.0, H_T)], "M_oak", base=V3(0, 0, 0), axis=UP,
            segments=72)
for k in range(3):
    a = math.tau * k / 3 + 0.4
    top = V3(math.cos(a) * 0.125, H_T - 0.022, math.sin(a) * 0.125)
    foot = V3(math.cos(a) * 0.165, 0.0, math.sin(a) * 0.165)
    table.cone(foot, top - foot, 0.011, 0.016, (top - foot).length, "M_oak", segments=16, smooth=True)
ring_r = 0.125 + (0.165 - 0.125) * (1 - 0.17 / (H_T - 0.022))
loop = [V3(math.cos(a) * ring_r, 0.17, math.sin(a) * ring_r) for a in (math.tau * k / 36 for k in range(37))]
table.tube(loop, 0.0065, "M_oak", sides=10, caps=False)
table_obj = table.finish()

tea = geo.Part("TABLE_tea", col, troot, seed=522)
TOP = H_T
# 찻주전자 (몸통 + 뚜껑 + 부리 + 대나무 손잡이)
tp = V3(0.03, TOP, -0.075)
tea.lathe([(0.0, 0.0), (0.040, 0.0), (0.044, 0.004), (0.060, 0.018), (0.069, 0.040), (0.067, 0.061),
           (0.057, 0.078), (0.046, 0.088), (0.043, 0.092), (0.0, 0.092)], "M_glaze", base=tp, axis=UP, segments=48,
          sharp=(1,))
tea.lathe([(0.0, 0.0915), (0.0445, 0.0915), (0.0452, 0.0955), (0.036, 0.104), (0.016, 0.110), (0.0085, 0.111),
           (0.0095, 0.120), (0.012, 0.125), (0.008, 0.131), (0.0, 0.132)], "M_glaze", base=tp, axis=UP, segments=40,
          sharp=(2,))
yaw = math.radians(210)
fw = Vector((math.cos(yaw), math.sin(yaw), 0))  # 부리 방향 (Blender 수평)
spout = [tp + fw * 0.050 + UP * 0.032, tp + fw * 0.078 + UP * 0.046, tp + fw * 0.098 + UP * 0.066,
         tp + fw * 0.110 + UP * 0.084, tp + fw * 0.116 + UP * 0.094]
tea.tube(spout, [0.014, 0.0115, 0.009, 0.0072, 0.0062], "M_glaze", sides=16, caps=True, smooth=True)
sd = fw.cross(UP).normalized()  # 손잡이는 부리와 수직인 면
arc = []
for k in range(13):
    ph = math.pi * k / 12
    arc.append(tp + sd * (0.05 * math.cos(ph)) + UP * (0.09 + 0.105 * math.sin(ph)))
tea.tube(arc, 0.0045, "M_bamboo", sides=10, caps=True, smooth=True)
for s_ in (-1, 1):
    tea.cone(tp + sd * (0.047 * s_) + UP * 0.083, UP, 0.006, 0.0055, 0.012, "M_glaze", segments=12, smooth=True)
# 찻잔 (손잡이 없는 잔) + 차
cp = V3(-0.105, TOP, 0.03)
tea.lathe([(0.0, 0.004), (0.026, 0.004), (0.027, 0.0), (0.031, 0.0), (0.034, 0.006), (0.036, 0.070),
           (0.0355, 0.072), (0.0325, 0.072), (0.032, 0.068), (0.031, 0.012), (0.0, 0.010)], "M_glaze", base=cp,
          axis=UP, segments=40, sharp=(2, 3))
tea.lathe([(0.0318, 0.055), (0.0, 0.055)], "M_tea", base=cp, axis=UP, segments=40)
tea_obj = tea.finish()

# 펼쳐서 엎어 둔 책: 책등이 위, 두 쪽이 탁자에 기댄다
book = geo.Part("TABLE_book", col, troot, seed=523)
bw_, bd_, bt_ = 0.100, 0.155, 0.009
ang = math.radians(13)
bc = V3(0.065, TOP + bw_ * math.sin(ang) + bt_ * 1.15, 0.090)
rot = Matrix.Rotation(math.radians(35), 3, "Z")
for s_ in (-1, 1):
    U = rot @ Vector((s_ * math.cos(ang), 0, -math.sin(ang)))
    Vd = rot @ Vector((0, -1, 0))
    W = U.cross(Vd).normalized()
    if W.z < 0:
        W = -W
    o = bc - Vd * (bd_ / 2)
    book.block(o - W * 0.0012, U, Vd, W, (bw_, bd_, 0.0012), "M_book_b")  # 표지 (위)
    book.block(o - W * (bt_ + 0.0012) + U * 0.002 + Vd * 0.003, U, Vd, W, (bw_ - 0.004, bd_ - 0.006, bt_),
               "M_paper")
book.tube([bc - rot @ Vector((0, -1, 0)) * (bd_ / 2) + UP * 0.001, bc + rot @ Vector((0, -1, 0)) * (bd_ / 2) + UP * 0.001],
          0.004, "M_book_b", sides=8, caps=True)
book_obj = book.finish()
lib.add_bevel(book_obj, width=0.0006, segments=1)

# ---------------------------------------------------------------- 검사: 홈 화면에서 어디까지 걸리나
scene = bpy.context.scene
bpy.context.view_layer.update()
cam = bpy.data.objects["CAM_home"]
xs = []
for o in (frame_obj, cush_obj, blanket, table_obj, tea_obj):
    vs = o.data.vertices
    for i in range(0, len(vs), max(1, len(vs) // 400)):
        c = world_to_camera_view(scene, cam, o.matrix_world @ vs[i].co)
        if c.z > 0 and 0 <= c.y <= 1 and c.x >= -0.05:
            xs.append(c.x)
print("lounge ok", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons)
                    for o in (frame_obj, cush_obj, blanket, table_obj, tea_obj, book_obj)},
      "home frame max x:", round(max(xs), 3) if xs else None)
