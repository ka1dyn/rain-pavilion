import { useLab } from "@/features/lab/store";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { GRASS_LAYER } from "../constants";
import { clumpNoise, getWindTexture, sampleWind } from "../noise";
import { InteractionMap } from "./interaction";
import { terrainLayout, useTerrainSampler } from "../terrain";
import { lightningUniforms } from "../lightningUniforms";
import { CURSOR_GLOW_GLSL, cursorGlowUniforms } from "./cursorGlow";
import { clearDistance } from "../models/layout";

// 인스턴스 잔디: 위로 갈수록 좁아지는 띠 하나를 InstancedMesh로 수만 번 그린다 (구역마다 드로우콜 1, 아래 CELL).
// 조명 계산 없이 높이 그라데이션 + 바람 밝기 + 퍼걸러 등의 따뜻한 빛을 셰이더에서 흉내 낸다.
// 돌 지형 표면에 심고, 수면보다 낮은 곳(물웅덩이)은 비우며, 지형 알파맵을 따라 가장자리에서 작아진다.

// 데크·디딤돌·소품 자리(models/layout.ts)는 비우고, 그 둘레는 깎은 것처럼 낮게 둔다.
// 잔디가 최대 1m 가까이 자라서 그대로 두면 디딤돌과 소품 아래쪽을 덮는다
const MOW = 0.5; // 이 거리 안쪽을 낮게 깎는다 (m)
const MOW_MIN = 0.22; // 가장 가까운 곳의 키 배율
const SHORE = 0.015; // 수면보다 이만큼 높은 곳부터 심는다
// 커서를 투영하는 땅 높이. 지형 평균 높이 근처에 잎 중간쯤을 맞춘다
const CURSOR_PLANE_Y = 0.1;

function createBladeGeometry(segments: number) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const width = 0.5 * (1 - t * t);
    positions.push(-width, t, 0, width, t, 0);
    uvs.push(0, t, 1, t);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

const vertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  uniform sampler2D uWind;
  uniform float uTime;
  uniform float uHeightScale;
  uniform float uWidthScale;
  uniform float uThin; // 먼 잔디 밀도 줄이기: 이 구역에서 덜 그린 만큼 잎을 넓힌다 (구역마다 그리기 직전에 바뀐다)
  uniform float uWindStrength;
  uniform float uWindSpeed;
  uniform sampler2D uPush;   // 눌림 지도 (interaction.ts): rg = 눕는 방향 × 세기
  uniform float uPushExtent; // 눌림 지도가 덮는 월드 한 변 (m)
  uniform float uPushAngle;  // 세기 1일 때 휘는 각도 (라디안)
  varying float vHeight;
  varying float vWind;
  varying vec3 vWorld;
  // 잎마다 정해진 값 (심을 때 CPU에서 계산한다. 잎의 정점 14개가 같은 텍스처를 매번 다시 읽지 않게)
  //   x: 지형 가장자리 정도 (1: 안쪽, 0: 땅이 사라지는 끝)
  //   y: 뻣뻣함·위상 씨앗, z: 커서 밀기 씨앗, w: 장소마다 다른 바람 방향 성분
  attribute vec4 aBlade;
  uniform float uWindAng; // 들판 전체가 같이 쓰는 바람 방향 성분 (CPU에서 같은 텍스처를 읽어 넘긴다)
  varying float vEdge;

  void main() {
    vEdge = aBlade.x;
    // 높이·폭 배율은 잎 로컬 좌표에 곱한다 (배치는 그대로 두고 크기만 바꾼다)
    vec3 local = position * vec3(uWidthScale * uThin, uHeightScale, 1.0);
    vec4 world = modelMatrix * instanceMatrix * vec4(local, 1.0);
    float wind = 0.5;
    // 잎 뿌리(인스턴스 행렬의 이동 성분)와 잎 길이(인스턴스 y 배율 × 높이 배율)
    vec3 root = (modelMatrix * instanceMatrix[3]).xyz;
    float len = length(instanceMatrix[1].xyz) * uHeightScale;
    // 잎끝이 휘는 방향과 각도(라디안)를 벡터 하나에 모은다. 바람과 커서가 각자 더한다.
    vec2 b = vec2(0.0);
    vec2 dir = vec2(1.0, 0.0);

    #ifdef WIND
      float time = uTime * uWindSpeed; // 바람 속도 배율

      // 들판 전체가 파도치듯 움직이게 한다: 잎마다 따로 흔들리지 않고,
      // 바람 방향 위치로 위상을 정해 "눕는 띠"가 들판을 가로질러 흘러가게 한다.

      // 1) 바람 방향: 들판 전체가 함께 천천히 바뀐다 (장소마다 흩뜨리지 않음)
      float ang = 0.6 + (uWindAng - 0.5) * 1.6 + (aBlade.w - 0.5) * 0.4;
      dir = vec2(cos(ang), sin(ang));
      vec2 perp = vec2(-dir.y, dir.x);

      // 2) 파도: 바람 방향 좌표를 따라 흘러가는 두 개의 물결을 겹친다.
      //    파장이 다르고 방향이 조금 어긋나서 마루가 직선으로 늘어서지 않는다.
      float along = dot(root.xz, dir);
      float across = dot(root.xz, perp);
      float w1 = sin(along * 1.4 - time * 2.0 + sin(across * 0.45) * 1.2);
      float w2 = sin(dot(root.xz, vec2(cos(ang + 0.5), sin(ang + 0.5))) * 2.3 - time * 3.0);
      float wave = clamp(0.5 + 0.38 * w1 + 0.2 * w2, 0.0, 1.0);
      wave = wave * wave; // 마루는 좁고 뚜렷하게, 골은 넓게

      // 3) 돌풍: 큰 덩어리가 바람 방향으로 흘러가며 파도의 세기를 키우고 줄인다
      float gust = texture2D(uWind, root.xz * 0.02 - dir * time * 0.04).g;
      gust = 0.35 + 0.65 * smoothstep(0.25, 0.75, gust);

      // 4) 잎마다 차이는 작게만: 뻣뻣함과 아주 작은 위상 어긋남
      float seed = aBlade.y;
      float stiff = 0.8 + seed * 0.4;
      float jitter = sin(time * 0.7 + seed * 6.28) * 0.04;
      // 잎끝이 뿌리보다 살짝 늦게 따라와 낭창하게 휜다
      float lag = sin(along * 1.4 - time * 2.0 - uv.y * 0.6) * 0.05;

      // 마루가 지나갈 때 바람 쪽으로 눕고 골에서는 다시 선다
      float lean = (0.08 + gust * wave * 0.95 + jitter + lag) * uWindStrength / stiff;
      b += dir * lean;
      wind = gust * wave; // 마루가 지나가는 곳이 밝아져 파도가 눈에 보인다
    #endif

    #ifdef CURSOR
      // 커서 밀기: 커서가 쓸고 지나간 방향으로 눕고, 눌림 지도가 옅어지는 만큼 천천히 다시 선다.
      // 세기는 일정한 속도로 줄어들고(interaction.ts), 휘는 정도는 세기의 제곱을 따른다:
      // 눌린 순간부터 바로 일어나기 시작해 끝으로 갈수록 감속하며 회복 시간에 맞춰 똑바로 선다.
      // 잎마다 뻣뻣함과 복원 속도를 달리해 한 덩어리로 움직이지 않게 한다.
      vec2 push = texture2D(uPush, root.xz / uPushExtent + 0.5).rg;
      float pushLen = length(push);
      if (pushLen > 1e-4) {
        float pseed = aBlade.z;
        float pstiff = 0.75 + pseed * 0.5;
        // 잎마다 회복 속도를 ±20% 다르게: 남은 세기를 그만큼 앞당기거나 늦춘다
        float k = clamp(1.0 - (1.0 - pushLen) * (0.8 + 0.4 * pseed), 0.0, 1.0);
        float lean = k * k;
        b += push / pushLen * lean * uPushAngle / pstiff;
      }
    #endif

    // 휘는 각도 상한은 딱 자르지 않고 부드럽게 포화시킨다(tanh).
    // clamp로 자르면 세게 눌린 잎들이 상한에 붙어 같은 각도로 멈춰 있다가, 상한 아래로 내려와서야 움직였다.
    float theta = 1.35 * tanh(length(b) / 1.35);
    if (theta > 1e-3) {
      vec2 bdir = b / length(b);
      // 원호를 따라 휜다: 잎 길이를 유지하므로 세게 눌려도 잎이 늘어나지 않는다.
      // 높이 t에서의 위치 = ∫(sin θs, cos θs) ds  →  수평 L(1-cos θt)/θ, 수직 L sin(θt)/θ
      float t = uv.y;
      float horiz = len * (1.0 - cos(theta * t)) / theta;
      float vert = len * sin(theta * t) / theta;
      vec3 rel = world.xyz - root; // 잎 폭과 기울기 성분
      world.xyz = root + vec3(rel.x, 0.0, rel.z) + vec3(bdir.x * horiz, vert, bdir.y * horiz);
    }
    vHeight = uv.y;
    vWind = wind;
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  uniform vec3 uBase;
  uniform vec3 uTip;
  uniform vec3 uLampPos;
  uniform vec3 uLampColor;
  uniform float uLampIntensity;
  uniform float uFlash;      // 번개 섬광 세기 (lightningUniforms.ts, 모든 셰이더가 공유)
  uniform vec3 uFlashColor;
  varying float vHeight;
  varying float vWind;
  varying vec3 vWorld;
  varying float vEdge;
  uniform vec3 uEdgeColor;
  ${CURSOR_GLOW_GLSL}

  void main() {
    #ifdef FLAT
      // 모바일 진단: 셰이더 계산 없이 단색 (lab/diagnose.ts)
      gl_FragColor = vec4(uTip, 1.0);
      return;
    #endif
    vec3 color = mix(uBase, uTip, vHeight * vHeight);
    color *= 0.6 + vWind * 0.8;
    // 퍼걸러 아래 등의 빛: 수평 거리 제곱으로 줄어드는 따뜻한 색을 잎 끝에 더한다
    vec2 d = vWorld.xz - uLampPos.xz;
    color += uLampColor * uLampIntensity * vHeight / (1.0 + dot(d, d) * 0.6);
    // 번개: 하늘에서 오는 빛이라 위를 향한 잎끝이 더 밝고, 바람 마루도 살짝 더 번쩍인다
    color += uFlashColor * uFlash * (0.04 + 0.22 * vHeight * vHeight) * (0.8 + vWind * 0.4);
    // 마우스 반딧불이(cursorGlow.ts): 낮게 나는 빛이라 잎 3차원 거리로 줄이고, 뿌리 쪽도 조금 밝힌다
    color += cursorGlow(vWorld) * (0.3 + 0.7 * vHeight);
    // 땅이 투명해지며 뒤의 어두운 하늘에 녹아드는 것처럼, 가장자리 잎은 같은 어두운 색으로 섞는다
    color = mix(uEdgeColor, color, vEdge);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// 시드 고정 난수 (mulberry32). 같은 개수면 매번 같은 배치가 나온다.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 구역 나누기와 거리별 분할 (모바일 정점 비용, 12-19) ----
// 예전에는 잎 10만 개를 InstancedMesh 하나로 그리고 화면 밖 판정을 껐다(frustumCulled=false).
// 화각 26°로 책상만 보는 홈 화면에서도 들판 전체의 정점 140만 개를 매 프레임 계산했다.
// 노트북 GPU에서는 티가 안 나지만, 모바일 GPU는 정점 처리 결과를 메모리에 한 번 써 두고 다시 읽어서
// 정점 수가 해상도와 상관없이 그대로 부담이 된다.
//   - 구역: 들판을 CELL 크기 격자로 나눠 구역마다 InstancedMesh 하나. three가 화면 밖 구역을 건너뛰고,
//     가까운 구역부터 그려 뒤에 가려진 잎의 픽셀도 깊이 테스트로 걸러진다.
//   - 거리별 분할: 멀리 있는 잎은 몇 픽셀이라 6단으로 휘어도 3단·2단과 구별되지 않는다.
//     잎 길이 0.4m, 휜 각도 0.6rad일 때 3단 근사의 오차는 약 3mm (6m에서 1픽셀 아래).
const CELL = 2.5; // 구역 한 변 (m)
// 분할을 바꾸는 거리 (m). 화각 50°일 때 기준이고, 화각이 좁으면(망원) 그만큼 가까운 것으로 본다
const LOD_NEAR = 4; // 이 안쪽은 실험실 "잎 분할" 그대로
const LOD_MID = 10; // 이 안쪽은 3단, 바깥은 2단
const LOD_SEGMENTS = [Infinity, 3, 2];
const LOD_BASE_TAN = Math.tan(THREE.MathUtils.degToRad(25));
// 먼 잔디 밀도 줄이기 (모바일 기본, 12-19). iPhone 진단에서 잔디 비용은 보이는 잎 수에 비례했다.
// 구역 안의 잎은 심은 순서(무작위 위치)로 들어 있어서 앞에서부터 일부만 그리면 고르게 솎아진다.
// 덜 그린 만큼 잎을 넓혀 빽빽한 느낌을 유지한다 (남긴 비율 k일 때 폭 1/√k: 덮는 넓이를 다 메우면 잎이 띠처럼 보인다).
// 거리는 분할 LOD와 같은 기준 (화각 보정한 m)
const THIN_START = 5; // 여기까지는 전부 그린다
const THIN_END = 12; // 여기부터는 THIN_MIN만 그린다
const THIN_MIN = 0.4;

interface Cell {
  mesh: THREE.InstancedMesh;
  lods: THREE.BufferGeometry[]; // 가까운 것부터. 분할 수가 같은 단계는 같은 지오메트리
  center: THREE.Vector3;
  half: number; // 구역 가로 반경 (잎 뿌리 기준)
  rise: number; // 구역 안 뿌리 높이 차
  maxLen: number; // 구역에서 가장 긴 잎 (높이 배율 1 기준)
  total: number; // 구역에 심은 잎 수
  widen: number; // 먼 잔디 밀도 줄이기의 폭 배율 (셰이더 uThin)
}

// 구역 경계 구 반지름: 잎은 뿌리에서 최대 잎 길이만큼 (바람·커서로 어느 쪽으로 휘어도) 벗어나므로 그만큼 키운다
function cellRadius(cell: Cell, heightScale: number) {
  return Math.hypot(cell.half, cell.rise / 2) + cell.maxLen * heightScale;
}

interface GrassProps {
  count: number;
  segments: number;
  wind: boolean;
  inReflection: boolean;
}

export default function Grass({
  count,
  segments,
  wind,
  inReflection,
}: GrassProps) {
  const group = useRef<THREE.Group>(null!);
  const groundSize = useLab((s) => s.scene.groundSize);
  const layout = useMemo(() => terrainLayout(groundSize), [groundSize]);
  const terrain = useTerrainSampler(layout);
  // 잔디를 심는 원의 반지름: 지형(알파맵이 한 변의 약 0.49배 거리에서 0)보다 3m 더 멀리 심어서,
  // 땅이 먼저 사라지고 잔디는 그 너머에서 어둠 속으로 천천히 묻히게 한다.
  const outer = groundSize * 0.5 + 3;
  // 잔디 색이 어두워지기 시작하는 반지름 (15m 땅에서 4.5m). outer까지 넓은 구간에 걸쳐 서서히 어두워진다
  const fadeStart = groundSize * 0.3;
  // 수면 높이가 바뀌면 물에 잠기는 자리가 달라지므로 다시 심는다.
  // 다시 심기는 잎 10만 개를 도는 무거운 작업이라, 슬라이더를 끄는 동안 매번 하지 않고
  // 멈춘 뒤 한 번만 한다 (수면 자체는 Water가 매 프레임 바로 따라간다).
  const liveWaterLevel = useLab((s) => s.scene.waterLevel);
  const [waterLevel, setWaterLevel] = useState(liveWaterLevel);
  useEffect(() => {
    const t = window.setTimeout(() => setWaterLevel(liveWaterLevel), 150);
    return () => window.clearTimeout(t);
  }, [liveWaterLevel]);
  const puddles = useLab((s) => s.scene.puddles);
  const onWater = useLab((s) => s.scene.grassOnWater);
  const cursorPush = useLab((s) => s.scene.cursorPush);
  // 실험실 비교용: 끄면 예전처럼 잎 전체를 화면 밖 판정 없이 한 번에 그린다
  const chunks = useLab((s) => s.scene.grassChunks);
  const flat = useLab((s) => s.scene.grassDiag === "flat");

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        fog: true,
        defines: {
          ...(wind ? { WIND: "" } : {}),
          ...(cursorPush ? { CURSOR: "" } : {}),
          ...(flat ? { FLAT: "" } : {}),
        },
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uWind: { value: getWindTexture() },
          uWindAng: { value: 0.5 },
          uTime: { value: 0 },
          uHeightScale: { value: 1 },
          uWidthScale: { value: 1 },
          uThin: { value: 1 },
          uWindStrength: { value: 1 },
          uWindSpeed: { value: 1 },
          uPush: { value: null },
          uPushExtent: { value: 1 },
          uPushAngle: { value: 1.0 },
          uBase: { value: new THREE.Color("#050c08") },
          uTip: { value: new THREE.Color("#3f6a62") },
          // 땅 너머로 보이는 하늘 아래쪽(Sky.tsx의 숲 실루엣 색)과 맞춘다
          uEdgeColor: { value: new THREE.Color("#03050a") },
          uLampPos: { value: new THREE.Vector3() },
          uLampColor: { value: new THREE.Color() },
          uLampIntensity: { value: 0 },
          ...lightningUniforms(),
          ...cursorGlowUniforms(),
        },
      }),
    [wind, cursorPush, flat],
  );
  useLayoutEffect(() => () => material.dispose(), [material]);

  // 잎을 심고 구역별 InstancedMesh를 만든다. 난수 순서는 예전과 같아서 배치도 예전과 똑같다
  const cells = useMemo(() => {
    const rand = rng(7);
    const dummy = new THREE.Object3D();
    const matrices = new Float32Array(count * 16);
    const blade = new Float32Array(count * 4);
    const cellOf = new Int32Array(count);
    // 구역 격자: chunks를 끄면 구역 하나
    const side = chunks ? Math.max(1, Math.ceil((outer * 2) / CELL)) : 1;
    const cellSize = (outer * 2) / side;
    const perCell = new Int32Array(side * side);
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < count * 20) {
      // 원 안에 균일하게 뽑는다
      const r = Math.sqrt(rand()) * outer;
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const clear = clearDistance(x, z);
      if (clear < 0) continue;
      // 땅 밖(알파 0)은 지형 높이가 없으므로 가장자리 높이를 그대로 이어 쓴다 (heightAt이 경계로 고정)
      const onGround = terrain.alphaAt(x, z) > 0.02;
      const y = terrain.heightAt(x, z);
      // 물웅덩이(수면보다 낮은 곳)와 그 물가는 비운다. 수면이 없는 땅 밖은 검사하지 않는다
      if (onGround && puddles && !onWater && y < waterLevel + SHORE) continue;
      dummy.position.set(x, y - 0.01, z);
      // 잎마다 살짝 기울여 한 방향으로 곧게 선 느낌을 없앤다
      dummy.rotation.set(
        (rand() - 0.5) * 0.35,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.35,
      );
      // 키: 짧은 잎이 많고 가끔 긴 잎이 섞이게(거듭제곱 분포), 군락 노이즈로 키 큰 덤불과 낮은 곳을 만든다
      const clump = 0.55 + clumpNoise(x, z) * 0.9;
      const mow =
        clear < MOW ? MOW_MIN + (1 - MOW_MIN) * THREE.MathUtils.smoothstep(clear, 0, MOW) : 1;
      const height = (0.08 + Math.pow(rand(), 1.6) * 0.32) * clump * mow;
      dummy.scale.set(0.018 + rand() * 0.017, height, 1);
      dummy.updateMatrix();
      dummy.matrix.toArray(matrices, placed * 16);
      // 가장자리는 키·밀도를 건드리지 않고 색만 어둡게 한다(셰이더의 aBlade.x).
      // 거리 기준으로 fadeStart부터 outer까지 부드럽게 1 → 0
      blade[placed * 4] = 1 - THREE.MathUtils.smoothstep(r, fadeStart, outer);
      // 예전에 정점 셰이더가 뿌리 위치로 읽던 바람 텍스처 값 (같은 좌표, 같은 채널)
      blade[placed * 4 + 1] = sampleWind(x * 0.5, z * 0.5, 2);
      blade[placed * 4 + 2] = sampleWind(x * 0.5 + 0.31, z * 0.5 + 0.31, 2);
      blade[placed * 4 + 3] = sampleWind(x * 0.006, z * 0.006, 3);
      const cx = Math.min(side - 1, Math.floor((x + outer) / cellSize));
      const cz = Math.min(side - 1, Math.floor((z + outer) / cellSize));
      const c = cz * side + cx;
      cellOf[placed] = c;
      perCell[c]++;
      placed++;
    }

    // 분할 단계별 잎 모양. 같은 분할 수는 하나만 만든다
    const levelSegments = LOD_SEGMENTS.map((n) => Math.min(segments, n));

    const out: Cell[] = [];
    const index = new Int32Array(side * side).fill(-1);
    for (let c = 0; c < side * side; c++) {
      const n = perCell[c];
      if (n === 0) continue;
      const blades = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      const shapes = new Map<number, THREE.BufferGeometry>();
      const lods = levelSegments.map((seg) => {
        let g = shapes.get(seg);
        if (!g) {
          g = createBladeGeometry(seg);
          g.setAttribute("aBlade", blades);
          shapes.set(seg, g);
        }
        return g;
      });
      const mesh = new THREE.InstancedMesh(lods[0], material, n);
      mesh.count = 0;
      mesh.frustumCulled = chunks;
      const cell: Cell = {
        mesh,
        lods,
        center: new THREE.Vector3(),
        half: 0,
        rise: 0,
        maxLen: 0,
        total: n,
        widen: 1,
      };
      // 재질 하나를 모든 구역이 함께 쓰므로, 구역마다 다른 폭 배율은 그리기 직전에 넣고 다시 올린다
      mesh.onBeforeRender = (_r, _s, _c, _g, m) => {
        const sm = m as THREE.ShaderMaterial;
        if (sm.uniforms.uThin.value === cell.widen) return;
        sm.uniforms.uThin.value = cell.widen;
        sm.uniformsNeedUpdate = true;
      };
      index[c] = out.length;
      out.push(cell);
    }
    // 구역마다 행렬·잎 값을 채우고 경계 범위를 잰다
    const minX = new Float32Array(out.length).fill(Infinity);
    const maxX = new Float32Array(out.length).fill(-Infinity);
    const minZ = new Float32Array(out.length).fill(Infinity);
    const maxZ = new Float32Array(out.length).fill(-Infinity);
    const minY = new Float32Array(out.length).fill(Infinity);
    const maxY = new Float32Array(out.length).fill(-Infinity);
    for (let i = 0; i < placed; i++) {
      const k = index[cellOf[i]];
      const cell = out[k];
      const m = cell.mesh;
      const j = m.count++;
      (m.instanceMatrix.array as Float32Array).set(
        matrices.subarray(i * 16, i * 16 + 16),
        j * 16,
      );
      const attr = cell.lods[0].getAttribute("aBlade") as THREE.InstancedBufferAttribute;
      (attr.array as Float32Array).set(blade.subarray(i * 4, i * 4 + 4), j * 4);
      const x = matrices[i * 16 + 12];
      const y = matrices[i * 16 + 13];
      const z = matrices[i * 16 + 14];
      // 잎 길이 = 인스턴스 y축 길이 (셰이더의 length(instanceMatrix[1].xyz))
      const len = Math.hypot(matrices[i * 16 + 4], matrices[i * 16 + 5], matrices[i * 16 + 6]);
      minX[k] = Math.min(minX[k], x);
      maxX[k] = Math.max(maxX[k], x);
      minZ[k] = Math.min(minZ[k], z);
      maxZ[k] = Math.max(maxZ[k], z);
      minY[k] = Math.min(minY[k], y);
      maxY[k] = Math.max(maxY[k], y);
      cell.maxLen = Math.max(cell.maxLen, len);
    }
    // 경계 구 반지름은 높이 배율에 따라 프레임에서 고친다. 첫 프레임 전에 그려져도 맞도록 지금 값으로 한 번 잰다
    const height = useLab.getState().scene.grassHeight;
    out.forEach((cell, k) => {
      cell.center.set((minX[k] + maxX[k]) / 2, (minY[k] + maxY[k]) / 2, (minZ[k] + maxZ[k]) / 2);
      cell.half = Math.hypot(maxX[k] - minX[k], maxZ[k] - minZ[k]) / 2;
      cell.rise = maxY[k] - minY[k];
      cell.mesh.instanceMatrix.needsUpdate = true;
      cell.mesh.boundingSphere = new THREE.Sphere(cell.center.clone(), cellRadius(cell, height));
    });
    return out;
  }, [
    count,
    segments,
    chunks,
    material,
    terrain,
    outer,
    fadeStart,
    waterLevel,
    puddles,
    onWater,
  ]);

  // 바뀌거나 언마운트될 때 구역 지오메트리를 해제한다 (R3F는 primitive로 넘긴 객체를 해제하지 않는다)
  useLayoutEffect(
    () => () => {
      for (const cell of cells) {
        for (const g of new Set(cell.lods)) g.dispose();
        cell.mesh.dispose();
      }
    },
    [cells],
  );

  // 구역 메시를 그룹에 붙인다. 높이 배율을 마지막으로 반영한 값은 프레임에서 경계 구를 고칠 때 쓴다
  const lastHeight = useRef(NaN);
  useLayoutEffect(() => {
    const g = group.current;
    for (const cell of cells) g.add(cell.mesh);
    lastHeight.current = NaN;
    return () => {
      for (const cell of cells) g.remove(cell.mesh);
    };
  }, [cells]);

  useLayoutEffect(() => {
    for (const cell of cells) {
      if (inReflection) cell.mesh.layers.enable(GRASS_LAYER);
      else cell.mesh.layers.disable(GRASS_LAYER);
    }
  }, [inReflection, cells]);

  // 프레임에서 고치는 값 (useMemo 값을 프레임 안에서 직접 고치지 않도록 ref로 넘긴다)
  const cellsRef = useRef<Cell[]>([]);
  const materialRef = useRef(material);
  useLayoutEffect(() => {
    cellsRef.current = cells;
    materialRef.current = material;
  }, [cells, material]);
  const camPos = useRef(new THREE.Vector3());

  // ---- 커서 밀기: 화면 커서를 땅 높이 평면에 투영하고, 지나간 길을 눌림 지도에 기록한다 ----
  // 장면 전체에 레이캐스트하지 않고 평면 하나와만 교차시켜서 비용이 거의 없다.
  const gl = useThree((s) => s.gl);
  // 매 프레임 바뀌는 값이라 렌더와 상관없는 ref에 둔다
  const cursorRef = useRef({
    raycaster: new THREE.Raycaster(),
    plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -CURSOR_PLANE_Y),
    hit: new THREE.Vector3(),
    pos: new THREE.Vector2(), // 부드럽게 따라가는 커서 위치 (x, z)
    prev: new THREE.Vector2(), // 지난 프레임 위치
    target: new THREE.Vector2(),
    dir: new THREE.Vector2(1, 0), // 이동 방향 (부드럽게 돈다)
    move: new THREE.Vector2(),
    speed: 0,
    inside: false,
    ready: false,
    idle: 0, // 커서가 잔디를 누르지 않은 채 지난 시간 (초)
    map: null as InteractionMap | null,
  });
  useEffect(() => {
    const c = cursorRef.current;
    return () => {
      c.map?.dispose();
      c.map = null;
    };
  }, []);
  useEffect(() => {
    // 캔버스 밖(패널·HUD 위 포함)으로 나가면 밀기를 서서히 끈다
    const cursor = cursorRef.current;
    const el = gl.domElement.parentElement ?? gl.domElement;
    const enter = () => (cursor.inside = true);
    const leave = () => (cursor.inside = false);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointermove", enter);
    return () => {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointermove", enter);
    };
  }, [gl]);

  useFrame(({ clock, pointer, camera }, delta) => {
    const n = useLab.getState().scene;
    const u = materialRef.current.uniforms;
    if (n.cursorPush) {
      const c = cursorRef.current;
      const dt = Math.min(delta, 0.05);
      c.map ??= new InteractionMap();
      c.raycaster.setFromCamera(pointer, camera);
      const onGround =
        c.inside && c.raycaster.ray.intersectPlane(c.plane, c.hit) !== null;
      // 처음 들어오거나 캔버스 밖에서 다시 들어오면 그 자리로 바로 옮긴다
      // (안 그러면 이전 위치에서 새 위치까지 쓸고 지나간 것처럼 잔디가 눌린다)
      if (onGround && !c.ready) {
        c.pos.set(c.hit.x, c.hit.z);
        c.prev.copy(c.pos);
      }
      c.ready = onGround;
      c.prev.copy(c.pos);
      let stamp = 0;
      if (onGround) {
        // 위치는 빠르게 따라가서 떨림만 없앤다
        c.target.set(c.hit.x, c.hit.z);
        c.pos.lerp(c.target, 1 - Math.exp(-dt * 25));
        c.move.subVectors(c.pos, c.prev);
        const dist = c.move.length();
        c.speed +=
          (dist / Math.max(dt, 1e-3) - c.speed) * (1 - Math.exp(-dt * 25));
        // 이동 방향을 부드럽게 따라가 잎이 커서가 움직인 쪽으로 눕는다
        if (dist > 1e-4) {
          c.move.divideScalar(dist);
          c.dir.lerp(c.move, 1 - Math.exp(-dt * 12)).normalize();
        }
        // 누름은 커서가 다가온 거리만큼만 생기므로(interaction.ts) 여기서는 세기 배율만 정한다.
        // 빠르게 쓸수록 조금 더 세게 (초당 2m 이상이면 최대)
        stamp = n.cursorStrength * (0.7 + 0.3 * Math.min(c.speed / 2, 1));
      } else {
        c.speed = 0;
      }
      // 들판 전체(잔디를 심는 원)를 덮는 크기
      const extent = outer * 2;
      // 눌림은 커서가 움직일 때만 생기고 회복 시간이 지나면 지도가 전부 0이 된다.
      // 그 뒤로는 갱신해도 결과가 같으므로 건너뛴다 (매 프레임 256² 패스 1번과 렌더 타깃 전환 2번).
      const pressing = stamp > 0 && c.prev.distanceToSquared(c.pos) > 1e-10;
      c.idle = pressing ? 0 : c.idle + dt;
      const settled = c.idle > Math.max(n.cursorRecover, 0.05) + 0.1;
      if (!settled)
        c.map.update(gl, {
          extent,
          from: c.prev,
          to: c.pos,
          dir: c.dir,
          stamp,
          radius: n.cursorRadius,
          recover: dt / Math.max(n.cursorRecover, 0.05),
        });
      u.uPush.value = c.map.texture;
      u.uPushExtent.value = extent;
    }
    u.uTime.value = clock.elapsedTime;
    // 들판 전체 바람 방향: 예전 정점 셰이더의 texture2D(uWind, vec2(time * 0.004, 0.37)).a
    u.uWindAng.value = sampleWind(clock.elapsedTime * n.windSpeed * 0.004, 0.37, 3);
    u.uHeightScale.value = n.grassHeight;
    // 모바일 진단 "정점만": 폭 0이면 잎이 넓이 없는 선이 되어 정점 계산만 하고 픽셀은 그리지 않는다
    u.uWidthScale.value = n.grassDiag === "noPixels" ? 0 : n.grassWidth;
    u.uWindStrength.value = n.windStrength;
    u.uWindSpeed.value = n.windSpeed;
    u.uLampPos.value.fromArray(n.lampPos);
    u.uLampColor.value.set(n.lampColor);
    // 실험실 "잔디에 비친 등빛" 배율을 곱해 넘긴다 (기본 0.05)
    u.uLampIntensity.value = n.lampOn ? n.lampIntensity * n.grassLampGlow : 0;

    // 높이 배율은 실험실 슬라이더라 바뀔 때만 경계 구를 다시 잰다
    const list = cellsRef.current;
    if (lastHeight.current !== n.grassHeight) {
      lastHeight.current = n.grassHeight;
      for (const cell of list)
        cell.mesh.boundingSphere!.radius = cellRadius(cell, n.grassHeight);
    }

    // 거리별 분할·밀도: 구역 경계 구까지의 거리를 화각으로 보정한다 (망원이면 멀어도 크게 보인다)
    const lod = n.grassLod && n.grassChunks;
    const thin = n.grassThin && n.grassChunks;
    const cam = camera as THREE.PerspectiveCamera;
    const zoom = cam.isPerspectiveCamera
      ? Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / LOD_BASE_TAN
      : 1;
    camPos.current.setFromMatrixPosition(camera.matrixWorld);
    for (const cell of list) {
      const sphere = cell.mesh.boundingSphere!;
      const d =
        Math.max(0, camPos.current.distanceTo(sphere.center) - sphere.radius) * zoom;
      const level = !lod ? 0 : d < LOD_NEAR ? 0 : d < LOD_MID ? 1 : 2;
      const g = cell.lods[level];
      if (cell.mesh.geometry !== g) cell.mesh.geometry = g;
      const keep = thin
        ? 1 - (1 - THIN_MIN) * THREE.MathUtils.smoothstep(d, THIN_START, THIN_END)
        : 1;
      cell.mesh.count = Math.max(1, Math.round(cell.total * keep));
      cell.widen = 1 / Math.sqrt(keep);
    }
  });

  return <group ref={group} />;
}
