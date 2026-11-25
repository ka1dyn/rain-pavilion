import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";
import { useAudio, useSoundVol } from "@/shared/stores";
import { cn } from "@/shared/utils";
import SoundBars from "./SoundBars";
import LevelFader from "./LevelFader";

// 홈·탐험 왼쪽 아래 소리 아이콘: 누르면 음소거(켜기·끄기), 마우스를 올리거나 키보드로 들어오면 위로 음량 슬라이더가 열린다.
// 아이콘은 무작위로 숨 쉬는 막대 (SoundBars.tsx), 위에는 빗소리·음악 가로 슬라이더 두 줄 (LevelFader.tsx, 숫자 포함).
// 11-26: 예전 패널(어두운 둥근 상자)은 오른쪽 위 팝업 시절 모양이라 상자를 없애고 테두리 없는 어둠만 뒤에 번지게 했다.
// 음소거 중에 음량을 움직이면 소리를 다시 켠다. 터치 화면에서는 누르기(음소거)만 된다.
export default function SoundControl({ className }: { className?: string }) {
  const { audioActive, setAudioActive } = useAudio(
    useShallow((s) => ({ audioActive: s.audioActive, setAudioActive: s.setAudioActive })),
  );
  const { music, rain, setMusic, setRain } = useSoundVol(
    useShallow((s) => ({ music: s.music, rain: s.rain, setMusic: s.setMusic, setRain: s.setRain })),
  );

  const [open, setOpen] = useState(false);
  const closeTimer = useRef(0);
  const show = () => {
    clearTimeout(closeTimer.current);
    setOpen(true);
  };
  // 아이콘과 패널 사이를 지나갈 때 깜빡이지 않게 조금 늦게 닫는다
  const hide = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 220);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const faders = [
    { label: "Rain", value: rain, set: setRain },
    { label: "Music", value: music, set: setMusic },
  ];
  const change = (set: (v: number) => void) => (v: number) => {
    set(v);
    if (!audioActive && v > 0) setAudioActive(true);
  };

  return (
    <div
      className={cn("relative", className)}
      onPointerEnter={(e) => e.pointerType === "mouse" && show()}
      onPointerLeave={(e) => e.pointerType === "mouse" && hide()}
      onFocus={(e) => e.target.matches(":focus-visible") && show()}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && hide()}
    >
      <button
        className="pointer-events-auto flex cursor-pointer items-center py-2 text-[#c4c4c4] transition-colors duration-300 hover:text-white"
        aria-label={audioActive ? "소리 끄기" : "소리 켜기"}
        aria-pressed={!audioActive}
        onClick={() => setAudioActive(!audioActive)}
      >
        <SoundBars />
      </button>

      {/* 슬라이더 자리. 아래쪽 여백(pb)까지 패널 영역이라 아이콘에서 올라가는 동안 닫히지 않는다 */}
      <div
        className={cn(
          "absolute bottom-full left-1/2 -translate-x-1/2 pb-2 normal-case tracking-normal",
          open ? "pointer-events-auto" : "pointer-events-none",
        )}
      >
        {/* 뒤 어둠: 상자 대신 가장자리 없이 번지는 그늘. 잔디 위에서도 숫자·라벨이 읽히게 */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute -inset-x-8 -inset-y-6 bg-[radial-gradient(closest-side,rgba(4,5,9,0.7),rgba(4,5,9,0.35)_60%,rgba(4,5,9,0))] transition-opacity duration-300",
            open ? "opacity-100" : "opacity-0",
          )}
        />
        <div
          className={cn(
            "relative flex flex-col gap-2.5 px-1 py-1 transition-[opacity,translate] duration-300 ease-out",
            open ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
            open && !audioActive && "opacity-45",
          )}
        >
          {faders.map((f) => (
            <LevelFader key={f.label} label={f.label} value={f.value} onChange={change(f.set)} focusable={open} />
          ))}
        </div>
      </div>
    </div>
  );
}
