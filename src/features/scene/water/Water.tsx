import { useLab } from "@/features/lab/store";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { GRASS_LAYER, REFLECT_LAYER } from "../constants";
import { getWindTexture } from "../noise";
import { PlanarReflection } from "./PlanarReflection";
import { puddleUniforms, RIPPLE_TILE } from "./puddle";
import { TERRAIN, terrainLayout, useTerrainTextures } from "../terrain";
import { LIGHTNING, lightningUniforms } from "../lightningUniforms";

// 돌 지형 위에 까는 수면 평면. 지형보다 낮은 곳에서만 보여서 그 자리가 곧 물웅덩이가 된다
// (높은 바위는 깊이 테스트로 수면을 가린다). 지형과 같은 그룹·크기·회전이라 UV가 같으므로
// 지형의 알파맵으로 가장자리를 함께 흐리고, 변위맵으로 물 깊이를 구해 얕은 물가를 투명하게 한다.

const vertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  uniform mat4 uTextureMatrix;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec4 vReflection;

  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vReflection = uTextureMatrix * world;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

// 빗방울 파문 계산. 수면 셰이더(직접 계산)와 파문 굽기 셰이더(타일 텍스처)가 같이 쓴다.
const rippleChunk = /* glsl */ `
  // 빗방울 파문 (기존 MirrorMaterial의 getRipples). 칸마다 하나씩 퍼지는 원을 주변 (2R+1)² 칸에서 모은다.
  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    p3 += dot(p3, p3.yzx + 19.19);
    return fract((p3.xx + p3.yz) * p3.zy);
  }
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 19.19);
    return fract((p3.x + p3.y) * p3.z);
  }
  vec2 ripples(vec2 uv) {
    vec2 p0 = floor(uv);
    float time = uTime * 1.6;
    vec2 circles = vec2(0.0);
    for (int j = -RIPPLE_R; j <= RIPPLE_R; ++j) {
      for (int i = -RIPPLE_R; i <= RIPPLE_R; ++i) {
        vec2 pi = p0 + vec2(i, j);
        // 구울 때는 칸 번호를 타일 크기로 감아서, 타일 경계 너머 이웃 칸도 반대편 칸과 같은 빗방울이 되게 한다 (이음매 없음)
        #ifdef RIPPLE_TILE
          vec2 hi = mod(pi, float(RIPPLE_TILE));
        #else
          vec2 hi = pi;
        #endif
        vec2 p = pi + hash22(hi);
        float t = fract(0.3 * time + hash12(hi));
        vec2 v = p - uv;
        float d = length(v) - (float(RIPPLE_R) + 1.0) * t;
        float h = 1e-3;
        float d1 = d - h;
        float d2 = d + h;
        float p1 = sin(31.0 * d1) * smoothstep(-0.6, -0.3, d1) * smoothstep(0.0, -0.3, d1);
        float p2 = sin(31.0 * d2) * smoothstep(-0.6, -0.3, d2) * smoothstep(0.0, -0.3, d2);
        circles += 0.5 * normalize(v) * ((p2 - p1) / (2.0 * h) * (1.0 - t) * (1.0 - t));
      }
    }
    return circles / float((RIPPLE_R * 2 + 1) * (RIPPLE_R * 2 + 1));
  }
`;

const fragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  uniform sampler2D uAlpha;
  uniform sampler2D uDisp;
  uniform sampler2D uNoise;
  uniform sampler2D uReflection;
  uniform float uLevel;
  uniform float uDispScale;
  uniform float uDispBias;
  uniform float uBaseY;
  uniform float uRepeat;
  uniform float uTime;
  uniform vec3 uWaterTint;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyColor;
  uniform vec3 uLampPos;
  uniform vec3 uLampColor;
  uniform float uLampIntensity;
  uniform float uFlash;      // 번개 섬광 세기 (lightningUniforms.ts)
  uniform vec3 uFlashColor;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec4 vReflection;
  uniform sampler2D uRipple;   // 구운 파문 타일 (RIPPLE_BAKE일 때)
  uniform float uRippleFar;    // 이 거리(m)부터 파문이 사라진다. 그 너머 픽셀은 파문을 계산하지 않는다

  #if RIPPLE_R > 0 && !defined(RIPPLE_BAKE)
  ${rippleChunk}
  #endif

  void main() {
    // 지형 알파맵: 지형과 같은 UV라 가장자리가 같이 사라진다
    float edge = texture2D(uAlpha, vUv).r;
    if (edge < 0.01) discard;

    // 물 깊이 = 수면 높이 - 지형 높이. 지형은 128칸 꼭짓점에서만 변위를 읽으므로
    // 흐린 밉 단계를 읽어 메시의 부드러운 높이에 가깝게 맞춘다.
    float ground = textureLod(uDisp, vUv * uRepeat, 4.0).r * uDispScale + uDispBias + uBaseY;
    float depth = uLevel - ground;
    float deep = smoothstep(0.0, 0.015, depth);

    // 바람에 이는 잔물결 + 빗방울 파문
    vec2 n = texture2D(uNoise, vWorld.xz * 0.25 + uTime * vec2(0.02, 0.013)).rg - 0.5;
    vec2 offset = n * 0.012;
    #if RIPPLE_R > 0
      // 먼 파문은 한 픽셀보다 작아 보이지 않으므로 거리의 60%부터 흐리게 하고, 거리 밖에서는 계산을 건너뛴다
      float camDist = length(cameraPosition - vWorld);
      float rippleFade = 1.0 - smoothstep(uRippleFar * 0.6, uRippleFar, camDist);
      #ifdef RIPPLE_BAKE
        // 파문 타일 한 장이 RIPPLE_TILE칸을 덮는다. 분기 안에서는 미분값이 정의되지 않으므로 밖에서 구해 textureGrad로 넘긴다
        vec2 rippleUv = vWorld.xz * (6.0 / float(RIPPLE_TILE));
        vec2 rdx = dFdx(rippleUv);
        vec2 rdy = dFdy(rippleUv);
        if (rippleFade > 0.0) offset += textureGrad(uRipple, rippleUv, rdx, rdy).rg * (0.06 * rippleFade);
      #else
        if (rippleFade > 0.0) offset += ripples(vWorld.xz * 6.0) * (0.06 * rippleFade);
      #endif
    #endif

    vec3 viewDir = normalize(cameraPosition - vWorld);
    float fresnel = 0.5 + 0.5 * pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 3.0);

    #ifdef REFLECTION
      vec2 uv = vReflection.xy / vReflection.w + offset;
      #ifdef BLUR
        // 많이 흔들리는 곳일수록 흐린 밉 단계를 읽는다
        vec3 refl = textureLod(uReflection, uv, 1.0 + length(offset) * 60.0).rgb;
      #else
        vec3 refl = texture2D(uReflection, uv).rgb;
      #endif
    #else
      vec3 refl = uSkyColor * (1.0 + length(offset) * 8.0);
    #endif

    // 밤이라 반사가 원래 어둡다. 물로 읽히도록 반사를 조금 밝혀 섞는다.
    vec3 color = mix(uDeepColor, refl * uWaterTint * 2.0, fresnel);
    // 등 아래 수면에 번지는 따뜻한 빛
    vec3 l = uLampPos - vWorld;
    color += uLampColor * uLampIntensity / (1.0 + dot(l.xz, l.xz) * 0.8);
    // 번개: 수면이 번쩍이는 하늘을 비춘다. 반사 텍스처는 몇 프레임에 한 번만 갱신되고
    // 섬광은 수십 ms라서, 반사에 기대지 않고 프레넬로 직접 더한다 (비스듬히 볼수록 밝다)
    color += uFlashColor * uFlash * (0.06 + 0.3 * fresnel);

    // 얕은 물가는 투명하게 해서 젖은 돌이 비쳐 보이게 한다
    float alpha = edge * mix(0.6, 0.95, deep);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// 파문 굽기: 파문을 RIPPLE_TILE×RIPPLE_TILE칸짜리 이음매 없는 타일 텍스처에 그리고, 수면은 그 텍스처를 반복해서 읽는다.
// 픽셀마다 (2R+1)²번 돌던 계산이 타일(512²) 한 장에서만 돈다. 칸 하나가 약 17cm라 16칸 = 약 2.7m마다 반복된다.
const RIPPLE_TEXELS_PER_CELL = 32; // 파문 물결 한 주기(약 0.2칸)가 6텍셀쯤 되도록

const bakeVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const bakeFragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  ${rippleChunk}
  void main() {
    gl_FragColor = vec4(ripples(vUv * float(RIPPLE_TILE)), 0.0, 1.0);
  }
`;

interface WaterProps {
  reflection: boolean;
  reflectionRes: number;
  blur: boolean;
  grassInReflection: boolean;
  rippleRadius: number;
  rippleBake: boolean;
  // 땅 셰이더가 물을 그린다 (water/puddle.ts). 이 컴포넌트는 반사 패스와 파문 타일만 만들고 수면 평면은 숨긴다
  inGround: boolean;
}

export default function Water({
  reflection,
  reflectionRes,
  blur,
  grassInReflection,
  rippleRadius,
  rippleBake,
  inGround,
}: WaterProps) {
  const mesh = useRef<THREE.Mesh>(null!);
  const size = useThree((s) => s.size);
  const { disp, alpha } = useTerrainTextures();
  const groundSize = useLab((s) => s.scene.groundSize);
  const layout = useMemo(() => terrainLayout(groundSize), [groundSize]);

  const planar = useMemo(() => new PlanarReflection(0), []);
  // 반사 갱신 주기를 세는 값 (렌더와 무관해서 ref)
  const pacing = useRef({
    wait: 0, // 다음 갱신까지 남은 프레임
    view: new THREE.Matrix4(), // 마지막으로 반사를 그렸을 때의 카메라
    projection: new THREE.Matrix4(),
    level: NaN,
    flash: 0, // 마지막으로 반사를 그렸을 때의 번개 세기
  });

  // 반사 타깃: 어두운 밤 색이 계단지지 않도록 HalfFloat. 흐림은 하드웨어 밉맵으로 만든다.
  const target = useMemo(() => {
    if (!reflection) return null;
    return new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      generateMipmaps: blur,
      minFilter: blur ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
  }, [reflection, blur]);
  useEffect(() => () => target?.dispose(), [target]);

  useLayoutEffect(() => {
    target?.setSize(
      Math.max(1, Math.round(size.width * reflectionRes)),
      Math.max(1, Math.round(size.height * reflectionRes)),
    );
  }, [target, size, reflectionRes]);

  // 파문 타일: 부호 있는 기울기라 HalfFloat. 반복해서 읽고, 멀리서는 밉맵이 파문을 평균 내어 0으로 흐린다
  const bake = useMemo(() => {
    // 땅 셰이더는 구운 파문만 읽으므로 새 방식에서는 항상 굽는다
    if ((!rippleBake && !inGround) || rippleRadius <= 0) return null;
    const res = RIPPLE_TILE * RIPPLE_TEXELS_PER_CELL;
    const target = new THREE.WebGLRenderTarget(res, res, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      depthBuffer: false,
    });
    const material = new THREE.ShaderMaterial({
      vertexShader: bakeVertexShader,
      fragmentShader: bakeFragmentShader,
      defines: { RIPPLE_R: rippleRadius, RIPPLE_TILE },
      uniforms: { uTime: { value: 0 } },
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    return { target, material, quad, scene, camera: new THREE.Camera() };
  }, [rippleBake, rippleRadius, inGround]);
  useEffect(
    () => () => {
      if (!bake) return;
      bake.target.dispose();
      bake.material.dispose();
      bake.quad.geometry.dispose();
    },
    [bake],
  );
  // useFrame에서 쓰는 굽기 객체 (useMemo 값을 프레임 안에서 직접 고치지 않도록 ref로 넘긴다)
  const bakeRef = useRef<typeof bake>(null);
  useEffect(() => {
    bakeRef.current = bake;
  }, [bake]);

  const material = useMemo(() => {
    const defines: Record<string, string | number> = { RIPPLE_R: rippleRadius };
    if (bake) {
      defines.RIPPLE_BAKE = "";
      defines.RIPPLE_TILE = RIPPLE_TILE;
    }
    if (reflection) defines.REFLECTION = "";
    if (reflection && blur) defines.BLUR = "";
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      fog: true,
      transparent: true,
      depthWrite: false,
      defines,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uAlpha: { value: alpha },
        uDisp: { value: disp },
        uNoise: { value: getWindTexture() },
        uReflection: { value: null },
        uRipple: { value: bake?.target.texture ?? null },
        uRippleFar: { value: 10 },
        uTextureMatrix: { value: planar.textureMatrix },
        uLevel: { value: 0 },
        uDispScale: { value: TERRAIN.dispScale },
        uDispBias: { value: TERRAIN.dispBias },
        uBaseY: { value: TERRAIN.y },
        uRepeat: { value: layout.repeat },
        uTime: { value: 0 },
        uWaterTint: { value: new THREE.Color("#c4cfe6") },
        uDeepColor: { value: new THREE.Color("#030508") },
        uSkyColor: { value: new THREE.Color("#16213d") },
        uLampPos: { value: new THREE.Vector3() },
        uLampColor: { value: new THREE.Color() },
        uLampIntensity: { value: 0 },
        ...lightningUniforms(),
      },
    });
  }, [reflection, blur, rippleRadius, bake, planar, disp, alpha, layout]);
  useEffect(() => () => material.dispose(), [material]);
  // 타깃이나 재질이 바뀌면 바로 다시 그린다
  useEffect(() => {
    pacing.current.wait = 0;
  }, [target, material]);

  // 땅 셰이더의 반사 좌표 행렬은 반사 카메라 행렬 객체를 그대로 공유한다. 이 컴포넌트가 사라지면(물웅덩이 끔) 땅의 물도 끈다
  useEffect(() => {
    puddleUniforms.uPdTextureMatrix.value = planar.textureMatrix;
    return () => {
      puddleUniforms.uPdOn.value = 0;
    };
  }, [planar]);

  useFrame(({ gl, scene, camera, clock }) => {
    const n = useLab.getState().scene;
    // 재질은 메시에서 꺼내 쓴다 (useMemo 값을 직접 고치면 React 컴파일러 규칙에 걸린다)
    const u = (mesh.current.material as THREE.ShaderMaterial).uniforms;
    u.uTime.value = clock.elapsedTime;
    u.uLevel.value = n.waterLevel;
    u.uRippleFar.value = n.rippleFar;
    u.uLampPos.value.fromArray(n.lampPos);
    u.uLampColor.value.set(n.lampColor);
    // 실험실 "수면에 비친 등빛" 배율을 곱해 넘긴다 (기본 0.02)
    u.uLampIntensity.value = n.lampOn ? n.lampIntensity * n.waterLampGlow : 0;
    mesh.current.position.y = n.waterLevel;
    mesh.current.visible = !inGround;

    // 땅 셰이더 물웅덩이 (water/puddle.ts). 반사 텍스처는 반사를 다시 그린 프레임에 아래에서 바뀐다
    const pd = puddleUniforms;
    pd.uPdOn.value = inGround ? 1 : 0;
    pd.uPdLevel.value = n.waterLevel;
    pd.uPdTime.value = clock.elapsedTime;
    pd.uPdDampBand.value = n.puddleDampBand;
    pd.uPdDampDark.value = n.puddleDampDark;
    pd.uPdEdge.value = Math.max(0.0005, n.puddleEdge);
    pd.uPdRippleFar.value = n.rippleFar;
    pd.uPdLampPos.value.copy(u.uLampPos.value);
    pd.uPdLampColor.value.copy(u.uLampColor.value);
    pd.uPdLampIntensity.value = u.uLampIntensity.value;
    pd.uPdBlur.value = reflection && blur ? 1 : 0;
    pd.uPdRipple.value = bakeRef.current?.target.texture ?? null;
    pd.uPdRippleOn.value = bakeRef.current ? 1 : 0;
    pd.uPdReflection.value = u.uReflection.value;
    pd.uPdReflectOn.value = u.uReflection.value ? 1 : 0;

    // 파문 타일은 매 프레임 다시 그린다 (512² 한 장이라 화면 전체 수면에서 계산하는 것보다 훨씬 작다)
    const b = bakeRef.current;
    if (b) {
      b.material.uniforms.uTime.value = clock.elapsedTime;
      const prev = gl.getRenderTarget();
      gl.setRenderTarget(b.target);
      gl.render(b.scene, b.camera);
      gl.setRenderTarget(prev);
    }

    if (!target) return;

    // 반사는 장면을 한 번 더 그리는 일이라 매 프레임 하지 않는다.
    // 반사에 비치는 것(하늘·퍼걸러)은 거의 움직이지 않고 수면은 잔물결·파문으로 늘 흔들리므로,
    // 몇 프레임 늦은 반사는 눈에 띄지 않는다. 카메라가 움직이는 동안은 n프레임에 한 번,
    // 멈춰 있으면 그 2배 간격으로 그린다 (별똥별이 비치는 정도만 따라가면 된다).
    // 건너뛴 프레임에는 텍스처와 텍스처 행렬을 함께 그대로 두므로, 수면의 각 점은 계속 같은 반사를 읽는다.
    const p = pacing.current;
    const moved =
      !p.view.equals(camera.matrixWorld) ||
      !p.projection.equals(camera.projectionMatrix) ||
      p.level !== n.waterLevel;
    // 번개 섬광이 바뀌는 동안은 반사 속 퍼걸러·하늘도 같이 번쩍이도록 기다리지 않고 바로 다시 그린다
    // (섬광은 수십 ms라 몇 프레임씩 건너뛰면 반사에 아예 안 잡힌다. 번개가 없을 때는 비용 없음)
    if (Math.abs(LIGHTNING.value - p.flash) > 0.02) p.wait = 0;
    const every = Math.max(1, Math.round(n.reflectionEvery));
    if (u.uReflection.value === target.texture && p.wait > 0) {
      p.wait = Math.min(p.wait, moved ? every : every * 2) - 1;
      return;
    }
    p.wait = (moved ? every : every * 2) - 1;
    p.view.copy(camera.matrixWorld);
    p.projection.copy(camera.projectionMatrix);
    p.level = n.waterLevel;
    p.flash = LIGHTNING.value;

    planar.setHeight(n.waterLevel);
    if (!planar.update(camera as THREE.PerspectiveCamera)) return;

    // 반사 카메라는 반사 레이어(하늘·달·지형·퍼걸러·맥북 몸체·조명)만 그린다.
    // drei Html의 occlusion 평면은 이 레이어에 없으므로 반사에 구멍이 생기지 않는다.
    planar.camera.layers.set(REFLECT_LAYER);
    if (grassInReflection) planar.camera.layers.enable(GRASS_LAYER);

    mesh.current.visible = false;
    const prev = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, planar.camera);
    gl.setRenderTarget(prev);
    mesh.current.visible = !inGround;
    u.uReflection.value = target.texture;
    pd.uPdReflection.value = target.texture;
    pd.uPdReflectOn.value = 1;
  });

  return (
    // 지형과 같은 회전. 지형 그룹의 y 위치(-0.03)는 수면 높이에 영향이 없도록 따르지 않는다.
    <group rotation={[0, TERRAIN.rotY, 0]}>
      <mesh
        ref={mesh}
        material={material}
        rotation={[-Math.PI / 2, 0, 0]}
        // 반투명 지형 다음에 그려서 지형 깊이로 가려지게 한다
        renderOrder={1}
      >
        <planeGeometry args={[layout.size, layout.size]} />
      </mesh>
    </group>
  );
}
