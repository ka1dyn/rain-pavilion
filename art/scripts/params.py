"""배치 값 (three 좌표, 미터). 정자 로컬 좌표는 정자 중심 바닥(지면 y=0)이 원점이고,
정면(+z)이 탐험 카메라 쪽을 본다. 정자는 월드에서 lib.PAV_ROT만큼 돌아 있고 중심은 lib.pav_center() (= 월드 원점).

앱(layout.json)과 Blender가 이 값을 같이 쓴다. 60_export.py가 layout.json으로 내보낸다.
맞닿는 부재는 폭을 조금씩 다르게 둔다. 같은 평면에서 겹치는 면이 생기면 화면에서 깜빡인다.
"""

import math

# ---------------------------------------------------------------- 데크
DECK_TOP = 0.22  # 데크 윗면 높이 (지형 최고점 0.073 + 여유)
DECK_HX = 1.80  # 반폭 (x)
DECK_HZ = 1.70  # 반깊이 (z)
BOARD_W = 0.14  # 둘레 판 폭 (액자식, 모서리 45° 맞춤)
BOARD_GAP = 0.006
BOARD_T = 0.028
FIELD_BOARDS = 22  # 안쪽 판 수 (z 방향으로 길고 x 방향으로 늘어선다)
JOIST_Z = tuple(round(-1.40 + 0.40 * i, 3) for i in range(8))  # 장선(x 방향) 자리. 판 이음매와 나사가 여기 온다
JOIST_W = 0.045
JOIST_H = 0.14
FASCIA_T = 0.025
FASCIA_H = 0.20

# ---------------------------------------------------------------- 기둥·보
POST = 0.12  # 기둥 단면
POST_X = 1.68
POST_Z = 1.58
POST_ZS = (-POST_Z, 0.0, POST_Z)  # 긴 변(옆)마다 기둥 3개
BASE_PLATE = 0.15  # 강철 받침 바닥판 한 변
BASE_T = 0.008
BASE_GAP = 0.025  # 받침판 위로 기둥을 띄운 높이 (빗물에 기둥 밑이 썩지 않게)
POST_BOTTOM = DECK_TOP + BASE_T + BASE_GAP
POST_TOP = DECK_TOP + 2.25  # 기둥 윗면 (보 아랫면)
BEAM_W = 0.12
BEAM_H = 0.22
BEAM_OVERHANG = 0.30  # 처마 보가 끝 기둥 밖으로 나간 길이
TIE_W = 0.115  # 평보 폭 (처마 보보다 좁게)
RIDGE_W = 0.12
RIDGE_H = 0.26
KING_W = TIE_W  # 왕대공 두께(z). 평보와 같은 폭이라 맞댄 면이 이어진다 (겹치지는 않는다)
KING_D = 0.11  # 왕대공 폭(x)
BRACE_W = 0.08
BRACE_LEG = 0.36  # 버팀대가 기둥과 보를 따라 차지하는 길이 (45°)

# ---------------------------------------------------------------- 지붕 (박공, 용마루가 z축)
PITCH_DEG = 20
RAFTER_W = 0.05
RAFTER_H = 0.15
PRINCIPAL_W = 0.10  # ㅅ자보 (트러스 자리, 평보보다 좁게)
PRINCIPAL_H = 0.19
TRUSS_Z = POST_ZS  # 앞·가운데·뒤 트러스
COMMON_PER_BAY = 3  # 트러스 사이 서까래 수
ROOF_EAVE_X = 2.32  # 처마 끝 (x, 가로 거리)
ROOF_GABLE_Z = 2.05  # 박공 쪽 지붕 끝 (z)
FLY_Z = ROOF_GABLE_Z - 0.06  # 박공 밖 서까래
SHEATH_T = 0.025  # 천장 판 두께 (위에서 보면 지붕 바탕)
CEIL_BOARDS = 25  # 한쪽 경사면의 천장 판 수 (폭 약 10cm)
ZINC_T = 0.004
SEAM_PITCH = 0.43  # 스탠딩심 간격
SEAM_H = 0.025
STRUTS = True  # 빗대공 (왕대공에서 ㅅ자보로). 정면 렌더로 비교해서 넣었다 (트러스가 또렷해지고 버팀대와 어울린다)

_PITCH = math.radians(PITCH_DEG)
BEAM_TOP = POST_TOP + BEAM_H
RAFTER_V = RAFTER_H / math.cos(_PITCH)  # 서까래의 연직 두께
Y_RIDGE = BEAM_TOP + RAFTER_V + POST_X * math.tan(_PITCH)  # x=0에서 서까래 윗면
RIDGE_TOP = Y_RIDGE - RAFTER_V  # 용마루 보 윗면 (서까래가 올라앉는다)


def y_top(x):
    """서까래 윗면 높이 (정자 로컬 x)"""
    return Y_RIDGE - abs(x) * math.tan(_PITCH)


def rafter_zs():
    """서까래 자리: (종류, z). 종류는 principal(트러스 ㅅ자보 자리) | common | fly(박공 밖)"""
    out = [("fly", -FLY_Z)]
    for a, b in zip(TRUSS_Z[:-1], TRUSS_Z[1:]):
        out.append(("principal", a))
        for k in range(1, COMMON_PER_BAY + 1):
            out.append(("common", a + (b - a) * k / (COMMON_PER_BAY + 1)))
    out.append(("principal", TRUSS_Z[-1]))
    out.append(("fly", FLY_Z))
    return out


# 지붕 겉면 높이 (빗방울을 멈추는 높이): 용마루와 처마 끝
ROOF_TOP_RIDGE = Y_RIDGE + (SHEATH_T + ZINC_T + SEAM_H + 0.01) / math.cos(_PITCH)
ROOF_TOP_EAVE = y_top(ROOF_EAVE_X) + (SHEATH_T + ZINC_T) / math.cos(_PITCH)

# ---------------------------------------------------------------- 살창 (왼쪽 옆벽 뒤 칸 + 뒤 박공)
# 뒤쪽 벽에 두면 홈 화면 왼쪽 절반(제목 자리)을 다 덮어서 왼쪽 옆벽에 둔다. 뒤쪽은 트여 숲이 보인다.
# 버팀대와 겹치지 않게 기둥 바깥면에 가로대를 대고 그 바깥에 세로 살을 붙인다.
SLAT_W = 0.045
SLAT_D = 0.022
SLAT_PITCH = 0.085
SCREEN_Z0 = -POST_Z + POST / 2  # 왼쪽 뒤 기둥 앞면부터
SCREEN_Z1 = -POST / 2  # 왼쪽 가운데 기둥 뒷면까지

# ---------------------------------------------------------------- 책상 세트 (정자 로컬)
DESK_CENTER = (0.3638, -0.9332)  # 11-23: 사용자가 Blender에서 옮긴 자리 (0.30, -0.95)에서. 책상 위 소품(20_desk의 책상 로컬 값)은 월드 자리를 지키도록 같이 뺐다
DESK_W = 1.10  # 11-25: 1.40 -> 1.10. 홈 화면이 책상 하나에 모이도록 좁혔다 (맥북 자리는 그대로)
DESK_D = 0.70
DESK_H = 0.73
DESK_TOP = DECK_TOP + DESK_H
# 맥북: Mac.tsx y가 0.74일 때 바닥이 0.7346이었다 -> 새 책상 윗면에 닿게 올린다 (회전과 x, z는 그대로)
MAC_Y = DESK_TOP + (0.74 - 0.7346)
# 11-25: 홈 카메라를 책상 정면 멀리(망원)로 옮기면서 의자가 카메라와 책상 사이에서 책상 앞을 가렸다.
#   예전: (0.6552, -0.3474), -22.8614° (11-23 사용자가 Blender에서 옮긴 자리)
# 11-26: 책상과 1.3m 떨어져 있던 의자를 책상 오른쪽 끝에 붙였다 (책상 끝과 약 0.21m). 앉는 사람이 책상 오른쪽 끝을 비스듬히 보고
#   (일어나며 옆으로 밀어 둔 모양) 등받이는 오른쪽 앞(트인 쪽)을 본다. 좌판은 홈 화면 아래 경계보다 낮고 등받이는 오른쪽 경계 밖이라
#   가로세로비 2.4 창과 포인터 시차 ±5cm까지 홈 화면에 보이지 않는다 (20_desk.py 끝에서 lib.home_view_extent로 확인).
#   예전: (1.30, 0.35), -90° (11-25, 입구 쪽 기둥 근처에서 오른쪽 들판을 보던 자리)
# 11-26 (2): 사용자가 Blender에서 책상 왼쪽 앞으로 옮겼다. 책상 왼쪽 앞 모서리를 비스듬히 본다.
#   예전: (1.364, -0.533), 60° (책상 오른쪽 끝)
CHAIR = {"pos": (-0.414, -0.287), "rot_deg": -53.7}
# 11-25: 펜던트를 0.35m 올렸다 (DESK_TOP + 0.95 -> 1.30). 홈 화면 위쪽(하늘, 제목 자리)에 갓이 걸리지 않게
PENDANT = {"pos": (0.30, -0.80), "bottom": DESK_TOP + 1.30, "shade_d": 0.46, "shade_h": 0.30}
# 책상 스탠드: 책상 왼쪽 뒤 모서리 (정자 로컬 = 책상 로컬 (-0.46, -0.24)). 기둥을 낮춰(0.418 -> 0.30) 갓이 맥북 옆 높이에 온다.
# 11-25: 맥북 위를 비우려고 왼쪽 끝으로 뺐다. 예전: (-0.1975, -1.1844) (11-23 사용자가 Blender에서 옮긴 자리)
DESK_LAMP = {"pos": (DESK_CENTER[0] - 0.46, DESK_CENTER[1] - 0.24), "joint": 0.30}

# 라운지 의자와 협탁: 왼쪽 뒤 모서리 (살창 앞). 의자는 정면(+z)을 본다.
# 홈 화면에서 제목 뒤를 비우려고 살창 가로대(-1.74)와 뒤 기둥(-1.52) 바로 앞까지 붙였다 (홈 화면 왼쪽 약 14%까지 걸린다)
LOUNGE = {"pos": (-1.365, -0.995), "rot_deg": 0, "w": 0.74, "d": 0.80}
SIDE_TABLE = {"pos": (-1.44, -0.32), "d": 0.40, "h": 0.50}

# ---------------------------------------------------------------- 실내 소품 (27_room.py, 정자 로컬 x, z)
# 홈 화면에 걸리는 곳(책상 뒤와 책상 양옆 뒤쪽, z < -0.3)에는 키 큰 것을 두지 않는다. 앞쪽 가운데는 기본 탐험 각도에서
# 책상·맥북을 가리지 않게 낮은 것만 둔다. 탐험 카메라는 정자 정면에서 오른쪽으로 약 17° 돈 자리에서 본다.
# 11-26 (2): 소품이 너무 많아 사용자가 몬스테라·이젤·우산·장화를 지우고 망원경·발매트 자리를 옮겼다 (아래 값)
# 나무 상자 선반: 왼쪽 앞 칸 끝. 상자를 옆으로 눕혀 트인 면(원래 위)이 정자 안쪽(+x)을 본다. 아래 2개 + 위 1개
CRATES = {"x_back": -1.62, "z0": 0.48, "len": 0.42, "depth": 0.34, "h": 0.36}
# 망원경: 트인 오른쪽. Sketchfab 모델 (art/import/telescope_1k.glb, 27_room.py 참고). 경통이 +x에서 +z로 az_deg 돈 쪽을 본다. height: 맞출 전체 높이
# 높이 1.45로는 사용자가 옮긴 자리에서 접안부 끝이 홈 화면 오른쪽 아래에 걸려 1.26으로 낮추고 25° 돌렸다 (가로세로비 2.4까지 화면 밖)
TELESCOPE = {"pos": (1.317, 0.575), "az_deg": 25, "height": 1.26}
# 앱의 달(lab store moonAz·moonEl)이 이 경통 축(월드 방위 4.8°, 고도 26°)에 맞춰져 있다. 자리·방향을 바꾸면 달도 같이 고친다
DOORMAT = {"pos": (-0.187, 1.375), "w": 0.70, "d": 0.42, "t": 0.018}  # 입구 안쪽 코이어 발매트

# ---------------------------------------------------------------- 실외 (정자 로컬 x, z)
STEP = {"x0": -0.52, "x1": 0.52, "z0": DECK_HZ + 0.03, "z1": DECK_HZ + 0.36, "top": DECK_TOP - 0.11}
PATH_STONES = [  # (x, z, 가로, 세로, 회전°)
    (0.02, 2.32, 0.52, 0.42, 8),
    (0.16, 2.98, 0.48, 0.40, -14),
    (0.10, 3.66, 0.55, 0.44, 22),
    (0.28, 4.33, 0.46, 0.38, -6),
    (0.44, 5.00, 0.53, 0.42, 15),
    (0.40, 5.68, 0.47, 0.40, -20),
    (0.58, 6.34, 0.52, 0.43, 4),
]
GARDEN_LIGHTS = [(-0.70, 3.30), (0.95, 4.95)]  # 길가 2개 (정자 뒤 1개는 시선이 흩어져서 뺐다)
BENCH = {"pos": (2.72, 0.25), "len": 1.40, "depth": 0.40, "height": 0.45}
FIREWOOD = {"pos": (-2.10, -0.80), "len": 1.30, "depth": 0.34, "height": 0.86}

# 덩굴 뿌리 자리의 땅 덮는 무리 (x, z, 반지름). 잔디가 뚫고 나오지 않게 layout.json에서 비운다
VINE_PATCHES = [(-1.95, 1.86, 0.42), (1.95, -1.86, 0.34), (1.94, 1.84, 0.22)]

# ---------------------------------------------------------------- 베이크 준비 (35_consolidate.py, 40_optimize.py)
# 사물 하나 = 오브젝트 하나. {합친 이름: [합칠 오브젝트, ...]} (첫 오브젝트에 나머지를 합친다. 모디파이어는 적용한다)
# 잎 메시(leaf_data)는 꼭짓점 색에 따로 굽고 꼭짓점 수가 원본과 같아야 해서 합치지 않는다.
# PAV_roof는 앱의 물튀김(Splashes)이 이름으로 찾으므로 따로 둔다.
THINGS = {
    "DESK_desk": ["DESK_desk", "DESK_pull"],
    "DESK_chair": ["DESK_chair", "DESK_seat"],
    "DESK_lamp": ["DESK_lamp", "DESK_lamp_shade", "DESK_lamp_bulb", "DESK_lamp_cable"],
    "DESK_pendant": ["DESK_pendant", "DESK_pendant_metal", "DESK_pendant_bulb", "DESK_pendant_cord"],
    "LOUNGE_chair": ["LOUNGE_frame", "LOUNGE_cushions", "LOUNGE_blanket"],
    "ROOM_crates": ["ROOM_crates", "ROOM_crate_things"],
    "PAV_deck": ["PAV_deck", "PAV_screws"],
    "OUT_light_0": ["OUT_light_0", "OUT_light_glow_0"],
    "OUT_light_1": ["OUT_light_1", "OUT_light_glow_1"],
    "OUT_bench": ["OUT_bench", "OUT_bench_frame"],
    "OUT_firewood": ["OUT_firewood", "OUT_firewood_rack"],
}
# 면 줄이기 목표 (삼각형 수). 모디파이어 적용 뒤 Decimate(collapse)로 줄인다. 홈 화면에 가까운 것은 줄이지 않는다
# 11-27: 책상 의자(종이끈 좌판)는 줄이면 엮음이 깨져서 뺐다
DECIMATE = {
    "LOUNGE_chair": 7000,
    "ROOM_telescope": 12000,
    "OUT_stones": 9000,
    "PAV_step": 4000,
    "PAV_steel": 12000,  # 강철 철물: 0.8mm 베벨 면이 대부분이라 먼저 접힌다
}
# 베이크에서 면마다 다르게 다룰 부품 (35가 합치기 전에 face 속성으로 적어 둔다, 50_bake.py가 읽는다)
# bake_noshadow: 빛을 가리지 않는다. 앱(DeskShadows.tsx)도 이 부품은 그림자를 드리우지 않았다 (빛이 갓·전구 안에 있다)
BAKE_NO_SHADOW = ["DESK_lamp_shade", "DESK_lamp_bulb", "DESK_pendant", "DESK_pendant_metal", "DESK_pendant_bulb",
                  "DESK_pendant_cord"]
# bake_cap: 광원 바로 옆이라 받는 직접광을 빛마다 상한으로 자른다 (앱 materials.ts CAPPED_MESHES). 1 = 펜던트, 2 = 스탠드
BAKE_CAP = {"DESK_pendant": 1, "DESK_pendant_metal": 1, "DESK_lamp_shade": 2}
# 라이트맵 아틀라스 (45_lightmap_uv.py, 50_bake.py). 묶음마다 한 장. weight: 텍셀 밀도 배율 (홈 화면에서 가까이 보이는 면을 높인다)
LIGHTMAP = {
    "DESK": {"res": 2048, "weight": {"DESK_desk": 1.5, "DESK_pad": 2.0, "DESK_sketchbook": 2.0, "DESK_sticky": 2.0,
                                     "DESK_mug": 1.5, "DESK_plant": 1.5, "DESK_chair": 0.6, "DESK_pendant": 0.6}},
    "PAVILION": {"res": 2048, "weight": {"PAV_deck": 1.5, "PAV_roof": 0.4}},
    "ROOM": {"res": 2048, "weight": {}},
    "OUTDOOR": {"res": 1024, "weight": {}},
}
LIGHTMAP_PAD = 4  # 섬 사이 여백 (px)
# 라이트맵 합성 (55_compose.py): 앱 lab 기본값 (src/features/lab/store.ts). 바꾸면 55만 다시 돌린다 (다시 굽지 않는다)
# 위치는 Blender 등 오브젝트(LAMP_pendant, LAMP_desk = layout.json lamps)를 쓴다. 색은 sRGB hex (three처럼 선형으로 바꿔 쓴다)
BAKE_LIGHTS = {
    "pendant": {"lamp": "LAMP_pendant", "color": "#ffc285", "intensity": 6.0, "distance": 7.0, "decay": 1.8,
                "shadow": 0.5, "cap": 8.0},  # shadow = pendantShadowIntensity, cap = lampLightCap
    "desk": {"lamp": "LAMP_desk", "color": "#ffc285", "intensity": 2.5, "distance": 1.6, "decay": 1.8,
             "shadow": 1.0, "cap": 30.0},  # cap = deskLightCap
    "moon": {"color": "#9fb4ff", "intensity": 1.6, "az": -115.2 + 120, "el": 26.0},  # moonAz + skyRotation, moonEl
    "hemi": {"sky": "#1d2a4d", "ground": "#05070a", "intensity": 0.5},
    "ao": {"floor": 0.32, "gamma": 0.85},  # 60_export.py의 꼭짓점 AO와 같은 다듬기
}
# 굽지 않고 앱에서 실시간 조명으로 그리는 것 (11-27). 정반사·잎 투과·젖은 반짝임이 모습의 큰 부분이라 구우면 색이 너무 달라졌다.
# 60_export.py는 이 메시에 예전처럼 꼭짓점 AO(+ 잎 색)만 넣고 라이트맵 UV를 뺀다. 덩굴 묶음(VINES)은 전부 실시간이다
REALTIME = {"PAV_roof"}
