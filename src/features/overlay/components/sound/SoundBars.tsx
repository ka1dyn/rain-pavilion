import { useEffect, useRef } from "react";
import { DEFAULT_VOL, useAudio, useSoundVol } from "@/shared/stores";

// 홈 소리 아이콘 (11-26): 가는 둥근 막대 6개. 소리를 분석하지 않고 무작위로 움직인다.
// (노래가 잔잔해 분석해서 움직이면 쉬는 구간이 많고 어색했다.)
//
// 콘셉트: 숨 쉬는 수면 위로 떨어지는 빗방울. 세 겹으로 움직인다
//  1) 숨: 막대마다 아주 느린 물결 두 개를 겹친다 (기본 빠르기 1.3배에서 2.5~5초에 한 번). 속도·위상이 막대마다 달라 반복되는 느낌 없이 늘 조금씩 어긋난다.
//     폭은 음악 음량을 따른다
//  2) 빗방울: 초당 평균 2.5번(간격도 무작위) 막대 하나를 스프링째 툭 친다. 맞은 막대가 튀고,
//     양옆 막대가 조금 늦게 약하게 따라 흔들린다 (물결이 번지듯). 빈도는 빗소리 음량을 따른다
//  3) 스프링: 숨과 빗방울을 이어 붙인다. 목표로 곧장 가지 않고 가속·감속하며 살짝 넘쳤다 돌아온다
// 음소거(또는 두 음량 모두 0)하면 왼쪽부터 차례로 점으로 가라앉고 멈춘다. 다시 켜면 차례로 일어난다.
// 동작 줄이기(prefers-reduced-motion)에서는 서로 다른 높이로 멈춘 막대를 보여 준다.
// 색은 글자색을 따른다 (부모의 hover:text-white가 그대로 먹는다).

const N = 6;
const BAR = 2; // 막대 두께 (px)
const GAP = 2.5;
const BASE = 0.1; // 숨의 바닥 높이 (0~1)
const STAGGER = 0.04; // 음소거·켜기 때 막대 사이 지연 (초)
const SPREAD_DELAY = 0.07; // 빗방울이 옆 막대로 번지는 지연 (초, 한 칸마다)
const STATIC = [0.3, 0.6, 0.4, 0.8, 0.35, 0.5]; // 동작 줄이기일 때 높이
// 움직임 (11-26 실험실에서 맞춘 값. 처음: 숨 높이 0.25 · 빠르기 1 · 빈도 0.7 · 세기 0.6 · 번짐 0.4)
const BREATH = 0.5; // 숨 높이 (0~1). 바닥 위로 이만큼 느리게 오르내린다. 음악 음량에 비례
const BREATH_SPEED = 1.3; // 숨 빠르기 배율 (1 = 3~6초에 한 번)
const DROP_RATE = 2.5; // 빗방울 빈도 (초당). 빗소리 음량에 비례
const DROP_POWER = 0.5; // 빗방울 세기: 맞은 막대가 더 튀는 높이 (0~1)
const SPREAD = 0.3; // 옆으로 번짐: 한 칸 옆 막대가 받는 비율 (두 칸 옆은 그 제곱)
const STIFF = 30; // 스프링 세기. 낮을수록 느긋하고 부드럽다
const DAMP = 2 * Math.sqrt(STIFF) * 0.72; // 임계 감쇠보다 조금 작게 → 살짝 넘쳤다 돌아온다
const OMEGA = Math.sqrt(STIFF);

interface Bar {
  h: number; // 높이 0~1
  v: number; // 스프링 속도
  on: number; // 켜짐 0~1 (점 ↔ 막대)
  f1: number; // 숨 물결 두 개의 빠르기 (Hz)와 위상
  f2: number;
  p1: number;
  p2: number;
}
interface Kick {
  bar: number;
  at: number; // 이 시각(초)에 친다
  power: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export default function SoundBars() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const bars: Bar[] = Array.from({ length: N }, () => ({
      h: BASE,
      v: 0,
      on: 0,
      f1: rand(0.15, 0.28),
      f2: rand(0.25, 0.4),
      p1: rand(0, Math.PI * 2),
      p2: rand(0, Math.PI * 2),
    }));
    let kicks: Kick[] = [];
    let nextDrop = 0;
    let onTarget = 0;
    let onChangedAt = 0;
    let last = performance.now();
    let raf = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const t = now / 1000;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      const dpr = Math.min(window.devicePixelRatio, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const { music, rain } = useSoundVol.getState();
      const active = useAudio.getState().audioActive;
      // 기본 음량에서 1. 슬라이더로 올리면 조금 더(최대 1.3배), 내리면 그만큼 줄어든다
      const musicF = Math.min(1.3, music / DEFAULT_VOL.music);
      const rainF = Math.min(1.3, rain / DEFAULT_VOL.rain);
      const playing = active && music + rain > 0 ? 1 : 0;
      if (playing !== onTarget) {
        onTarget = playing;
        onChangedAt = t;
      }
      const still = reduced.matches;

      // 2) 빗방울: 다음 방울까지 지수 분포 간격 (평균 1 / 빈도)
      const rate = DROP_RATE * rainF * playing;
      if (!still && rate > 0) {
        if (nextDrop === 0) nextDrop = t + -Math.log(1 - Math.random()) / rate;
        if (t >= nextDrop) {
          const j = Math.floor(Math.random() * N);
          const power = DROP_POWER * rand(0.7, 1.15);
          for (let d = -2; d <= 2; d++) {
            const k = j + d;
            if (k < 0 || k >= N) continue;
            kicks.push({ bar: k, at: t + Math.abs(d) * SPREAD_DELAY, power: power * SPREAD ** Math.abs(d) });
          }
          nextDrop = t + -Math.log(1 - Math.random()) / rate;
        }
      } else nextDrop = 0;
      kicks = kicks.filter((k) => {
        if (t < k.at) return true;
        // 속도를 한 번에 더한다. 이 감쇠(임계의 0.72배)에서 꼭대기는 v / ω의 약 0.45배라, 2.2를 곱하면 꼭대기가 power만큼 높아진다
        bars[k.bar].v += k.power * OMEGA * 2.2;
        return false;
      });

      ctx.strokeStyle = getComputedStyle(canvas).color;
      ctx.lineCap = "round";
      ctx.lineWidth = BAR;
      const x0 = (w - (N * BAR + (N - 1) * GAP)) / 2 + BAR / 2;
      const max = h - 1;

      for (let i = 0; i < N; i++) {
        const b = bars[i];
        // 1) 숨: 두 물결을 0~1로 섞어 바닥(BASE) 위로 BREATH만큼
        const wave = 0.5 + 0.5 * (0.6 * Math.sin(Math.PI * 2 * b.f1 * BREATH_SPEED * t + b.p1) + 0.4 * Math.sin(Math.PI * 2 * b.f2 * BREATH_SPEED * t + b.p2));
        const target = still ? STATIC[i] : BASE + BREATH * musicF * wave;
        // 3) 스프링
        b.v += ((target - b.h) * STIFF - b.v * DAMP) * dt;
        b.h = Math.min(1.1, Math.max(0, b.h + b.v * dt));
        // 켜짐: 바뀐 뒤 막대마다 차례로 (왼쪽부터)
        const due = t - onChangedAt >= i * STAGGER ? onTarget : 1 - onTarget;
        b.on += (due - b.on) * (1 - Math.exp(-dt * 9));

        const full = max * Math.min(1, b.h);
        const len = Math.max(0, (full - BAR) * b.on); // 0이면 둥근 끝만 남아 점이 된다
        const x = x0 + i * (BAR + GAP);
        ctx.globalAlpha = 0.6 + 0.4 * b.on;
        ctx.beginPath();
        ctx.moveTo(x, h / 2 - len / 2);
        ctx.lineTo(x, h / 2 + len / 2 + 0.01);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="block h-5 w-[26px]" />;
}
