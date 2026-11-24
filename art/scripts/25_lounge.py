"""라운지 의자와 협탁 (핵심 실내 소품): 왼쪽 뒤 모서리, 살창 앞.

- 의자: 참나무 틀(가는 다리, 넓고 둥근 팔걸이, 뒤로 누운 등받이 틀), 가죽 방석 2개(파이핑, 부푼 면, 앉은 자국, 단추).
  왼쪽(+x) 팔걸이에 울 담요를 걸친다. 걸친 단면에 주름을 넣어 바로 만들고, 방석 위 부분은 방석 면에 붙인다.
- 협탁: 참나무 원탁, 다리 셋과 둥근 가로대. 위에 찻주전자(대나무 손잡이), 찻잔, 펼쳐서 엎어 둔 책.
좌표: LOUNGE_root(의자 아래 바닥 가운데, 앉는 사람이 +z를 본다) 기준 three 좌표. DESK 컬렉션에 넣는다.
20_desk.py 다음에 실행한다 (DESK 컬렉션을 비우지 않는다).
"""

import math

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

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
def drape_blanket(cushion):
    """울 담요를 왼쪽(+x, 앉는 사람 기준) 팔걸이에 걸친다. 걸친 모양을 바로 만든다 (옷감 시뮬레이션을 쓰지 않는다).

    단면: 안쪽 끝은 방석 위에 눕고, 방석에서 팔걸이 안쪽 모서리까지 곧게 올라가 팔걸이 위를 덮고, 바깥쪽은 수직으로
    늘어진다. 모서리는 두꺼운 울답게 둥글게 꺾는다. 방석 위에 누운 부분은 방석 면(돔, 앉은 자국)에 레이캐스트로 붙인다.
    주름: 팔걸이 위는 눌려서 없고, 바깥으로 늘어진 쪽은 아래로 갈수록 깊어지고(천이 퍼진다), 안쪽으로 내려오는 면은 얕게,
    방석 위는 위로만 부푸는 부드러운 둔덕. 파장이 다른 사인 셋을 길이 방향으로 조금씩 비틀어 나란한 골판지 모양을 피한다.

    옷감 시뮬레이션은 두 번 실패했다 (11-23): 평평하게 펼쳐 떨어뜨리면 바깥쪽이 진자처럼 흔들려 팔걸이 아래로 휘감겨
    안쪽으로 들어갔고, 걸친 모양에서 시작해도 방석 근처(1cm 남짓)에서 충돌 반발이 천을 옆으로 계속 밀어 방석 위 부분이
    팔걸이 쪽으로 기어가 구겨졌다 (중력·마찰을 꺼도 같다. 충돌체가 없으면 멈춘다).
    """
    L_, W_ = 0.95, 0.48  # 담요 길이(팔걸이를 가로질러), 접은 폭(팔걸이 방향)
    nx, ny = 64, 30
    c = 0.006  # 천 가운데 면과 닿는 면 사이 (Solidify 두께 7mm의 반 + 여유)
    x_in, x_out = XS - 0.036 - c, XS + 0.036 + c  # 팔걸이 안쪽·바깥 면 (팔걸이 반폭 0.036)
    z_top = ARM_Y1 + c
    # 굽은 반지름: 팔걸이 모서리는 베벨(4mm)과 같은 중심으로 돌아 어디서나 c만큼 떨어진다. 방석에 닿는 곳은 느슨하게
    R_ARM, R_SEAT = c + 0.004, 0.045
    D_OUT = 0.40  # 바깥으로 늘어지는 길이 (팔걸이 모서리 아래부터. 바닥에서 약 13cm 위에서 끝난다)
    top_half = x_out - R_ARM - XS  # 팔걸이 위 가운데에서 모서리 굽음까지
    arc_arm = R_ARM * math.pi / 2
    edge = top_half + arc_arm  # 팔걸이 위(굽음 포함)의 반 길이
    s_c = L_ - (edge + D_OUT)  # 안쪽 끝에서 팔걸이 위 가운데까지의 길이
    FOLDS = ((0.17, 1.0, 0.4, 2.5), (0.105, 0.5, 2.1, -4.0), (0.26, 0.7, 4.0, 1.5))  # (파장, 세기, 위상, 비틀림 rad/m)
    f_norm = sum(a for _, a, _, _ in FOLDS)
    dg = bpy.context.evaluated_depsgraph_get()
    cush_bvh = BVHTree.FromObject(cushion.evaluated_get(dg), dg)  # 방석은 담요와 같은 부모, 같은 자리

    def smooth(e0, e1, x):
        t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
        return t * t * (3 - 2 * t)

    def seat_top(zt):
        """방석 윗면 높이 어림 (앞이 높다. 재 보면 뒤 0.35, 가운데 0.366, 앞 0.385) + 띄움. 단면을 잡는 데만 쓴다"""
        return 0.366 + 0.085 * zt + c

    def walk(segs, d):
        """segs: 이어진 선분·호. d만큼 간 자리 (x, z). 마지막 조각은 끝없이 늘인다"""
        for i, sg in enumerate(segs):
            last = i == len(segs) - 1
            if sg[0] == "line":
                _, p, dv, ln = sg
                if d <= ln or last:
                    return (p[0] + dv[0] * d, p[1] + dv[1] * d)
                d -= ln
            else:
                _, ctr, r, a0, a1 = sg
                ln = r * abs(a1 - a0)
                if d <= ln or last:
                    a = a0 + (a1 - a0) * d / ln
                    return (ctr[0] + r * math.cos(a), ctr[1] + r * math.sin(a))
                d -= ln
        raise AssertionError

    out_segs = [
        ("line", (XS, z_top), (1, 0), top_half),
        ("arc", (x_out - R_ARM, z_top - R_ARM), R_ARM, math.pi / 2, 0.0),
        ("line", (x_out, z_top - R_ARM), (0, -1), 1.0),
    ]

    def in_segs(zs):
        drop = (z_top - R_ARM) - (zs + R_SEAT)
        return [
            ("line", (XS, z_top), (-1, 0), XS - (x_in + R_ARM)),
            ("arc", (x_in + R_ARM, z_top - R_ARM), R_ARM, math.pi / 2, math.pi),
            ("line", (x_in, z_top - R_ARM), (0, -1), drop),
            ("arc", (x_in - R_SEAT, zs + R_SEAT), R_SEAT, 0.0, -math.pi / 2),
            ("line", (x_in - R_SEAT, zs), (-1, 0), 1.0),
        ], drop

    def centre(sp, zs):
        """sp: 팔걸이 위 가운데에서 바깥쪽(+)으로 잰 길이. 단면 위 자리 (x, z)"""
        if sp >= 0:
            return walk(out_segs, sp)
        return walk(in_segs(zs)[0], -sp)

    def place(s, y):
        """s: 안쪽 끝에서 담요 길이 방향 거리, y: 폭 방향 (Blender y, 가운데 0). 자리 (Blender 로컬)"""
        sp = s - s_c
        yb = y - 0.02  # 담요 가운데가 2cm 앞
        zs = seat_top(-yb)
        x, z = centre(sp, zs)
        eps = 0.002
        xa, za = centre(sp - eps, zs)
        xb, zb = centre(sp + eps, zs)
        tx, tz = xb - xa, zb - za
        ln = math.hypot(tx, tz)
        nx_, nz_ = -tz / ln, tx / ln  # 천의 바깥쪽 (팔걸이 위에서는 위, 바깥 늘어짐에서는 +x, 방석 위에서는 위)
        f = sum(a * math.sin(2 * math.pi * y / lam + ph + tw * sp) for lam, a, ph, tw in FOLDS) / f_norm
        if sp > 0:  # 바깥: 모서리에서 6cm 지나 주름이 생기고 아래로 갈수록 깊어진다. 끝이 조금 벌어진다
            t = min(1.0, max(0.0, sp - edge) / D_OUT)
            amp = smooth(0.0, 0.06, sp - edge) * (0.005 + 0.032 * t ** 1.3)
            return Vector((x + nx_ * amp * f + 0.012 * t * t, yb, z + nz_ * amp * f))
        _, drop = in_segs(zs)
        u = -sp - edge  # 안쪽 모서리부터 잰 길이
        u_seat = u - drop - R_SEAT * math.pi / 2  # 방석 위에 누운 길이
        # 안쪽으로 내려오는 면: 얕은 주름, 가운데가 방석 쪽으로 조금 처진다
        hang = smooth(0.0, 0.05, u) * 0.006 * f + 0.008 * math.sin(math.pi * min(1.0, max(0.0, u / drop)))
        w = smooth(-0.03, 0.04, u_seat)  # 0: 매달림, 1: 방석 위에 누움
        lie = (0.003 + 0.016 * smooth(0.0, 0.15, u_seat)) * 0.5 * (1 + f)  # 방석 위: 위로만 부푼다
        disp = (1 - w) * hang + w * lie
        p = Vector((x + nx_ * disp, yb, z + nz_ * disp))
        if w > 0:  # 방석 면에 붙인다 (어림한 높이 zs 대신 실제 면 + c)
            hit = cush_bvh.ray_cast(Vector((x, yb, zs + 0.06)), Vector((0, 0, -1)), 0.2)[0]
            if hit is not None:
                p.z += w * (hit.z + c - zs)
        return p

    bm = bmesh.new()
    uvl = bm.loops.layers.uv.verify()
    bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=0.5, calc_uvs=True)
    for f in bm.faces:
        for lo in f.loops:
            u, v = lo[uvl].uv
            lo[uvl].uv = (u * L_, v * W_)
    for v in bm.verts:
        v.co = place((v.co.x + 0.5) * L_, v.co.y * W_)
    me = bpy.data.meshes.new("LOUNGE_blanket")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(geo.placeholder("M_wool"))
    obj = lib.new_object("LOUNGE_blanket", me, col, root)
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.007
    sol.offset = 0.0
    sub = obj.modifiers.new("Subdivision", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    lib.shade_smooth(obj)
    return obj


blanket = drape_blanket(cush_obj)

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
