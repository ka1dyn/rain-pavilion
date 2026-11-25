import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";
import { useAudio, useSoundVol } from "@/shared/stores";
import { Slider } from "@/shared/components/ui/slider";
import { cn } from "@/shared/utils";
import SoundBars from "./SoundBars";

// 홈 하단 소리 아이콘: 누르면 음소거(켜기·끄기), 마우스를 올리거나 키보드로 들어오면 위로 빗소리·음악 음량이 펼쳐진다.
// 아이콘은 무작위로 숨 쉬는 막대 (SoundBars.tsx). 터치 화면에서는 누르기(음소거)만 된다.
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
    closeTimer.current = window.setTimeout(() => setOpen(false), 180);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const rows = [
    { label: "Rain", value: rain, set: setRain },
    { label: "Music", value: music, set: setMusic },
  ];

  return (
    <div
      className={cn("relative", className)}
      onPointerEnter={(e) => e.pointerType === "mouse" && show()}
      onPointerLeave={(e) => e.pointerType === "mouse" && hide()}
      onFocus={(e) => e.target.matches(":focus-visible") && show()}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && hide()}
    >
      {/* 음량 패널. 아래쪽 여백(pb)까지 패널 영역이라 아이콘에서 올라가는 동안 닫히지 않는다 */}
      <div
        className={cn(
          "absolute bottom-full left-1/2 -translate-x-1/2 pb-3 transition-[opacity,translate] duration-300 ease-out",
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none translate-y-1 opacity-0",
        )}
        aria-hidden={!open}
      >
        <div
          className={cn(
            "flex flex-col gap-3 rounded-xl bg-[rgba(5,6,10,0.78)] px-4 pt-3 pb-3.5 font-pretendard normal-case tracking-normal ring-1 ring-white/10 transition-opacity",
            !audioActive && "opacity-50",
          )}
        >
          {rows.map((r) => (
            <label key={r.label} className="flex items-center gap-4">
              <span className="w-12 font-serif text-[17px] italic leading-none text-[#d8d8d8]">
                {r.label}
              </span>
              <Slider
                className="w-28"
                value={[Math.round(r.value * 100)]}
                max={100}
                step={1}
                aria-label={`${r.label} volume`}
                tabIndex={open ? 0 : -1}
                onValueChange={([v]) => r.set(v / 100)}
              />
            </label>
          ))}
        </div>
      </div>

      <button
        className="pointer-events-auto flex cursor-pointer items-center py-2 text-[#c4c4c4] transition-colors duration-300 hover:text-white"
        aria-label={audioActive ? "소리 끄기" : "소리 켜기"}
        aria-pressed={!audioActive}
        onClick={() => setAudioActive(!audioActive)}
      >
        <SoundBars />
      </button>
    </div>
  );
}
