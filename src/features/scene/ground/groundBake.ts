import * as THREE from "three";
import { LIGHTNING, LIGHTNING_COLOR } from "../lightningUniforms";
import { CURSOR_GLOW, CURSOR_GLOW_GLSL } from "../grass/cursorGlow";

// 돌 지형 확산광 굽기 (11-27).
// 땅은 MeshStandard라 보이는 픽셀마다 달·펜던트·책상 스탠드·번개(점광원 4개) + 하늘빛 + 환경맵 2번을 계산했다.
// 그중 확산광은 시점과 무관하므로, 시작할 때 지금 재질 그대로 UV 공간에 한 번 그려 라이트맵(RGB 확산광, A = AO)으로 굽는다.
// 화면에서는 반복되는 색 텍스처 × 라이트맵에, 젖은 돌의 반짝임인 정반사(달·펜던트·환경맵)만 실시간으로 더한다.
// (11-27 지붕·유약 교훈: 정반사로 느낌이 나는 재질은 정반사를 실시간으로 남긴다)
// 물웅덩이 반사 카메라에는 정반사도 뺀 더 싼 재질(색 × 라이트맵)을 쓴다.

export const GROUND_BAKE_SIZE = 2048; // 17m 땅에서 텍셀 하나 ≈ 8mm. 2.3번 반복되는 1k 노멀맵 굴곡이 확산광에 남는다
const FLASH = 0.5; // 번개 섬광이 땅 확산광에 더하는 세기 (models/materials.ts의 FLASH와 같은 값)
const CURSOR_GLOW_GROUND = 0.6; // 마우스 반딧불이 빛이 땅 확산광에 더하는 배율 (잔디 아래 돌은 덜 밝힌다)

export const groundBakeUniforms = {
  uGroundBake: { value: null as THREE.Texture | null },
  uLampPos: { value: new THREE.Vector3() }, // 펜던트 월드 위치
  uLampColor: { value: new THREE.Color() }, // 색 × 세기 (꺼지면 검정)
  uLampDistance: { value: 0 },
  uLampDecay: { value: 2 },
};

// 굽는 재질과 화면 재질이 같이 쓰는 라이트맵 UV (변환 없는 평면 UV. 색·노멀 텍스처만 반복된다)
function addBakeUv(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vBakeUv;")
    .replace("#include <uv_vertex>", "#include <uv_vertex>\nvBakeUv = uv;");
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <common>",
    "#include <common>\nvarying vec2 vBakeUv;",
  );
}

// ---------------------------------------------------------------- 굽는 재질
// 지금 재질과 같은 값으로 빛을 계산하되, 색은 흰색으로 두고(색은 화면에서 곱한다) 확산광과 AO만 내보낸다.
// 꼭짓점은 UV 자리에 그리므로 렌더 타깃의 텍셀 하나가 지형 표면의 한 점이 된다.
export function makeBakeMaterial(maps: THREE.Texture[]) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.5,
    roughness: 0.2,
    roughnessMap: maps[1],
    aoMap: maps[4],
    normalMap: maps[2],
    displacementMap: maps[3],
    displacementScale: 0.35,
    displacementBias: -0.12,
    fog: false,
  });
  m.onBeforeCompile = (shader) => {
    addBakeUv(shader);
    shader.uniforms.uAlbedo = { value: maps[0] };
    shader.vertexShader = shader.vertexShader.replace(
      "#include <fog_vertex>",
      "#include <fog_vertex>\ngl_Position = vec4( uv * 2.0 - 1.0, 0.0, 1.0 );",
    );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uAlbedo;")
      // 환경맵 확산광의 에너지 보존 항이 정반사 색(= 실제 돌 색에 따라 달라짐)을 쓰므로 여기만 실제 색으로 맞춘다.
      // 노멀맵과 색 텍스처는 같은 반복이라 노멀맵 UV를 그대로 쓴다
      .replace(
        "#include <lights_physical_fragment>",
        "#include <lights_physical_fragment>\nmaterial.specularColor = mix( vec3( 0.04 ), texture2D( uAlbedo, vNormalMapUv ).rgb, metalnessFactor );",
      )
      .replace(
        "#include <opaque_fragment>",
        "gl_FragColor = vec4( totalDiffuse, ambientOcclusion );",
      );
  };
  m.customProgramCacheKey = () => "ground-bake";
  return m;
}

// ---------------------------------------------------------------- 화면 재질
// 확산광 = 색 × 라이트맵. 직접광은 달(방향광)과 펜던트만, 그것도 정반사만 남는다 (확산광은 버리므로 컴파일러가 지운다).
// 책상 스탠드·번개 라이트·하늘빛·환경맵 확산광은 계산하지 않는다. 번개는 섬광 세기만큼 고르게 밝힌다.
const LIGHTS_BEGIN = /* glsl */ `
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
IncidentLight directLight;
#if ( NUM_DIR_LIGHTS > 0 )
	DirectionalLight directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
{
	vec3 lampVec = ( viewMatrix * vec4( uLampPos, 1.0 ) ).xyz - geometryPosition;
	float lampDist = length( lampVec );
	directLight.direction = lampVec / lampDist;
	directLight.color = uLampColor * getDistanceAttenuation( lampDist, uLampDistance, uLampDecay );
	directLight.visible = true;
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
vec3 iblIrradiance = vec3( 0.0 );
vec3 irradiance = vec3( 0.0 );
vec3 radiance = vec3( 0.0 );
vec3 clearcoatRadiance = vec3( 0.0 );
`;

const LIGHTS_MAPS = /* glsl */ `
#if defined( USE_ENVMAP )
	radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
#endif
`;

// AO 텍스처 대신 라이트맵 알파(구운 AO)로 환경맵 정반사를 가린다 (three aomap_fragment와 같은 식)
const AO = /* glsl */ `
vec4 groundBake = texture2D( uGroundBake, vBakeUv );
#if defined( USE_ENVMAP )
	float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
	reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, groundBake.a, material.roughness );
#endif
`;

const BAKED_DIFFUSE = `vec3 totalDiffuse = diffuseColor.rgb * ( groundBake.rgb + uFlashColor * ( uFlash * ${FLASH.toFixed(2)} ) + cursorGlow( vGlowWorld ) * ${CURSOR_GLOW_GROUND.toFixed(2)} );`;
const TOTAL_DIFFUSE = "vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;";

const PARS = /* glsl */ `
uniform sampler2D uGroundBake;
uniform vec3 uLampPos;
uniform vec3 uLampColor;
uniform float uLampDistance;
uniform float uLampDecay;
uniform float uFlash;
uniform vec3 uFlashColor;
varying vec3 vGlowWorld;
${CURSOR_GLOW_GLSL}
`;

function bindUniforms(shader: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, groundBakeUniforms);
  shader.uniforms.uFlash = LIGHTNING;
  shader.uniforms.uFlashColor = { value: LIGHTNING_COLOR };
  Object.assign(shader.uniforms, CURSOR_GLOW);
  // 마우스 반딧불이 빛을 재려고 변위까지 적용한 월드 위치를 넘긴다
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vGlowWorld;")
    .replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvGlowWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
    );
}

/** 화면용: 구운 확산광 + 실시간 정반사 */
export function patchBakedDisplay(shader: THREE.WebGLProgramParametersWithUniforms) {
  addBakeUv(shader);
  bindUniforms(shader);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${PARS}`)
    .replace("#include <lights_fragment_begin>", LIGHTS_BEGIN)
    .replace("#include <lights_fragment_maps>", LIGHTS_MAPS)
    .replace("#include <aomap_fragment>", AO)
    .replace(TOTAL_DIFFUSE, BAKED_DIFFUSE);
}

/** 물웅덩이 반사용: 색 × 구운 확산광만 (조명 계산 없음) */
export function patchBakedReflect(shader: THREE.WebGLProgramParametersWithUniforms) {
  addBakeUv(shader);
  bindUniforms(shader);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${PARS}`)
    .replace("#include <lights_fragment_begin>", "")
    .replace("#include <lights_fragment_maps>", "")
    .replace("#include <lights_fragment_end>", "")
    .replace("#include <aomap_fragment>", "vec4 groundBake = texture2D( uGroundBake, vBakeUv );")
    .replace(TOTAL_DIFFUSE, BAKED_DIFFUSE);
}

// ---------------------------------------------------------------- 굽기 실행
// 장면의 조명을 그대로 복제한 작은 장면에서 굽는다 (메인 장면을 그리면 다른 물체까지 타깃에 그려진다).
// 번개 라이트(name "lightning")는 빼고, 환경맵 세기는 번개 섬광이 더해지지 않은 실험실 값을 쓴다.
export class GroundBaker {
  readonly target = new THREE.WebGLRenderTarget(GROUND_BAKE_SIZE, GROUND_BAKE_SIZE, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  private readonly scene = new THREE.Scene();
  private readonly mesh: THREE.Mesh;
  private lights: THREE.Object3D[] = [];
  private signature = "";
  private readonly clear = new THREE.Color();

  constructor(material: THREE.Material) {
    this.mesh = new THREE.Mesh(undefined, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.scene.add(this.mesh);
  }

  /** 조명·환경맵·지형이 바뀌었을 때만 다시 굽는다. 구웠으면 true */
  update(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    ground: THREE.Mesh,
    envIntensity: number,
  ) {
    const lights: THREE.Light[] = [];
    scene.traverseVisible((o) => {
      if ((o as THREE.Light).isLight && o.name !== "lightning" && o.layers.test(camera.layers))
        lights.push(o as THREE.Light);
    });
    ground.updateWorldMatrix(true, false);
    const sig = [
      scene.environment?.uuid ?? "-",
      envIntensity,
      ground.geometry.uuid,
      ground.matrixWorld.elements.join(","),
      ...lights.map((l) => {
        const d = l as THREE.PointLight;
        return `${l.uuid}|${l.intensity}|${l.color.getHexString()}|${d.distance ?? ""}|${d.decay ?? ""}|${l.matrixWorld.elements.join(",")}`;
      }),
    ].join(";");
    if (sig === this.signature) return false;
    this.signature = sig;

    this.scene.remove(...this.lights);
    this.lights = [];
    for (const l of lights) {
      const c = l.clone(false);
      c.matrixAutoUpdate = false;
      c.matrix.copy(l.matrixWorld);
      this.lights.push(c);
      const dir = l as THREE.DirectionalLight;
      if (dir.isDirectionalLight) {
        const target = new THREE.Object3D();
        dir.target.getWorldPosition(target.position);
        (c as THREE.DirectionalLight).target = target;
        this.lights.push(target);
      }
    }
    if (this.lights.length) this.scene.add(...this.lights);
    this.scene.environment = scene.environment;
    this.scene.environmentIntensity = envIntensity;
    this.scene.environmentRotation.copy(scene.environmentRotation);

    this.mesh.geometry = ground.geometry;
    this.mesh.matrix.copy(ground.matrixWorld);

    const prev = gl.getRenderTarget();
    gl.getClearColor(this.clear);
    const alpha = gl.getClearAlpha();
    gl.setRenderTarget(this.target);
    gl.setClearColor(0x000000, 1);
    gl.clear();
    gl.render(this.scene, camera);
    gl.setRenderTarget(prev);
    gl.setClearColor(this.clear, alpha);
    return true;
  }

  dispose() {
    this.target.dispose();
  }
}
