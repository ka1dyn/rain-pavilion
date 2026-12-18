import { Leva, button, folder, useControls } from "leva";
import { useEffect } from "react";
import { DESK_LAMP_REF, IS_MSAA, LAMP_REF, useLab, type LabTool, type TitleExit, type TitleFont, type HomeTitleFont } from "../store";
import { OverlayTypes, useCameraInit, useOverlay } from "@/shared/stores";
import { homeFov, homePose, isCameraMoving, overviewPose } from "@/shared/hooks/useCameraAnim";
import { homeShift, homeShiftY, viewShift } from "@/shared/utils/viewShift";
import { LAYOUT } from "@/features/scene/models/layout";
import LabTitlePreview from "./LabTitlePreview";
import { runDiagnosis } from "../diagnose";
import { IS_MOBILE } from "@/shared/utils/device";
import { MAX_DPR } from "@/features/scene/dpr";
import { TITLE_FONTS } from "@/features/intro/constants";

// 제목 글꼴 비교용: Pretendard 밖의 글꼴을 Google Fonts에서 한 번에 받는다 (실험실에서만)
function loadTitleFonts() {
  if (document.getElementById("lab-title-fonts")) return;
  const families = Object.values(TITLE_FONTS).flatMap((f) => (f.google ? [`family=${f.google}`] : []));
  const link = document.createElement("link");
  link.id = "lab-title-fonts";
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`;
  document.head.appendChild(link);
}

// leva 패널 값을 실험실 스토어로 옮긴다. 장면 컴포넌트는 스토어만 읽는다.
export default function LabPanel() {
  useEffect(loadTitleFonts, []);
  // 주제별로 묶었다.
  const v = useControls({
    // 시네마틱(Enter 뒤)에서 쓰는 제목. 아래 두 미리보기로 아무 때나 바로 확인한다
    "오프닝 제목": folder({
      "제목 미리보기 (계속 보이기)": false,
      "등장·퇴장 재생": button(() => useLab.setState({ titlePlay: performance.now() })),
      글꼴: {
        value: "bebas",
        options: Object.fromEntries(Object.entries(TITLE_FONTS).map(([k, f]) => [f.label, k])),
      },
      "대문자 (높이 맞추기)": true,
      // 홈 화면 제목(Rain Pavilion)과 About 제목. 오프닝 글꼴과 맞춰 볼 때 쓴다
      "홈 제목 글꼴": { value: "serif", options: { "Instrument Serif Italic": "serif", "Bebas Neue 대문자": "display" } },
      "글자 크기": { value: 1.7, min: 0.4, max: 2.5, step: 0.05 },
      "세로 길이": { value: 1.4, min: 1, max: 3, step: 0.05 },
      // 쨍한 색 세 가지를 바로 비교한다. "직접 고르기"일 때만 아래 컬러 피커 값을 쓴다
      "색 프리셋": {
        value: "custom",
        options: {
          "직접 고르기 (아래 색)": "custom",
          "쨍한 노랑": "#ffe100",
          "쨍한 하양": "#ffffff",
          "쨍한 파랑": "#2563ff",
        },
      },
      // 질감을 켜면 평균 63% 밝기가 된다. 이전 시안: 누런 노랑 #f0b63a(+돌 질감), 진한 파랑 #4f86f0
      "제목 색": "#f2f0ec",
      "돌 질감": false,
      "사라지는 방향": {
        value: "down",
        options: { "아래로 (다시 잠긴다)": "down", "위로 (빠져나간다)": "up" },
      },
    }),
    모델: folder({
      "정자 (+물튀김)": true,
      덩굴: true,
      "책상 세트": true,
      "실내 소품 (라운지·상자 선반·망원경 등)": true,
      "실외 소품": true,
      "맥북 + 화면": true,
      "구름 (반투명)": false,
    }),
    최적화: folder({
      "가려진 동안 렌더 멈춤": true,
      "반사 갱신 간격 (프레임)": {
        value: 2,
        options: { "매 프레임": 1, "2": 2, "3": 3, "4": 4 },
      },
      "돌 지형 불투명 처리": true,
      "돌 지형 확산광 굽기": true,
      "하늘을 마지막에 그리기": true,
      "그레인 한 번에 그리기 (근사)": false,
    }),
    "맥북 화면": folder({
      "화면 Html 표시": true,
      "보호필름 효과": true,
      "보호필름을 DOM filter로 (이전)": false,
      "멀리서 대체 그림 (LOD)": true,
      "DOM은 화면 모드에서만": true,
      "실제 backdrop-blur (이전)": false,
      "occlude (blending)": true,
      "화면 DOM 해상도": {
        value: 1,
        options: {
          "2560×1700 (기본)": 1,
          "1280×850": 0.5,
          "640×425": 0.25,
        },
      },
    }),
    // 11-26: 장면 모델(정자·덩굴·가구·실외)의 조명·그림자는 이 기본값으로 구운 라이트맵이다 (art/scripts/params.py BAKE_LIGHTS).
    //   여기 슬라이더는 실시간으로 그리는 맥북·땅·지붕·덩굴(11-27), 유약 정반사, 잔디·수면의 흉내 낸 등빛, 전구·갓·정원등 발광에만 닿는다
    조명: folder({
      "달·하늘빛": folder({
        "달 켜기": true,
        달빛: { value: 1.6, min: 0, max: 3, step: 0.05 },
        "달빛 색": "#9fb4ff",
        "하늘빛 켜기": true,
        하늘빛: { value: 0.5, min: 0, max: 2, step: 0.05 },
        "하늘빛 위 색": "#1d2a4d",
        "하늘빛 아래 색": "#05070a",
        "환경맵 켜기": false,
        "환경맵 세기": { value: 0.12, min: 0, max: 1, step: 0.01 },
      }),
      펜던트: folder({
        "등 켜기": true,
        "등 종류": { value: "point", options: { 점광원: "point", "사각 (RectArea)": "rect" } },
        "등 세기": { value: LAMP_REF, min: 0, max: 20, step: 0.1 },
        "등 색": "#ffc285",
        "등 위치": { value: LAYOUT.lamps.pendant, step: 0.05 },
        "등 거리 (m, 0 = 끝없음)": { value: 7, min: 0, max: 20, step: 0.1 },
        "등 감쇠 (펜던트·스탠드)": { value: 1.8, min: 0, max: 3, step: 0.05 },
        "사각 조명 세기": { value: 3, min: 0, max: 20, step: 0.1 },
        "사각 조명 크기 (m)": { value: 2.8, min: 0.2, max: 5, step: 0.1 },
      }),
      "책상 스탠드": folder({
        "책상 스탠드 켜기": true,
        "책상 스탠드 세기": { value: DESK_LAMP_REF, min: 0, max: 6, step: 0.05 },
        "책상 스탠드 거리 (m)": { value: 1.6, min: 0, max: 6, step: 0.05 },
      }),
      발광: folder({
        // 라벨의 6은 LAMP_REF (기본 등 세기). 그 세기일 때의 밝기이고 등 세기에 비례한다
        "전구 발광 (등 세기 6 기준)": { value: 3.3, min: 0, max: 10, step: 0.05 },
        "갓 발광 (등 세기 6 기준)": { value: 0.5, min: 0, max: 3, step: 0.05 },
        "스탠드 전구 발광 (스탠드 세기 2.5 기준)": { value: 3.3, min: 0, max: 10, step: 0.05 },
        "정원등 색": "#ffb36b",
        "정원등 발광": { value: 1.0, min: 0, max: 4, step: 0.05 },
        "잔디에 비친 등빛": { value: 0.05, min: 0, max: 0.3, step: 0.005 },
        "수면에 비친 등빛": { value: 0.02, min: 0, max: 0.2, step: 0.005 },
      }),
      // 덩굴 잎 (실시간, 11-27). 화분 잎은 구워서 닿지 않는다
      잎: folder({
        "잎 셰이더 (투과·젖은 반짝임)": true,
        "잎 투과": { value: 0.8, min: 0, max: 3, step: 0.05 },
        "잎 투과 색": "#e4ff7a",
        "잎 젖은 반짝임": { value: 0.5, min: 0, max: 3, step: 0.05 },
      }),
      "재질 비교": folder({
        "재질 Lambert 테스트 (맥북 제외)": false,
      }),
    }),
    "노이즈 효과": folder({
      "그레인 켜기": true,
      "그레인 세기": { value: 0.08, min: 0, max: 0.6, step: 0.01 },
      "입자 크기 (CSS px)": { value: 0.67, min: 0.4, max: 3, step: 0.01 },
      "어두운 곳 그레인": { value: 0.05, min: 0, max: 0.1, step: 0.005 },
    }),
    "카메라·달 위치": folder({
      "카메라 방위 (°)": { value: 51, min: 0, max: 120, step: 0.5 },
      "카메라 높이 (m)": { value: 1.25, min: 0.6, max: 4, step: 0.05 },
      "카메라 거리 (m)": { value: 10, min: 4, max: 10, step: 0.05 },
      "카메라 좌우 패닝 (m)": { value: -0.35, min: -2, max: 2, step: 0.01 },
      "홈 방위 (°)": { value: -8, min: -60, max: 60, step: 0.5 },
      "홈 거리 (m)": { value: 2.3, min: 0.3, max: 6, step: 0.05 },
      "홈 높이 (m)": { value: 0.38, min: -0.3, max: 1.5, step: 0.01 },
      "홈 시야 이동": { value: 0, min: 0, max: 0.4, step: 0.005 },
      "홈 세로 시야 이동 (-면 하늘이 넓어짐)": { value: -0.08, min: -0.5, max: 0.3, step: 0.005 },
      "홈 세로 시야 이동 - 세로 화면": { value: 0.12, min: -0.5, max: 0.5, step: 0.005 },
      "홈 화각 (°)": { value: 26, min: 15, max: 60, step: 0.5 },
      "홈 좌우 패닝 (m)": { value: 0, min: -0.5, max: 0.5, step: 0.005 },
      "홈 위아래 패닝 (m)": { value: 0.01, min: -0.5, max: 0.5, step: 0.005 },
      "홈 위아래 패닝 - 세로 화면 (m)": { value: 0.15, min: -0.5, max: 0.5, step: 0.005 },
      "홈 마우스 시차 세기": { value: 2.5, min: 0, max: 6, step: 0.1 },
      "달 방위 (°)": { value: -115.2, min: -180, max: 180, step: 0.5 },
      "달 고도 (°)": { value: 26, min: 5, max: 70, step: 0.5 },
      "하늘 전체 회전 (°, 달·은하수·별 함께)": { value: 120, min: -180, max: 180, step: 0.5 },
    }),
    땅: folder({
      "땅 크기 (m)": { value: 17, min: 15, max: 40, step: 1 },
      "돌 지형 (128×128 변위)": true,
    }),
    잔디: folder({
      "잔디 켜기": true,
      "잔디 개수": {
        value: IS_MOBILE ? 50000 : 100000,
        options: { "10k": 10000, "25k": 25000, "50k": 50000, "100k": 100000 },
      },
      "잎 분할": { value: 6, options: { "2": 2, "4": 4, "6": 6, "10": 10 } },
      "구역 나눠 화면 밖 건너뛰기": true,
      "먼 잎 분할 줄이기 (LOD)": true,
      "먼 잔디 밀도 줄이기": IS_MOBILE,
      "잔디 높이 배율": { value: 2.1, min: 0.5, max: 4, step: 0.1 },
      "잔디 폭 배율": { value: 1.2, min: 0.5, max: 3, step: 0.1 },
      "물웅덩이에도 심기": false,
      바람: folder({
        "바람 켜기": true,
        "바람 세기": { value: 1, min: 0, max: 3, step: 0.05 },
        "바람 속도": { value: 1, min: 0.1, max: 3, step: 0.05 },
      }),
      "마우스 효과": folder({
        "마우스 효과 켜기": true,
        "커서 반경 (m)": { value: 1.2, min: 0.2, max: 3, step: 0.05 },
        "커서 세기": { value: 1.5, min: 0, max: 2, step: 0.05 },
        "다시 서는 시간 (초)": { value: 0.5, min: 0.3, max: 6, step: 0.1 },
      }),
    }),
    물웅덩이: folder({
      "물웅덩이 켜기": true,
      // 패널 칸이 좁아 m 단위 소수(-0.030)가 "-0.0"으로 잘려 보이므로 cm로 표시한다
      "수면 높이 (cm)": { value: -7.5, min: -12, max: 8, step: 0.5 },
      // 끄면 예전처럼 수면 평면을 땅 위에 따로 그린다
      "땅에 물 그리기 (새 방식)": true,
      "젖은 물가 폭 (mm)": { value: 6, min: 0, max: 30, step: 0.5 },
      "젖은 돌 밝기": { value: 0.6, min: 0.2, max: 1, step: 0.05 },
      "물가 전환 깊이 (mm)": { value: 3, min: 0.5, max: 15, step: 0.5 },
      "평면 반사": !IS_MOBILE,
      "반사 해상도": {
        value: 0.5,
        options: { "1/2 CSS": 0.5, "1/4 CSS": 0.25, "1 CSS": 1 },
      },
      "반사 흐림 (밉맵)": true,
      "반사에 잔디 포함": false,
      "파문 반경 R": {
        value: 1,
        options: { 끔: 0, "1 (9회)": 1, "2 (25회)": 2, "3 (49회)": 3 },
      },
      "파문 굽기 (타일 텍스처)": true,
      "파문 거리 (m)": { value: 10, min: 2, max: 40, step: 0.5 },
    }),
    밤하늘: folder({
      "별 밀도": { value: 1, min: 0, max: 3, step: 0.05 },
      "별 밝기": { value: 0.3, min: 0, max: 3, step: 0.05 },
      "별 반짝임": { value: 0.6, min: 0, max: 2, step: 0.01 },
      "은하수 세기": { value: 1, min: 0, max: 3, step: 0.05 },
      "은하수 방위 (°)": { value: 0, min: -180, max: 180, step: 1 },
      "암흑대 세기": { value: 0.8, min: 0, max: 1.5, step: 0.05 },
      "별똥별 켜기": true,
      "별똥별 간격 (초)": { value: 6, min: 0.5, max: 30, step: 0.5 },
      "별똥별 밝기": { value: 0.35, min: 0, max: 2, step: 0.01 },
      "별똥별 길이": { value: 0.5, min: 0.2, max: 1, step: 0.01 },
      "한 번에 최소 개수": { value: 2, min: 1, max: 4, step: 1 },
      "한 번에 최대 개수": { value: 4, min: 1, max: 4, step: 1 },
      "별똥별 바로 보기": button(() =>
        useLab.setState((s) => ({
          scene: { ...s.scene, meteorNow: s.scene.meteorNow + 1 },
        })),
      ),
      "숲 겹 수": { value: 3, options: { "1": 1, "2": 2, "3": 3 } },
      "숲 높이": { value: 1, min: 0.3, max: 2.5, step: 0.05 },
    }),
    반딧불이: folder({
      "반딧불이 수": {
        value: 20,
        options: { 없음: 0, "20": 20, "30": 30, "60": 60, "120": 120, "250": 250 },
      },
      "반딧불이 크기 (m)": { value: 0.07, min: 0.03, max: 0.4, step: 0.01 },
      "반딧불이 밝기": { value: 1.5, min: 0, max: 3, step: 0.05 },
      "반딧불이 속도": { value: 1.2, min: 0, max: 3, step: 0.05 },
      "거리 감쇠": { value: 0.4, min: 0, max: 1, step: 0.05 },
      "최소 크기 (CSS px)": { value: 5, min: 0, max: 10, step: 0.5 },
      "최대 높이 (m)": { value: 1.3, min: 0.4, max: 2.5, step: 0.05 },
      "마우스 반딧불이": folder({
        "마우스 반딧불이 켜기": true,
        // 빛: 커서에 바로 붙어 잔디를 밝힌다
        "주변 밝히기 세기": { value: 0.02, min: 0, max: 1.5, step: 0.01 },
        "밝히는 반경 (m)": { value: 1.85, min: 0.3, max: 4, step: 0.05 },
        // 반딧불이: 빠른 쪽부터 느린 쪽까지 섞여 뒤늦게 따라온다
        "따라오는 반딧불이 수": { value: 12, min: 0, max: 48, step: 1 },
        "반딧불이 기준 크기 (m)": { value: 0.05, min: 0.01, max: 0.15, step: 0.002 },
        "크기 불규칙성": { value: 1, min: 0, max: 1, step: 0.05 },
        "빠른 쪽 지연 (초)": { value: 0.06, min: 0, max: 1, step: 0.01 },
        "느린 쪽 지연 (초)": { value: 2.5, min: 0.2, max: 5, step: 0.05 },
        "따라가는 길 최대 속도 (m/s)": { value: 4, min: 0.5, max: 10, step: 0.1 },
        "제자리 쫓는 세기": { value: 1, min: 0.2, max: 3, step: 0.05 },
        "마우스 반딧불이 밝기": { value: 1.6, min: 0, max: 4, step: 0.05 },
        "멈춘 뒤 사라지는 시간 (초)": { value: 2.5, min: 0.3, max: 10, step: 0.1 },
      }),
    }),
    빗방울: folder({
      "빗방울 개수": {
        value: 300,
        options: {
          없음: 0,
          "150": 150,
          "300": 300,
          "500": 500,
          "800": 800,
          "1000": 1000,
          "1500": 1500,
        },
      },
      "떨어지는 속도 (m/s)": { value: 7.5, min: 1, max: 20, step: 0.5 },
      "비 범위 (m)": { value: 12, min: 6, max: 30, step: 1 },
      "반짝이는 빗방울": true,
      "반짝임 빈도": { value: 0.4, min: 0, max: 1, step: 0.05 },
      "반짝임 세기": { value: 0.6, min: 0, max: 4, step: 0.1 },
    }),
    번개: folder({
      "번개 켜기": true,
      "번개 세기": { value: 1, min: 0, max: 3, step: 0.05 },
      "번개 조명 (점광원)": true,
      "번개 환경맵 섬광": { value: 0.9, min: 0, max: 3, step: 0.05 },
      "번개 바로 보기": button(() =>
        useLab.setState((s) => ({
          scene: { ...s.scene, lightningNow: s.scene.lightningNow + 1 },
        })),
      ),
    }),
    "렌더링·측정": folder({
      // 설정을 하나씩 바꿔 가며 FPS·드랍률을 재고 표로 보여 준다 (lab/diagnose.ts). 약 55초
      "모바일 진단 실행 (약 1분)": button(() => void runDiagnosis()),
      "측정 도구": {
        value: "none",
        options: {
          "실험실 HUD만": "none",
          "stats-gl": "statsgl",
          "r3f-perf": "r3fperf",
        },
      },
      DPR: {
        value: "default",
        options: {
          [`기본 (1~${MAX_DPR})`]: "default",
          "0.5": 0.5,
          "1": 1,
          "1.5": 1.5,
          "2": 2,
        },
      },
      "MSAA (페이지 다시 열림)": IS_MSAA,
      "후처리 (Bloom + 대비)": false,
    }),
  });

  // MSAA는 컨텍스트를 새로 만들어야 하므로 URL을 바꿔 다시 연다
  const msaa = v["MSAA (페이지 다시 열림)"];
  useEffect(() => {
    if (msaa === IS_MSAA) return;
    const url = new URL(window.location.href);
    if (msaa) url.searchParams.set("msaa", "");
    else url.searchParams.delete("msaa");
    window.location.replace(url.toString());
  }, [msaa]);

  // 카메라 슬라이더는 그 자세(전체 장면 = EXPLORE·NONE, 홈 = HOME)에 있을 때 바로 카메라에 반영한다
  // (이동 애니메이션은 같은 값을 overviewPose(), homePose()에서 읽는다)
  const camKey = [
    v["카메라 방위 (°)"],
    v["카메라 높이 (m)"],
    v["카메라 거리 (m)"],
    v["카메라 좌우 패닝 (m)"],
    v["홈 방위 (°)"],
    v["홈 거리 (m)"],
    v["홈 높이 (m)"],
    v["홈 시야 이동"],
    v["홈 세로 시야 이동 (-면 하늘이 넓어짐)"],
    v["홈 세로 시야 이동 - 세로 화면"],
    v["홈 화각 (°)"],
    v["홈 좌우 패닝 (m)"],
    v["홈 위아래 패닝 (m)"],
    v["홈 위아래 패닝 - 세로 화면 (m)"],
  ].join();
  useEffect(() => {
    // 스토어가 갱신된 다음 프레임에 적용한다
    const id = requestAnimationFrame(() => {
      const { cameraRef, controlRef } = useCameraInit.getState();
      const type = useOverlay.getState().type;
      const camera = cameraRef?.current;
      const controls = controlRef?.current;
      if (!camera || !controls) return;
      if (isCameraMoving()) return;
      if (type === OverlayTypes.EXPLORE || type === OverlayTypes.NONE) {
        const { pos, target } = overviewPose();
        camera.position.set(pos.x, pos.y, pos.z);
        controls.target.set(target.x, target.y, target.z);
      } else if (type === OverlayTypes.HOME) {
        const { pos, target } = homePose();
        camera.position.set(pos.x, pos.y, pos.z);
        controls.target.set(target.x, target.y, target.z);
        viewShift.value = homeShift(camera.aspect);
        viewShift.y = homeShiftY(camera.aspect);
        camera.fov = homeFov(camera.aspect);
        camera.updateProjectionMatrix();
      } else return;
      controls.update();
    });
    return () => cancelAnimationFrame(id);
  }, [camKey]);

  // 고른 글꼴을 바로 받아 둔다. @font-face는 처음 쓰일 때 받으므로, 안 그러면 시네마틱 도중에 글꼴이 바뀌어 보인다
  const titleFont = TITLE_FONTS[v.글꼴 as TitleFont];
  useEffect(() => {
    document.fonts.load(`${titleFont.style ?? ""} ${titleFont.weight} 1em ${titleFont.family}`).catch(() => {});
  }, [titleFont]);

  const key = JSON.stringify(v);
  useEffect(() => {
    useLab.setState({
      tool: v["측정 도구"] as LabTool,
      titleSize: v["글자 크기"],
      titleStretch: v["세로 길이"],
      titleFont: v.글꼴 as TitleFont,
      titleUpper: v["대문자 (높이 맞추기)"],
      homeTitleFont: v["홈 제목 글꼴"] as HomeTitleFont,
      titleColor: v["색 프리셋"] === "custom" ? v["제목 색"] : v["색 프리셋"],
      titleTexture: v["돌 질감"],
      titleExit: v["사라지는 방향"] as TitleExit,
      titlePreview: v["제목 미리보기 (계속 보이기)"],
      dpr: v.DPR as "default" | number,
      post: v["후처리 (Bloom + 대비)"],
      lambert: v["재질 Lambert 테스트 (맥북 제외)"],
      environment: v["환경맵 켜기"],
      models: {
        pavilion: v["정자 (+물튀김)"],
        vines: v.덩굴,
        groundBase: v["돌 지형 (128×128 변위)"],
        desk: v["책상 세트"],
        room: v["실내 소품 (라운지·상자 선반·망원경 등)"],
        outdoor: v["실외 소품"],
        mac: v["맥북 + 화면"],
        clouds: v["구름 (반투명)"],
      },
      pause: v["가려진 동안 렌더 멈춤"],
      screen: {
        html: v["화면 Html 표시"],
        frameStyle: v["보호필름 효과"],
        filmDom: v["보호필름을 DOM filter로 (이전)"],
        lod: v["멀리서 대체 그림 (LOD)"],
        domOnlyScreen: v["DOM은 화면 모드에서만"],
        backdrop: v["실제 backdrop-blur (이전)"],
        occlude: v["occlude (blending)"],
        res: v["화면 DOM 해상도"] as number,
      },
      scene: {
        grass: v["잔디 켜기"],
        groundSize: v["땅 크기 (m)"],
        grassCount: v["잔디 개수"] as number,
        grassSegments: v["잎 분할"] as number,
        grassChunks: v["구역 나눠 화면 밖 건너뛰기"],
        grassLod: v["먼 잎 분할 줄이기 (LOD)"],
        grassThin: v["먼 잔디 밀도 줄이기"],
        grassDiag: "none", // 모바일 진단 전용 (lab/diagnose.ts가 직접 바꾼다)
        wind: v["바람 켜기"],
        windStrength: v["바람 세기"],
        windSpeed: v["바람 속도"],
        grassHeight: v["잔디 높이 배율"],
        grassWidth: v["잔디 폭 배율"],
        grassOnWater: v["물웅덩이에도 심기"],
        cursorPush: v["마우스 효과 켜기"],
        cursorRadius: v["커서 반경 (m)"],
        cursorStrength: v["커서 세기"],
        cursorRecover: v["다시 서는 시간 (초)"],
        grain: v["그레인 켜기"],
        grainAmount: v["그레인 세기"],
        grainSize: v["입자 크기 (CSS px)"],
        grainDark: v["어두운 곳 그레인"],
        camAngle: v["카메라 방위 (°)"],
        camHeight: v["카메라 높이 (m)"],
        camDistance: v["카메라 거리 (m)"],
        camPanX: v["카메라 좌우 패닝 (m)"],
        homeAngle: v["홈 방위 (°)"],
        homeDistance: v["홈 거리 (m)"],
        homeLift: v["홈 높이 (m)"],
        homeShift: v["홈 시야 이동"],
        homePanX: v["홈 좌우 패닝 (m)"],
        homePanY: v["홈 위아래 패닝 (m)"],
        homePanYPortrait: v["홈 위아래 패닝 - 세로 화면 (m)"],
        homeFov: v["홈 화각 (°)"],
        homeShiftY: v["홈 세로 시야 이동 (-면 하늘이 넓어짐)"],
        homeShiftYPortrait: v["홈 세로 시야 이동 - 세로 화면"],
        homeParallax: v["홈 마우스 시차 세기"],
        moonAz: v["달 방위 (°)"],
        moonEl: v["달 고도 (°)"],
        skyRotation: v["하늘 전체 회전 (°, 달·은하수·별 함께)"],
        starDensity: v["별 밀도"],
        starBright: v["별 밝기"],
        starTwinkle: v["별 반짝임"],
        milkyWay: v["은하수 세기"],
        milkyRotation: v["은하수 방위 (°)"],
        milkyLanes: v["암흑대 세기"],
        meteors: v["별똥별 켜기"],
        meteorInterval: v["별똥별 간격 (초)"],
        meteorBright: v["별똥별 밝기"],
        meteorLength: v["별똥별 길이"],
        meteorMin: v["한 번에 최소 개수"],
        meteorMax: v["한 번에 최대 개수"],
        // 버튼이 올린 카운터는 패널 값에 없으므로 스토어 값을 그대로 둔다
        meteorNow: useLab.getState().scene.meteorNow,
        treeLayers: v["숲 겹 수"] as number,
        treeHeight: v["숲 높이"],
        fireflies: v["반딧불이 수"] as number,
        fireflySize: v["반딧불이 크기 (m)"],
        fireflyBright: v["반딧불이 밝기"],
        fireflySpeed: v["반딧불이 속도"],
        fireflyFalloff: v["거리 감쇠"],
        fireflyMinPx: v["최소 크기 (CSS px)"],
        fireflyMaxHeight: v["최대 높이 (m)"],
        cursorFireflies: v["마우스 반딧불이 켜기"],
        cursorFireflyCount: v["따라오는 반딧불이 수"],
        cursorFireflySize: v["반딧불이 기준 크기 (m)"],
        cursorFireflySizeJitter: v["크기 불규칙성"],
        cursorFireflyLagMin: v["빠른 쪽 지연 (초)"],
        cursorFireflyLagMax: v["느린 쪽 지연 (초)"],
        cursorFireflyFollow: v["따라가는 길 최대 속도 (m/s)"],
        cursorFireflySwarm: v["제자리 쫓는 세기"],
        cursorFireflyLinger: v["멈춘 뒤 사라지는 시간 (초)"],
        cursorFireflyBright: v["마우스 반딧불이 밝기"],
        cursorGlow: v["주변 밝히기 세기"],
        cursorGlowRadius: v["밝히는 반경 (m)"],
        rainCount: v["빗방울 개수"] as number,
        rainSpeed: v["떨어지는 속도 (m/s)"],
        rainSpread: v["비 범위 (m)"],
        rainSparkleOn: v["반짝이는 빗방울"],
        rainSparkle: v["반짝임 빈도"],
        rainSparkleBoost: v["반짝임 세기"],
        lightning: v["번개 켜기"],
        lightningStrength: v["번개 세기"],
        lightningNow: useLab.getState().scene.lightningNow,
        puddles: v["물웅덩이 켜기"],
        waterLevel: v["수면 높이 (cm)"] / 100,
        reflection: v["평면 반사"],
        reflectionRes: v["반사 해상도"] as number,
        blur: v["반사 흐림 (밉맵)"],
        grassInReflection: v["반사에 잔디 포함"],
        rippleRadius: v["파문 반경 R"] as number,
        rippleBake: v["파문 굽기 (타일 텍스처)"],
        rippleFar: v["파문 거리 (m)"],
        puddleInGround: v["땅에 물 그리기 (새 방식)"],
        puddleDampBand: v["젖은 물가 폭 (mm)"] / 1000,
        puddleDampDark: v["젖은 돌 밝기"],
        puddleEdge: v["물가 전환 깊이 (mm)"] / 1000,
        reflectionEvery: v["반사 갱신 간격 (프레임)"] as number,
        terrainOpaque: v["돌 지형 불투명 처리"],
        terrainBake: v["돌 지형 확산광 굽기"],
        skyLast: v["하늘을 마지막에 그리기"],
        grainSingle: v["그레인 한 번에 그리기 (근사)"],
        moonOn: v["달 켜기"],
        lampOn: v["등 켜기"],
        lampType: v["등 종류"] as "point" | "rect",
        rectIntensity: v["사각 조명 세기"],
        rectSize: v["사각 조명 크기 (m)"],
        hemiOn: v["하늘빛 켜기"],
        lightningLight: v["번개 조명 (점광원)"],
        moonIntensity: v["달빛"],
        lampIntensity: v["등 세기"],
        lampColor: v["등 색"],
        lampPos: v["등 위치"] as [number, number, number],
        deskLampOn: v["책상 스탠드 켜기"],
        deskLampIntensity: v["책상 스탠드 세기"],
        hemiIntensity: v["하늘빛"],
        envIntensity: v["환경맵 세기"],
        moonColor: v["달빛 색"],
        lampDistance: v["등 거리 (m, 0 = 끝없음)"],
        lampDecay: v["등 감쇠 (펜던트·스탠드)"],
        deskLampDistance: v["책상 스탠드 거리 (m)"],
        hemiSky: v["하늘빛 위 색"],
        hemiGround: v["하늘빛 아래 색"],
        bulbGlow: v["전구 발광 (등 세기 6 기준)"],
        shadeGlow: v["갓 발광 (등 세기 6 기준)"],
        deskBulbGlow: v["스탠드 전구 발광 (스탠드 세기 2.5 기준)"],
        gardenColor: v["정원등 색"],
        gardenGlow: v["정원등 발광"],
        grassLampGlow: v["잔디에 비친 등빛"],
        waterLampGlow: v["수면에 비친 등빛"],
        lightningEnvFlash: v["번개 환경맵 섬광"],
        leafShader: v["잎 셰이더 (투과·젖은 반짝임)"],
        leafTrans: v["잎 투과"],
        leafGlint: v["잎 젖은 반짝임"],
        leafTint: v["잎 투과 색"],
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // 사이트 오버레이가 큰 z-index를 쓰므로 패널을 그 위로 올린다.
  return (
    <>
      <LabTitlePreview />
      <div className="lab-panel" style={{ position: "fixed", top: 0, right: 0, zIndex: 10000004 }}>
        <Leva
          titleBar={{ title: "R3F 실험실" }}
          theme={{ sizes: { rootWidth: "360px", controlWidth: "120px" } }}
        />
      </div>
    </>
  );
}
