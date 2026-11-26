import { useLab } from "@/features/lab/store";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { setMoonDir } from "../constants";
import { LIGHTNING } from "../lightningUniforms";
import { LAYOUT } from "../models/layout";

// RectAreaLight는 LTC 조회 텍스처가 있어야 PBR 재질에 빛이 닿는다. 한 번만 만든다
RectAreaLightUniformsLib.init();

// 밤 조명: 달빛(차가운 방향광) + 퍼걸러 아래 따뜻한 등 + 약한 하늘빛. 값은 실험실 "밤 조명" 슬라이더에서 온다.
// 장면 모델(정자·덩굴·가구·실외)은 이 조명의 lab 기본값과 그림자를 라이트맵에 구워 MeshBasic으로 그린다 (11-26, models/materials.ts).
// 그래서 이 조명은 맥북·땅(실시간 재질)에만 닿고, 그림자는 쓰지 않는다. 잔디와 수면은 조명 없는 셰이더라
// 등 위치·색·세기만 uniform으로 넘겨 따뜻한 빛을 흉내 낸다 (Grass.tsx, Water.tsx).
export default function DirectLights() {
  const moonIntensity = useLab((s) => s.scene.moonIntensity);
  const lampIntensity = useLab((s) => s.scene.lampIntensity);
  const lampColor = useLab((s) => s.scene.lampColor);
  const lampPos = useLab((s) => s.scene.lampPos);
  const hemiIntensity = useLab((s) => s.scene.hemiIntensity);
  const moonOn = useLab((s) => s.scene.moonOn);
  const lampOn = useLab((s) => s.scene.lampOn);
  const lampType = useLab((s) => s.scene.lampType);
  const rectIntensity = useLab((s) => s.scene.rectIntensity);
  const rectSize = useLab((s) => s.scene.rectSize);
  const hemiOn = useLab((s) => s.scene.hemiOn);
  const deskLampOn = useLab((s) => s.scene.deskLampOn);
  const deskLampIntensity = useLab((s) => s.scene.deskLampIntensity);
  const moonColor = useLab((s) => s.scene.moonColor);
  const lampDistance = useLab((s) => s.scene.lampDistance);
  const lampDecay = useLab((s) => s.scene.lampDecay);
  const deskLampDistance = useLab((s) => s.scene.deskLampDistance);
  const hemiSky = useLab((s) => s.scene.hemiSky);
  const hemiGround = useLab((s) => s.scene.hemiGround);
  // 달빛 방향은 하늘의 달(달 방위 + 하늘 전체 회전)을 따른다
  const moonAz = useLab((s) => s.scene.moonAz + s.scene.skyRotation);
  const moonEl = useLab((s) => s.scene.moonEl);
  const scene = useThree((s) => s.scene);

  // 환경맵 세기는 scene에 직접 쓴다. drei Environment의 prop으로 바꾸면 자식이 다시 렌더링되며
  // 큐브맵과 PMREM을 다시 만들 수 있어서다 (Lights.tsx의 StudioEnvironment 주석 참고).
  // 번개가 치면 환경맵도 함께 올린다 (섬광 1일 때 더하는 세기 = 실험실 "번개 환경맵 섬광", 기본 0.9). 위에서 내리꽂는 번개 라이트만으로는 퍼걸러 아래 타일 바닥이나
  // 기둥 옆면처럼 위를 향하지 않는 면이 거의 밝아지지 않는데, 환경맵은 모든 방향에서 고르게 비춘다.
  useFrame(({ scene }) => {
    const n = useLab.getState().scene;
    scene.environmentIntensity = n.envIntensity + LIGHTNING.value * n.lightningEnvFlash;
  });
  useEffect(
    () => () => {
      scene.environmentIntensity = 1;
    },
    [scene],
  );

  // 달빛 방향도 하늘의 달 위치를 따라간다
  const moon = setMoonDir(moonAz, moonEl).clone().multiplyScalar(20);
  return (
    <>
      <directionalLight
        visible={moonOn}
        position={[moon.x, moon.y, moon.z]}
        color={moonColor}
        intensity={moonIntensity}
      />
      <pointLight
        visible={lampOn && lampType === "point"}
        position={lampPos}
        color={lampColor}
        intensity={lampIntensity}
        distance={lampDistance}
        decay={lampDecay}
      />
      {/* 기존 씬 방식: 퍼걸러 천장에서 아래를 향하는 사각 면광원 */}
      {lampOn && lampType === "rect" && (
        <rectAreaLight
          position={lampPos}
          rotation={[-Math.PI / 2, 0, 0]}
          width={rectSize}
          height={rectSize}
          color={lampColor}
          intensity={rectIntensity}
        />
      )}
      {/* 책상 스탠드: 갓 안 전구 자리. 책상 위만 밝히도록 거리를 짧게 끊는다 */}
      <pointLight
        visible={lampOn && deskLampOn}
        position={LAYOUT.lamps.desk}
        color={lampColor}
        intensity={deskLampIntensity}
        distance={deskLampDistance}
        decay={lampDecay}
      />
      <hemisphereLight
        visible={hemiOn}
        color={hemiSky}
        groundColor={hemiGround}
        intensity={hemiIntensity}
      />
    </>
  );
}
