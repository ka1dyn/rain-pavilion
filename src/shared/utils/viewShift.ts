import * as THREE from "three";
import { useLab } from "@/features/lab/store";

// 시야 이동(off-axis): 카메라를 돌리지 않고 화면에 비친 장면만 옆으로 민다.
// value는 화면 너비 비율이다. 0.2면 장면 전체가 오른쪽으로 화면 너비의 20%만큼 간다.
// gsap이 value를 tween하고, CameraControl이 매 프레임 camera.setViewOffset으로 반영한다.
// 주의: drei Html(transform)은 이 이동을 모른다. 그래서 시야를 민 홈 자세에서는 맥북 화면 DOM을 숨겨야 한다
// (기본값 "DOM은 화면 모드에서만"이 그렇게 한다).
export const viewShift = { value: 0 };

// 홈 자세에서 쓸 시야 이동. 세로 화면에서는 맥북을 가운데에 둔다.
export const homeShift = (aspect: number) =>
  aspect < 1 ? 0 : useLab.getState().scene.homeShift;

export function applyViewShift(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
) {
  const offsetX = -viewShift.value * width;
  if (Math.abs(viewShift.value) < 1e-4) {
    if (camera.view?.enabled) camera.clearViewOffset();
    return;
  }
  const v = camera.view;
  if (
    v?.enabled &&
    v.offsetX === offsetX &&
    v.fullWidth === width &&
    v.fullHeight === height
  )
    return;
  camera.setViewOffset(width, height, offsetX, 0, width, height);
}
