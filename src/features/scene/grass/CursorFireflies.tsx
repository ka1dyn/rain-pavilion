import { useLab } from "@/features/lab/store";
import { OverlayTypes, useCursorFireflies, useOverlay } from "@/shared/stores";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CURSOR_GLOW } from "./cursorGlow";
import { terrainLayout, useTerrainSampler } from "../terrain";
import { clearDistance } from "../models/layout";

// 마우스 반딧불이: 커서에 바로 붙어 움직이는 빛 하나와, 뒤늦게 따라오는 반딧불이 무리.
//   - 빛: 커서 밑 잔디 자리에 매 프레임 바로 둔다. 잔디를 밝히는 건 이 빛뿐이다 (cursorGlow.ts).
//   - 반딧불이: 보이지 않는 기준점(앞장이)이 커서를 쫓으며 지나간 길을 기록하고, 반딧불이마다
//     그 길의 몇 초 전 자리를 쫓는다. 늦는 시간이 저마다 달라 빨리 붙는 것과 한참 뒤에 오는 것이 섞인다.
//     빠른 쪽일수록 조금 크고 바짝 붙고, 느린 쪽일수록 작고 느슨하다. 크기는 그 안에서 들쭉날쭉하다.
// 바람 때문에 잔디가 눕는 커서 효과(Grass.tsx)가 잘 드러나지 않아서, 커서 자리를 눈에 보이게 해 준다.
//   - 커서 밑의 "실제 잔디"와 붙어 있다: 커서 광선이 지형과 만나는 곳을 찾아 그 자리 잔디 끝 높이에 빛과 앞장이를 둔다.
//     그래서 멀리 있는 잔디를 가리키면 반딧불이도 멀리(작게) 있고, 그 자리 잔디가 밝아진다.
//   - 탐험(EXPLORE) 화면에서 카메라가 도착한 뒤에만 나온다. 인트로·홈·맥북 화면에서는 보이지 않고,
//     탐험에서 다른 화면으로 떠나면 그 자리에서 잔디 속으로 가라앉는다.
//   - 커서가 잔디 위가 아닐 때(하늘, 책상·정자 같은 물체, 데크·물웅덩이) 또는 한동안 멈춰 있으면
//     마지막 자리에서 잔디 속으로 가라앉으며 꺼지고, 다시 잔디 위로 오면 그 자리 잔디 밑에서 떠오른다.
//   - 움직임은 CPU에서 계산한다 (점 몇십 개라 가볍다). 앞장이는 가속도·최대 속도가 있는 조향으로 쫓고,
//     반딧불이들은 저마다의 목표 자리를 용수철로 쫓는다.
//   - 그리기는 Fireflies.tsx와 같은 빛 점(gl.POINTS) 한 번.
//   - 주변 밝힘은 실제 라이트가 아니라 cursorGlow.ts의 공유 uniform을 잔디·땅 셰이더가 읽어 직접 더한다.

const MAX_FIREFLIES = 48;
// 빠른 쪽(맨 앞) → 느린 쪽(맨 뒤) 크기 배율 범위 (실험실 "크기" 기준). 불규칙성 1이면 이 범위를 다 쓴다
const FRONT_SIZE = [0.8, 1.3];
const BACK_SIZE = [0.4, 1.1];
// 늦는 시간이 순서에 따라 늘어나는 곡선의 지수. 클수록 커서 가까이에 촘촘히 몰리고 뒤로 갈수록 드문드문해진다
const LAG_CURVE = 2.4;
const HISTORY = 1024; // 앞장이 길 기록 칸 수 (144fps에서도 약 7초)
const TIP = 0.5; // 앞장이가 나는 높이: 그 자리 땅에서 잔디 끝(평균 약 0.4m)을 살짝 넘는 높이. 키 큰 잎 사이로 보였다 가려졌다 한다
const SINK = -0.08; // 가라앉을 때 내려가는 높이 (땅 기준). 잎에 가려져 잔디 속으로 사라진다
const SHORE = 0.015; // Grass.tsx와 같은 값: 수면보다 이만큼 높아야 잔디가 있다
// 커서가 이 크기보다 넓은 물체(땅·하늘·수면·구름)는 가림 판정에서 뺀다 (m)
const HUGE = 9;

const vertexShader = /* glsl */ `
  attribute float aSize;   // 지름 (m)
  attribute float aSeed;   // 깜빡임 위상
  uniform float uTime;
  uniform float uViewportH;
  uniform float uMinPx;
  uniform float uSize; // 기준 크기 (m). 깜빡임 빠르기와 최소 크기를 이 크기에 견준다
  uniform float uMaxPx;
  uniform float uBright;
  varying float vGlow;
  varying float vDepth;

  void main() {
    // 저마다 깜빡인다 (완전히 꺼지지는 않는다). 큰 것은 느긋하게, 작은 것은 빠르게
    float big = smoothstep(0.7, 1.1, aSize / uSize);
    float rate = mix(0.6 + fract(aSeed * 7.13) * 0.8, 0.25 + fract(aSeed * 7.13) * 0.2, big);
    float ph = fract(uTime * rate + aSeed);
    float blink = mix(0.35, 0.5, big) + mix(0.65, 0.5, big) * smoothstep(0.0, 0.15, ph) * (1.0 - smoothstep(0.4, 0.8, ph));
    vGlow = blink * uBright;

    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    float px = aSize * uViewportH * 0.5 * projectionMatrix[1][1] / max(vDepth, 0.05);
    gl_PointSize = clamp(px, uMinPx * aSize / uSize, uMaxPx);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCore;
  uniform float fogNear;
  uniform float fogFar;
  varying float vGlow;
  varying float vDepth;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    // Fireflies.tsx와 같은 모양
    float core = 1.0 - smoothstep(0.0, 0.18, d);
    float halo = exp(-d * d * 7.0) * (1.0 - d);
    vec3 color = uColor * halo * 0.9 + uCore * core;
    float fog = 1.0 - smoothstep(fogNear, fogFar, vDepth);
    gl_FragColor = vec4(color * vGlow * fog, 1.0);
  }
`;

// 시드 고정 난수 (mulberry32)
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 반딧불이마다 정해 두는 성격
interface Follower {
  p: THREE.Vector3;
  v: THREE.Vector3;
  rank: number; // 0 = 가장 빠른 쪽(맨 앞) … 1 = 가장 느린 쪽(맨 뒤)
  lagRand: number; // 늦는 시간을 조금 흩뜨리는 고정 난수 (0.85~1.15)
  sizeRand: number; // 크기 불규칙성에 곱하는 고정 난수 (-1~1)
  radius: number; // 길 둘레를 맴도는 반지름 (m)
  spin: number; // 맴도는 각속도 (rad/s, 부호가 섞여 서로 엇갈려 돈다)
  phase: number;
  bob: number; // 위아래로 오르내리는 폭
  bobSpeed: number;
  k: number; // 용수철 세기: 클수록 바짝 따라온다
}

export default function CursorFireflies() {
  // 실험실 스위치와 화면 왼쪽 아래 토글(FireflyToggle.tsx)이 둘 다 켜져 있어야 보인다
  const labOn = useLab((s) => s.scene.cursorFireflies);
  const userOn = useCursorFireflies((s) => s.cursorFireflies);
  const on = labOn && userOn;
  const count = useLab((s) => s.scene.cursorFireflyCount);
  const gl = useThree((s) => s.gl);
  const points = useRef<THREE.Points>(null!);
  const n = Math.min(Math.max(count, 0), MAX_FIREFLIES);

  const geometry = useMemo(() => {
    const rand = rng(41);
    const pos = new Float32Array(n * 3).fill(-99);
    // 크기는 실험실 값(크기, 불규칙성)으로 매 프레임 확인해 채운다 (useFrame)
    const size = new Float32Array(n);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) seed[i] = rand();
    const g = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(pos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", attr);
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    return g;
  }, [n]);

  const followers = useMemo<Follower[]>(() => {
    const rand = rng(97);
    return Array.from({ length: n }, (_, i) => {
      const rank = n > 1 ? i / (n - 1) : 0;
      return {
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        rank,
        lagRand: 0.85 + rand() * 0.3,
        sizeRand: rand() * 2 - 1,
        // 빠른 쪽은 길에 바짝 붙어 좁게 돌고, 느린 쪽은 넓게 흩어져 느긋하게 따라온다
        radius: (0.04 + rank * 0.08) + rand() * (0.08 + rank * 0.08),
        spin: (0.6 + rand() * 1.2) * (rand() < 0.5 ? -1 : 1),
        phase: rand() * Math.PI * 2,
        bob: 0.03 + rand() * 0.08,
        bobSpeed: 1 + rand() * 2,
        k: (20 - rank * 14) * (0.8 + rand() * 0.4),
      };
    });
  }, [n]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uTime: { value: 0 },
          uViewportH: { value: 1 },
          uMinPx: { value: 3 },
          uSize: { value: 0.05 },
          uMaxPx: { value: 64 },
          uBright: { value: 0 },
          uColor: { value: new THREE.Color("#b8f05a") },
          uCore: { value: new THREE.Color("#fff6c8") },
        },
        fog: true,
        transparent: true,
        depthWrite: false,
        // Fireflies.tsx와 같은 이유로 알파는 건드리지 않는 더하기 블렌딩 (맥북 화면 구멍을 메우지 않게)
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    [],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const groundSize = useLab((s) => s.scene.groundSize);
  const layout = useMemo(() => terrainLayout(groundSize), [groundSize]);
  const terrain = useTerrainSampler(layout);
  const scene = useThree((s) => s.scene);

  // 매 프레임 바뀌는 값이라 렌더와 상관없는 ref에 둔다
  const sim = useRef({
    raycaster: new THREE.Raycaster(),
    plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    hit: new THREE.Vector3(),
    target: new THREE.Vector3(), // 잔디 끝 높이의 목표 자리 (마지막으로 잔디 위였던 곳)
    groundY: 0, // 목표 자리의 땅 높이
    lead: new THREE.Vector3(),
    goal: new THREE.Vector3(),
    vel: new THREE.Vector3(), // 앞장이 속도
    want: new THREE.Vector3(),
    lastPointer: new THREE.Vector2(),
    lastMove: -1e9, // 커서가 마지막으로 움직인 시각 (clock 초)
    inside: false,
    rise: 0, // 0 = 잔디 속에 가라앉음, 1 = 잔디 끝 위로 떠오름
  });
  // 크기를 마지막으로 채운 지오메트리와 실험실 값
  const sizeCache = useRef({ geometry: null as THREE.BufferGeometry | null, key: "" });
  // 앞장이가 지나간 길 (고리 버퍼: 시각, x, y, z)
  const trail = useRef({
    path: new Float32Array(HISTORY * 4),
    pathHead: 0, // 다음에 쓸 칸
    pathCount: 0,
    pathAt: new THREE.Vector3(),
  });

  /** 앞장이가 time 초에 있던 자리 (기록보다 오래 전이면 가장 오래된 자리) */
  const pathAt = (time: number) => {
    const s = trail.current;
    const out = s.pathAt;
    const b = s.path;
    if (s.pathCount === 0) return out.copy(sim.current.lead);
    // 최근 칸부터 거슬러 올라가며 time을 사이에 둔 두 칸을 찾아 보간한다
    let newer = (s.pathHead - 1 + HISTORY) % HISTORY;
    for (let k = 1; k < s.pathCount; k++) {
      const older = (newer - 1 + HISTORY) % HISTORY;
      const t0 = b[older * 4];
      if (t0 <= time) {
        const t1 = b[newer * 4];
        const w = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
        return out.set(
          b[older * 4 + 1] + (b[newer * 4 + 1] - b[older * 4 + 1]) * w,
          b[older * 4 + 2] + (b[newer * 4 + 2] - b[older * 4 + 2]) * w,
          b[older * 4 + 3] + (b[newer * 4 + 3] - b[older * 4 + 3]) * w,
        );
      }
      newer = older;
    }
    return out.set(b[newer * 4 + 1], b[newer * 4 + 2], b[newer * 4 + 3]);
  };
  // 커서를 가리는 물체(책상·정자·소품) 판정
  const occ = useRef({
    // 물체마다 월드 상자. 장면이 거의 고정이라 가끔만 다시 모은다
    boxes: [] as { box: THREE.Box3; mesh: THREE.Mesh }[],
    boxesAt: -1e9,
    boxHit: new THREE.Vector3(),
    hits: [] as THREE.Intersection[],
    // 정밀 판정은 비싸서 매 프레임 하지 않는다
    blocked: false,
    blockedAt: -1e9,
    blockedPointer: new THREE.Vector2(9, 9),
  });

  // 개수가 바뀌어 새로 만든 반딧불이는 앞장이 자리에서 시작한다
  useEffect(() => {
    const s = sim.current;
    for (const f of followers) f.p.copy(s.lead);
  }, [followers]);

  useEffect(() => {
    // 캔버스 밖(패널·HUD 위 포함)으로 나가면 가라앉는다 (Grass.tsx와 같은 방식)
    const s = sim.current;
    const el = gl.domElement.parentElement ?? gl.domElement;
    const enter = () => (s.inside = true);
    const leave = () => (s.inside = false);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointermove", enter);
    return () => {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointermove", enter);
    };
  }, [gl]);

  // 꺼지거나 언마운트되면 잔디·땅의 빛도 끈다
  useEffect(() => {
    if (!on) CURSOR_GLOW.uCursorGlow.value = 0;
    return () => {
      CURSOR_GLOW.uCursorGlow.value = 0;
    };
  }, [on]);

  /** 잔디가 실제로 심긴 자리인지 (Grass.tsx가 심는 조건과 같게) */
  const hasGrass = (x: number, z: number, lab: ReturnType<typeof useLab.getState>["scene"]) => {
    if (!lab.grass) return false;
    if (Math.hypot(x, z) > lab.groundSize * 0.5 + 1) return false; // 어둠에 묻히는 바깥은 뺀다
    if (clearDistance(x, z) < 0.1) return false; // 데크·디딤돌·소품 자리
    const onGround = terrain.alphaAt(x, z) > 0.02;
    if (onGround && lab.puddles && !lab.grassOnWater && terrain.heightAt(x, z) < lab.waterLevel + SHORE)
      return false; // 물웅덩이
    return true;
  };

  /** 커서 광선이 잔디보다 먼저 물체에 닿는지.
   *  상자로 먼저 거르고, 상자에 걸린 메시만 삼각형까지 검사한다. 여러 소품을 합친 메시는 상자가
   *  수 m씩 퍼져 있어서(실외 소품 하나가 약 5.6 × 5.7m) 상자만 보면 그 둘레 잔디가 전부 가려진 것으로 나왔다 */
  const occluded = (
    raycaster: THREE.Raycaster,
    dist: number,
    t: number,
    pointer: THREE.Vector2,
  ) => {
    const s = occ.current;
    const ray = raycaster.ray;
    // 커서가 그대로면 0.5초, 움직이면 0.1초마다 (카메라가 움직이는 동안에도 결국 다시 잰다)
    const still = s.blockedPointer.equals(pointer);
    if (t - s.blockedAt < (still ? 0.5 : 0.1)) return s.blocked;
    s.blockedAt = t;
    s.blockedPointer.copy(pointer);
    if (t - s.boxesAt > 2) {
      s.boxesAt = t;
      s.boxes = [];
      scene.traverseVisible((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh) return;
        // 화면 전체 덮개(그레인 등)는 frustumCulled를 끄고 정점 셰이더에서 화면에 붙이므로 뺀다
        if (!m.frustumCulled) return;
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
        if (mat && mat.transparent && mat.opacity < 0.05) return; // 물튀김 판정용 투명 원판 등
        const box = new THREE.Box3().setFromObject(m);
        const size = box.getSize(s.boxHit);
        if (size.x > HUGE || size.z > HUGE) return; // 땅·하늘·수면·구름
        if (box.max.y < 0.15) return; // 땅에 붙은 납작한 것 (데크 자리는 hasGrass가 거른다)
        s.boxes.push({ box, mesh: m });
      });
    }
    s.blocked = false;
    raycaster.far = dist;
    for (const { box, mesh } of s.boxes) {
      if (!ray.intersectBox(box, s.boxHit) || s.boxHit.distanceTo(ray.origin) > dist) continue;
      s.hits.length = 0;
      mesh.raycast(raycaster, s.hits);
      if (s.hits.length) {
        s.blocked = true;
        break;
      }
    }
    raycaster.far = Infinity;
    return s.blocked;
  };

  useFrame(({ clock, pointer, camera }, delta) => {
    if (!points.current) return;
    const lab = useLab.getState().scene;
    const s = sim.current;
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;

    // 커서 광선이 지형과 만나는 곳: 평균 땅 높이 평면에서 시작해 그 자리 지형 높이로 두 번 고친다
    s.raycaster.setFromCamera(pointer, camera);
    const ray = s.raycaster.ray;
    let overGrass = false;
    // 탐험 화면에 도착해 있을 때만 (떠나는 순간 type이 바뀌어 카메라가 움직이는 동안 가라앉는다)
    const view = useOverlay.getState();
    const inExplore = view.type === OverlayTypes.EXPLORE && view.active;
    if (s.inside && inExplore) {
      let y = 0.1;
      let ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        s.plane.constant = -y;
        ok = ray.intersectPlane(s.plane, s.hit) !== null;
        if (ok) y = terrain.heightAt(s.hit.x, s.hit.z);
      }
      if (ok && hasGrass(s.hit.x, s.hit.z, lab) && !occluded(s.raycaster, s.hit.distanceTo(ray.origin), t, pointer)) {
        overGrass = true;
        // 빛과 앞장이 목표는 같은 광선 위, 그 자리 잔디 끝 높이에 둔다 → 화면에서 커서 바로 위, 깊이는 그 잔디와 같다
        s.plane.constant = -(y + TIP);
        if (ray.intersectPlane(s.plane, s.target) === null) s.target.set(s.hit.x, y + TIP, s.hit.z);
        s.groundY = y;
        // 완전히 가라앉은 뒤라면 새 자리 잔디 밑에서 바로 떠오른다 (멀리서 날아오지 않게)
        if (s.rise < 0.03) {
          s.lead.set(s.target.x, y + SINK, s.target.z);
          s.vel.set(0, 0, 0);
          trail.current.pathCount = 0; // 지난 길을 따라 날아오지 않게
          for (const f of followers) {
            f.p.copy(s.lead);
            f.v.set(0, 0, 0);
          }
        }
      }
    }
    // 커서가 멈추고 cursorFireflyLinger초가 지나도 가라앉는다
    if (s.lastPointer.distanceToSquared(pointer) > 1e-8) {
      s.lastPointer.copy(pointer);
      s.lastMove = t;
    }
    const show = overGrass && t - s.lastMove < lab.cursorFireflyLinger;
    // 떠오를 때는 조금 빠르게, 가라앉을 때는 천천히
    s.rise = THREE.MathUtils.damp(s.rise, show ? 1 : 0, show ? 2.5 : 1.3, dt);
    const rise = s.rise * s.rise * (3 - 2 * s.rise); // smoothstep

    // 앞장이: 일정한 비율로 끌려가지 않고, 곤충처럼 가속해서 날아가다 가까워지면 감속한다.
    //   높이는 가라앉은 정도에 따라 땅 속(SINK)과 잔디 끝(TIP) 사이를 오간다. 떠 있을 때는 둥실 떠다닌다
    const floatY = s.groundY + SINK + (s.target.y - s.groundY - SINK) * rise;
    s.goal.set(
      s.target.x + Math.sin(t * 0.9) * 0.06 + Math.sin(t * 2.3) * 0.02,
      floatY + Math.sin(t * 1.4) * 0.05 * rise,
      s.target.z + Math.cos(t * 0.7) * 0.06 + Math.cos(t * 2.9) * 0.02,
    );
    // 원하는 속도 = 남은 거리에 비례(가까울수록 느리게, 최대 속도에서 포화).
    // 실제 속도는 원하는 속도 쪽으로 최대 가속도만큼만 바뀐다 → 출발은 천천히 붙고, 방향을 틀면 살짝 크게 돈다
    const maxSpeed = lab.cursorFireflyFollow; // m/s
    const maxAccel = maxSpeed * 3; // 최대 속도까지 약 0.35초
    s.want.subVectors(s.goal, s.lead).multiplyScalar(3);
    if (s.want.length() > maxSpeed) s.want.setLength(maxSpeed);
    s.want.sub(s.vel).multiplyScalar(6); // 속도 차이를 줄이는 가속도
    if (s.want.length() > maxAccel) s.want.setLength(maxAccel);
    s.vel.addScaledVector(s.want, dt);
    s.lead.addScaledVector(s.vel, dt);

    // 앞장이 길 기록
    {
      const tr = trail.current;
      const k = tr.pathHead * 4;
      tr.path[k] = t;
      tr.path[k + 1] = s.lead.x;
      tr.path[k + 2] = s.lead.y;
      tr.path[k + 3] = s.lead.z;
      tr.pathHead = (tr.pathHead + 1) % HISTORY;
      tr.pathCount = Math.min(tr.pathCount + 1, HISTORY);
    }

    // 반딧불이: 앞장이 길에서 저마다 늦은 자리의 둘레를 용수철로 쫓는다.
    // 늦는 시간은 빠른 쪽(맨 앞) "빠른 쪽 지연"에서 느린 쪽(맨 뒤) "느린 쪽 지연"까지 퍼지되,
    // 앞쪽에 더 촘촘히 몰려(거듭제곱, LAG_CURVE) 커서 가까이에 여럿이 붙고 뒤로 갈수록 드문드문 따라온다.
    // 가라앉을 때는 맴도는 폭도 좁아져 함께 잔디 속으로 모인다
    const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
    const steps = dt > 0.02 ? 2 : 1; // 프레임이 길면 쪼개서 용수철이 튀지 않게
    const h = dt / steps;
    const orbit = 0.4 + 0.6 * rise;
    const floor = s.groundY + SINK - 0.05;
    const lagMin = lab.cursorFireflyLagMin;
    const lagSpan = Math.max(lab.cursorFireflyLagMax - lagMin, 0);
    followers.forEach((f, i) => {
      const a = f.phase + t * f.spin;
      const lag = (lagMin + lagSpan * Math.pow(f.rank, LAG_CURVE)) * f.lagRand;
      const at = lag > 0.001 ? pathAt(t - lag) : s.lead;
      s.goal.set(
        at.x + Math.cos(a) * f.radius * orbit,
        at.y + (Math.sin(t * f.bobSpeed + f.phase) * f.bob - 0.05) * rise,
        at.z + Math.sin(a) * f.radius * orbit,
      );
      const k = f.k * lab.cursorFireflySwarm;
      const c = 2 * Math.sqrt(k) * 0.55;
      for (let j = 0; j < steps; j++) {
        f.v.x += ((s.goal.x - f.p.x) * k - f.v.x * c) * h;
        f.v.y += ((s.goal.y - f.p.y) * k - f.v.y * c) * h;
        f.v.z += ((s.goal.z - f.p.z) * k - f.v.z * c) * h;
        f.p.addScaledVector(f.v, h);
      }
      if (f.p.y < floor) {
        f.p.y = floor;
        f.v.y = Math.abs(f.v.y) * 0.3;
      }
      pos.setXYZ(i, f.p.x, f.p.y, f.p.z);
    });
    pos.needsUpdate = true;

    // 크기: 실험실 값이 바뀌었거나 점 개수가 바뀌어 새 지오메트리가 되면 다시 채운다.
    //   빠른 쪽(맨 앞)은 기준의 0.8~1.3배, 느린 쪽(맨 뒤)은 0.4~1.1배이고 그 사이는 순서대로 옮겨 간다.
    //   그 범위 안에서 저마다의 고정 난수로 들쭉날쭉하고, 불규칙성을 낮추면 범위 가운데로 모인다
    const sz = sizeCache.current;
    const key = `${lab.cursorFireflySize}|${lab.cursorFireflySizeJitter}`;
    if (sz.geometry !== geometry || sz.key !== key) {
      sz.geometry = geometry;
      sz.key = key;
      const attr = geometry.getAttribute("aSize") as THREE.BufferAttribute;
      const jit = lab.cursorFireflySizeJitter;
      followers.forEach((f, i) => {
        const lo = FRONT_SIZE[0] + (BACK_SIZE[0] - FRONT_SIZE[0]) * f.rank;
        const hi = FRONT_SIZE[1] + (BACK_SIZE[1] - FRONT_SIZE[1]) * f.rank;
        const mult = (lo + hi) / 2 + f.sizeRand * jit * (hi - lo) / 2;
        attr.setX(i, Math.max(lab.cursorFireflySize * mult, 0.004));
      });
      attr.needsUpdate = true;
    }

    // 크기는 실제 원근 그대로 (멀리 있는 잔디 위의 반딧불이는 작다). 최소 크기만 아주 작게 둔다
    const u = (points.current.material as THREE.ShaderMaterial).uniforms;
    u.uSize.value = lab.cursorFireflySize;
    u.uTime.value = t;
    u.uViewportH.value = gl.domElement.height;
    u.uMinPx.value = 2 * gl.getPixelRatio();
    u.uMaxPx.value = 72 * gl.getPixelRatio();
    // 잎에 가려지며 사라지지만, 땅 밑으로 들어간 뒤에도 남지 않게 밝기도 함께 줄인다
    u.uBright.value = lab.cursorFireflyBright * Math.min(1, rise * 1.5);

    // 잔디·땅을 밝히는 빛: 늦게 쫓는 앞장이가 아니라 커서 밑 잔디 자리(목표)에 바로 둔다.
    // 높이만 가라앉은 정도를 따라, 가라앉는 동안 잎 아래쪽부터 어두워진다. 숨 쉬듯 밝기가 조금 바뀐다.
    // 반딧불이는 점으로만 보이고 주변을 밝히지 않는다
    const glow = lab.cursorGlow * rise * (0.85 + 0.15 * Math.sin(t * 2.3));
    CURSOR_GLOW.uCursorGlowPos.value.set(s.target.x, floatY, s.target.z);
    CURSOR_GLOW.uCursorGlow.value = glow;
    CURSOR_GLOW.uCursorGlowRadius.value = lab.cursorGlowRadius;
  });

  if (!on) return null;
  return (
    <points
      ref={points}
      geometry={geometry}
      material={material}
      frustumCulled={false}
    />
  );
}
