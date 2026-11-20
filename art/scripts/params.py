"""배치 값 (three 좌표, 미터). 정자 로컬 좌표는 정자 중심 바닥(지면 y=0)이 원점이고,
정면(+z)이 탐험 카메라 쪽을 본다. 정자는 월드에서 lib.PAV_ROT만큼 돌아 있고 중심은 lib.pav_center().

앱(layout.json)과 Blender가 이 값을 같이 쓴다. 60_export.py가 layout.json으로 내보낸다.
"""

import math

# ---------------------------------------------------------------- 데크
DECK_TOP = 0.22  # 데크 윗면 높이 (지형 최고점 0.073 + 여유)
DECK_HX = 1.80  # 반폭 (x)
DECK_HZ = 1.70  # 반깊이 (z)
BOARD_W = 0.14
BOARD_GAP = 0.006
BOARD_T = 0.028
JOIST_H = 0.14
FASCIA_T = 0.025
FASCIA_H = 0.17

# ---------------------------------------------------------------- 기둥·보
POST = 0.12  # 기둥 단면
POST_X = 1.68
POST_Z = 1.58
POST_TOP = DECK_TOP + 2.25  # 기둥 윗면 (보 아랫면)
BEAM_W = 0.12
BEAM_H = 0.22
RIDGE_H = 0.26

# ---------------------------------------------------------------- 지붕 (박공, 용마루가 z축)
PITCH_DEG = 20
RAFTER_W = 0.06
RAFTER_H = 0.16
RAFTER_COUNT = 7  # 한쪽 경사면당
ROOF_EAVE_X = 2.32  # 처마 끝 (x, 가로 거리)
ROOF_GABLE_Z = 2.05  # 박공 쪽 지붕 끝 (z)
SHEATH_T = 0.025  # 천장 판(위에서 보면 지붕 바탕) 두께
ZINC_T = 0.004
SEAM_PITCH = 0.43  # 스탠딩심 간격
SEAM_H = 0.028

_PITCH = math.radians(PITCH_DEG)
BEAM_TOP = POST_TOP + BEAM_H
RAFTER_V = RAFTER_H / math.cos(_PITCH)  # 서까래의 연직 두께
Y_RIDGE = BEAM_TOP + RAFTER_V + POST_X * math.tan(_PITCH)  # x=0에서 서까래 윗면


def y_top(x):
    """서까래 윗면 높이 (정자 로컬 x)"""
    return Y_RIDGE - abs(x) * math.tan(_PITCH)


# 지붕 겉면 높이 (빗방울을 멈추는 높이): 용마루와 처마 끝
ROOF_TOP_RIDGE = Y_RIDGE + (SHEATH_T + ZINC_T + SEAM_H) / math.cos(_PITCH)
ROOF_TOP_EAVE = y_top(ROOF_EAVE_X) + (SHEATH_T + ZINC_T) / math.cos(_PITCH)

# ---------------------------------------------------------------- 살창 (왼쪽 옆벽 뒤 칸 + 뒤 박공)
# 뒤쪽 벽에 두면 홈 화면 왼쪽 절반(제목 자리)을 다 덮어서, 왼쪽 옆벽으로 옮겼다. 뒤쪽은 트여 숲이 보인다
SLAT_W = 0.045
SLAT_D = 0.022
SLAT_PITCH = 0.085
SCREEN_Z0 = -POST_Z + POST / 2  # 왼쪽 뒤 기둥 앞면부터
SCREEN_Z1 = -POST / 2  # 왼쪽 가운데 기둥 뒷면까지

# ---------------------------------------------------------------- 책상 세트 (정자 로컬)
DESK_CENTER = (0.30, -0.95)  # 맥북이 책상 앞 끝에서 0.12m 안쪽에 오도록
DESK_W = 1.40
DESK_D = 0.70
DESK_H = 0.73
DESK_TOP = DECK_TOP + DESK_H
# 맥북: Mac.tsx y가 0.74일 때 바닥이 0.7346이었다 -> 새 책상 윗면에 닿게 올린다 (회전과 x, z는 그대로)
MAC_Y = DESK_TOP + (0.74 - 0.7346)
CHAIR = {"pos": (0.62, -0.22), "rot_deg": -18}
PENDANT = {"pos": (0.30, -0.80), "bottom": DESK_TOP + 0.95, "shade_d": 0.46, "shade_h": 0.30}
DESK_LAMP = {"pos": (-0.22, -1.17)}  # 책상 왼쪽 뒤 (정자 로컬)

# ---------------------------------------------------------------- 실외 (정자 로컬 x, z)
STEP = {"x0": -0.60, "x1": 0.60, "z0": DECK_HZ, "z1": DECK_HZ + 0.34}
PATH_STONES = [  # (x, z, 가로, 세로, 회전°)
    (0.02, 2.32, 0.52, 0.42, 8),
    (0.16, 2.98, 0.48, 0.40, -14),
    (0.10, 3.66, 0.55, 0.44, 22),
    (0.28, 4.33, 0.46, 0.38, -6),
    (0.44, 5.00, 0.53, 0.42, 15),
    (0.40, 5.68, 0.47, 0.40, -20),
    (0.58, 6.34, 0.52, 0.43, 4),
]
GARDEN_LIGHTS = [(-0.70, 3.30), (0.95, 4.95), (1.45, -2.45)]
BENCH = {"pos": (2.72, 0.25), "len": 1.40, "depth": 0.40, "height": 0.45}
UMBRELLA = {"pos": (1.60, 1.48)}
FIREWOOD = {"pos": (-2.10, -0.80), "len": 1.30, "depth": 0.34, "height": 0.86}
