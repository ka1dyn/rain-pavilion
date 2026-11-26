"""실내 소품 (11-26): 나무 상자 선반(LP·책·작은 화분), 망원경(Sketchfab 모델), 입구 코이어 발매트.
11-26 (2): 소품이 너무 많아 사용자가 몬스테라·이젤과 캔버스·우산·장화를 지우고 망원경·발매트 자리를 옮겼다 (params.py).

ROOM 컬렉션(room.glb)에 넣는다. 라운지 의자·협탁(25_lounge.py)과 같은 컬렉션이고, 이 스크립트는 ROOM_ 객체만 지우고 다시 만든다.
자리는 params.py (정자 로컬). 소품마다 빈 객체(ROOM_*_root)를 PAV_root에 붙이고, 그 안의 three 좌표로 적는다.
- 홈 화면에 걸리지 않게 둔다. 끝에서 lib.report_home_view로 확인한다 (가로세로비 2.0·2.4, 포인터 시차 ±5cm).
  홈 카메라는 정자 안 앞 오른쪽(약 0.70, 1.21, 높이 1.51)에 서서 책상을 본다. 카메라보다 뒤(입구 쪽)는 안 보이고,
  카메라 앞쪽은 양옆이라도 화면 아래 경계(카메라에서 멀수록 낮다)보다 높으면 걸린다.
- 앞쪽 가운데는 기본 탐험 각도에서 책상·맥북을 가리지 않게 낮은 것만 둔다. 키 큰 것(망원경)은 옆에 둔다.
- 실제 조명은 넣지 않는다. 재질은 앱(materials.ts)이 M_* 이름을 보고 만든다 (가져온 모델도 재질을 M_*로 바꾼다).
- 맞닿는 면은 조금씩 띄운다 (같은 평면에서 겹치는 면은 화면에서 깜빡인다).
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import geo
import lib
import params as P
import plants
from lib import V3

col = lib.collection("ROOM")
for o in [o for o in bpy.data.objects if o.name.startswith("ROOM_")]:
    bpy.data.objects.remove(o, do_unlink=True)
lib.purge_orphan_meshes()
pav = bpy.data.objects["PAV_root"]
Z = V3(0, 0, 1)
made = []


def root(name, pos, rot_deg=0.0, y=P.DECK_TOP):
    """정자 로컬 (x, z)에 놓인 소품 자리. rot_deg: three y축 회전 (+z가 +x 쪽으로 돈다)"""
    return lib.empty(name, col, V3(pos[0], y, pos[1]), math.radians(rot_deg), parent=pav)


def done(part, bevel=0.0, segments=1, smooth=None):
    obj = part.finish(smooth=smooth)
    if bevel:
        lib.add_bevel(obj, width=bevel, segments=segments)
    made.append(obj)
    return obj


def new_verts(part, before):
    return [v for v in part.bm.verts if v not in before]


def rrect(hx, hz, r, n=4):
    """모서리 둥근 직사각형 [(x, z)]"""
    pts = []
    for cx, cz, a0 in ((hx - r, -hz + r, -90), (hx - r, hz - r, 0), (-hx + r, hz - r, 90), (-hx + r, -hz + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def slab(part, outline, y0, y1, mat, cx=0.0, cz=0.0):
    """평면 윤곽 [(x, z)] (three, 가운데 (cx, cz))를 y0~y1로 세운 판. UV는 상자 투영 (미터)"""
    n = len(outline)
    verts = [V3(cx + x, y0, cz + z) for x, z in outline] + [V3(cx + x, y1, cz + z) for x, z in outline]
    faces = [list(range(n - 1, -1, -1)), list(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j, n + i])
    _, fs = part.faces(verts, faces, mat)
    bmesh.ops.recalc_face_normals(part.bm, faces=fs)
    return fs


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


# ================================================================ 나무 상자 선반: 왼쪽 앞 칸 끝, 트인 면이 정자 안쪽(+x)
# 사과 상자를 옆으로 눕혀 쌓았다 (아래 2개 + 위 1개는 두 상자 이음매에 걸친다). 원래 바닥(판 3장)이 뒤, 원래 긴 옆판(2장씩)이
# 위·아래, 짧은 끝판(통판)이 양 끝. 뿌리(ROOM_crates_root) = 뒤 바닥 시작 모서리
cp = P.CRATES
CL, CD, CH = cp["len"], cp["depth"], cp["h"]
T_END, T_SLAT, GAP = 0.016, 0.011, 0.018
croot = root("ROOM_crates_root", (cp["x_back"], cp["z0"]))
crates = geo.Part("ROOM_crates", col, croot, seed=611)


def crate(part, ox, oy, oz):
    x0, x1, y0, y1, z0, z1 = ox, ox + CD, oy, oy + CH, oz, oz + CL
    for za, zb in ((z0, z0 + T_END), (z1 - T_END, z1)):  # 끝판
        part.box3(x0, x1, y0, y1, za, zb, "M_crate", long="y")
    zi0, zi1 = z0 + T_END + 0.0006, z1 - T_END - 0.0006
    hs = (CH - 2 * GAP) / 3
    for k in range(3):  # 뒤 판
        ya = y0 + k * (hs + GAP)
        part.box3(x0 + 0.0008, x0 + T_SLAT, ya, ya + hs, zi0, zi1, "M_crate", long="z")
    w = (CD - T_SLAT - GAP) / 2
    for ya, yb in ((y0 + 0.0006, y0 + T_SLAT), (y1 - T_SLAT, y1 - 0.0006)):  # 위·아래 판
        for k in range(2):
            xa = x0 + T_SLAT + 0.0006 + k * (w + GAP)
            part.box3(xa, xa + w, ya, yb, zi0, zi1, "M_crate", long="z")


crate(crates, 0.0, 0.0, 0.0)
crate(crates, 0.0, 0.0, CL + 0.012)
C_TOP = (0.010, CH + 0.002, CL * 0.5 + 0.006)  # 위 상자 (뒤 바닥 시작 모서리)
crate(crates, *C_TOP)
done(crates, bevel=0.0015)

things = geo.Part("ROOM_crate_things", col, croot, seed=612)
rng = random.Random(613)
Y_IN = T_SLAT + 0.0015  # 아래 상자 바닥 판 위
# 아래 왼쪽 상자: LP 11장이 다 같이 조금 기울어 서 있다. 한 장은 검은 판이 앞(+x)으로 반쯤 나왔다
LP = 0.314
lp_mats = ["M_lp_a", "M_lp_b", "M_lp_c", "M_lp_b", "M_lp_a", "M_lp_c"]
z = T_END + 0.010
xb = T_SLAT + 0.004
for k in range(11):
    t = rng.uniform(0.0035, 0.0055)
    before = set(things.bm.verts)
    things.box3(xb, xb + LP, Y_IN, Y_IN + LP, z, z + t, lp_mats[k % len(lp_mats)], long="x")
    if k == 6:
        things.cone(V3(xb + LP * 0.5 + 0.085, Y_IN + LP * 0.5, z + t + 0.0008), Z, 0.150, 0.150, 0.0016, "M_vinyl",
                    segments=40)
    lean = math.radians(4.0 + rng.uniform(-1.0, 1.0))
    bmesh.ops.rotate(things.bm, verts=new_verts(things, before), cent=V3(0, Y_IN, z + t / 2),
                     matrix=Matrix.Rotation(lean, 3, "X"))
    z += t + rng.uniform(0.009, 0.013)
# 아래 오른쪽 상자: 책이 등을 앞(+x)으로 하고 서 있다. 끝의 한 권은 비스듬히 기댄다
book_mats = ["M_book_a", "M_book_c", "M_book_b", "M_book_d", "M_book_c", "M_book_a", "M_book_d", "M_book_b"]
END_IN = 2 * CL + 0.012 - T_END  # 오른쪽 상자 끝판 안쪽 면
z = CL + 0.012 + T_END + 0.006
k = 0
while z < END_IN - 0.105:
    t = rng.uniform(0.018, 0.040)
    h = rng.uniform(0.19, 0.28)
    d = rng.uniform(0.14, 0.20)
    xf = CD - rng.uniform(0.035, 0.06)
    things.box3(xf - d, xf, Y_IN, Y_IN + h, z, z + t, book_mats[k % len(book_mats)], long="y", top="M_paper")
    z += t + rng.uniform(0.0008, 0.002)
    k += 1
# 끝의 한 권은 끝판 쪽 밑 모서리를 축으로 기울어 선 책들에 기댄다
LB_H, LB_T = 0.235, 0.026
lz1 = END_IN - 0.004
lz0 = lz1 - LB_T
lean = math.asin(min(0.45, max(0.0, (lz0 - z - 0.002) / LB_H)))
before = set(things.bm.verts)
things.box3(CD - 0.24, CD - 0.05, Y_IN, Y_IN + LB_H, lz0, lz1, "M_book_b", long="y", top="M_paper")
bmesh.ops.rotate(things.bm, verts=new_verts(things, before), cent=V3(0, Y_IN, lz1), matrix=Matrix.Rotation(
    -lean, 3, "X"))
# 위 상자: 눕힌 책 세 권 (안쪽 끝). 표지 두 장과 책등 사이에 종이 묶음
cx0, cy0, cz0 = C_TOP
yb = cy0 + T_SLAT + 0.0015
for (bw, bd, bt, rot, mat) in ((0.22, 0.15, 0.030, 3, "M_book_d"), (0.20, 0.14, 0.024, -5, "M_book_a"),
                               (0.17, 0.12, 0.020, 8, "M_book_c")):
    before = set(things.bm.verts)
    bx, bz = cx0 + T_SLAT + 0.012 + bd / 2, cz0 + CL - T_END - 0.012 - bw / 2
    xa, xb2, za, zb = bx - bd / 2, bx + bd / 2, bz - bw / 2, bz + bw / 2
    things.box3(xa, xb2, yb, yb + 0.0025, za, zb, mat, long="z")  # 아래 표지
    things.box3(xa, xb2, yb + bt - 0.0025, yb + bt, za, zb, mat, long="z")  # 위 표지
    things.box3(xa, xa + 0.003, yb + 0.0025, yb + bt - 0.0025, za, zb, mat, long="z")  # 책등 (안쪽)
    things.box3(xa + 0.0035, xb2 - 0.003, yb + 0.0026, yb + bt - 0.0026, za + 0.003, zb - 0.003, "M_paper", long="z")
    bmesh.ops.rotate(things.bm, verts=new_verts(things, before), cent=V3(bx, yb, bz),
                     matrix=Matrix.Rotation(math.radians(rot), 3, "Z"))
    yb += bt + 0.0008
done(things, bevel=0.0008)
# 위 상자 앞쪽의 작은 스킨답서스: 화분을 상자 앞 끝에 두어 줄기가 앞 판을 넘은 뒤 아래 상자 앞으로 늘어진다
c_pothos, c_pothos_leaves = plants.pothos(
    "ROOM_crate_pothos", col, croot, (cx0 + 0.27, cy0 + T_SLAT + 0.0015, cz0 + 0.12), seed=614,
    pot_size=(0.040, 0.052, 0.088), leaf_size=(0.045, 0.068), spacing=(0.024, 0.034), pot_mat="M_terracotta",
    stems=[(0, 0.040, 0.17, 0.22), (22, 0.040, 0.16, 0.27), (-28, 0.040, 0.15, 0.18), (95, 0.075, 0.02, 0.01),
           (200, 0.065, 0.03, 0.012)], stem_r=0.0026, rim=0.014)
made += [c_pothos, c_pothos_leaves]

# ================================================================ 망원경: 트인 오른쪽 (Sketchfab 모델)
# "Telescope" by Francesco Coldesina (https://sketchfab.com/3d-models/telescope-7220b6283360440fbbf8ccff08e25a7f, CC BY 4.0).
# 1k 텍스처판(telescope_1k.glb)을 art/import/에 둔다 (git 제외, 사이트에서 받는다). 탐험 화면에서만 작게 보여 2k는 쓰지 않는다.
# 가져와서 변환을 메시에 적용하고, 바닥 가운데를 원점으로 옮기고, 높이를 맞추고, 경통(원본 +Y)이 정자 밖(+x)에서
# +z로 az_deg 돈 쪽(오른쪽 가운데 기둥을 피한다)을 보게 돌린다. 면은 Decimate 0.35로 줄인다 (삼각형 약 3.1만 -> 1.1만).
# 재질은 M_telescope 자리 표시로 바꿔 텍스처를 GLB에 넣지 않는다. 앱은 기본색만 KTX2로 쓴다
# (public/textures/scene/telescope.ktx2, scripts/build-telescope-texture.mjs). 금속·거칠기 맵은 쓰지 않는다 (PBR을 쓰지 않는다)
TEL_SRC = os.path.join(lib.ART, "import", "telescope_1k.glb")
tp = P.TELESCOPE
troot = root("ROOM_telescope_root", tp["pos"])
objs0, mats0, imgs0 = set(bpy.data.objects), set(bpy.data.materials), set(bpy.data.images)
bpy.ops.import_scene.gltf(filepath=TEL_SRC)
imported = [o for o in bpy.data.objects if o not in objs0]
src = next(o for o in imported if o.type == "MESH")
tel_me = src.data
tel_me.transform(src.matrix_world)
for o in imported:
    bpy.data.objects.remove(o, do_unlink=True)
for m in [m for m in bpy.data.materials if m not in mats0]:
    bpy.data.materials.remove(m)
for im in [i for i in bpy.data.images if i not in imgs0]:
    bpy.data.images.remove(im)
tel_me.name = "ROOM_telescope"
xs = [v.co.x for v in tel_me.vertices]
ys = [v.co.y for v in tel_me.vertices]
zs = [v.co.z for v in tel_me.vertices]
k = tp["height"] / (max(zs) - min(zs))
tel_me.transform(Matrix.Rotation(math.radians(-90 - tp["az_deg"]), 4, "Z") @ Matrix.Scale(k, 4) @ Matrix.Translation(
    Vector((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, -min(zs)))))
tel_me.materials.clear()
tel_me.materials.append(geo.placeholder("M_telescope"))
tel = lib.new_object("ROOM_telescope", tel_me, col, troot)
dec = tel.modifiers.new("Decimate", "DECIMATE")
dec.ratio = 0.35
dec.use_collapse_triangulate = True
made.append(tel)

# ================================================================ 코이어 발매트: 입구 안쪽
dm = P.DOORMAT
droot = root("ROOM_doormat_root", dm["pos"])
mat_ = geo.Part("ROOM_doormat", col, droot, seed=661)
slab(mat_, rrect(dm["w"] / 2, dm["d"] / 2, 0.035, n=4), 0.0, dm["t"], "M_coir")
done(mat_, bevel=0.005, segments=2)

# ================================================================ 검사
bpy.context.view_layer.update()
inv = pav.matrix_world.inverted()
for o in made:
    ws = [inv @ (o.matrix_world @ v.co) for v in o.data.vertices]
    xs, ys, zs = [w.x for w in ws], [w.z for w in ws], [-w.y for w in ws]
    print(f"  {o.name}: x {min(xs):.2f}~{max(xs):.2f}  y {min(ys):.2f}~{max(ys):.2f}  z {min(zs):.2f}~{max(zs):.2f}"
          f"  tris {tri_count(o)}")
dg = bpy.context.evaluated_depsgraph_get()
print("  telescope tris after decimate:", tri_count(tel.evaluated_get(dg)))
lib.report_home_view(made, "room")
print("room ok", sum(tri_count(o) for o in made), "tris")
