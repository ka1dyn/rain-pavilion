"""모던 목조 정자 (상세 모델).

- 데크: 액자식 둘레 판(모서리 45° 맞춤), 안쪽 판(장선 위에서 엇갈린 이음매), 스테인리스 나사, 장선
- 계단: 윗면이 평평한 자연석 한 장
- 탄화목 틀: 기둥(강철 받침 위로 띄움), 처마 보·용마루 보(보머리), 평보 + 왕대공 + ㅅ자보 트러스 3개,
  45° 버팀대, 처마·박공 띠장, 데크 가림판, 왼쪽 옆벽 살창, 뒤 박공 살
- 서까래(흰 참나무), V홈 천장 판(편백), 징크 지붕(접은 이음매, 처마 접힘, 박공 덮개, 용마루 덮개)
- 강철 철물: 기둥 받침, 핀, 볼트, 트러스 띠쇠

모든 치수는 params.py. 좌표는 정자 로컬 three 좌표로 적고 PAV_root(월드 위치·회전)에 붙인다.
"""

import math
import random

import bmesh

import geo
import lib
import params as P
from lib import V3

col = lib.collection("PAVILION")
lib.clear_collection(col)
cx, cz = lib.pav_center()
root = lib.empty("PAV_root", col, V3(cx, 0, cz), lib.PAV_ROT)

pitch = math.radians(P.PITCH_DEG)
TAN, COS, SIN = math.tan(pitch), math.cos(pitch), math.sin(pitch)
y_top = P.y_top
UP = V3(0, 1, 0)
X = V3(1, 0, 0)
Z = V3(0, 0, 1)


# ---------------------------------------------------------------- 경사면 도우미
def slope_pt(h, off):
    """수평 거리 h의 서까래 윗면 점에서 경사면에 수직으로 off만큼 위 -> (h, y)"""
    return h + SIN * off, y_top(h) + COS * off


def plumb_pt(h, off):
    """서까래 윗면과 평행하게 off(경사면에 수직)만큼 띄운 선이 수평 거리 h와 만나는 점 -> (h, y)"""
    return h, y_top(h) + off / COS


def slope_member(part, side, a, b, z0, z1, top_off, depth, mat, cuts=("plumb", "plumb"), **kw):
    """경사를 따르는 부재. a~b = 수평 거리(|x|), z0~z1 = three z, top_off = 서까래 윗면에서 부재 윗면까지
    (경사면에 수직, 위가 +), depth = 경사면에 수직인 두께. cuts: 두 끝을 수직(plumb)/직각(square)으로 자른다"""

    def end(h, cut):
        f = plumb_pt if cut == "plumb" else slope_pt
        return f(h, top_off), f(h, top_off - depth)

    corners = {}
    for i, (top, bot) in enumerate((end(a, cuts[0]), end(b, cuts[1]))):
        for j, z in enumerate((z0, z1)):
            corners[(i, j, 0)] = V3(side * bot[0], bot[1], z)
            corners[(i, j, 1)] = V3(side * top[0], top[1], z)
    axes = (V3(side * COS, -SIN, 0), Z, V3(side * SIN, COS, 0))
    return part.hexa(corners, axes, mat, **kw)


def slope_path(side, hs, off, z):
    """경사면 위 점들 (서까래 윗면에서 off 위, z 고정) -> Blender 좌표"""
    out = []
    for h in hs:
        x, y = slope_pt(h, off)
        out.append(V3(side * x, y, z))
    return out


def slope_normal(side):
    return V3(side * SIN, COS, 0)


def to_three(side, pts_hy):
    """(수평 거리, y) 단면 -> three (x, y). 왼쪽(-x)은 거울이라 순서를 뒤집어 반시계 방향을 지킨다"""
    out = [(side * h, y) for h, y in pts_hy]
    return out if side > 0 else list(reversed(out))


def along_z(z0, z1):
    return [V3(0, 0, z0), V3(0, 0, z1)]


def prism_zy(part, poly_zy, x0, x1, mat):
    """옆모습 (z, y) 다각형을 x0~x1 두께로 민 각재 (보머리가 있는 보). 결은 z 방향"""
    n = len(poly_zy)
    verts = [V3(x0, y, z) for z, y in poly_zy] + [V3(x1, y, z) for z, y in poly_zy]
    faces = [list(range(n)), list(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j, n + i])
    _, made = part.faces(verts, faces, mat, grain=Z)
    bmesh.ops.recalc_face_normals(part.bm, faces=made)
    return made


# ---------------------------------------------------------------- 데크
def build_deck():
    deck = geo.Part("PAV_deck", col, root, seed=11)
    scr = geo.Part("PAV_screws", col, root, seed=12)
    rng = random.Random(5)
    T, g, bw = P.BOARD_T, P.BOARD_GAP, P.BOARD_W
    hx, hz, top = P.DECK_HX, P.DECK_HZ, P.DECK_TOP
    mg = 0.0035  # 맞춤 모서리 틈

    def plank(quad, y0, y1, grain):
        """평면 사각형 quad = [(x, z)] 네 점 (i 방향 = 결: 0->1, j: 0->3)을 y0~y1 두께로 세운다"""
        a, b, c, d = quad
        corners = {}
        for k, y in enumerate((y0, y1)):
            corners[(0, 0, k)] = V3(a[0], y, a[1])
            corners[(1, 0, k)] = V3(b[0], y, b[1])
            corners[(1, 1, k)] = V3(c[0], y, c[1])
            corners[(0, 1, k)] = V3(d[0], y, d[1])
        gv = V3(*grain)
        deck.hexa(corners, (gv, UP.cross(gv), UP), "M_deck")

    def screw(x, z, y):
        scr.screw(V3(x, y, z), UP, "M_stainless")

    # 둘레 판: 앞뒤(x 방향 결)와 옆(z 방향 결). 안쪽 선과 바깥 선의 길이가 달라 모서리가 45°로 맞물린다
    for sz in (-1, 1):
        dy = rng.uniform(-0.0006, 0.0006)
        zo, zi = sz * hz, sz * (hz - bw)
        plank([(-(hx - bw) + mg, zi), ((hx - bw) - mg, zi), (hx - mg, zo), (-hx + mg, zo)], top - T + dy, top + dy,
              (1, 0, 0))
        for k in range(9):
            for dz in (-0.04, 0.04):
                screw(-1.6 + 0.4 * k, sz * (hz - bw / 2) + dz, top + dy)
    for sx in (-1, 1):
        dy = rng.uniform(-0.0006, 0.0006)
        xo, xi = sx * hx, sx * (hx - bw)
        plank([(xi, -(hz - bw) + mg), (xi, (hz - bw) - mg), (xo, hz - mg), (xo, -hz + mg)], top - T + dy, top + dy,
              (0, 0, 1))
        for zj in P.JOIST_Z:
            for dx in (-0.04, 0.04):
                screw(sx * (hx - bw / 2) + dx, zj, top + dy)

    # 안쪽 판: 폭이 조금씩 다르고, 판마다 이음매 하나가 장선 위에서 엇갈린다
    fx0, fx1 = -(hx - bw - g), hx - bw - g
    fz0, fz1 = -(hz - bw - g), hz - bw - g
    n = P.FIELD_BOARDS
    widths = [1 + rng.uniform(-0.035, 0.035) for _ in range(n)]
    scale = (fx1 - fx0 - (n - 1) * g) / sum(widths)
    joists = P.JOIST_Z
    x = fx0
    for i in range(n):
        x0, x1 = x, x + widths[i] * scale
        x = x1 + g
        cut = joists[1 + (i * 3) % (len(joists) - 2)]
        for za, zb in ((fz0, cut - g / 2), (cut + g / 2, fz1)):
            dy = rng.uniform(-0.0008, 0.0008)
            plank([(x0, za), (x0, zb), (x1, zb), (x1, za)], top - T + dy, top + dy, (0, 0, 1))
            for zj in joists:
                if za + 0.04 < zj < zb - 0.04:
                    for xs in (x0 + 0.022, x1 - 0.022):
                        screw(xs, zj, top + dy)
            for ze in (za + 0.024, zb - 0.024):
                for xs in (x0 + 0.022, x1 - 0.022):
                    screw(xs, ze, top + dy)

    # 장선: 판 틈으로 보인다
    for zj in joists:
        deck.box3(-hx + 0.09, hx - 0.09, top - T - P.JOIST_H, top - T - 0.0008, zj - P.JOIST_W / 2,
                  zj + P.JOIST_W / 2, "M_deck", long="x")
    deck_obj = deck.finish()
    lib.add_bevel(deck_obj, width=0.0025, segments=2)
    return deck_obj, scr.finish()


# ---------------------------------------------------------------- 계단 돌
def build_step():
    terrain = lib.Terrain()
    s = P.STEP
    mx, mz = (s["x0"] + s["x1"]) / 2, (s["z0"] + s["z1"]) / 2
    w, d = s["x1"] - s["x0"], s["z1"] - s["z0"]
    hs = []
    for ax in (-0.5, 0, 0.5):
        for az in (-0.5, 0, 0.5):
            wx, wz = lib.pav_to_world(mx + ax * w, mz + az * d)
            hs.append(terrain.height(wx, wz))
    bot = min(hs) - 0.07
    top = s["top"]
    part = geo.Part("PAV_step", col, root, seed=61)
    part.rock(V3(mx, (top + bot) / 2, mz), (w, d, top - bot), "M_stone", seed=3, res=0.014, round_xy=0.06,
              round_z=0.018, outline=0.07, bump=0.012, freq=5.0, top_dome=0.005, chip=0.38, chip_depth=0.028,
              taper=0.10, rot=math.radians(-3))
    return part.finish()


# ---------------------------------------------------------------- 철물
def post_base(st, x, z):
    """강철 받침: 바닥판(나사 4개) + 기둥 밑으로 들어가는 날개판 + 관통 볼트 2개"""
    p = P.BASE_PLATE / 2
    top = P.DECK_TOP
    st.box3(x - p, x + p, top - 0.001, top + P.BASE_T, z - p, z + p, "M_steel_black", long="x")
    st.box3(x - 0.004, x + 0.004, top + P.BASE_T, P.POST_BOTTOM + 0.10, z - 0.045, z + 0.045, "M_steel_black",
            long="y")
    for dx in (-1, 1):
        for dz in (-1, 1):
            st.screw(V3(x + dx * (p - 0.02), top + P.BASE_T, z + dz * (p - 0.02)), UP, "M_steel_black", d=0.010)
    for yb in (P.POST_BOTTOM + 0.035, P.POST_BOTTOM + 0.078):
        st.bolt(V3(x + P.POST / 2, yb, z), X, "M_steel_black", d=0.012)
        st.bolt(V3(x - P.POST / 2, yb, z), -X, "M_steel_black", d=0.012)


def truss_straps(st, z):
    """왕대공과 평보를 잇는 띠쇠 (트러스 앞뒤 면) + 볼트 4개"""
    yb, yt = P.POST_TOP + 0.05, P.BEAM_TOP + 0.16
    for face in (-1, 1):
        zf = z + face * P.TIE_W / 2
        z0, z1 = sorted((zf, zf + face * 0.006))
        st.box3(-0.025, 0.025, yb, yt, z0, z1, "M_steel_black", long="y")
        for yy in (P.POST_TOP + 0.09, P.BEAM_TOP - 0.05, P.BEAM_TOP + 0.05, P.BEAM_TOP + 0.12):
            st.bolt(V3(0, yy, zf + face * 0.006), V3(0, 0, face), "M_steel_black", d=0.012)


def brace(fr, st, px, pz, d):
    """기둥(px, pz)에서 d=(dx, dz) 방향 보 아래로 가는 45° 버팀대. 양 끝은 기둥과 보에 조금 묻힌다"""
    L, e = P.BRACE_LEG, 0.004
    w = P.BRACE_W / 2
    k = w * math.sqrt(2)
    fx, fz = px + d[0] * P.POST / 2, pz + d[1] * P.POST / 2  # 기둥 면
    n = (-d[1], d[0])  # 수평으로 버팀대에 수직

    def pt(t, y, s):
        return V3(fx + d[0] * t + n[0] * s, y, fz + d[1] * t + n[1] * s)

    yt = P.POST_TOP
    ends = {  # (축 방향 i, 가장자리 j) -> (t, y)
        (0, 0): (-e, yt - L - k - e), (0, 1): (-e, yt - L + k - e),
        (1, 0): (L + k + e, yt + e), (1, 1): (L - k + e, yt + e),
    }
    corners = {}
    for (i, j), (t, y) in ends.items():
        for kk, s in enumerate((-w, w)):
            corners[(i, j, kk)] = pt(t, y, s)
    axis = V3(d[0], 1, d[1]).normalized()
    fr.hexa(corners, (axis, V3(n[0], 0, n[1]), axis.cross(V3(n[0], 0, n[1]))), "M_charred")
    # 양 끝 볼트 (머리 쪽 + 너트 쪽)
    for s_ in (0.07, L - 0.07):
        t, y = s_, yt - L + s_
        for sgn in (-1, 1):
            c = pt(t, y, sgn * w)
            st.bolt(c, V3(n[0] * sgn, 0, n[1] * sgn), "M_steel_black", d=0.012)


def strut(fr, z, side):
    """빗대공: 왕대공 옆면 아래에서 ㅅ자보 아랫면으로 (P.STRUTS일 때만)"""
    a = (side * P.KING_D / 2 - side * 0.01, P.BEAM_TOP + 0.05)
    h = 0.48
    b = (side * h, plumb_pt(h, -P.PRINCIPAL_H)[1] + 0.01)
    ax = (b[0] - a[0], b[1] - a[1])
    ln = math.hypot(*ax)
    u = (ax[0] / ln, ax[1] / ln)
    nn = (-u[1], u[0])
    w = 0.04
    corners = {}
    for i, p in enumerate((a, b)):
        for j, s in enumerate((-w, w)):
            for kk, zz in enumerate((z - 0.04, z + 0.04)):
                corners[(i, j, kk)] = V3(p[0] + nn[0] * s, p[1] + nn[1] * s, zz)
    fr.hexa(corners, (V3(u[0], u[1], 0), V3(nn[0], nn[1], 0), Z), "M_charred")


# ---------------------------------------------------------------- 탄화목 틀
def build_frame():
    fr = geo.Part("PAV_frame", col, root, seed=21)
    st = geo.Part("PAV_steel", col, root, seed=22)
    rng = random.Random(23)
    h = P.POST / 2

    # 기둥 + 받침 + 보와 만나는 곳의 핀
    for sx in (-1, 1):
        for z in P.POST_ZS:
            x = sx * P.POST_X
            fr.box3(x - h, x + h, P.POST_BOTTOM, P.POST_TOP, z - h, z + h, "M_charred", long="y")
            post_base(st, x, z)
            for face in (-1, 1):
                for dz in (-0.03, 0.03):
                    st.dowel(V3(x + face * P.BEAM_W / 2, P.POST_TOP + 0.11, z + dz), V3(face, 0, 0), "M_steel_black")

    # 처마 보 (z 방향): 끝 기둥 밖으로 나간 끝은 아래 모서리를 비스듬히 깎는다
    ze = P.POST_Z + P.BEAM_OVERHANG
    y0, y1 = P.POST_TOP, P.BEAM_TOP
    poly = [(-ze + 0.13, y0), (ze - 0.13, y0), (ze, y0 + 0.09), (ze, y1), (-ze, y1), (-ze, y0 + 0.09)]
    for sx in (-1, 1):
        x = sx * P.POST_X
        prism_zy(fr, poly, x - P.BEAM_W / 2, x + P.BEAM_W / 2, "M_charred")

    # 용마루 보: 박공 끝까지. 보머리 모양은 처마 보와 같다
    zr = P.ROOF_GABLE_Z - 0.03
    yr0 = P.RIDGE_TOP - P.RIDGE_H
    poly = [(-zr + 0.12, yr0), (zr - 0.12, yr0), (zr, yr0 + 0.10), (zr, P.RIDGE_TOP), (-zr, P.RIDGE_TOP),
            (-zr, yr0 + 0.10)]
    prism_zy(fr, poly, -P.RIDGE_W / 2, P.RIDGE_W / 2, "M_charred")

    # 트러스 3개: 평보 + 왕대공 + ㅅ자보 (+ 빗대공)
    for z in P.TRUSS_Z:
        fr.box3(-P.POST_X + P.BEAM_W / 2, P.POST_X - P.BEAM_W / 2, P.POST_TOP, P.BEAM_TOP, z - P.TIE_W / 2,
                z + P.TIE_W / 2, "M_charred", long="x")
        fr.box3(-P.KING_D / 2, P.KING_D / 2, P.BEAM_TOP, yr0, z - P.KING_W / 2, z + P.KING_W / 2, "M_charred",
                long="y")
        for side in (-1, 1):
            # 처마 보 바깥면보다 2cm 더 나가게 끝낸다 (면이 겹치지 않게). 그 너머는 서까래 꼬리가 잇는다
            slope_member(fr, side, 0.0, P.POST_X + P.BEAM_W / 2 + 0.02, z - P.PRINCIPAL_W / 2, z + P.PRINCIPAL_W / 2,
                         0.0, P.PRINCIPAL_H, "M_charred")
            if P.STRUTS:
                strut(fr, z, side)
        truss_straps(st, z)

    # 버팀대 14개: 모서리 기둥은 안쪽 두 방향, 가운데 기둥은 앞뒤와 안쪽
    for sx in (-1, 1):
        x = sx * P.POST_X
        for z in P.POST_ZS:
            if z == 0.0:
                dirs = ((0, 1), (0, -1), (-sx, 0))
            else:
                dirs = ((0, -1 if z > 0 else 1), (-sx, 0))
            for d in dirs:
                brace(fr, st, x, z, d)

    # 처마 띠장 (세로판, 박공 띠장 사이)
    yt = plumb_pt(P.ROOF_EAVE_X, P.SHEATH_T)[1]
    for sx in (-1, 1):
        xo = sx * P.ROOF_EAVE_X
        xi = xo - sx * P.FASCIA_T
        fr.box3(min(xo, xi), max(xo, xi), yt - P.FASCIA_H, yt, -P.ROOF_GABLE_Z + P.FASCIA_T,
                P.ROOF_GABLE_Z - P.FASCIA_T, "M_charred", long="z")
    # 박공 띠장 (경사면을 따라, 용마루에서 수직으로 맞댄다)
    for z0, z1 in ((P.ROOF_GABLE_Z - P.FASCIA_T, P.ROOF_GABLE_Z), (-P.ROOF_GABLE_Z, -P.ROOF_GABLE_Z + P.FASCIA_T)):
        for side in (-1, 1):
            slope_member(fr, side, 0.0, P.ROOF_EAVE_X, z0, z1, P.SHEATH_T, 0.22, "M_charred")

    # 데크 아래 가림판 (데크 끝에서 6cm 들어가 그림자 줄을 만든다)
    inset = 0.06
    sk_b, sk_t = -0.13, P.DECK_TOP - P.BOARD_T - 0.001
    ex, ez = P.DECK_HX - inset, P.DECK_HZ - inset
    fr.box3(-ex, ex, sk_b, sk_t, ez - 0.022, ez, "M_charred", long="x")
    fr.box3(-ex, ex, sk_b, sk_t, -ez, -ez + 0.022, "M_charred", long="x")
    fr.box3(ex - 0.022, ex, sk_b, sk_t, -ez + 0.022, ez - 0.022, "M_charred", long="z")
    fr.box3(-ex, -ex + 0.022, sk_b, sk_t, -ez + 0.022, ez - 0.022, "M_charred", long="z")

    # 살창: 왼쪽 옆벽 뒤 칸. 기둥 바깥면에 가로대 2개, 그 바깥에 세로 살 (살마다 아주 조금 비뚤다)
    xo = -P.POST_X - P.POST / 2
    rd, rh = 0.045, 0.06
    for yr in (P.DECK_TOP + 0.12, P.POST_TOP - 0.14):
        fr.box3(xo - rd, xo, yr - rh / 2, yr + rh / 2, -P.POST_Z, 0.0, "M_charred", long="z")
    xs1 = xo - rd - 0.002
    xs0 = xs1 - P.SLAT_D
    count = int((P.SCREEN_Z1 - P.SCREEN_Z0) / P.SLAT_PITCH)
    start = P.SCREEN_Z0 + (P.SCREEN_Z1 - P.SCREEN_Z0 - (count - 1) * P.SLAT_PITCH - P.SLAT_W) / 2
    sy0, sy1 = P.DECK_TOP + 0.015, P.POST_TOP - 0.02
    for i in range(count):
        z = start + i * P.SLAT_PITCH
        lean = rng.uniform(-0.0025, 0.0025)
        dx = rng.uniform(-0.0008, 0.0008)
        corners = {}
        for ii, (yy, dz) in enumerate(((sy0, 0.0), (sy1, lean))):
            for jj, xx in enumerate((xs0 + dx, xs1 + dx)):
                for kk, zz in enumerate((z + dz, z + P.SLAT_W + dz)):
                    corners[(ii, jj, kk)] = V3(xx, yy, zz)
        fr.hexa(corners, (UP, X, Z), "M_charred")

    # 뒤 박공 살: 뒤 트러스 바깥면. 아래는 평보 뒷면에 붙고 윗면은 천장 판 아래 경사를 따른다
    z_in = -P.POST_Z - P.TIE_W / 2 - 0.004
    z_out = z_in - P.SLAT_D
    limit = P.POST_X - P.BEAM_W / 2 - 0.012
    yb = P.POST_TOP + 0.04
    k = 0
    while True:
        xc = P.SLAT_PITCH / 2 + k * P.SLAT_PITCH
        if xc + P.SLAT_W / 2 > limit:
            break
        for sgn in (-1, 1):
            x0, x1 = sorted((sgn * (xc - P.SLAT_W / 2), sgn * (xc + P.SLAT_W / 2)))
            t0, t1 = y_top(x0) - 0.004, y_top(x1) - 0.004
            corners = {}
            for jj, (xx, tt) in enumerate(((x0, t0), (x1, t1))):
                for kk, zz in enumerate((z_in, z_out)):
                    corners[(0, jj, kk)] = V3(xx, yb, zz)
                    corners[(1, jj, kk)] = V3(xx, tt, zz)
            fr.hexa(corners, (UP, X, Z), "M_charred")
        k += 1

    frame_obj = fr.finish()
    lib.add_bevel(frame_obj, width=0.006, segments=3)
    steel_obj = st.finish()
    lib.add_bevel(steel_obj, width=0.0008, segments=1)
    return frame_obj, steel_obj


# ---------------------------------------------------------------- 서까래 (흰 참나무)
def build_rafters():
    raf = geo.Part("PAV_rafters", col, root, seed=31)
    hw = P.RAFTER_W / 2
    end = P.ROOF_EAVE_X - P.FASCIA_T
    for kind, z in P.rafter_zs():
        for side in (-1, 1):
            # 트러스 자리는 ㅅ자보가 처마 보까지 맡고, 그 너머 꼬리만 서까래로 낸다
            a = P.POST_X + P.BEAM_W / 2 - 0.02 if kind == "principal" else 0.0
            slope_member(raf, side, a, end, z - hw, z + hw, 0.0, P.RAFTER_H, "M_rafter")
    obj = raf.finish()
    lib.add_bevel(obj, width=0.004, segments=2)
    return obj


# ---------------------------------------------------------------- 천장 판 (편백, V홈)
def build_ceiling():
    ceil = geo.Part("PAV_ceiling", col, root, seed=41)
    T = P.SHEATH_T
    L = (P.ROOF_EAVE_X - T * SIN) / COS  # 마지막 판 윗모서리가 처마 띠장 바깥면에 오게
    n = P.CEIL_BOARDS
    bw = L / n
    c = 0.0028  # 아래 모서리 모따기 -> 판 사이 V홈
    z0, z1 = -P.ROOF_GABLE_Z + P.FASCIA_T, P.ROOF_GABLE_Z - P.FASCIA_T
    for side in (-1, 1):
        for k in range(n):
            s0, s1 = k * bw + 0.0004, (k + 1) * bw - 0.0004
            sn = [(s0 + c, 0.0), (s1 - c, 0.0), (s1, c), (s1, T), (s0, T), (s0, c)]
            hy = [(s * COS + nn * SIN, P.Y_RIDGE - s * SIN + nn * COS) for s, nn in sn]
            ceil.sweep(along_z(z0, z1), to_three(side, hy), "M_ceiling", closed=True, caps=True, up=UP)
    return ceil.finish()


# ---------------------------------------------------------------- 징크 지붕
SEAM_PROFILE = [(0.001, 0.0), (0.001, 0.017), (0.0035, 0.0192), (0.0035, 0.0236), (0.0024, 0.025),
                (-0.0024, 0.025), (-0.0035, 0.0236), (-0.0035, 0.0192), (-0.001, 0.017), (-0.001, 0.0)]


def build_roof():
    zinc = geo.Part("PAV_roof", col, root, seed=51)
    t = P.ZINC_T
    base = P.SHEATH_T  # 천장 판 윗면
    he = P.ROOF_EAVE_X + 0.03  # 처마 끝 (수평 거리)
    zg = P.ROOF_GABLE_Z
    for side in (-1, 1):
        # 판 + 처마 접힘: 용마루에서 처마 끝까지, 아래로 꺾여 내려가 바깥으로 물끊기
        a = slope_pt(0.0, base)
        b = slope_pt(he, base)
        c = (b[0] + 0.004, b[1] - 0.055)
        d = (c[0] + 0.014, c[1] - 0.010)
        zinc.sweep(along_z(-zg, zg), to_three(side, geo.thicken([a, b, c, d], t)), "M_zinc", up=UP)

        # 스탠딩심: 용마루 덮개 아래에서 처마까지. 끝 6cm는 접혀서 낮아진다
        nrm = slope_normal(side)
        hs = [0.13, 0.6, 1.2, 1.8, he - 0.08, he - 0.045, he - 0.02, he - 0.004]
        sy = [1, 1, 1, 1, 1, 0.7, 0.4, 0.15]
        seams = int(2 * zg / P.SEAM_PITCH)
        for kk in range(1, seams + 1):
            z = -zg + kk * 2 * zg / (seams + 1)
            zinc.sweep(slope_path(side, hs, base + t, z), SEAM_PROFILE, "M_zinc", up=nrm,
                       scales=[(1.0, s) for s in sy])

        # 박공 덮개: 박공 띠장 위를 덮고 바깥면으로 7cm 내려온다 (단면 x = 박공 쪽 바깥)
        for g in (-1, 1):
            line = [(0.014, -0.075), (0.006, -0.068), (0.006, 0.028), (-0.04, 0.028), (-0.04, 0.0)]
            # 쓸기 틀의 N(단면 x)은 three z로 -side 방향이다. 박공 쪽(g)이 단면 +x가 되게 맞춘다
            m = g * -side
            prof = geo.thicken(line, 0.002)
            prof = [(m * x, y) for x, y in prof]
            if m < 0:
                prof = list(reversed(prof))
            path = slope_path(side, [0.0, 0.8, 1.6, he], base + t, g * zg)
            rings, _ = zinc.sweep(path, prof, "M_zinc", up=nrm)
            # 꼭대기 끝을 x = 0 수직면으로 잘라 반대쪽 덮개와 맞댄다 (용마루 덮개가 이음을 덮는다)
            tan = (path[1] - path[0]).normalized()
            for v in rings[0]:
                v.co = v.co - tan * (v.co.x / tan.x)

    # 용마루 덮개 (양쪽 경사를 덮는 접은 판) + 꼭대기 말림
    def y_cap(h):
        return plumb_pt(h, base + t + P.SEAM_H + 0.006)[1]

    w = 0.165
    line = [(-w - 0.003, y_cap(w) - 0.012), (-w, y_cap(w)), (-0.03, y_cap(0.03)), (0.0, y_cap(0.0) + 0.006),
            (0.03, y_cap(0.03)), (w, y_cap(w)), (w + 0.003, y_cap(w) - 0.012)]
    zinc.sweep(along_z(-zg - 0.012, zg + 0.012), geo.thicken(line, 0.002), "M_zinc", up=UP)
    roll_y = y_cap(0.0) + 0.006 + 0.009
    zinc.tube([V3(0, roll_y, -zg - 0.012), V3(0, roll_y, zg + 0.012)], 0.009, "M_zinc", sides=12, smooth=True)
    obj = zinc.finish()
    lib.add_bevel(obj, width=0.0006, segments=1)
    return obj


# ---------------------------------------------------------------- 만들기
deck_obj, screws_obj = build_deck()
step_obj = build_step()
frame_obj, steel_obj = build_frame()
rafters_obj = build_rafters()
ceiling_obj = build_ceiling()
roof_obj = build_roof()


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


print("pavilion ok", {o.name: tri_count(o) for o in col.objects if o.type == "MESH"},
      "ridge", round(P.Y_RIDGE + P.SHEATH_T / COS, 3))
