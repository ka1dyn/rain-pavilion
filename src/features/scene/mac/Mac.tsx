import type { ThreeEvent } from "@react-three/fiber";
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

const clickable = () => {
  const { type, active } = useOverlay.getState();
  return (
    active && (type === OverlayTypes.HOME || type === OverlayTypes.EXPLORE)
  );
};

export default function Mac() {
  const { toScreen } = useCameraAnim();
  const { scene } = useSceneGLTF("/models/macbook/macbook_fix.glb");

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!clickable()) return;
    document.body.style.cursor = "pointer";
    if (useOverlay.getState().type === OverlayTypes.HOME) homeMotion.focus = 1;
  };
  const onOut = () => {
    document.body.style.cursor = "";
    homeMotion.focus = 0;
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!clickable() || e.delta > CLICK_MAX_DRAG_PX) return;
    onOut();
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
