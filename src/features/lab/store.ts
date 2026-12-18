import { create } from "zustand";
import { LAYOUT } from "@/features/scene/models/layout";
import { IS_MOBILE } from "@/shared/utils/device";

// `?lab`이 붙었을 때만 실험실 패널과 HUD를 켠다. 없으면 실제 사이트와 똑같이 동작한다.
export const IS_LAB = new URLSearchParams(window.location.search).has("lab");

// 캔버스 MSAA. WebGL 컨텍스트 설정은 만들 때 한 번만 정해지므로 URL(?lab&msaa)로 받고,
// 패널에서 바꾸면 URL을 고쳐 페이지를 다시 연다.
export const IS_MSAA =
  IS_LAB && new URLSearchParams(window.location.search).has("msaa");

export type ModelKey =
  | "pavilion"
  | "vines"
  | "groundBase"
  | "desk"
  | "room"
  | "outdoor"
  | "mac"
  | "clouds";

export type LabTool = "none" | "statsgl" | "r3fperf";

// 맥북 화면(drei Html로 띄운 DOM) 실험용 스위치. 기본값은 실제 사이트와 같다.
export interface ScreenLab {
  html: boolean; // Html(DOM) 자체를 띄울지 (맥북 모델은 그대로)
  frameStyle: boolean; // 보호필름 효과 (비스듬히 보거나 멀어지면 화면이 어두워짐)
  filmDom: boolean; // 보호필름을 이전 방식(DOM에 매 프레임 filter·opacity)으로 (비교·측정용)
  lod: boolean; // 화면이 작게 보이면 DOM을 숨기고 대체 그림을 그린다
  domOnlyScreen: boolean; // 화면 모드(SCREEN)에서만 DOM을 띄우고, 그 밖에서는 거리와 상관없이 대체 그림을 그린다 (DOM이 보이기만 해도 약 600mW)
  backdrop: boolean; // 3D 화면 안에서도 실제 backdrop-blur를 쓴다 (이전 방식, 비교·측정용)
  occlude: boolean; // occlude="blending" (캔버스에 구멍을 뚫어 뒤의 DOM을 보여 줌)
  res: number; // 화면 DOM의 CSS 해상도 배율 (월드 크기는 유지)
}

// 밤 씬 실험용 스위치. 이 브랜치의 기본값이 곧 새 기준 장면이다.
export interface SceneLab {
  grass: boolean;
  grassCount: number;
  groundSize: number; // 돌 지형 한 변(m)
  grassSegments: number; // 잎 하나의 세로 분할 수 (삼각형 = 2 × 분할). 2면 꺾인 막대처럼 휜다
  grassChunks: boolean; // 잔디를 구역으로 나눠 화면 밖 구역을 건너뛴다 (끄면 예전처럼 전체를 한 번에)
  grassLod: boolean; // 먼 구역은 잎 분할을 3단·2단으로 줄인다 (구역 나누기를 켰을 때만)
  grassThin: boolean; // 먼 구역은 잎의 일부만 그리고 폭을 넓힌다 (구역 나누기를 켰을 때만. 모바일 기본)
  // 모바일 진단(lab/diagnose.ts) 전용. 패널에는 없다.
  //   noPixels: 잎 폭을 0으로 만들어 정점 계산은 그대로 하고 픽셀은 하나도 그리지 않는다 (정점 비용만 남는다)
  //   flat: 픽셀 셰이더를 단색 한 줄로 바꾼다 (픽셀 수는 그대로, 셰이더 계산만 없앤다)
  grassDiag: "none" | "noPixels" | "flat";
  wind: boolean;
  windStrength: number; // 바람 세기 배율
  windSpeed: number; // 바람 속도 배율 (흔들림·돌풍이 흐르는 빠르기)
  grassHeight: number; // 잎 높이 배율 (셰이더 uniform이라 다시 심지 않는다)
  grassWidth: number; // 잎 폭 배율
  grassOnWater: boolean;
  cursorPush: boolean; // 커서가 닿는 잔디가 바깥으로 눕는다
  cursorRadius: number; // 커서 밀기 반경 (m)
  cursorStrength: number; // 커서 밀기 세기
  cursorRecover: number; // 눌린 잔디가 다시 서는 데 걸리는 시간 (초)
  grain: boolean; // 필름 그레인 (effects/Grain.tsx)
  grainAmount: number; // 그레인 세기 (밝기 변화 폭)
  grainSize: number; // 그레인 입자 크기 (CSS 픽셀. DPR 1.5에서 0.67 = 실제 픽셀 1개)
  camAngle: number; // 전체 장면 카메라: 퍼걸러 중심 방위 (°, atan2(z, x))
  camHeight: number; // 높이 (m)
  camDistance: number; // 타깃(0, 1, 0)까지 거리 (m, 조작 상한 10)
  camPanX: number; // 전체 장면 카메라 좌우 패닝 (m, 카메라와 타깃을 함께. +면 카메라가 오른쪽으로)
  homeAngle: number; // 홈 카메라: 맥북 화면 정면에서 돌린 방위 (°)
  homeDistance: number; // 화면 중심까지 수평 거리 (m)
  homeLift: number; // 화면 중심보다 높은 정도 (m)
  homeShift: number; // 시야를 옮겨 맥북을 오른쪽으로 보내는 양 (화면 너비 비율, 0 = 가운데)
  homePanX: number; // 홈 카메라 좌우 패닝 (m, +면 카메라가 오른쪽으로 가서 장면이 왼쪽으로 간다)
  homePanY: number; // 홈 카메라 위아래 패닝 (m, +면 카메라가 위로). 가로 화면
  homePanYPortrait: number; // 세로 화면(모바일, aspect < 1)의 홈 위아래 패닝 (m)
  homeFov: number; // 홈 카메라 세로 화각 (°). 좁을수록 멀리서 망원으로 찍은 것처럼 원근 왜곡이 줄어든다
  homeShiftY: number; // 가로 화면 홈의 세로 시야 이동 (화면 높이 비율, -면 장면이 아래로 내려가 하늘이 넓어진다)
  homeShiftYPortrait: number; // 세로 화면 홈의 세로 시야 이동 (같은 단위)
  homeParallax: number; // 홈 화면에서 마우스를 따라 카메라가 움직이는 세기 (1 = 좌우 5cm·위아래 2.5cm, 0이면 끔)
  moonAz: number; // 달 방위 (°)
  moonEl: number; // 달 고도 (°)
  skyRotation: number; // 하늘 전체(달·은하수·별) 방위 회전 (°). 서로 간격은 그대로 두고 함께 돌린다
  starDensity: number;
  starBright: number;
  starTwinkle: number; // 별 반짝임 세기 (밝기 ±)
  milkyWay: number; // 은하수 세기
  milkyRotation: number; // 은하수 방위 회전 (도)
  milkyLanes: number; // 은하수 암흑대(어두운 먼지 줄무늬) 세기. 바꾸면 은하수를 다시 굽는다
  meteors: boolean; // 가끔 떨어지는 별똥별
  meteorInterval: number; // 별똥별 평균 간격 (초)
  meteorBright: number; // 별똥별 밝기
  meteorLength: number; // 별똥별 길이 배율
  meteorMin: number; // 차례마다 함께 떨어지는 최소 개수
  meteorMax: number; // 차례마다 함께 떨어지는 최대 개수 (1~4, 셰이더 칸 수가 4)
  meteorNow: number; // 실험실 "바로 보기" 버튼이 올리는 카운터
  treeLayers: number; // 숲 겹 수 (1~3)
  treeHeight: number; // 숲 높이 배율
  fireflies: number; // 반딧불이 수 (grass/Fireflies.tsx)
  fireflySize: number; // 빛 번짐까지 포함한 지름 (m)
  fireflyBright: number;
  fireflySpeed: number; // 떠다니는 속도 배율
  fireflyFalloff: number; // 거리 감쇠 (1 = 실제 원근, 0 = 같은 크기)
  fireflyMinPx: number; // 최소 크기 (CSS px)
  fireflyMaxHeight: number; // 가장 높이 나는 높이 (m). 대부분은 잔디 끝 근처에 머문다
  cursorFireflies: boolean; // 커서에 붙는 빛 + 뒤늦게 따라오는 반딧불이 (grass/CursorFireflies.tsx)
  cursorFireflyCount: number; // 따라오는 반딧불이 수 (최대 48)
  cursorFireflySize: number; // 기준 지름 (m). 빠른 쪽은 0.8~1.3배, 느린 쪽은 0.4~1.1배
  cursorFireflySizeJitter: number; // 크기 불규칙성 (0 = 범위 가운데로 고르게, 1 = 범위를 다 쓴다)
  cursorFireflyLagMin: number; // 가장 빠른 반딧불이가 늦는 시간 (초)
  cursorFireflyLagMax: number; // 가장 느린 반딧불이가 늦는 시간 (초)
  cursorFireflyFollow: number; // 반딧불이가 따라가는 길(보이지 않는 기준점)의 최대 속도 (m/s)
  cursorFireflySwarm: number; // 반딧불이가 제 자리를 쫓는 용수철 세기 배율
  cursorFireflyLinger: number; // 커서가 멈춘 뒤 사라지기 시작할 때까지 (초)
  cursorFireflyBright: number; // 반딧불이 점 밝기
  cursorGlow: number; // 커서 빛이 잔디·땅을 밝히는 세기 (셰이더, grass/cursorGlow.ts)
  cursorGlowRadius: number; // 빛이 닿는 거리 (m)
  rainCount: number; // 빗방울 개수 (기존 300)
  rainSpeed: number; // 떨어지는 속도 m/s (기존 6)
  rainSpread: number; // 비가 내리는 정사각형 한 변 m (기존 10)
  rainSparkleOn: boolean; // 빗방울이 가끔 살짝 반짝인다 (기존 빗방울 셰이더 그대로)
  rainSparkle: number; // 반짝임 빈도 (0~1)
  rainSparkleBoost: number; // 반짝일 때 진해지는 배율
  lightning: boolean; // 번개 섬광 + 천둥 (Lightning.tsx). 구름과 따로 켠다
  lightningStrength: number; // 섬광 세기 배율 (씬 라이트·잔디·수면·하늘 모두)
  lightningNow: number; // 실험실 "번개 바로 보기" 버튼이 올리는 카운터
  grainDark: number; // 어두운 곳 그레인: 밝기와 무관하게 더하고 빼는 폭 (0이면 끔) // 물웅덩이 자리에도 심어 지형을 더 많이 덮는다
  puddles: boolean; // 수면 평면 (돌 지형의 낮은 곳에만 물이 보인다)
  waterLevel: number; // 수면 월드 높이 (m)
  reflection: boolean; // 평면 반사 패스 (끄면 하늘색만 비침)
  reflectionRes: number; // 반사 타깃 해상도 (CSS 크기 대비)
  blur: boolean; // 반사 밉맵 흐림
  grassInReflection: boolean;
  rippleRadius: number; // 빗방울 파문 탐색 반경 R. 픽셀당 (2R+1)² 반복, 0이면 끔
  rippleBake: boolean; // 파문을 이음매 없는 타일 텍스처(512²)에 구워 수면은 한 번만 읽는다 (water/Water.tsx)
  puddleInGround: boolean; // 물웅덩이를 땅 셰이더 안에 그린다 (water/puddle.ts). 끄면 예전 수면 평면
  puddleDampBand: number; // 수면보다 이만큼 높은 곳까지 돌이 젖어 보인다 (m, 높이맵 기준)
  puddleDampDark: number; // 젖은 돌 색 배율
  puddleEdge: number; // 물가에서 고인 물로 넘어가는 깊이 (m)
  rippleFar: number; // 이 거리(m)부터 파문을 계산하지 않는다. 60% 지점부터 흐려진다
  reflectionEvery: number; // 반사를 몇 프레임에 한 번 다시 그릴지 (카메라가 멈춰 있으면 그 2배)
  terrainOpaque: boolean; // 돌 지형을 불투명으로 그리고 가장자리는 어두운 색으로 섞는다
  terrainBake: boolean; // 돌 지형 확산광을 라이트맵으로 굽고 정반사만 실시간 (ground/groundBake.ts)
  skyLast: boolean; // 하늘을 불투명 물체 중 마지막에 그려 가려진 픽셀을 건너뛴다
  grainSingle: boolean; // 그레인을 블렌딩 한 번으로 그리는 근사 방식 (effects/Grain.tsx)
  // 조명. 11-26부터 장면 모델(정자·덩굴·가구·실외)은 이 값의 기본값으로 구운 라이트맵을 쓴다 (art/scripts/params.py BAKE_LIGHTS).
  // 여기 값은 실시간으로 그리는 맥북·땅·지붕·덩굴(11-27), 유약 정반사와 잔디·수면의 흉내 낸 등빛에만 닿는다. 그림자·갓 상한은 라이트맵에 들어 있다.
  moonOn: boolean; // 달(방향광)
  lampOn: boolean; // 정자 펜던트 등. 끄면 잔디·수면에 흉내 낸 등 빛과 펜던트·스탠드 발광도 같이 끈다
  deskLampOn: boolean; // 책상 스탠드 점광원 (발광 모양은 lampOn을 따른다)
  deskLampIntensity: number;
  lampType: "point" | "rect"; // point: 점광원, rect: RectAreaLight (기존 씬 방식, 아래를 향한 사각 면광원)
  rectIntensity: number; // RectAreaLight 세기 (점광원과 단위가 달라 따로 둔다. 기존 씬 3)
  rectSize: number; // RectAreaLight 한 변 (m, 기존 씬 2.8)
  hemiOn: boolean; // 하늘빛(hemisphere)
  lightningLight: boolean; // 번개 점광원. 끄면 PBR 재질만 번쩍이지 않고, 잔디·수면·하늘의 섬광과 천둥은 그대로다
  moonIntensity: number;
  lampIntensity: number;
  lampColor: string;
  lampPos: [number, number, number];
  hemiIntensity: number;
  envIntensity: number;
  moonColor: string; // 달빛(방향광) 색
  lampDistance: number; // 펜던트 점광원이 닿는 거리 (m, 0이면 끝없음)
  lampDecay: number; // 펜던트·스탠드 거리 감쇠 지수 (2 = 물리적인 역제곱)
  deskLampDistance: number; // 책상 스탠드가 닿는 거리 (m). 책상 위만 밝히도록 짧게
  hemiSky: string; // 하늘빛 위쪽 색
  hemiGround: string; // 하늘빛 아래쪽(땅) 색
  bulbGlow: number; // 펜던트 전구 발광 밝기 (등 세기가 LAMP_REF일 때 값, 세기에 비례)
  deskBulbGlow: number; // 책상 스탠드 전구 발광 밝기 (스탠드 세기가 DESK_LAMP_REF일 때 값, 세기에 비례)
  shadeGlow: number; // 리넨 갓에 비쳐 보이는 등빛 (등 세기가 LAMP_REF일 때 값, 세기에 비례)
  gardenColor: string; // 길가 정원등 발광 색
  gardenGlow: number; // 길가 정원등 발광 밝기
  grassLampGlow: number; // 잔디 잎끝에 더하는 등빛 배율 (조명 없는 셰이더라 흉내 낸다)
  waterLampGlow: number; // 수면에 번지는 등빛 배율
  lightningEnvFlash: number; // 번개 섬광 1일 때 더하는 환경맵 세기
  // 덩굴 잎 셰이더 (models/materials.ts, 실시간으로 그리는 덩굴). 끄면 같은 색의 기본 Phong 잎으로 그린다
  leafShader: boolean;
  leafTrans: number; // 잎 뒤에서 오는 빛이 비쳐 나오는 정도
  leafGlint: number; // 젖은 잎의 좁은 반짝임 세기
  leafTint: string; // 잎을 비쳐 나온 빛의 색조
}

// 오프닝 제목 퇴장 방향 (intro/OpeningTitle.tsx). 둘 다 아래에서 솟는다
export type TitleExit = "down" | "up";
// 오프닝 제목 글꼴 (intro/constants.ts의 TITLE_FONTS)
export type TitleFont = "pretendard" | "leagueGothic" | "antonio" | "bebas" | "sixCaps" | "anton" | "instrumentSerif";
// 홈 제목 글꼴 (overlay/HomeOverlay.tsx): serif = Instrument Serif 이탤릭, display = Bebas Neue 대문자
export type HomeTitleFont = "serif" | "display";
export interface LabState {
  pause: boolean; // 캔버스가 완전히 가려진 동안(시작 화면, dive) 렌더 루프를 멈춘다
  tool: LabTool;
  dpr: "default" | number;
  post: boolean;
  lambert: boolean; // 재질 Lambert 테스트: 맥북을 뺀 PBR 재질을 Lambert 사본으로 바꾼다 (LabMaterials.tsx)
  environment: boolean;
  // 오프닝 제목 (intro/OpeningTitle.tsx)
  titleSize: number; // 글자 크기 배율. 1 = min(16vh, 11vw)
  titleStretch: number; // 세로 길이 배율 (scaleY). 1 = 원래 글꼴 비율
  titleFont: TitleFont;
  titleUpper: boolean; // 전부 대문자로 쓰고 글자 상자를 대문자 높이에 맞춰 자른다 (높이가 일정해진다)
  titleColor: string; // 글자 색 (질감을 켜면 이 색에 돌 무늬를 곱한다)
  titleTexture: boolean; // 글자 속을 돌 질감으로 채운다
  titleExit: TitleExit; // 사라지는 방향
  titlePreview: boolean; // 실험실: 시네마틱이 아니어도 제목을 화면 가운데 계속 띄운다
  titlePlay: number; // 실험실: 0이 아니면 제목 등장·퇴장을 한 번 재생하는 중 (버튼을 누를 때마다 새 값)
  homeTitleFont: HomeTitleFont; // 홈 제목·About 제목 글꼴
  models: Record<ModelKey, boolean>;
  screen: ScreenLab;
  scene: SceneLab;
}

// 펜던트 기본 세기. 전구·갓 발광 값은 이 세기일 때의 밝기로 적고, 등 세기에 비례해 바뀐다
//   (예전에는 기본 세기 4에 맞춘 값이었다. 11-23에 기본 세기를 6으로 올리며 기준도 6으로 옮겼다)
export const LAMP_REF = 6;
// 책상 스탠드 기본 세기. 스탠드 전구 발광도 이 세기 기준으로 적는다
export const DESK_LAMP_REF = 2.5;

// 기본값은 실제 사이트와 같게 둔다. 그래야 패널을 처음 열었을 때가 곧 기준 장면이다.
export const useLab = create<LabState>(() => ({
  pause: true,
  tool: "none",
  dpr: "default",
  post: false,
  lambert: false,
  // 11-25: Bebas Neue 대문자, 크게, 세로로 조금 늘린 흰 글자 (질감 없이)로 결정.
  // 이전(11-23): Pretendard Bold, 크기·세로 1, 누런 노랑 #f0b63a + 돌 질감. 그 전 시안: 진한 파랑 #4f86f0
  titleSize: 1.7,
  titleStretch: 1.4,
  titleFont: "bebas",
  titleUpper: true,
  titleColor: "#f2f0ec",
  titleTexture: false,
  titleExit: "down",
  titlePreview: false,
  titlePlay: 0,
  homeTitleFont: "serif", // 11-26 테스트: Instrument Serif 이탤릭 (이전: Bebas Neue 대문자)

  environment: false, // 환경맵(Lightformer). 켜면 약 +106mW (20 조명과 재질 전력 측정)
  models: {
    pavilion: true,
    vines: true,
    groundBase: true,
    desk: true,
    room: true, // 11-26: 실내 소품 (room.glb). 책상 세트(desk.glb)와 따로 켜고 끄며 비용을 잰다
    outdoor: true,
    mac: true,
    clouds: false, // 밤 씬 기본: 구름 없음 (달·은하수를 가리지 않게)
  },
  screen: {
    html: true,
    frameStyle: true,
    filmDom: false,
    lod: true,
    domOnlyScreen: true,
    backdrop: false,
    occlude: true,
    res: 1,
  },
  scene: {
    grass: true,
    // 12-19: 모바일(shared/utils/device.ts)은 절반. iPhone 진단에서 잔디 비용이 보이는 잎 수에 비례했다
    grassCount: IS_MOBILE ? 50000 : 100000,
    groundSize: 17,
    grassSegments: 6,
    grassChunks: true, // 12-19 모바일 최적화
    grassLod: true,
    grassThin: IS_MOBILE,
    grassDiag: "none",
    wind: true,
    windStrength: 1,
    windSpeed: 1,
    grassHeight: 2.1,
    grassWidth: 1.2,
    grassOnWater: false,
    cursorPush: true,
    cursorRadius: 1.2,
    cursorStrength: 1.5,
    cursorRecover: 0.5,
    grain: true,
    grainAmount: 0.08,
    grainSize: 0.67,
    grainDark: 0.05,
    camAngle: 51, // 11-23 사용자 결정: 방위 65.7 -> 51, 높이 1.55 -> 1.25, 거리 9.9 -> 10
    camHeight: 1.25,
    camDistance: 10,
    camPanX: -0.35, // 11-23: 정자 윤곽을 화면 가운데에 (패닝 없으면 -2.1%, -0.35m에서 +0.06%)
    // 11-25: 홈을 책상 하나에 집중하는 구도로 다시 잡았다. 책상 정면 멀리(2.3m)서 좁은 화각(26°, 망원)으로 찍어
    //   원근 왜곡을 줄이고, 장면을 조금 아래로 내려(세로 시야 이동) 화면 위쪽을 하늘(제목 자리)로 둔다. 맥북은 가운데 (시야 이동 0).
    //   사용자 조정: 책상이 잘 안 보여서 높이 0.22 -> 0.38 (책상 윗면을 더 내려다본다), 세로 시야 이동 -0.2 -> -0.08.
    //   예전(11-23): 방위 1 / 거리 1.5 / 높이 0.2 / 시야 이동 0.22 / 화각 50
    homeAngle: -8,
    homeDistance: 2.3,
    homeLift: 0.38,
    homeShift: 0,
    homePanX: 0,
    homePanY: 0.01,
    homePanYPortrait: 0.15, // 세로 화면에서만. 가로 화면은 homePanY
    homeFov: 26, // 이전에는 모든 자세가 BASE_FOV(50)를 같이 썼다
    homeShiftY: -0.08,
    // 세로 화면: 위에 제목, 가운데 책상, 아래 설명·버튼. 화각이 넓어져(책상 폭 맞춤) 보이는 천장·펜던트를
    //   화면 밖으로 밀어내도록 장면을 올린다. 예전(11-23, 글이 아래에 있을 때) +0.27
    homeShiftYPortrait: 0.12,
    homeParallax: 2.5, // 11-28: 1 -> 2.5 (움직임이 더 보이게)
    // 11-26: 망원경 경통 축에 맞췄다 (예전 -143, 18.5). 경통은 월드 방위 4.8°, 고도 26° (Blender에서 단면 중심으로 잰 값)
    //   달 실제 방위 = moonAz + skyRotation(120) = 4.8°. 망원경 방향을 바꾸면 같이 고친다 (params.TELESCOPE)
    moonAz: -115.2,
    moonEl: 26,
    skyRotation: 120, // 11-23 사용자 결정. 달 실제 방위 = -143 + 120 = -23°
    starDensity: 1,
    starBright: 0.3,
    starTwinkle: 0.6,
    milkyWay: 1,
    milkyRotation: 0,
    milkyLanes: 0.8,
    meteors: true,
    meteorInterval: 6,
    meteorBright: 0.35,
    meteorLength: 0.5,
    meteorMin: 2,
    meteorMax: 4,
    meteorNow: 0,
    treeLayers: 3,
    treeHeight: 1,
    fireflies: 20,
    fireflySize: 0.07,
    fireflyBright: 1.5,
    fireflySpeed: 1.2,
    fireflyFalloff: 0.4,
    fireflyMinPx: 5,
    fireflyMaxHeight: 1.3,
    cursorFireflies: true,
    cursorFireflyCount: 12,
    cursorFireflySize: 0.05,
    cursorFireflySizeJitter: 1,
    cursorFireflyLagMin: 0.06,
    cursorFireflyLagMax: 2.5,
    cursorFireflyFollow: 4,
    cursorFireflySwarm: 1,
    cursorFireflyLinger: 2.5,
    cursorFireflyBright: 1.6,
    cursorGlow: 0.02,
    cursorGlowRadius: 1.85,
    rainCount: 300,
    rainSpeed: 7.5,
    rainSpread: 12,
    rainSparkleOn: true,
    rainSparkle: 0.4,
    rainSparkleBoost: 0.6,
    lightning: true,
    lightningStrength: 1,
    lightningNow: 0,
    puddles: true,
    waterLevel: -0.075,
    reflection: !IS_MOBILE, // 12-19: 모바일은 반사 패스 없이 하늘색만 비친다 (반사 한 번이 약 13만 삼각형)
    reflectionRes: 0.5,
    blur: true,
    grassInReflection: false,
    rippleRadius: 1,
    rippleBake: true,
    rippleFar: 10,
    puddleInGround: true,
    puddleDampBand: 0.006,
    puddleDampDark: 0.6,
    puddleEdge: 0.003,
    reflectionEvery: 2,
    terrainOpaque: true,
    terrainBake: true,
    skyLast: true,
    grainSingle: false,
    moonOn: true,
    lampOn: true,
    lampType: "point",
    rectIntensity: 3,
    rectSize: 2.8,
    hemiOn: true,
    lightningLight: true,
    moonIntensity: 1.6,
    lampIntensity: LAMP_REF, // 11-23 조명 다듬기: 4 -> 6, 색 #ffb36b -> #ffc285 (덜 붉게. 데크·책상이 주황으로 뜨던 것)
    lampColor: "#ffc285",
    lampPos: LAYOUT.lamps.pendant, // 펜던트 갓 안 (layout.json)
    deskLampOn: true,
    deskLampIntensity: DESK_LAMP_REF, // 11-23: 0.35 -> 2.5
    hemiIntensity: 0.5, // 0.35 -> 0.5: 탄화목 틀이 하늘빛에 윤곽이 보이게
    envIntensity: 0.12,
    moonColor: "#9fb4ff",
    lampDistance: 7,
    lampDecay: 1.8, // 11-26: 2 -> 1.8 (멀리까지 조금 더 밝게)
    deskLampDistance: 1.6,
    hemiSky: "#1d2a4d",
    hemiGround: "#05070a",
    deskBulbGlow: 3.3, // 펜던트 전구와 따로 정한다. 기본은 예전과 같은 밝기
    bulbGlow: 3.3, // 기준을 세기 4 -> 6으로 옮기며 2.2 × 6/4 (모습은 같다)
    shadeGlow: 0.5, // 11-23: 세기 6 기준 0.5
    gardenColor: "#ffb36b",
    gardenGlow: 1.0, // 11-23: 1.6 -> 1.0 (길 가운데 등이 정자보다 튀었다)
    grassLampGlow: 0.05,
    waterLampGlow: 0.02,
    lightningEnvFlash: 0.9,
    leafShader: true,
    leafTrans: 0.8,
    leafGlint: 0.5,
    leafTint: "#e4ff7a",
  },
}));

// 콘솔에서 실험실 값을 직접 바꿔 측정할 수 있게 실험실에서만 노출한다
// (예: __lab.setState((s) => ({ scene: { ...s.scene, starDensity: 0 } })))
if (IS_LAB) (window as unknown as { __lab?: unknown }).__lab = useLab;
