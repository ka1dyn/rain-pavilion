import { OverlayTypes, useCameraBlock, useCameraInit, useOverlay, type Wpos } from "../stores";
import { GsapEase } from "../constants/gsap";
import { useCallback } from "react";
import gsap from "gsap";
import { BASE_FOV } from "../constants/camera";
import { overviewFov } from "../utils/cameraFit";
import { homeShift, viewShift } from "../utils/viewShift";
import { useLab } from "@/features/lab/store";

// 전체 장면(overview) 카메라 위치. 실험실 "카메라" 값(퍼걸러 중심 방위·높이·거리)으로 정한다.
// 기본값: 기존 위치에서 퍼걸러를 중심으로 24° 돌리고, 1.7m 높이, 조작 범위 상한(10m)에 가까운 9.9m.
// 달이 화면 왼쪽 위에, 은하수가 오른쪽 끝에 절반쯤 걸린다.
export const overviewPosition = () => {
  const n = useLab.getState().scene;
  const target = { x: 0, y: 1, z: 0 }; // 아래 애니메이션의 컨트롤 타깃과 같다
  const dy = n.camHeight - target.y;
  const r = Math.sqrt(Math.max(n.camDistance ** 2 - dy * dy, 0.01));
  const a = (n.camAngle * Math.PI) / 180;
  return { x: r * Math.cos(a), y: n.camHeight, z: r * Math.sin(a) };
};
const OVERVIEW_TARGET: Wpos = { x: 0, y: 1, z: 0 };

// 홈(첫 화면) 카메라. 맥북 화면 정면(Screen.tsx가 정한 screen pose의 방향)에서 homeAngle만큼 돌리고,
// homeDistance만큼 물러나 homeLift만큼 올린 곳에서 화면 중심을 본다.
// 맥북을 화면 오른쪽에 두는 건 카메라를 돌리지 않고 시야만 옮겨서 한다 (viewShift). 그래서 맥북이 비스듬해지지 않는다.
export const homePose = (): { pos: Wpos; target: Wpos } => {
  const n = useLab.getState().scene;
  const { target, pos } = useCameraInit.getState();
  const dx = pos.x - target.x;
  const dz = pos.z - target.z;
  const len = Math.hypot(dx, dz) || 1;
  const a = (n.homeAngle * Math.PI) / 180;
  const ux = (dx * Math.cos(a) - dz * Math.sin(a)) / len;
  const uz = (dx * Math.sin(a) + dz * Math.cos(a)) / len;
  return {
    pos: {
      x: target.x + ux * n.homeDistance,
      y: target.y + n.homeLift,
      z: target.z + uz * n.homeDistance,
    },
    target: { ...target },
  };
};

interface Move {
  pos: Wpos;
  target: Wpos;
  fov: number;
  shift: number;
  duration: number;
  ease: GsapEase;
  onComplete: () => void;
}

// 카메라 위치·타깃·FOV·시야 이동을 한 타임라인으로 옮긴다.
function move({ pos, target, fov, shift, duration, ease, onComplete }: Move) {
  const { cameraRef, controlRef } = useCameraInit.getState();
  const camera = cameraRef?.current;
  const controls = controlRef?.current;
  if (!camera || !controls) {
    console.warn("There is no camera");
    return;
  }

  const tl = gsap.timeline({ onComplete });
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
  tl.to(viewShift, { value: shift, duration, ease }, 0);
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
      pos: overviewPosition(),
      target: OVERVIEW_TARGET,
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
