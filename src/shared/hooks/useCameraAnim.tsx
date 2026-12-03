import { OverlayTypes, useCameraBlock, useCameraInit, useOverlay, type Wpos } from "../stores";
import { GsapEase } from "../constants/gsap";
import { useCallback } from "react";
import gsap from "gsap";
import { BASE_FOV } from "../constants/camera";
import { overviewFov } from "../utils/cameraFit";
import { homeShift, homeShiftY, viewShift } from "../utils/viewShift";
import { useLab } from "@/features/lab/store";
import { homeMotion } from "../utils/homeMotion";
import { isCompact } from "./useCompact";
import { enterDive } from "@/features/screen/dive";

// 전체 장면(overview) 카메라 자세. 실험실 "카메라" 값(정자 중심 방위·높이·거리·좌우 패닝)으로 정한다.
// 기본값 (11-23): 방위 51°, 높이 1.25m, 조작 범위 상한과 같은 10m, 좌우 패닝 -0.35m.
// 11-23: 정자 중심을 월드 원점으로 옮겨서 (0, 1, 0)이 곧 정자 중심이다. 비스듬히 보면 가까운 앞 왼쪽 모서리가 커 보여
// 정자 윤곽이 왼쪽으로 치우치므로 좌우 패닝(camPanX)으로 카메라와 보는 점을 함께 옮겨 윤곽을 가운데에 둔다.
export const overviewPose = (): { pos: Wpos; target: Wpos } => {
  const n = useLab.getState().scene;
  const target = { x: 0, y: 1, z: 0 };
  const dy = n.camHeight - target.y;
  const r = Math.sqrt(Math.max(n.camDistance ** 2 - dy * dy, 0.01));
  const a = (n.camAngle * Math.PI) / 180;
  const pos = { x: r * Math.cos(a), y: n.camHeight, z: r * Math.sin(a) };
  // 카메라 오른쪽 = 보는 방향 × 월드 위 (수평). 거리·보는 방향은 그대로다
  const fx = target.x - pos.x;
  const fz = target.z - pos.z;
  const rl = Math.hypot(fx, fz) || 1;
  const px = (-fz / rl) * n.camPanX;
  const pz = (fx / rl) * n.camPanX;
  return {
    pos: { x: pos.x + px, y: pos.y, z: pos.z + pz },
    target: { x: target.x + px, y: target.y, z: target.z + pz },
  };
};
export const overviewPosition = () => overviewPose().pos;

// 홈(첫 화면) 카메라. 맥북 화면 정면(Screen.tsx가 정한 screen pose의 방향)에서 homeAngle만큼 돌리고,
// homeDistance만큼 물러나 homeLift만큼 올린 곳에서 화면 중심을 본다.
// 맥북을 화면 오른쪽에 두는 건 카메라를 돌리지 않고 시야만 옮겨서 한다 (viewShift). 그래서 맥북이 비스듬해지지 않는다.
// 홈 카메라 세로 화각. 멀리서 좁게 찍어 책상이 원근 왜곡 없이 한 덩어리로 보이게 한다 (11-25).
// 화면이 좁으면(세로 화면, 4:3 등) 같은 세로 화각으로는 책상 양 끝이 잘린다. 그래서 책상 폭(HOME_FIT_HALF_W)이
// 가로로 들어오는 화각보다 작아지지 않게 넓힌다. 넓은 가로 화면에서는 실험실 값(homeFov) 그대로다.
const HOME_FIT_HALF_W = 0.62; // 책상 반폭 0.55m + 여유
export const homeFov = (aspect?: number) => {
  const n = useLab.getState().scene;
  const a =
    aspect ?? useCameraInit.getState().cameraRef?.current?.aspect ?? window.innerWidth / window.innerHeight;
  const halfW = Math.atan(HOME_FIT_HALF_W / n.homeDistance);
  const fit = (2 * Math.atan(Math.tan(halfW) / a) * 180) / Math.PI;
  return Math.max(n.homeFov, fit);
};

// 맥북 화면 자세의 세로 화각: 홈 화각에서 BASE_FOV(50°) 쪽으로 SCREEN_FOV_BLEND만큼만 간다.
// 11-26: 예전에는 맥북 화면이 늘 50°라, 홈(데스크톱 26°)과 오갈 때 카메라가 움직이는 2초 동안 화각이 24° 바뀌었다.
// 움직이며 화각이 바뀌는 돌리 줌 느낌은 남기고 싶지만 너무 세서(멀미) 절반으로 줄인다:
//   데스크톱 26° -> 38° (+12°), 태블릿 세로 39.5° -> 44.8° (+5°), 휴대폰 세로 60.7° -> 55.4° (-5°)
// 화면 평면은 카메라를 정면으로 보므로 화각이 달라도 모양이 그대로고, 화면이 차지하는 크기는 거리로 맞춘다 (Screen.tsx fitDistance)
const SCREEN_FOV_BLEND = 0.5;
export const screenFov = (aspect?: number) => {
  const home = homeFov(aspect);
  return home + (BASE_FOV - home) * SCREEN_FOV_BLEND;
};

export const homePose = (): { pos: Wpos; target: Wpos } => {
  const n = useLab.getState().scene;
  const { target, pos, cameraRef } = useCameraInit.getState();
  const dx = pos.x - target.x;
  const dz = pos.z - target.z;
  const len = Math.hypot(dx, dz) || 1;
  const a = (n.homeAngle * Math.PI) / 180;
  const ux = (dx * Math.cos(a) - dz * Math.sin(a)) / len;
  const uz = (dx * Math.sin(a) + dz * Math.cos(a)) / len;
  const cam = {
    x: target.x + ux * n.homeDistance,
    y: target.y + n.homeLift,
    z: target.z + uz * n.homeDistance,
  };
  // 패닝: 카메라와 보는 점을 함께 카메라의 오른쪽·위 방향으로 옮긴다 (보는 방향은 그대로라 맥북이 비스듬해지지 않는다)
  const fx = target.x - cam.x;
  const fy = target.y - cam.y;
  const fz = target.z - cam.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  const rl = Math.hypot(fz, fx) || 1;
  const right = { x: -fz / rl, y: 0, z: fx / rl }; // forward × 월드 위
  const up = {
    // right × forward
    x: (right.y * fz - right.z * fy) / fl,
    y: (right.z * fx - right.x * fz) / fl,
    z: (right.x * fy - right.y * fx) / fl,
  };
  // 세로 화면(모바일)은 위아래 패닝을 따로 쓴다 (viewShift.ts의 세로 화면 판단과 같은 aspect < 1)
  const aspect = cameraRef?.current?.aspect ?? window.innerWidth / window.innerHeight;
  const px = n.homePanX;
  const py = aspect < 1 ? n.homePanYPortrait : n.homePanY;
  const pan = (p: Wpos): Wpos => ({
    x: p.x + right.x * px + up.x * py,
    y: p.y + right.y * px + up.y * py,
    z: p.z + right.z * px + up.z * py,
  });
  return { pos: pan(cam), target: pan(target) };
};

interface Move {
  pos: Wpos;
  target: Wpos;
  fov: number;
  shift: number;
  shiftY?: number;
  duration: number;
  ease: GsapEase;
  onComplete: () => void;
}

// 지금 움직이는 카메라 타임라인. 새 이동이 시작되면 이전 것을 멈춘다.
// gsap.isTweening()은 타임라인 안의 tween이 첫 프레임을 그리기 전에는 false라서 쓰지 않는다
// (그 사이 CameraControl이 카메라를 홈 자세로 순간이동시켰다).
let currentMove: gsap.core.Timeline | null = null;
export const isCameraMoving = () => !!currentMove && currentMove.progress() < 1;

// 카메라 위치·타깃·FOV·시야 이동을 한 타임라인으로 옮긴다. 위치는 곧은 직선으로 간다
// (예전에는 먼 이동을 퍼걸러 중심을 돌며 떠올라서 했는데, 카메라가 휘돌아 정신없었다).
// 만든 타임라인을 돌려준다: 오프닝 연출은 이것을 자기 타임라인에 끼워 넣어 Skip할 때 함께 끝낸다.
function move({ pos, target, fov, shift, shiftY = 0, duration, ease, onComplete }: Move) {
  const { cameraRef, controlRef } = useCameraInit.getState();
  const camera = cameraRef?.current;
  const controls = controlRef?.current;
  if (!camera || !controls) {
    console.warn("There is no camera");
    return null;
  }

  currentMove?.kill();
  const tl = gsap.timeline({
    onComplete: () => {
      if (currentMove === tl) currentMove = null;
      onComplete();
    },
  });
  currentMove = tl;
  tl.to(camera.position, { ...pos, duration, ease }, 0);
  tl.to(
    controls.target,
    { ...target, duration, ease, onUpdate: () => controls.update() },
    0,
  );
  tl.to(
    camera,
    { fov, duration, ease, onUpdate: () => camera.updateProjectionMatrix() },
    0,
  );
  tl.to(viewShift, { value: shift, y: shiftY, duration, ease }, 0);
  return tl;
}

// 홈 자세로 가는 이동 (FOV·시야 이동 포함)
function homeMove(duration: number, ease: GsapEase, onComplete: () => void) {
  const camera = useCameraInit.getState().cameraRef?.current;
  return move({
    ...homePose(),
    fov: homeFov(camera?.aspect),
    shift: camera ? homeShift(camera.aspect) : 0,
    shiftY: camera ? homeShiftY(camera.aspect) : 0,
    duration,
    ease,
    onComplete,
  });
}

// 오프닝 연출에서 전체 장면 → 홈으로 들어가는 이동. 타임라인을 돌려주고, 끝난 뒤 할 일은 연출이 맡는다
export const introMove = (duration: number, ease: GsapEase) =>
  homeMove(duration, ease, () => {});

// 홈에 도착하는 순간 마우스 시차(와 호버 다가가기)를 0에서부터 다시 따라가게 한다.
// 시차의 현재 값은 다른 화면에 있을 때도 매 프레임 마우스를 따라가므로(CameraControl), 그대로 켜면
// 시차 없는 홈 자세로 날아와 멈춘 순간 그동안의 마우스 위치만큼 카메라가 한 번에 옮겨 가 순간이동처럼 끊긴다
// (11-26: 맥북 화면에서 back, 탐험에서 home으로 돌아올 때 그랬다. 오프닝 연출 끝(arriveHome)은 원래 이렇게 했다)
function resetHomeParallax() {
  homeMotion.current.x = 0;
  homeMotion.current.y = 0;
  homeMotion.current.focus = 0;
}

// 오프닝 연출이 끝난 순간: 카메라는 홈 자세에 있으므로 홈 오버레이를 켠다
export function arriveHome() {
  useCameraBlock.getState().setCameraBlock(true);
  resetHomeParallax();
  const o = useOverlay.getState();
  o.setType(OverlayTypes.HOME);
  o.setActive(true);
}

// 인트로 다시 보기: 카메라를 오프닝이 시작하는 전체 장면 자리(overview)로 바로 옮긴다 (번개 섬광으로 끊는다).
// 화면 상태는 NONE이 되어 홈 오버레이가 숨고, 이어지는 연출(Cinematic)이 다시 홈까지 데려간다.
// FOV는 CameraControl이 창 크기가 바뀔 때만 맞추므로 여기서 직접 넓힌다.
export function jumpToOverview() {
  const { cameraRef, controlRef } = useCameraInit.getState();
  const camera = cameraRef?.current;
  const controls = controlRef?.current;
  if (!camera || !controls) return false;
  currentMove?.kill();
  currentMove = null;
  useCameraBlock.getState().setCameraBlock(true);
  const o = useOverlay.getState();
  o.setActive(false);
  o.setLowDpr(false);
  o.setType(OverlayTypes.NONE);
  const { pos, target } = overviewPose();
  camera.position.set(pos.x, pos.y, pos.z);
  controls.target.set(target.x, target.y, target.z);
  controls.update();
  camera.fov = overviewFov(camera.aspect);
  camera.updateProjectionMatrix();
  viewShift.value = 0;
  viewShift.y = 0;
  return true;
}

// 홈 ↔ 탐험 이동. 직선이라 예전(2.5s, power3)보다 짧고 부드럽게
const MOVE = { duration: 2.2, ease: GsapEase.POWER2_INOUT };

export default function useCameraAnim() {
  const toHome = useCallback(() => {
    const o = useOverlay.getState();
    useCameraBlock.getState().setCameraBlock(true);
    o.setLowDpr(false);
    o.setActive(false);
    o.setType(OverlayTypes.HOME);
    homeMove(MOVE.duration, MOVE.ease, () => {
      resetHomeParallax();
      useOverlay.getState().setActive(true);
    });
  }, []);

  const toExplore = useCallback(() => {
    const o = useOverlay.getState();
    useCameraBlock.getState().setCameraBlock(true);
    o.setLowDpr(false);
    o.setActive(false);
    o.setType(OverlayTypes.EXPLORE);
    const camera = useCameraInit.getState().cameraRef?.current;
    move({
      ...overviewPose(),
      fov: camera ? overviewFov(camera.aspect) : BASE_FOV,
      shift: 0,
      duration: MOVE.duration,
      ease: MOVE.ease,
      onComplete: () => {
        useCameraBlock.getState().setCameraBlock(false);
        useOverlay.getState().setActive(true);
      },
    });
  }, []);

  const toScreen = useCallback(() => {
    const o = useOverlay.getState();
    useCameraBlock.getState().setCameraBlock(true);
    if (o.type === OverlayTypes.HOME || o.type === OverlayTypes.EXPLORE)
      o.setPrev(o.type);
    o.setActive(false);
    o.setType(OverlayTypes.SCREEN);
    const { pos, target } = useCameraInit.getState();
    move({
      pos,
      target,
      fov: screenFov(useCameraInit.getState().cameraRef?.current?.aspect),
      shift: 0,
      duration: 2,
      ease: GsapEase.POWER2_INOUT,
      onComplete: () => {
        const s = useOverlay.getState();
        s.setLowDpr(true);
        // 12-03: 휴대폰(좁은 화면)에서는 맥북 화면이 너무 작게 보여 아이콘을 누를 수 없으므로 도착하면 바로 dive한다.
        // 휴대폰 홈 화면(screen/components/mobile)의 exit은 이 화면 모드가 아니라 들어오기 전 화면으로 돌아간다
        if (isCompact()) enterDive();
        else s.setActive(true);
      },
    });
  }, []);

  // 맥북 화면에서 back: 들어오기 전 화면(홈 또는 탐험)으로
  const back = useCallback(() => {
    if (useOverlay.getState().prev === OverlayTypes.EXPLORE) toExplore();
    else toHome();
  }, [toHome, toExplore]);

  return { toHome, toExplore, toScreen, back };
}
