import * as SliderPrimitive from "@radix-ui/react-slider";

// 음량 슬라이더 한 줄: 라벨 · 가는 가로 트랙 · 숫자(0~100).
// 11-26: 세로 수위계(눈금·늘어나는 손잡이·솟는 애니메이션)는 디테일이 많아 걷어내고, 가로 한 줄로 단순하게 둔다.
// 끌기·트랙 누르기·휠(한 칸 5)·키보드 화살표(Radix)로 바꾼다.
const WHEEL_STEP = 5;

interface LevelFaderProps {
  label: string;
  value: number; // 0~1
  onChange: (value: number) => void;
  focusable: boolean; // 패널이 닫혀 있으면 Tab으로 들어오지 않게
}

export default function LevelFader({ label, value, onChange, focusable }: LevelFaderProps) {
  const pct = Math.round(value * 100);
  const set = (v: number) => onChange(Math.min(100, Math.max(0, v)) / 100);

  return (
    <div className="flex items-center gap-3 font-roboto leading-none">
      <span className="w-12 text-[10px] uppercase tracking-[0.22em] text-[#a8a8a8]">{label}</span>
      <SliderPrimitive.Root
        min={0}
        max={100}
        step={1}
        value={[pct]}
        onValueChange={([v]) => set(v)}
        onWheel={(e) => set(pct + (e.deltaY < 0 ? WHEEL_STEP : -WHEEL_STEP))}
        className="relative flex h-5 w-28 cursor-pointer touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-[2px] w-full overflow-hidden rounded-full bg-white/15">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-[#d6d6d6]" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={`${label} volume`}
          aria-valuetext={`${pct}%`}
          tabIndex={focusable ? 0 : -1}
          className="block size-2 rounded-full bg-white outline-none focus-visible:ring-2 focus-visible:ring-white/30"
        />
      </SliderPrimitive.Root>
      <span className="w-6 text-right text-[11px] tabular-nums tracking-[0.04em] text-[#e6e6e6]">{pct}</span>
    </div>
  );
}
