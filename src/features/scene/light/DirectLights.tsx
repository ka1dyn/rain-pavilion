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
// 그림자는 책상 소품에만 쓴다 (펜던트·스탠드, DeskShadows.tsx). 잔디와 수면은 조명 없는 셰이더라 이 조명을 직접 받지 않고,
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
  const shadows = useLab((s) => s.scene.deskShadows);
  const shadowSoft = useLab((s) => s.scene.shadowSoft);
  const pendantShadows = useLab((s) => s.scene.pendantShadows);
  const pendantShadowIntensity = useLab((s) => s.scene.pendantShadowIntensity);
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
        // 책상 소품 그림자 (DeskShadows.tsx). 그림자 카메라의 먼 끝은 three가 distance로 맞춘다.
        // 11-26: 기본 켬. 7m까지 닿아 책상·패드·맥북·바닥 넓은 면이 그림자 맵을 읽어 홈에서 +0.8ms (11-26 측정)
        castShadow={shadows && pendantShadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
        // 그림자 진하기: 간접광이 없어 1이면 데크 바닥 그림자가 거의 검다. uniform이라 바꿔도 그림자 맵을 다시 그리지 않는다
        shadow-intensity={pendantShadowIntensity}
        shadow-radius={shadowSoft}
        shadow-camera-near={0.05}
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
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.01}
        shadow-radius={shadowSoft}
        shadow-camera-near={0.02}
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
