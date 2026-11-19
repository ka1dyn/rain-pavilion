// 비 내리는 창 셰이더 (WebGL2). 직접 작성했다.
//
// 층:
//   1. 흘러내리는 큰 방울 (세로 줄 두 겹). 지나간 자리에 작은 방울 자국과 김이 걷힌 길을 남긴다.
//   2. 맺혔다 마르는 작은 방울 (격자 두 겹).
//   3. 배경: 장면 한 장(uBg) + 제목(uText). 방울 안은 렌즈처럼 거꾸로·선명하게, 방울 밖은 김 서린 흐림.
//   4. 걷기(uReveal): 누른 곳부터 물감 번지듯 유리가 걷히고 뒤의 실시간 장면이 보인다.
// 좌표 p: x는 0 ~ 가로세로비, y는 0 ~ 1 (아래가 0). 방울 크기는 화면 높이 기준이다.

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uT;          // 방울 시간 (초, 걷는 동안 빨라진다)
uniform sampler2D uBg;     // 장면
uniform float uBgMix;      // 0 = 아직 장면 없음(남색), 1 = 장면
uniform sampler2D uText;   // 제목 (흰 글자, 알파)
uniform float uTextIn;     // 0 → 1: 김 너머로 흐릿하다가 선명해진다
uniform float uReveal;     // 0 → 1: 유리가 걷힌다
uniform float uRevealT;    // 걷기 시작부터 초 (번짐 가장자리 움직임)
uniform vec2 uOrigin;      // 누른 곳 (px, 아래가 0)
uniform float uFade;       // 움직임 줄이기: 걷기 대신 전체를 흐리게 지운다

out vec4 outColor;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x),
             mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

// 흘러내리는 방울 한 줄 묶음. xy = 굴절 방향(방울 중심 → 픽셀, 반지름 1 기준), z = 방울 가림, w = 지나간 길(김 걷힘)
vec4 runDrops(vec2 p, float cols, float t, float seed) {
  float cw = 1.0 / cols;
  float cx = floor(p.x / cw);
  float n1 = h21(vec2(cx, seed));
  float n2 = h21(vec2(cx, seed + 17.3));
  float lx = (fract(p.x / cw) - 0.5) * cw;

  float cyc = t * mix(0.045, 0.14, n2) + n1 * 7.0;
  float k = floor(cyc);
  float ph = fract(cyc);
  float on = step(0.3, h21(vec2(cx, k + seed * 3.1)));   // 이번 회차에 쉬는 줄도 있다

  // 멈칫거리며 내려온다 (위 화면 밖 → 아래 화면 밖)
  float y = 1.12 - 1.3 * (ph + 0.045 * sin(ph * 24.0 + n1 * 6.28));
  float r = mix(0.009, 0.018, h21(vec2(cx, k + seed + 9.0)));
  float x = (h21(vec2(cx + 3.1, k + seed)) - 0.5) * cw * 0.45
          + sin(p.y * 28.0 + n1 * 6.28 + k) * r * 0.35;

  vec2 d = vec2(lx - x, (p.y - y) * 0.82);
  d.x *= 1.0 + clamp(d.y / r, 0.0, 1.0) * 0.45;            // 위쪽이 조금 좁은 물방울 모양
  float drop = smoothstep(r, r * 0.7, length(d)) * on;
  vec2 off = d / r * drop;

  // 지나간 길: 방울 위쪽, 폭은 반지름의 절반, 위로 갈수록 마른다
  float above = p.y - y;
  float len = 0.3;
  float trail = step(0.0, above) * smoothstep(len, 0.0, above)
              * smoothstep(r * 0.95, r * 0.2, abs(lx - x)) * on;

  // 길에 남은 작은 방울
  float sp = r * 2.3;
  float seg = floor(above / sp);
  float tr = r * 0.4 * (1.0 - clamp(above / len, 0.0, 1.0));
  vec2 td = vec2(lx - x + (h21(vec2(cx, seg + k)) - 0.5) * r * 0.5,
                 (fract(above / sp) - 0.5) * sp);
  float tdrop = (tr > 1e-4 ? smoothstep(tr, tr * 0.6, length(td)) : 0.0) * trail
              * step(h21(vec2(seg, cx + k)), 0.7);
  off += td / max(tr, 1e-4) * tdrop;

  return vec4(off, max(drop, tdrop), trail);
}

// 맺혔다가 마르는 작은 방울. xy = 굴절 방향, z = 가림
vec3 beads(vec2 p, float t, float scale) {
  vec2 st = p * scale;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  float n = h21(id);
  vec2 c = (vec2(h21(id + 1.3), h21(id + 7.1)) - 0.5) * 0.6;
  float life = fract(t * 0.07 + n);
  float grow = smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.55, life);
  float r = mix(0.1, 0.27, h21(id + 3.7)) * grow * step(0.45, n);
  if (r < 0.005) return vec3(0.0);   // 반지름 0이면 smoothstep 값이 정해지지 않는다
  vec2 d = f - c;
  float drop = smoothstep(r, r * 0.6, length(d));
  return vec3(d / r * drop, drop);
}

vec3 night(vec2 uv) {
  vec3 c = mix(vec3(0.016, 0.02, 0.035), vec3(0.05, 0.06, 0.09), uv.y);
  return c * (1.0 - 0.35 * length(uv - 0.5));
}

// 유리 너머: 장면 + 제목. lod가 클수록 흐리다
vec3 behind(vec2 uv, float lod) {
  vec3 bg = mix(night(uv), textureLod(uBg, uv, lod).rgb, uBgMix);
  // 제목은 김 너머에서 초점이 맞아 온다: 처음엔 아주 흐리고, 나중엔 흐림이 장면의 1/3 정도
  float tlod = lod * 0.35 + (1.0 - uTextIn) * 4.5;
  float ta = textureLod(uText, uv, tlod).a * uTextIn;
  return mix(bg, vec3(0.94, 0.93, 0.9), ta);
}

vec3 blurred(vec2 uv, float lod) {
  vec2 px = lod * 1.6 / uRes;
  return (behind(uv + vec2(px.x, px.y * 0.4), lod) + behind(uv - vec2(px.x, px.y * 0.4), lod)
        + behind(uv + vec2(-px.x * 0.4, px.y), lod) + behind(uv + vec2(px.x * 0.4, -px.y), lod)) * 0.25;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y);

  vec4 r1 = runDrops(p, 24.0, uT, 1.0);
  vec4 r2 = runDrops(p, 13.0, uT * 0.85, 4.0);
  vec3 b1 = beads(p, uT, 36.0);
  vec3 b2 = beads(p * 1.6 + 3.1, uT * 1.3, 36.0);

  vec2 off = r1.xy + r2.xy * 1.3 + b1.xy * 0.6 + b2.xy * 0.45;
  float mask = max(max(r1.z, r2.z), max(b1.z, b2.z * 0.8));
  float trail = max(r1.w, r2.w);

  // 김: 아래쪽이 조금 더 짙고, 방울이 지나간 길은 걷혀 있다
  float fog = clamp(0.8 + 0.12 * (1.0 - uv.y) - trail * 0.42, 0.0, 1.0);

  vec3 clear = behind(uv, 0.8);
  vec3 misty = blurred(uv, 4.2);
  vec3 base = mix(clear, misty, fog);
  base = base * (1.0 - 0.22 * fog) + vec3(0.028, 0.034, 0.05) * fog;

  // 방울 = 작은 렌즈: 거꾸로, 조금 넓게, 선명하게 비친다
  // 물방울은 주변보다 조금 밝다 (김이 없고 빛을 모은다)
  vec3 lens = behind(uv - off * vec2(0.03 / aspect, 0.03), 0.3) * 1.25 + 0.025;
  vec3 col = mix(base, lens, mask);
  float l = length(off);
  col *= 1.0 - 0.22 * smoothstep(0.6, 1.0, l) * mask;                       // 가장자리는 조금 어둡게
  col += 0.22 * smoothstep(0.55, 0.95, dot(off, normalize(vec2(-0.45, 0.9)))) * mask;  // 위쪽 빛 반사

  // 걷기: 누른 곳과 맥북 쪽에서 번짐이 퍼지고, 가장자리 안쪽은 조금 진하다 (InkReveal에서 옮김)
  float cover = 1.0;
  float rim = 0.0;
  if (uReveal > 0.0) {
    vec2 q = gl_FragCoord.xy / uRes.y;
    vec2 o1 = uOrigin / uRes.y;
    vec2 o2 = vec2(aspect * 0.78, 0.42);
    float maxD = length(vec2(aspect, 1.0)) + 0.5;
    float lobes = (fbm(q * 2.2 + uRevealT * 0.12) - 0.5) * 0.6;
    float fringe = (fbm(q * 11.0 - uRevealT * 0.25) - 0.5) * 0.1;
    float f1 = length(q - o1) - lobes - fringe - uReveal * maxD;
    float f2 = length(q - o2) - lobes * 0.8 - fringe - max(uReveal - 0.18, 0.0) * maxD * 0.9;
    float field = min(f1, f2);
    cover = smoothstep(-0.02, 0.06, field);
    rim = smoothstep(0.0, 0.025, field) * (1.0 - smoothstep(0.025, 0.11, field));
  }
  col *= 1.0 - 0.4 * rim;

  float a = cover * uFade;
  outColor = vec4(col * a, a);   // 미리 곱한 알파
}
`;
