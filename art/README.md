# art: Blender 원본

정자, 덩굴, 실내 가구, 실외 소품을 Blender 4.4 스크립트로 만든다. 스크립트가 원본이고, `rain-pavilion.blend`는 그 결과를 저장한 작업 파일이다.
상세 모델이 들어가면 수십 MB가 되어서 `.blend`는 git에 넣지 않는다. 스크립트를 순서대로 실행하면 다시 만들어진다.

## 순서

| 스크립트 | 하는 일 |
|---|---|
| `fetch_textures.py` | Poly Haven(CC0)에서 2K 텍스처를 `art/textures/`에 받는다. 시스템 Python으로 실행 |
| `00_setup.py` | 단위, 컬렉션, 참고 지형과 맥북, 앱과 같은 카메라(홈·탐험·화면)와 조명, Cycles(Metal) 설정 |
| `10_pavilion.py` | 데크(액자식 둘레 판, 나사, 장선), 자연석 계단, 탄화목 틀(기둥, 보, 트러스 3개, 버팀대, 띠장, 살창), 서까래, V홈 천장 판, 징크 지붕, 강철 철물 |
| `15_vines.py` | 덩굴 3그루 (`vines.py`가 생장 계산). 기둥을 감고 올라 보·처마로 뻗고 덩굴손이 늘어진다. 홈·탐험 카메라의 금지 구역(제목 뒤, 맥북 둘레, 입구 가운데)에는 잎을 두지 않는다 |
| `20_desk.py` | 책상(얕은 서랍), 의자(종이끈 엮은 좌판, 앉는 쪽으로 오목한 등받이), 스탠드, 펜던트, 머그, 양장 책, 노트와 펜. 참고 맥북과 카메라를 새 책상 높이로 옮긴다 |
| `25_lounge.py` | 라운지 의자(가죽 방석, 팔걸이에 걸친 울 담요: 주름 넣은 단면으로 바로 만들고 방석 면에 붙인다)와 협탁(찻주전자, 찻잔, 엎어 둔 책). DESK 컬렉션에 더한다 |
| `30_outdoor.py` | 자연석 디딤돌, 길가 정원등 2개, 벤치, 통나무와 쪼갠 장작 |
| `60_export.py` | 묶음별 GLB(`art/export/`)와 `src/features/scene/models/layout.json` |
| `npm run textures:build` | 저장소 루트에서 실행. `art/textures/`의 스캔 텍스처를 KTX2(색 ETC1S 1K, 노멀 UASTC 512)로 바꿔 `public/textures/scene/`에 쓴다 |
| `npm run models:optimize` | 저장소 루트에서 실행. `art/export/*.glb`를 meshopt로 압축해 `public/models/scene/`에 쓴다 |
| `90_review.py` | 확인용 렌더 (중립 조명 + 점토 재질 또는 자리 표시 색). 끝나면 장면 설정을 되돌린다. `OUT`, `SHOTS`, `MODE`를 globals로 준다 |

- 00부터 60까지 이 순서로 한 번에 실행하면 처음부터 다시 만들어진다. 덩굴 금지 구역은 홈 카메라를 쓰므로 00이 카메라를 새 맥북 높이에 둔다.
- 맞닿는 부재는 폭을 조금씩 다르게 둔다(평보 < 처마 보, ㅅ자보 < 평보). 같은 평면에서 겹치는 면은 화면에서 깜빡인다.
- `geo.py`의 자리 표시 재질은 뒷면을 그리지 않는다(glTF `doubleSided: false`). 양면은 잎(`M_leaf`)뿐이다.
- 재질은 Blender가 아니라 앱(`src/features/scene/models/materials.ts`)이 GLB 재질 이름(M_*)을 보고 만든다. Blender는 UV(미터 단위)와 꼭짓점 AO만 넘긴다.
- 치수와 자리는 모두 `params.py`에 있다. 좌표는 three.js 기준(Y가 위)으로 적고 `lib.V3()`로 Blender(Z가 위)로 바꾼다.
- 정자는 맥북 화면이 정면을 보도록 20° 돌아 있다. 맥북은 예전 자리(x, z, 회전)를 그대로 두고 높이만 새 책상에 맞췄다.
- 지형 높이는 `lib.Terrain`이 앱의 `terrain.ts`와 같은 식으로 계산한다. 실외 소품을 땅에 앉히는 데 쓴다.

Blender MCP에서 실행할 때:

```python
import sys, importlib
P = "<저장소>/art/scripts"
sys.path.insert(0, P)
import lib, geo, params, vines
for m in (lib, params, geo, vines):
    importlib.reload(m)
exec(compile(open(f"{P}/10_pavilion.py").read(), "10_pavilion.py", "exec"), {"__name__": "__main__"})
```

## 만들어지는 것 (git 제외)

| 경로 | 내용 |
|---|---|
| `art/textures/` | Poly Haven 원본 텍스처 (다시 받을 수 있다) |
| `art/bake/` | 구운 텍스처 |
| `art/export/` | 최적화 전 GLB |

## 텍스처 출처

모두 [Poly Haven](https://polyhaven.com) CC0. 에셋 ID와 쓰는 곳은 `fetch_textures.py`의 `TEXTURES`에 있다.
