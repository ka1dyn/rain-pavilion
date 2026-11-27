import * as THREE from "three";

// 마우스 반딧불이(CursorFireflies.tsx)의 커서 빛이 주변을 밝히는 데 쓰는 값.
// 실제 라이트를 더하면 MeshStandard 재질이 전부 다시 컴파일되고 픽셀마다 계산이 늘어나므로,
// 번개(lightningUniforms.ts)처럼 uniform 객체 하나를 잔디·땅 셰이더가 함께 쓰고 셰이더가 직접 밝힌다.
// 꺼져 있으면 세기가 0이라 계산 결과만 0이 된다.
// (맥북·소품 재질의 uGlow와 겹치지 않게 이름에 Cursor를 붙인다)

export const CURSOR_GLOW = {
  uCursorGlowPos: { value: new THREE.Vector3(0, -99, 0) },
  uCursorGlow: { value: 0 }, // 세기
  uCursorGlowColor: { value: new THREE.Color("#c8f56a") },
  uCursorGlowRadius: { value: 1.2 }, // 빛이 닿는 거리 (m). 이 밖은 0
};

/** 셰이더 재질 uniforms에 펼쳐 넣는다 (같은 객체를 공유해 매 프레임 복사하지 않는다) */
export function cursorGlowUniforms() {
  return { ...CURSOR_GLOW };
}

/** fragment 셰이더에 넣는 선언과 함수. cursorGlow(월드 위치) → 더할 빛 (선형 색) */
export const CURSOR_GLOW_GLSL = /* glsl */ `
  uniform vec3 uCursorGlowPos;
  uniform float uCursorGlow;
  uniform vec3 uCursorGlowColor;
  uniform float uCursorGlowRadius;
  vec3 cursorGlow(vec3 p) {
    vec3 d = p - uCursorGlowPos;
    float q = dot(d, d) / (uCursorGlowRadius * uCursorGlowRadius); // 반경 끝에서 1
    // 가까울수록 급하게 밝고(역제곱 비슷하게), 반경 끝에서는 부드럽게 0으로 떨어진다
    float edge = max(1.0 - q, 0.0);
    return uCursorGlowColor * (uCursorGlow * edge * edge / (1.0 + q * 12.0));
  }
`;
