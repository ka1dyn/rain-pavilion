// 책상 소품에 그려진 그림 (스케치북 펼친 면, 포스트잇 세 장)을 한 장의 텍스처(아틀라스)로 만든다.
// 연필로 그린 UI 와이어프레임과 손글씨 같은 낙서를 SVG로 그리고(시드 고정이라 늘 같은 그림), PNG를 거쳐 KTX2로 압축한다.
// 흰 바탕에 회색 선이다. 앱 재질 색(종이색, 포스트잇 노랑·분홍)이 곱해져 색이 정해진다 (materials.ts의 print).
//
// 아틀라스 자리 (px, 왼쪽 위 원점). Blender UV(art/scripts/20_desk.py의 PRINT_*)와 같아야 한다.
//   펼친 면: (0, 0) ~ (1024, 726). 왼쪽 쪽 0 ~ 512, 오른쪽 쪽 512 ~ 1024 (A5 두 쪽 296 × 210mm, 3.46px/mm)
//   포스트잇: 280px 정사각형 셋, y 744부터 x 16 / 312 / 608
//   빈 곳: x 904 ~ 1024, y 744 ~ 1024 (그림 없는 면이 이곳을 가리킨다)
// 실행: node scripts/build-desk-prints.mjs  (toktx 필요, npm run textures:build와 같은 도구)
import sharp from "sharp";
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const png = join(root, "art/bake/desk_prints.png"); // 중간 파일 (git 제외)
const out = join(root, "public/textures/scene/desk_prints.ktx2");
const S = 1024;
const MM = 1024 / 296; // 펼친 면의 px/mm

// ---------------------------------------------------------------- 연필 선 도구
let seed = 20261125;
const rnd = () => {
  // mulberry32
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rr = (a, b) => a + (b - a) * rnd();
const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;

const strokes = [];
const PENCIL = { color: "#3a3a3a", w: 1.7, o: 0.86 };
const MARKER = { color: "#2a2a2a", w: 3.1, o: 0.92 };
let pen = PENCIL;

// 점들을 지나는 손 떨림 있는 선. 연필은 같은 선을 한 번 더 옅게 긋는다
function stroke(points, { w = pen.w, o = pen.o, closed = false, again = true } = {}) {
  const pts = resample(closed ? [...points, points[0]] : points, 7);
  const jit = pts.map(([x, y], i) => {
    const a = i === 0 ? pts[1] : pts[i - 1];
    const b = i === pts.length - 1 ? pts[pts.length - 2] : pts[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const n = gauss() * 0.55;
    return [x + (-dy / l) * n, y + (dx / l) * n];
  });
  // 끝을 조금 넘겨 긋는다
  if (!closed && jit.length > 1) {
    const ext = (p, q) => {
      const dx = p[0] - q[0];
      const dy = p[1] - q[1];
      const l = Math.hypot(dx, dy) || 1;
      const e = rr(0.5, 3.5);
      return [p[0] + (dx / l) * e, p[1] + (dy / l) * e];
    };
    jit[0] = ext(jit[0], jit[1]);
    jit[jit.length - 1] = ext(jit[jit.length - 1], jit[jit.length - 2]);
  }
  strokes.push({ d: path(jit), w, o, color: pen.color });
  if (again && pen === PENCIL) {
    const ox = rr(-0.7, 0.7);
    const oy = rr(-0.7, 0.7);
    strokes.push({ d: path(jit.map(([x, y]) => [x + ox, y + oy])), w: w * 0.6, o: o * 0.32, color: pen.color });
  }
}

function resample(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  return out;
}

const path = (pts) => "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L");
const line = (x1, y1, x2, y2, opt) => stroke([[x1, y1], [x2, y2]], opt);

function roundRect(x, y, w, h, r, opt) {
  const pts = [];
  const corner = (cx, cy, a0) => {
    for (let k = 0; k <= 6; k++) {
      const a = ((a0 + (90 * k) / 6) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  if (r > 0) {
    corner(x + w - r, y + r, -90);
    corner(x + w - r, y + h - r, 0);
    corner(x + r, y + h - r, 90);
    corner(x + r, y + r, 180);
  } else pts.push([x + w, y], [x + w, y + h], [x, y + h], [x, y]);
  // 시작점을 조금 지나서 끝낸다 (손으로 그린 닫힌 선)
  stroke([...pts, pts[0], pts[1]], opt);
}
const rect = (x, y, w, h, opt) => {
  // 손으로 그린 사각형: 네 변을 따로 긋는다
  line(x, y, x + w, y, opt);
  line(x + w, y, x + w, y + h, opt);
  line(x + w, y + h, x, y + h, opt);
  line(x, y + h, x, y, opt);
};
function circle(cx, cy, r, opt) {
  const a0 = rr(0, Math.PI * 2);
  const pts = [];
  for (let k = 0; k <= 26; k++) {
    const a = a0 + (k / 24) * Math.PI * 2;
    const rk = r * (1 + 0.04 * Math.sin(a * 3 + a0));
    pts.push([cx + rk * Math.cos(a), cy + rk * Math.sin(a)]);
  }
  stroke(pts, opt);
}
// 이미지 자리: 상자 + 대각선 둘
function xbox(x, y, w, h, opt) {
  rect(x, y, w, h, opt);
  line(x + 3, y + 3, x + w - 3, y + h - 3, { ...opt, w: (opt?.w ?? pen.w) * 0.8, again: false });
  line(x + w - 3, y + 3, x + 3, y + h - 3, { ...opt, w: (opt?.w ?? pen.w) * 0.8, again: false });
}
// 손글씨처럼 보이는 낙서 (실제 글자는 쓰지 않는다): 단어마다 고리와 물결
function scribble(x, y, w, h, opt = {}) {
  let cx = x;
  while (cx < x + w - 6) {
    const word = Math.min(rr(18, 46) * (h / 12), x + w - cx);
    const pts = [];
    const f = rr(0.55, 0.8);
    const ph = rr(0, 6);
    for (let t = 0; t <= word; t += 1.6) {
      const env = 0.55 + 0.45 * Math.abs(Math.sin(t * 0.13 + ph));
      const yy = y + h / 2 - (h / 2) * env * Math.sin(t * f + ph);
      const xx = cx + t - 2.2 * Math.cos(t * f + ph); // 고리
      pts.push([xx, yy]);
    }
    if (pts.length > 2) stroke(pts, { ...opt, w: opt.w ?? pen.w * 0.85, again: false });
    cx += word + rr(7, 13) * (h / 12);
  }
}
function arrow(x1, y1, x2, y2, bend = 0, opt) {
  const mx = (x1 + x2) / 2 - (y2 - y1) * bend;
  const my = (y1 + y2) / 2 + (x2 - x1) * bend;
  const pts = [];
  for (let k = 0; k <= 16; k++) {
    const t = k / 16;
    pts.push([
      (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2,
      (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2,
    ]);
  }
  stroke(pts, opt);
  const [px, py] = pts[pts.length - 3];
  const a = Math.atan2(y2 - py, x2 - px);
  for (const s of [-1, 1]) {
    const b = a + Math.PI - s * 0.45;
    line(x2, y2, x2 + 11 * Math.cos(b), y2 + 11 * Math.sin(b), { ...opt, again: false });
  }
}
function checkbox(x, y, s, checked, opt) {
  rect(x, y, s, s, opt);
  if (checked) stroke([[x + s * 0.18, y + s * 0.5], [x + s * 0.42, y + s * 0.78], [x + s * 0.95, y - s * 0.15]], { ...opt, w: (opt?.w ?? pen.w) * 1.2 });
}
// 연필로 칠한 면: 빗금
function hatch(cx, cy, r, step = 3.2) {
  for (let t = -r; t <= r; t += step) {
    const half = Math.sqrt(Math.max(0, r * r - t * t)) * 0.92;
    line(cx + t - half * 0.7, cy + half * 0.7, cx + t + half * 0.7, cy - half * 0.7, { w: 1.0, o: 0.55, again: false });
  }
}
function dimension(x1, x2, y, opt) {
  line(x1, y, x2, y, { ...opt, w: 1.1 });
  line(x1, y - 5, x1, y + 5, { ...opt, w: 1.1, again: false });
  line(x2, y - 5, x2, y + 5, { ...opt, w: 1.1, again: false });
}

// ---------------------------------------------------------------- 펼친 면 (왼쪽 쪽: 웹 첫 화면 와이어프레임)
pen = PENCIL;
const L = 0;
scribble(L + 44, 44, 170, 13);
scribble(L + 380, 46, 88, 9, { w: 1.1 });
roundRect(L + 44, 88, 424, 300, 10);
line(L + 44, 114, L + 468, 114);
for (const dx of [58, 71, 84]) circle(L + dx, 101, 4, { w: 1.2 });
roundRect(L + 116, 95, 232, 13, 6.5, { w: 1.1 });
// 내비게이션
rect(L + 60, 126, 22, 14, { w: 1.3 });
for (const [a, b] of [[360, 378], [392, 412], [426, 446]]) line(L + a, 134, L + b, 134, { w: 1.3 });
// 첫 화면: 굵은 제목, 설명, 버튼, 이미지
line(L + 62, 176, L + 230, 176, { w: 4.2 });
line(L + 62, 194, L + 196, 194, { w: 4.2 });
line(L + 62, 218, L + 238, 218, { w: 1.2 });
line(L + 62, 230, L + 214, 230, { w: 1.2 });
roundRect(L + 62, 248, 78, 22, 11, { w: 1.5 });
line(L + 78, 259, L + 124, 259, { w: 1.2 });
xbox(L + 268, 156, 182, 122, { w: 1.4 });
// 카드 세 장
for (const cx of [62, 196, 330]) {
  rect(L + cx, 298, 120, 76, { w: 1.3 });
  xbox(L + cx + 8, 305, 104, 36, { w: 1.1 });
  line(L + cx + 8, 351, L + cx + 84, 351, { w: 1.1 });
  line(L + cx + 8, 362, L + cx + 62, 362, { w: 1.1 });
}
// 메모와 화살표
arrow(L + 188, 432, L + 142, 276, 0.18, { w: 1.4 });
scribble(L + 196, 424, 150, 12);
// 간격 연구: 카드 하나를 크게, 치수선
dimension(L + 44, L + 244, 494);
scribble(L + 128, 470, 34, 9, { w: 1.0 });
roundRect(L + 44, 508, 200, 156, 12, { w: 1.5 });
xbox(L + 60, 524, 168, 70, { w: 1.2 });
line(L + 60, 612, L + 200, 612, { w: 2.6 });
line(L + 60, 630, L + 214, 630, { w: 1.1 });
line(L + 60, 642, L + 180, 642, { w: 1.1 });
// 색 견본과 글자 크기
for (const [i, cx] of [300, 342, 384, 426].entries()) {
  circle(L + cx, 530, 15, { w: 1.3 });
  if (i < 2) hatch(L + cx, 530, 13, i === 0 ? 2.4 : 4.2);
}
scribble(L + 290, 580, 150, 22, { w: 2.2 });
scribble(L + 290, 618, 120, 14, { w: 1.6 });
scribble(L + 290, 646, 96, 10, { w: 1.2 });
scribble(L + 290, 668, 80, 8, { w: 1.0 });

// ---------------------------------------------------------------- 오른쪽 쪽: 모바일 화면 두 장, 부품, 비구름 낙서
const R = 512;
scribble(R + 44, 44, 150, 13);
function phone(x, kind) {
  roundRect(x, 88, 150, 292, 20, { w: 1.6 });
  roundRect(x + 55, 96, 40, 9, 4.5, { w: 1.1 });
  line(x + 14, 126, x + 70, 126, { w: 2.4 });
  if (kind === 0) {
    xbox(x + 12, 140, 126, 84, { w: 1.2 });
    line(x + 14, 240, x + 120, 240, { w: 2.2 });
    line(x + 14, 256, x + 132, 256, { w: 1.1 });
    line(x + 14, 266, x + 104, 266, { w: 1.1 });
    roundRect(x + 14, 286, 122, 24, 12, { w: 1.4 });
  } else {
    for (let k = 0; k < 5; k++) {
      const y = 146 + k * 38;
      circle(x + 28, y + 10, 10, { w: 1.2 });
      line(x + 46, y + 5, x + 128, y + 5, { w: 1.6 });
      line(x + 46, y + 17, x + 108, y + 17, { w: 1.0 });
    }
  }
  line(x + 10, 346, x + 140, 346, { w: 1.1 });
  for (let k = 0; k < 4; k++) circle(x + 28 + k * 31, 362, 5, { w: 1.0 });
}
phone(R + 52, 0);
phone(R + 262, 1);
arrow(R + 208, 220, R + 258, 222, -0.25, { w: 1.4 });
// 부품: 토글, 슬라이더, 체크 목록
roundRect(R + 52, 420, 58, 28, 14, { w: 1.5 });
circle(R + 96, 434, 10, { w: 1.3 });
hatch(R + 96, 434, 8, 2.6);
line(R + 140, 434, R + 290, 434, { w: 1.6 });
circle(R + 236, 434, 9, { w: 1.4 });
for (let k = 0; k < 4; k++) {
  const y = 480 + k * 30;
  checkbox(R + 54, y, 16, k < 2, { w: 1.3 });
  scribble(R + 82, y + 3, rr(90, 150), 10);
}
// 비구름 낙서 (Rain Pavilion)
const cloud = [];
for (const [cx, cy, r, a0, a1] of [[R + 352, 520, 20, 180, 270], [R + 380, 506, 26, 200, 340], [R + 414, 518, 20, 270, 400]]) {
  for (let k = 0; k <= 8; k++) {
    const a = ((a0 + ((a1 - a0) * k) / 8) * Math.PI) / 180;
    cloud.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
}
cloud.push([R + 434, 540], [R + 334, 540], cloud[0]);
stroke(cloud, { w: 1.6 });
for (let k = 0; k < 5; k++) line(R + 344 + k * 18, 556, R + 338 + k * 18, 574, { w: 1.3, again: false });
// 아래: 다음 할 일 메모와 동그라미
scribble(R + 52, 626, 210, 12);
scribble(R + 52, 650, 160, 12);
circle(R + 410, 640, 34, { w: 1.4 });
scribble(R + 384, 634, 52, 11, { w: 1.2 });

// ---------------------------------------------------------------- 포스트잇 (마커로 쓴 굵은 낙서)
pen = MARKER;
const NOTES = [
  { x: 16, y: 744 }, // 노랑 묶음 맨 위: 할 일 목록
  { x: 312, y: 744 }, // 스케치북에 붙인 노랑: 메모와 화살표
  { x: 608, y: 744 }, // 분홍: 한 줄은 지운 목록
];
{
  const { x, y } = NOTES[0];
  for (let k = 0; k < 3; k++) {
    checkbox(x + 34, y + 60 + k * 62, 30, k === 0, { w: 2.6 });
    scribble(x + 82, y + 66 + k * 62, rr(120, 160), 20, { w: 2.6 });
  }
}
{
  const { x, y } = NOTES[1];
  scribble(x + 32, y + 46, 200, 24, { w: 3.0 });
  line(x + 32, y + 86, x + 200, y + 84, { w: 2.4 });
  scribble(x + 32, y + 120, 170, 18, { w: 2.4 });
  arrow(x + 80, y + 160, x + 150, y + 236, -0.25, { w: 2.6 });
  line(x + 226, y + 170, x + 230, y + 220, { w: 4.5 });
  circle(x + 231, y + 240, 3.5, { w: 4 });
}
{
  const { x, y } = NOTES[2];
  for (let k = 0; k < 4; k++) {
    const yy = y + 54 + k * 54;
    circle(x + 40, yy + 10, 6, { w: 2.4 });
    const w = rr(130, 190);
    scribble(x + 62, yy, w, 20, { w: 2.5 });
    if (k === 1) line(x + 58, yy + 11, x + 66 + w, yy + 9, { w: 3.0 });
  }
}

// ---------------------------------------------------------------- 그리기
const dotGrid = [];
for (const px of [0, 512]) {
  for (let y = 30; y < 700; y += 5 * MM) {
    for (let x = px + 26; x < px + 490; x += 5 * MM) dotGrid.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="0.85"/>`);
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
<defs>
  <linearGradient id="gut" x1="0" x2="1" y1="0" y2="0">
    <stop offset="0" stop-color="#000" stop-opacity="0"/>
    <stop offset="0.46" stop-color="#000" stop-opacity="0.05"/>
    <stop offset="0.5" stop-color="#000" stop-opacity="0.16"/>
    <stop offset="0.54" stop-color="#000" stop-opacity="0.05"/>
    <stop offset="1" stop-color="#000" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="edge" x1="0" x2="1" y1="0" y2="0">
    <stop offset="0" stop-color="#000" stop-opacity="0.07"/>
    <stop offset="0.04" stop-color="#000" stop-opacity="0"/>
    <stop offset="0.96" stop-color="#000" stop-opacity="0"/>
    <stop offset="1" stop-color="#000" stop-opacity="0.07"/>
  </linearGradient>
</defs>
<rect width="${S}" height="${S}" fill="#fff"/>
<g fill="#b9b9b9" fill-opacity="0.75">${dotGrid.join("")}</g>
<rect x="440" y="0" width="144" height="726" fill="url(#gut)"/>
<rect x="0" y="0" width="1024" height="726" fill="url(#edge)"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
${strokes.map((s) => `<path d="${s.d}" stroke="${s.color}" stroke-width="${s.w.toFixed(2)}" stroke-opacity="${s.o.toFixed(2)}"/>`).join("\n")}
</g>
</svg>`;

mkdirSync(dirname(png), { recursive: true });
mkdirSync(dirname(out), { recursive: true });
await sharp(Buffer.from(svg)).flatten({ background: "#fff" }).png().toFile(png);
// UASTC: 가는 선이 ETC1S보다 덜 뭉개진다. 거의 흰 바탕이라 zstd로 작아진다
execFileSync("toktx", ["--t2", "--genmipmap", "--target_type", "RGB", "--encode", "uastc", "--uastc_quality", "2", "--zcmp", "19", "--assign_oetf", "srgb", out, png], { stdio: ["ignore", "ignore", "inherit"] });
console.log(`${png}\n${out} (${(statSync(out).size / 1024).toFixed(0)} KB)`);
