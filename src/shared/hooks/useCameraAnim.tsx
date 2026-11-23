import { OverlayTypes, useCameraBlock, useCameraInit, useOverlay, type Wpos } from "../stores";
import { GsapEase } from "../constants/gsap";
import { useCallback } from "react";
import gsap from "gsap";
import { BASE_FOV } from "../constants/camera";
import { overviewFov } from "../utils/cameraFit";
import { homeShift, homeShiftY, viewShift } from "../utils/viewShift";
import { useLab } from "@/features/lab/store";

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

// 먼 이동을 돌아서 할 때의 중심(퍼걸러 중심 = 전체 장면 타깃), 기준 거리, 가운데에서 떠오르는 높이
const ARC_PIVOT = { x: 0, z: 0 };
const ARC_MIN_DISTANCE = 3;
const ARC_LIFT = 0.6;

// 지금 움직이는 카메라 타임라인. 새 이동이 시작되면 이전 것을 멈춘다.
// gsap.isTweening()은 타임라인 안의 tween이 첫 프레임을 그리기 전에는 false라서 쓰지 않는다
// (그 사이 CameraControl이 카메라를 홈 자세로 순간이동시켰다).
let currentMove: gsap.core.Timeline | null = null;
export const isCameraMoving = () => !!currentMove && currentMove.progress() < 1;

// 카메라 위치·타깃·FOV·시야 이동을 한 타임라인으로 옮긴다.
function move({ pos, target, fov, shift, shiftY = 0, duration, ease, onComplete }: Move) {
  const { cameraRef, controlRef } = useCameraInit.getState();
  const camera = cameraRef?.current;
  const controls = controlRef?.current;
  if (!camera || !controls) {
    console.warn("There is no camera");
    return;
  }

  currentMove?.kill();
  const tl = gsap.timeline({
    onComplete: () => {
      if (currentMove === tl) currentMove = null;
      onComplete();
    },
  });
  currentMove = tl;
  const from = camera.position.clone();
  if (Math.hypot(pos.x - from.x, pos.z - from.z) < ARC_MIN_DISTANCE) {
    tl.to(camera.position, { ...pos, duration, ease }, 0);
  } else {
    // 먼 이동(홈 ↔ 탐험)은 직선 대신 퍼걸러 중심을 돌아서 온다. 직선이면 블라인드를 뚫고 지나간다.
    // 방위·반지름·높이를 따로 보간하고, 가운데쯤 살짝 떠오른다.
    const a0 = Math.atan2(from.z - ARC_PIVOT.z, from.x - ARC_PIVOT.x);
    let a1 = Math.atan2(pos.z - ARC_PIVOT.z, pos.x - ARC_PIVOT.x);
    if (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
    if (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
    const r0 = Math.hypot(from.x - ARC_PIVOT.x, from.z - ARC_PIVOT.z);
    const r1 = Math.hypot(pos.x - ARC_PIVOT.x, pos.z - ARC_PIVOT.z);
    const k = { p: 0 };
    tl.to(
      k,
      {
        p: 1,
        duration,
        ease,
        onUpdate: () => {
          const p = k.p;
          const a = a0 + (a1 - a0) * p;
          const r = r0 + (r1 - r0) * p;
          camera.position.set(
            ARC_PIVOT.x + r * Math.cos(a),
            from.y + (pos.y - from.y) * p + ARC_LIFT * Math.sin(Math.PI * p),
            ARC_PIVOT.z + r * Math.sin(a),
          );
        },
      },
      0,
    );
  }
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
}

export default function useCameraAnim() {
  // 인트로에서 start를 누른 순간: 카메라는 이미 홈 자세에 있으므로(CameraControl) 바로 홈 오버레이를 켠다
  const enterHome = useCallback(() => {
    useCameraBlock.getState().setCameraBlock(true);
    const o = useOverlay.getState();
    o.setType(OverlayTypes.HOME);
    o.setActive(true);
  }, []);

  const toHome = useCallback(() => {
    const o = useOverlay.getState();
    useCameraBlock.getState().setCameraBlock(true);
    o.setLowDpr(false);
    o.setActive(false);
    const from = o.type;
    o.setType(OverlayTypes.HOME);
    const camera = useCameraInit.getState().cameraRef?.current;
    const home = homePose();
    move({
      ...home,
      fov: BASE_FOV,
      shift: camera ? homeShift(camera.aspect) : 0,
      shiftY: camera ? homeShiftY(camera.aspect) : 0,
      duration: from === OverlayTypes.SCREEN ? 2 : 2.5,
      ease: GsapEase.POWER3_INOUT,
      onComplete: () => useOverlay.getState().setActive(true),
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
      duration: 2.5,
      ease: GsapEase.POWER3_INOUT,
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
      fov: BASE_FOV,
      shift: 0,
      duration: 2,
      ease: GsapEase.POWER2_INOUT,
      onComplete: () => {
        const s = useOverlay.getState();
        s.setLowDpr(true);
        s.setActive(true);
      },
    });
  }, []);

  // 맥북 화면에서 back: 들어오기 전 화면(홈 또는 탐험)으로
  const back = useCallback(() => {
    if (useOverlay.getState().prev === OverlayTypes.EXPLORE) toExplore();
    else toHome();
  }, [toHome, toExplore]);

  return { enterHome, toHome, toExplore, toScreen, back };
}
