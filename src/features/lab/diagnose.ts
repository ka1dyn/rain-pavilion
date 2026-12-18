import { useLab, type LabState, type SceneLab } from "./store";
import { MAX_DPR } from "@/features/scene/dpr";

// 모바일 진단 (12-19). 폰에서는 GPU 시간을 잴 수 없고(타이머 확장 미지원) 콘솔도 보기 어렵다.
// 그래서 설정을 하나씩 바꿔 가며 같은 장면을 몇 초씩 그리고, 그동안의 FPS와 드랍률을 표로 보여 준다.
// 어떤 설정에서 프레임이 회복되는지 보면 비용이 어디서 나오는지 가를 수 있다:
//   - 잔디 정점만(픽셀 0): 잎 폭을 0으로 만들어 정점 계산은 그대로 하고 픽셀은 그리지 않는다.
//       잔디 끔과 비슷하게 회복 → 잔디 비용은 픽셀(채우기) 쪽.  기본과 비슷 → 정점 쪽.
//   - 잔디 단색 셰이더: 픽셀 수는 그대로 두고 셰이더 계산만 없앤다.
//       회복 → 셰이더 계산이 비싸다.  그대로 → 픽셀을 칠하는 일 자체(겹쳐 그리기, 얇은 삼각형)가 비싸다.
//   - 해상도 절반: 화면 픽셀이 1/4. 회복 → 장면 전체가 픽셀에 묶여 있다.
// 측정하는 동안 폰을 건드리지 말고 같은 화면(홈 또는 탐색)에 둔다.

const SETTLE_MS = 1500; // 설정을 바꾼 뒤 셰이더 컴파일·해상도 변경이 끝나기를 기다리는 시간
const MEASURE_MS = 4000;
const RATES = [60, 75, 90, 100, 120, 144, 165, 240];

// 설정은 진단을 누른 때의 실험실 값(패널에서 바꾼 값 포함)에서 하나씩만 바꾼다
interface Step {
  name: string;
  scene?: (s: SceneLab) => Partial<SceneLab>;
  dprScale?: number;
}

const STEPS: Step[] = [
  { name: "기본" },
  { name: "잔디 끔", scene: () => ({ grass: false }) },
  { name: "잔디 정점만 (픽셀 0)", scene: () => ({ grassDiag: "noPixels" }) },
  { name: "잔디 단색 셰이더", scene: () => ({ grassDiag: "flat" }) },
  { name: "잔디 분할 2", scene: () => ({ grassSegments: 2 }) },
  { name: "잔디 개수 ¼", scene: (s) => ({ grassCount: Math.round(s.grassCount / 4) }) },
  { name: "해상도 절반", dprScale: 0.5 },
  { name: "물웅덩이 끔", scene: () => ({ puddles: false }) },
  { name: "그레인 끔", scene: () => ({ grain: false }) },
  // 처음과 같은 설정. 처음 값과 많이 다르면 그사이 발열로 클럭이 내려간 것이다
  { name: "기본 (다시)" },
];

interface Result {
  name: string;
  frames: number;
  total: number; // 프레임 간격 합 (ms)
  median: number;
  p95: number;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function measure(ms: number) {
  return new Promise<number[]>((resolve) => {
    const intervals: number[] = [];
    let last = -1;
    const start = performance.now();
    const tick = (t: number) => {
      if (last >= 0) intervals.push(t - last);
      last = t;
      if (t - start < ms) requestAnimationFrame(tick);
      else resolve(intervals);
    };
    requestAnimationFrame(tick);
  });
}

const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
const quantile = (a: number[], q: number) => {
  const s = sorted(a);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN;
};

// R3F와 같은 방식으로 지금 적용되는 배율을 구한다 (기본은 1~MAX_DPR 사이로 기기 배율을 자른 값)
function currentDpr(state: LabState) {
  if (state.dpr !== "default") return state.dpr;
  return Math.min(Math.max(1, window.devicePixelRatio), MAX_DPR);
}

let running = false;

export async function runDiagnosis() {
  if (running) return;
  running = true;
  const before = useLab.getState();
  const original = { scene: before.scene, dpr: before.dpr };
  const status = overlay();
  document.body.classList.add("lab-diagnosing");
  const results: Result[] = [];
  try {
    for (let i = 0; i < STEPS.length; i++) {
      const step = STEPS[i];
      status.progress(`${i + 1}/${STEPS.length}  ${step.name}`);
      useLab.setState({
        scene: { ...original.scene, ...step.scene?.(original.scene) },
        dpr: step.dprScale
          ? Math.round(currentDpr(before) * step.dprScale * 100) / 100
          : original.dpr,
      });
      await wait(SETTLE_MS);
      const iv = await measure(MEASURE_MS);
      results.push({
        name: step.name,
        frames: iv.length,
        total: iv.reduce((a, b) => a + b, 0),
        median: quantile(iv, 0.5),
        p95: quantile(iv, 0.95),
      });
    }
  } finally {
    useLab.setState(original);
    document.body.classList.remove("lab-diagnosing");
    running = false;
  }
  status.done(results);
}

// 화면 주사율: 가장 빨랐던 설정의 중앙 간격을 가까운 주사율로 맞춘다
function frameBudget(results: Result[]) {
  const best = Math.min(...results.map((r) => r.median));
  return RATES.map((r) => 1000 / r).reduce((a, b) =>
    Math.abs(b - best) < Math.abs(a - best) ? b : a,
  );
}

function overlay() {
  const el = document.createElement("div");
  el.style.cssText = [
    "position:fixed",
    "left:50%",
    "top:12px",
    "transform:translateX(-50%)",
    "z-index:10000010",
    "padding:8px 12px",
    "background:rgba(10,10,12,0.85)",
    "color:#e8e8e8",
    "font:13px/1.5 ui-monospace,Menlo,monospace",
    "border-radius:8px",
    "white-space:pre",
    "pointer-events:none",
  ].join(";");
  document.body.appendChild(el);
  return {
    progress(text: string) {
      el.textContent = `진단 중 (폰을 건드리지 마세요)\n${text}`;
    },
    done(results: Result[]) {
      const budget = frameBudget(results);
      // 고정폭 글꼴에서 한글은 두 칸을 차지하므로 칸 수로 맞춘다
      const cells = (s: string) =>
        [...s].reduce((w, ch) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(ch) ? 2 : 1), 0);
      const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - cells(s)));
      const rows = results.map((r) => {
        const expected = Math.round(r.total / budget);
        const drop = expected > 0 ? Math.max(0, expected - r.frames) / expected : 0;
        const fps = (r.frames / r.total) * 1000;
        return (
          pad(r.name, 22) +
          `${fps.toFixed(0).padStart(4)}  ${(drop * 100).toFixed(0).padStart(3)}%  ${r.p95.toFixed(1).padStart(5)}`
        );
      });
      el.style.top = "50%";
      el.style.transform = "translate(-50%, -50%)";
      el.style.pointerEvents = "auto";
      el.style.fontSize = "12px";
      el.textContent = [
        `모바일 진단 결과 (기준 ${(1000 / budget).toFixed(0)}fps, 설정마다 ${MEASURE_MS / 1000}초)`,
        "",
        pad("설정", 22) + " FPS  드랍  p95ms",
        ...rows,
        "",
        "잔디 정점만 ≈ 잔디 끔  → 픽셀 쪽 비용",
        "잔디 정점만 ≈ 기본     → 정점 쪽 비용",
        "단색 셰이더로 회복     → 셰이더 계산",
        "기본 ≠ 기본 (다시)     → 도중에 발열로 느려짐",
        "",
        "눌러서 닫기",
      ].join("\n");
      el.addEventListener("click", () => el.remove(), { once: true });
      console.table(
        results.map((r) => ({
          name: r.name,
          fps: +((r.frames / r.total) * 1000).toFixed(1),
          median: +r.median.toFixed(2),
          p95: +r.p95.toFixed(2),
        })),
      );
    },
  };
}
