import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { OverlayTypes, useOverlay } from "@/shared/stores";
import useCameraAnim from "@/shared/hooks/useCameraAnim";
import { homeMotion } from "@/shared/utils/homeMotion";
import { degToRad } from "three/src/math/MathUtils.js";
import Screen from "@/features/screen/Screen";
import ReflectLayer from "../components/ReflectLayer";
import { LAYOUT } from "../models/layout";
import { useSceneGLTF } from "../models/useSceneGLTF";

// 홈·탐험에서 맥북을 누르면 맥북 화면으로 간다. 끌어서 둘러본 뒤 손을 뗀 것(클릭으로 잡힘)은 무시한다.
const CLICK_MAX_DRAG_PX = 6;
// hover가 풀리는 신호(onPointerOut) 뒤 이만큼 기다렸다 푼다 (ms).
// 11-26: R3F는 그룹에 걸어도 마우스가 닿은 부품(덮개·화면 평면·키보드 판…)이 바뀌면 out을 보내고 한 프레임 뒤 over를 다시 보낸다.
// 화면 쪽은 평면이 겹쳐 있어 맥북 한가운데서도 그랬고, 그때마다 커서·카메라 다가가기가 끊겼다.
// 그 사이 over가 오면 풀지 않아서, 맥북 밖으로 나갔을 때만 풀린다
const HOVER_RELEASE_MS = 80; // 끊김 간격(한 프레임, 약 17ms)보다 넉넉하고, 나갈 때 늦게 풀리는 느낌은 없게

const clickable = () => {
  const { type, active } = useOverlay.getState();
  return (
    active && (type === OverlayTypes.HOME || type === OverlayTypes.EXPLORE)
  );
};

export default function Mac() {
  const { toScreen } = useCameraAnim();
  const { scene } = useSceneGLTF("/models/macbook/macbook_fix.glb");
  const gl = useThree((s) => s.gl);

  // 키보드 그림(1024px)은 홈 카메라가 낮은 각도(약 10°)로 비스듬히 본다. 비등방 필터가 없으면(GLTF 기본 1)
  // 세로로 눌린 만큼 작은 밉맵을 골라 글자까지 뭉개진다. 그래픽카드 최대값(보통 16)으로 올린다 (텍스처 한 장이라 비용이 거의 없다)
  useEffect(() => {
    const max = gl.capabilities.getMaxAnisotropy();
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.map && m.map.anisotropy !== max) {
        m.map.anisotropy = max;
        m.map.needsUpdate = true;
      }
    });
  }, [scene, gl]);

  const releaseTimer = useRef(0);
  useEffect(() => () => clearTimeout(releaseTimer.current), []);

  const release = () => {
    clearTimeout(releaseTimer.current);
    document.body.style.cursor = "";
    homeMotion.focus = 0;
  };
  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    clearTimeout(releaseTimer.current);
    if (!clickable()) return;
    document.body.style.cursor = "pointer";
    if (useOverlay.getState().type === OverlayTypes.HOME) homeMotion.focus = 1;
  };
  const onOut = () => {
    clearTimeout(releaseTimer.current);
    releaseTimer.current = window.setTimeout(release, HOVER_RELEASE_MS);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!clickable() || e.delta > CLICK_MAX_DRAG_PX) return;
    release();
    toScreen();
  };

  return (
    <>
      <group
        name="mac"
        // 새 책상 윗면에 놓는다 (art/scripts/params.py의 MAC_Y). 회전과 x, z는 예전 그대로
        rotation={[0, LAYOUT.mac.rotY, 0]}
        position={LAYOUT.mac.position}
        onPointerOver={onOver}
        onPointerOut={onOut}
        onClick={onClick}
      >
        {/* 몸체만 반사에 넣는다. Screen(drei Html)의 occlusion 평면이 반사에 구멍을 내지 않도록 밖에 둔다. */}
        <ReflectLayer>
          <group scale={0.15}>
            <primitive object={scene} position={[0, 0.1, 0]} rotation={[0, degToRad(-90), 0]} />
          </group>
        </ReflectLayer>
        <Screen rotation={[0, degToRad(-90), 0]} position={[0.161, 0.169, 0]} />
      </group>
    </>
  );
}
