import * as THREE from "three";
import { LIGHTNING, LIGHTNING_COLOR } from "../lightningUniforms";
import { getWindTexture } from "../noise";
import { TERRAIN } from "../terrain";

// 땅 셰이더 안의 물웅덩이 (11-27).
// 예전에는 수면 평면을 땅 위에 따로 그려서, 145칸 격자인 땅 메시와의 교차선이 매끈한 등고선(일직선 느낌)이 됐다.
// 이제 땅 셰이더가 픽셀마다 고해상도 높이맵으로 물 깊이를 구해 물을 직접 그린다.
//   깊이 < 0 (수면보다 조금 높음): 젖은 돌. 어둡고 매끈해진다 (uPdDampBand 폭)
//   0 ~ uPdEdge:                  노멀이 평평해지며 고인 물로 넘어간다
//   그보다 깊음:                   반사·파문·등빛이 있는 수면 (예전 Water.tsx 수면 셰이더와 같은 식)
// 물가가 돌 굴곡을 그대로 따라가고 작은 돌은 물 밖으로 나온다.
// Water.tsx는 반사 패스와 파문 타일만 만들고 이 uniform에 넘긴다 (수면 평면은 그리지 않는다).

export const RIPPLE_TILE = 16; // 파문 타일 한 장이 덮는 칸 수 (Water.tsx와 같은 값)

export const puddleUniforms = {
  uPdOn: { value: 0 }, // 물웅덩이를 땅에 그리는지 (Water가 켜져 있고 새 방식일 때 1)
  uPdLevel: { value: 0 },
  uPdDisp: { value: null as THREE.Texture | null },
  uPdDispScale: { value: TERRAIN.dispScale },
  uPdDispBias: { value: TERRAIN.dispBias },
  uPdBaseY: { value: TERRAIN.y },
  uPdDampBand: { value: 0.006 },
  uPdDampDark: { value: 0.6 },
  uPdEdge: { value: 0.003 },
  uPdReflection: { value: null as THREE.Texture | null },
  uPdReflectOn: { value: 0 },
  uPdBlur: { value: 0 },
  uPdTextureMatrix: { value: new THREE.Matrix4() },
  uPdRipple: { value: null as THREE.Texture | null },
  uPdRippleOn: { value: 0 },
  uPdRippleFar: { value: 10 },
  uPdTime: { value: 0 },
  uPdNoise: { value: getWindTexture() },
  uPdWaterTint: { value: new THREE.Color("#c4cfe6") },
  uPdDeepColor: { value: new THREE.Color("#030508") },
  uPdSkyColor: { value: new THREE.Color("#16213d") },
  uPdLampPos: { value: new THREE.Vector3() },
  uPdLampColor: { value: new THREE.Color() },
  uPdLampIntensity: { value: 0 },
  uPdFlash: LIGHTNING,
  uPdFlashColor: { value: LIGHTNING_COLOR },
};

const PARS = /* glsl */ `
varying vec3 vPdWorld;
uniform float uPdOn;
uniform float uPdLevel;
uniform sampler2D uPdDisp;
uniform float uPdDispScale;
uniform float uPdDispBias;
uniform float uPdBaseY;
uniform float uPdDampBand;
uniform float uPdDampDark;
uniform float uPdEdge;
uniform sampler2D uPdReflection;
uniform float uPdReflectOn;
uniform float uPdBlur;
uniform mat4 uPdTextureMatrix;
uniform sampler2D uPdRipple;
uniform float uPdRippleOn;
uniform float uPdRippleFar;
uniform float uPdTime;
uniform sampler2D uPdNoise;
uniform vec3 uPdWaterTint;
uniform vec3 uPdDeepColor;
uniform vec3 uPdSkyColor;
uniform vec3 uPdLampPos;
uniform vec3 uPdLampColor;
uniform float uPdLampIntensity;
uniform float uPdFlash;
uniform vec3 uPdFlashColor;
`;

// 조명 전: 깊이를 구하고 젖은 돌·고인 물의 색·거칠기·노멀을 바꾼다 (조명이 이 값으로 계산된다)
const PRE = /* glsl */ `
// 높이맵은 노멀맵과 같은 반복이라 노멀맵 UV를 그대로 쓴다
float pdFine = texture2D( uPdDisp, vNormalMapUv ).r * uPdDispScale + uPdDispBias + uPdBaseY;
float pdDepth = uPdLevel - pdFine;
float pdDamp = uPdOn * smoothstep( -uPdDampBand, 0.0, pdDepth );
float pdWater = uPdOn * smoothstep( 0.0, uPdEdge, pdDepth );
if ( pdDamp > 0.0 ) {
	diffuseColor.rgb *= mix( 1.0, uPdDampDark, pdDamp );
	roughnessFactor = mix( roughnessFactor, 0.08, pdDamp );
	// 고인 물은 돌 굴곡(노멀맵)을 덮어 평평하다
	vec3 pdUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
	normal = normalize( mix( normal, pdUp, pdWater ) );
}
// 파문 타일 UV의 미분은 분기 밖에서 구한다 (분기 안의 암시적 미분은 정의되지 않는다)
vec2 pdRippleUv = vPdWorld.xz * ( 6.0 / ${RIPPLE_TILE.toFixed(1)} );
vec2 pdRdx = dFdx( pdRippleUv );
vec2 pdRdy = dFdy( pdRippleUv );
`;

// 톤 매핑 뒤: 수면 색을 섞는다. 예전 수면은 톤 매핑 없는 셰이더였으므로 같은 자리에서 섞어야 색이 같다
const POST = /* glsl */ `
if ( pdWater > 0.0 ) {
	vec3 pdW = vec3( vPdWorld.x, uPdLevel, vPdWorld.z );
	// 바람에 이는 잔물결 + 빗방울 파문
	vec2 pdN = textureLod( uPdNoise, pdW.xz * 0.25 + uPdTime * vec2( 0.02, 0.013 ), 0.0 ).rg - 0.5;
	vec2 pdOffset = pdN * 0.012;
	float pdCam = length( cameraPosition - pdW );
	float pdRf = uPdRippleOn * ( 1.0 - smoothstep( uPdRippleFar * 0.6, uPdRippleFar, pdCam ) );
	if ( pdRf > 0.0 ) pdOffset += textureGrad( uPdRipple, pdRippleUv, pdRdx, pdRdy ).rg * ( 0.06 * pdRf );

	vec3 pdView = normalize( cameraPosition - pdW );
	float pdFresnel = 0.5 + 0.5 * pow( 1.0 - clamp( pdView.y, 0.0, 1.0 ), 3.0 );
	vec3 pdRefl;
	if ( uPdReflectOn > 0.5 ) {
		vec4 pdR = uPdTextureMatrix * vec4( pdW, 1.0 );
		vec2 pdUv = pdR.xy / pdR.w + pdOffset;
		pdRefl = textureLod( uPdReflection, pdUv, uPdBlur * ( 1.0 + length( pdOffset ) * 60.0 ) ).rgb;
	} else {
		pdRefl = uPdSkyColor * ( 1.0 + length( pdOffset ) * 8.0 );
	}
	vec3 pdColor = mix( uPdDeepColor, pdRefl * uPdWaterTint * 2.0, pdFresnel );
	vec3 pdL = uPdLampPos - pdW;
	pdColor += uPdLampColor * uPdLampIntensity / ( 1.0 + dot( pdL.xz, pdL.xz ) * 0.8 );
	pdColor += uPdFlashColor * uPdFlash * ( 0.06 + 0.3 * pdFresnel );
	// 얕은 물은 바닥이 비친다 (예전 수면의 불투명도 0.6 ~ 0.95와 같다)
	float pdDeep = smoothstep( 0.0, 0.015, pdDepth );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, pdColor, pdWater * mix( 0.6, 0.95, pdDeep ) );
}
`;

/** 땅 화면용 재질(MeshStandard + 노멀맵)에 물웅덩이를 붙인다. 반사 패스용 재질에는 붙이지 않는다 (반사 텍스처를 읽으며 그 텍스처에 그리게 된다) */
export function patchPuddle(shader: THREE.WebGLProgramParametersWithUniforms, disp: THREE.Texture) {
  Object.assign(shader.uniforms, puddleUniforms);
  shader.uniforms.uPdDisp = { value: disp };
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vPdWorld;")
    .replace(
      "#include <displacementmap_vertex>",
      "#include <displacementmap_vertex>\nvPdWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${PARS}`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${PRE}`)
    .replace("#include <tonemapping_fragment>", `#include <tonemapping_fragment>\n${POST}`);
}
