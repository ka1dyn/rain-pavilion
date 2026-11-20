// 비 내리는 창 셰이더 (WebGL2). 직접 작성했다.
// 기법 참고: rocksdanister/rain ("Heartfelt" by BigWings). 그 코드는 CC BY-NC-SA라 옮기지 않고 아이디어만 썼다.
//   - 방울을 "높이"로 그려 더한 뒤 문턱으로 자른다 → 가까운 방울이 서로 붙는다.
//   - 높이의 기울기 방향으로 배경을 비튼다 → 굴절. 기울기는 수식으로 한 번에 구해서 높이를 여러 번 구하지 않는다.
//   - 방울은 멈칫 붙어 있다가 미끄러진다. 지나간 길은 김이 걷히고, 길에 남은 작은 방울은 유리에 고정돼 있다.
//
// 층:
//   1. 흘러내리는 방울 두 겹 (칸이 아래로 흐르고, 칸 안에서 방울이 그만큼 올라가면 화면에서는 멈춰 보인다)
//   2. 맺혔다 마르는 작은 방울 (지나간 길에서는 닦여 없다)
//   3. 유리 너머: 장면(uBg 선명 / uBgSoft 미리 흐림) + 제목(uText / uTextSoft)
//   4. 걷기(uReveal): 누른 곳부터 물감 번지듯 유리가 걷히고 뒤의 실시간 장면이 보인다
// 좌표 p: x는 0 ~ 가로세로비, y는 0 ~ 1 (아래가 0). 방울 크기는 화면 높이 기준이다.

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uT;            // 방울 시간 (초, 걷는 동안 빨라진다)
uniform sampler2D uBg;       // 장면
uniform sampler2D uBgSoft;   // 장면을 미리 흐리게 한 것 (김 너머)
uniform float uBgMix;        // 0 = 아직 장면 없음(남색), 1 = 장면
uniform sampler2D uText;     // 제목 (흰 글자, 알파)
uniform sampler2D uTextSoft; // 제목을 미리 흐리게 한 것
uniform float uTextIn;       // 0 → 1: 김 너머로 흐릿하다가 선명해진다
uniform float uReveal;       // 0 → 1: 유리가 걷힌다
uniform float uRevealT;      // 걷기 시작부터 초 (번짐 가장자리 움직임)
uniform vec2 uOrigin;        // 누른 곳 (px, 아래가 0)
uniform float uFade;         // 움직임 줄이기: 걷기 대신 전체를 흐리게 지운다

// 실험실에서 조절하는 값 (기본값은 lab/store.ts의 intro)
uniform float uRunT;         // 흘러내리는 방울 시간 (속도 배율을 곱해 쌓은 값)
uniform vec2 uCols;          // 큰 방울·작은 방울 줄 수 (화면 높이 1당)
uniform vec2 uSize;          // 큰 방울·작은 방울 크기 배율
uniform float uSlide;        // 큰 방울이 한 번 미끄러지는 거리 (화면 높이 비율). 짧을수록 미끄러질 때 느리다
uniform float uSpeedVar;     // 줄마다 속도 차이 (0 = 모두 같음)
uniform float uStick;        // 한 번 도는 동안 붙어 있는 비율
uniform float uStickJit;     // 붙어 있는 시간이 매번 달라지는 정도
uniform float uStutter;      // 미끄러질 때 멈칫멈칫하는 정도
uniform float uWiggle;       // 길이 굽이치는 정도
uniform float uStaticAmt;    // 맺힌 작은 방울 양 (0 ~ 1)
uniform float uStaticSize;   // 맺힌 작은 방울 크기 배율
uniform float uRefract;      // 굴절 세기
uniform float uFog;          // 김 짙기
uniform float uTrailClear;   // 지나간 길에서 김이 걷히는 정도
uniform float uTrailLen;     // 지나간 길 길이 (화면 높이 비율)
uniform float uEdgeDark;     // 방울 가장자리 어둡기 (0 = 없음)
uniform float uSpec;         // 반사광 세기
uniform float uDropBright;   // 방울 안 밝기
uniform float uLaunch;       // 출발할 때 천천히 붙는 정도 (클수록 오래 기어가다 빨라진다)
uniform float uEase;         // 멈출 때 감속 길이 (클수록 끝에서 오래 천천히 기어간다)
uniform float uTail;         // 미끄러질 때 꼬리가 늘어나는 정도

out vec4 outColor;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec3 h32(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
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

// 방울 하나: 둥근 언덕의 높이(x)와 기울기(yz). d = 중심 → 픽셀 (화면 높이 단위), r = 반지름
vec3 dome(vec2 d, float r) {
  if (r < 1e-4) return vec3(0.0);
  float l = length(d);
  float u = l / r;
  if (u >= 1.0) return vec3(0.0);
  float h = 1.0 - u * u * (3.0 - 2.0 * u);
  vec2 g = l > 1e-6 ? d / l * (-6.0 * u * (1.0 - u) / r) : vec2(0.0);
  return vec3(h, g);
}

// 방울이 지나는 길 (유리에 고정): 칸 안의 자리 + 살짝 굽이친다
float pathX(float y, vec3 n, float cw) {
  float w = sin(y * 31.0 + n.y * 6.28 + sin(y * 17.0 + n.x * 6.28));
  return (n.x - 0.5) * cw * 0.42 + w * cw * uWiggle * (n.z - 0.5);
}

// 한 회차(ph 0 → 1) 동안 방울이 화면에서 내려간 거리 (칸 단위, 0 → 1).
// 붙어 있는 동안은 아주 조금 기어 내려가고(CREEP), 그 뒤 미끄러진다.
// 미끄러짐은 u^a / (u^a + (1-u)^b) 꼴이라 처음과 끝 속도가 0이다: 무게를 못 이겨 천천히 출발해 점점 빨라지고(a),
// 물이 줄면서 서서히 멈춘다(b). 기어가는 속도와 이어져서 화면에서 속도가 튀지 않는다.
float fallD(float ph, float stick, float steps) {
  const float CREEP = 0.03;
  if (ph < stick) return CREEP * ph;
  float u = (ph - stick) / (1.0 - stick);
  // 멈칫: 2 ~ 4번에 나눠 내려간다. 마디마다 속도가 줄었다가 다시 붙는다
  float e = fract(u * steps);
  e = e * e * (3.0 - 2.0 * e);
  u = mix(u, (floor(u * steps) + e) / steps, uStutter);
  float ua = pow(u, uLaunch);
  float k = ua / (ua + pow(1.0 - u, uEase) + 1e-6);
  return CREEP * ph + (1.0 - CREEP) * k;
}

// 칸 하나의 방울. st = 이 칸 기준 좌표 (x는 가운데가 0, y는 칸 바닥이 0, 화면 높이 단위)
// 방울은 칸 아래로 비어져 나갈 수 있어서(아래 칸이 대신 그린다) 칸 경계에서 잘리지 않는다
vec4 runCell(vec2 p, vec2 st, float t, float v, float col, float row, vec2 cs, vec2 rr, float fill, float seed) {
  vec3 n = h32(vec2(col + seed * 31.0, row));
  vec3 m = h32(vec2(row + seed, col * 1.7 + 4.0));
  if (m.x > fill) return vec4(0.0);                         // 빈 칸

  // 방울·꼬리·길은 모두 길 근처에만 있다. 길에서 먼 픽셀(대부분)은 바로 돌아간다
  float tx = abs(st.x - pathX(p.y, n, cs.x));
  if (tx > rr.y * 1.7 + cs.x * uWiggle) return vec4(0.0);

  // 칸은 아래로 v만큼 흐른다. 붙어 있는 동안 방울은 칸 안에서 거의 같은 속도로 올라가 화면에서는 멈춘 듯 보이고,
  // 나머지 동안 미끄러진다. 붙어 있는 시간은 회차마다 조금씩 다르고(uStickJit),
  // 미끄러질 때는 몇 번 멈칫거린다(uStutter). 어느 쪽도 회차 끝에서 자리가 이어지게 만들어 튀지 않는다.
  float cyc = t * v + m.y;
  float ph = fract(cyc);
  float jit = h21(vec2(floor(cyc), col * 3.1 + row + seed));
  float stick = clamp(uStick + (jit - 0.5) * uStickJit, 0.3, 0.92);
  float steps = 2.0 + floor(h21(vec2(jit, col)) * 3.0);
  // 칸은 한 회차에 1칸 내려가고 방울은 fallD만큼 내려가므로, 칸 안 자리는 그 차이만큼 올라간다.
  // 천천히 멈추려면 끝에서 칸보다 느려야 하므로, 그 직전에는 칸 바닥보다 아래로 내려간다(자리가 음수).
  // 그래서 시작 자리를 칸 아래쪽(-0.15)에 두고, 아래로 나간 부분은 아래 칸이 위 칸을 함께 그려 채운다.
  float fall = fallD(ph, stick, steps);
  float dy = (-0.15 + ph - fall) * cs.y;
  float r = mix(rr.x, rr.y, m.z);
  float above = st.y - dy;                                  // 방울보다 얼마나 위인가
  if (above < -r * 1.3) return vec4(0.0);                   // 방울 아래쪽은 아무것도 없다
  // 지금 속도 (평균 미끄럼 속도 = 1): 꼬리를 늘이는 데 쓴다
  float vel = (fall - fallD(max(ph - 0.004, 0.0), stick, steps)) / 0.004 * (1.0 - stick);
  float stretch = clamp(vel, 0.0, 1.5) * uTail;

  float sy = p.y - above;                                   // 방울의 화면 y
  float px = pathX(sy, n, cs.x);
  vec2 d = vec2(st.x - px, above);
  d.y *= above < 0.0 ? 0.8 : mix(0.95, 0.72, min(stretch, 1.0));   // 아래는 무겁게 처지고, 빠를수록 위로 늘어난다
  vec3 drop = dome(d, r);
  // 꼬리: 위쪽에 붙은 작은 언덕. 높이를 더하면 본체와 이어져 물방울 모양이 되고, 멈추면 본체 쪽으로 돌아온다
  vec2 td = vec2(st.x - px, above - r * (0.45 + 0.75 * stretch));
  drop += dome(td, r * mix(0.62, 0.5, min(stretch, 1.0)));

  // 지나간 길: 위로 갈수록 가늘고 마른다. 칸 위 끝에서는 사라진다
  float room = cs.y - dy;
  float taper = clamp(above / uTrailLen, 0.0, 1.0);
  float trail = step(0.0, above)
              * (1.0 - taper)
              * smoothstep(r * mix(0.75, 0.3, taper), 0.0, tx)
              * smoothstep(room, room - 0.05, above);

  return vec4(drop, trail);
}

// 흘러내리는 방울 한 겹. xyz = 높이·기울기, w = 김이 걷힌 정도(지나간 길)
// perScreen = 한 줄에 화면 높이당 방울 수. 칸이 짧아져도 방울 수는 그대로 두도록 빈 칸 비율을 맞춘다
vec4 runLayer(vec2 p, float t, vec2 cells, vec2 rr, float perScreen, float seed) {
  float fill = min(perScreen / cells.y, 0.95);
  vec2 cs = 1.0 / cells;
  float col = floor(p.x * cells.x);
  float v = 0.23 * (1.0 + uSpeedVar * (h21(vec2(col, seed)) * 2.0 - 1.0));   // 줄마다 속도가 다르다 (칸/초)
  float qy = p.y * cells.y + t * v + h21(vec2(col, seed + 7.7)) * 9.0;
  float row = floor(qy);
  vec2 st = vec2((fract(p.x * cells.x) - 0.5) * cs.x, fract(qy) * cs.y);
  // 이 칸의 방울 + 위 칸에서 아래로 비어져 나온 방울
  vec4 a = runCell(p, st, t, v, col, row, cs, rr, fill, seed);
  // 위 칸 방울은 칸 바닥보다 최대 0.6칸쯤 내려오므로, 이 칸 아래쪽 픽셀에는 닿지 않는다
  if (st.y < cs.y * 0.3) return a;
  vec4 b = runCell(p, st - vec2(0.0, cs.y), t, v, col, row + 1.0, cs, rr, fill, seed);
  return vec4(a.xyz + b.xyz, max(a.w, b.w));
}

// 맺혔다가 마르는 작은 방울. 크기는 그대로이고 높이가 오르내려서, 문턱을 넘을 때 자라고 마를 때 줄어든다
vec3 staticDrops(vec2 p, float t) {
  const float G = 30.0;
  vec2 q = p * G;
  vec2 id = floor(q);
  vec3 n = h32(id + 11.0);
  vec2 c = (n.xy - 0.5) * 0.55;
  float life = fract(t * 0.045 + n.z * 7.0);
  float amp = smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.55, life) * step(1.0 - uStaticAmt, fract(n.z * 13.7)) * mix(0.9, 1.5, n.y);
  vec3 dd = dome((fract(q) - 0.5 - c) / G, mix(0.24, 0.44, n.x) * uStaticSize / G);
  return dd * amp;
}

vec3 night(vec2 uv) {
  vec3 c = mix(vec3(0.016, 0.02, 0.035), vec3(0.05, 0.06, 0.09), uv.y);
  return c * (1.0 - 0.35 * length(uv - 0.5));
}

const vec3 INK = vec3(0.94, 0.93, 0.9);

// 유리 너머, 선명하게 (방울 안과 길). 제목은 초점이 맞아 오는 동안 흐릿하다
vec3 sharpAt(vec2 uv, float lod) {
  vec3 bg = mix(night(uv), textureLod(uBg, uv, lod).rgb, uBgMix);
  float ta = textureLod(uText, uv, lod * 0.5 + (1.0 - uTextIn) * 4.5).a * uTextIn;
  return mix(bg, INK, ta);
}
// 유리 너머, 김 서린 흐림 (미리 흐리게 한 텍스처 한 번씩만 읽는다)
vec3 softAt(vec2 uv) {
  vec3 bg = mix(night(uv), textureLod(uBgSoft, uv, 0.0).rgb, uBgMix);
  float ta = textureLod(uTextSoft, uv, (1.0 - uTextIn) * 3.0).a * uTextIn;
  return mix(bg, INK, ta * 0.92);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y);

  // 칸 높이 = 한 번 미끄러지는 거리. 작은 방울은 큰 방울의 0.58배만 미끄러진다
  vec4 l1 = runLayer(p, uRunT, vec2(uCols.x, 1.0 / uSlide), vec2(0.017, 0.027) * uSize.x, 1.05, 1.0);
  vec4 l2 = runLayer(p, uRunT * 1.1, vec2(uCols.y, 1.0 / (uSlide * 0.58)), vec2(0.010, 0.016) * uSize.y, 1.82, 5.0);
  float clear = max(l1.w, l2.w);
  vec3 s0 = staticDrops(p, uT) * (1.0 - clear);           // 방울이 지나간 길에서는 닦여 없다

  // 높이를 더해 문턱으로 자른다: 가까운 방울끼리는 붙는다. g = 잘린 높이의 기울기
  vec3 hs = l1.xyz + l2.xyz + s0;
  float k = clamp((hs.x - 0.3) / 0.7, 0.0, 1.0);
  float c = k * k * (3.0 - 2.0 * k);
  vec2 g = hs.yz * (6.0 * k * (1.0 - k) / 0.7);

  // 김: 아래쪽이 조금 짙고, 방울이 지나간 길은 걷혀 있다
  float fog = clamp(uFog + 0.08 * (1.0 - uv.y) - clear * uTrailClear, 0.0, 1.0);
  vec3 glass = mix(sharpAt(uv, 1.2), softAt(uv), fog);
  glass = mix(glass, glass * 0.84 + vec3(0.032, 0.038, 0.052), fog);   // 김은 빛을 흩어 뿌옇다

  vec3 col = glass;
  float mask = smoothstep(0.0, 0.12, c);
  if (mask > 0.0) {
    // 방울 = 작은 렌즈: 기울기 반대쪽을 비춰서 바깥 풍경이 작고 거꾸로 맺힌다
    vec2 ruv = uv - g * vec2(uRefract / aspect, uRefract);
    vec3 N = normalize(vec3(-g * 0.004, 1.0));
    vec3 drop = sharpAt(ruv, 0.3) * uDropBright + 0.03;
    drop *= mix(1.0 - uEdgeDark, 1.0, smoothstep(0.45, 0.85, N.z));          // 가장자리는 빛이 빠져 어둡다
    float spec = pow(max(dot(N, normalize(vec3(-0.35, 0.65, 0.68))), 0.0), 40.0);
    drop += spec * uSpec;                                         // 위쪽 빛 반사
    col = mix(glass, drop, mask);
  }

  // 걷기: 누른 곳과 맥북 쪽에서 번짐이 퍼지고, 가장자리 안쪽은 조금 진하다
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
