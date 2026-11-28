import { OverlayTypes, useCameraBlock, useCameraInit, useOverlay } from "@/shared/stores";
import { GsapEase } from "@/shared/constants/gsap";
import gsap from "gsap";
import { overviewFov } from "@/shared/utils/cameraFit";
import { useShallow } from "zustand/shallow";
import { useEffect, useRef } from "react";
import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import { degToRad } from "three/src/math/MathUtils.js";
import * as THREE from "three";
import { type OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useFrame, useThree } from "@react-three/fiber";
import { homeFov, homePose, isCameraMoving, overviewPose, screenFov } from "@/shared/hooks/useCameraAnim";
import { applyViewShift, homeShift, homeShiftY, viewShift } from "@/shared/utils/viewShift";
import { homeMotion } from "@/shared/utils/homeMotion";
import { useLab } from "@/features/lab/store";

// 홈 화면 움직임 크기: 마우스 시차(m, 실험실 "홈 마우스 시차 세기" 1일 때), 호버 다가가기(화면까지 거리 비율)
const HOME_PARALLAX = { x: 0.05, y: 0.025 };
const HOME_FOCUS = 0.07;

export default function CameraControl() {
  const { size } = useThree(); // 현재 캔버스 크기를 가져옵니다.

  const localCameraRef = useRef<THREE.PerspectiveCamera>(null!);
  const localControlRef = useRef<OrbitControlsImpl>(null!);

  const type = useOverlay((state) => state.type);
  const typeRef = useRef(type);
  useEffect(() => {
    typeRef.current = type;
  }, [type]);

  // FOV is owned imperatively, here and in the gsap timelines in useCameraAnim.
  // Do NOT pass a `fov` prop to <PerspectiveCamera> below: drei reapplies props
  // on re-render and would clobber whatever the tween left behind.
  //
  // The screen close-up fits the monitor by distance (see Screen.tsx) at
  // screenFov: halfway from the home FOV to BASE_FOV, so the home <-> screen
  // flight changes the FOV only half as much. Only the overview pose widens as the viewport
  // narrows, and only up to MAX_FOV -- past that the room crops instead of
  // going fisheye.
  //
  // This only reconciles resizes; `type` is read through a ref so switching
  // poses doesn't snap the FOV out from under the gsap tween that owns it.
  useEffect(() => {
    const camera = localCameraRef.current;
    if (!camera) return;

    // Only the overview pose widens: EXPLORE, and NONE (intro + opening
    // cinematic), which starts from the overview. HOME uses its own narrow FOV
    // (homeFov, lab store); the screen close-up uses screenFov. Mid-tween (the
    // opening move) the tween owns the FOV.
    const t = typeRef.current;
    if (t === OverlayTypes.NONE && isCameraMoving()) return;
    camera.fov =
      t === OverlayTypes.EXPLORE || t === OverlayTypes.NONE
        ? overviewFov(size.width / size.height)
        : t === OverlayTypes.HOME
          ? homeFov(size.width / size.height)
          : screenFov(size.width / size.height);
    camera.updateProjectionMatrix();
  }, [size]);

  const setRefs = useCameraInit((state) => state.setRefs);

  const cameraBlock = useCameraBlock((state) => state.cameraBlock);

  // Set Camera init position
  const { target, pos } = useCameraInit(
    useShallow((state) => ({
      target: state.target,
      pos: state.pos,
    })),
  );

  // Camera position is owned imperatively too -- do NOT pass a `position` prop
  // to <PerspectiveCamera>. Screen.tsx re-derives `pos` on every resize, and a
  // prop would teleport the camera to the close-up pose even while in the
  // overview or mid-tween.
  //
  // - NONE (intro + opening cinematic): the camera sits at the overview pose
  //   until the opening move takes it home. Re-place it on resize unless that
  //   move is running.
  // - HOME: the camera sits at the home pose, which is derived from the screen
  //   pose, so re-place it whenever `pos` changes, unless a tween (toHome) is
  //   already moving it. The view shift follows the aspect.
  // - SCREEN: ease to the re-fitted distance. Skip the run where only the type
  //   flipped; entering the pose is toScreen's job.
  // - EXPLORE: `pos` is irrelevant to the overview pose, leave the camera alone.
  const posRef = useRef(pos);
  useEffect(() => {
    const camera = localCameraRef.current;
    const prev = posRef.current;
    posRef.current = pos;

    if (!camera) return;

    if (type === OverlayTypes.NONE) {
      const controls = localControlRef.current;
      if (!isCameraMoving() && controls) {
        const o = overviewPose();
        camera.position.set(o.pos.x, o.pos.y, o.pos.z);
        controls.target.set(o.target.x, o.target.y, o.target.z);
        controls.update();
        viewShift.value = 0;
        viewShift.y = 0;
      }
      return;
    }

    if (type === OverlayTypes.HOME) {
      const controls = localControlRef.current;
      if (!isCameraMoving() && controls) {
        const home = homePose();
        camera.position.set(home.pos.x, home.pos.y, home.pos.z);
        controls.target.set(home.target.x, home.target.y, home.target.z);
        controls.update();
        viewShift.value = homeShift(size.width / size.height);
        viewShift.y = homeShiftY(size.width / size.height);
      }
      return;
    }

    if (type !== OverlayTypes.SCREEN || prev === pos) return;

    gsap.to(camera.position, {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      duration: 0.4,
      ease: GsapEase.POWER2_OUT,
      overwrite: "auto",
    });
  }, [pos, type, size]);

  // 홈 화면의 작은 움직임: 마우스 시차, 호버하면 다가가기·시야 넓히기 (shared/utils/homeMotion.ts)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      homeMotion.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      homeMotion.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  const reducedMotion = useRef(
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const motionTmp = useRef({
    forward: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
  });

  // 시야 이동(viewShift)을 카메라 투영에 반영한다. 값이 그대로면 아무것도 하지 않는다.
  useFrame(({ size }, delta) => {
    const camera = localCameraRef.current;
    if (!camera) return;

    const m = homeMotion;
    const c = m.current;
    const still = reducedMotion.current;
    c.x = THREE.MathUtils.damp(c.x, still ? 0 : m.pointer.x, 2.5, delta);
    c.y = THREE.MathUtils.damp(c.y, still ? 0 : m.pointer.y, 2.5, delta);
    c.focus = THREE.MathUtils.damp(c.focus, m.focus, 3, delta);

    const overlay = useOverlay.getState();
    if (overlay.type === OverlayTypes.HOME && overlay.active && !isCameraMoving()) {
      const { pos, target } = homePose();
      const k = useLab.getState().scene.homeParallax;
      const v = motionTmp.current;
      v.forward.set(target.x - pos.x, target.y - pos.y, target.z - pos.z);
      const dist = v.forward.length();
      v.forward.divideScalar(dist || 1);
      v.right.crossVectors(v.forward, v.up).normalize();
      camera.position
        .set(pos.x, pos.y, pos.z)
        .addScaledVector(v.forward, dist * HOME_FOCUS * c.focus)
        .addScaledVector(v.right, HOME_PARALLAX.x * k * c.x)
        .addScaledVector(v.up, HOME_PARALLAX.y * k * c.y);
      camera.lookAt(target.x, target.y, target.z);
      const aspect = size.width / size.height;
      viewShift.value = homeShift(aspect);
      viewShift.y = homeShiftY(aspect);
    }

    applyViewShift(camera, size.width, size.height);
  });

  useEffect(() => {
    setRefs({
      cameraRef: localCameraRef,
      controlRef: localControlRef,
    });
  }, []);

  return (
    <>
      <OrbitControls
        ref={localControlRef}
        makeDefault
        target={[target.x, target.y, target.z]}
        maxPolarAngle={degToRad(89.5)}
        dampingFactor={0.05}
        maxDistance={10}
        enablePan={false}
        enabled={!cameraBlock}
      />
      <PerspectiveCamera
        ref={localCameraRef}
        near={0.01}
        far={50}
        makeDefault
      />
    </>
  );
}
