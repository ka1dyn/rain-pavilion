import { useState } from "react";
import { cn } from "@/shared/utils";
import { PUBLIC_IMAGES } from "@/shared/constants/images";
import useCameraAnim from "@/shared/hooks/useCameraAnim";
import { useBgImageStore } from "../../stores";
import { WALLPAPERS } from "../../wallpapers";
import { formatClock, useClock } from "../../clock";
import { exitDive } from "../../dive";
import MobileApp, { type MobileAppName } from "./MobileApp";

// 12-03: 휴대폰(좁은 화면)에서 dive한 맥북 화면. 데스크톱 창(끌기·크기 조절·dock)은 손가락으로 쓰기 어려워서
// 휴대폰 홈 화면처럼 바꾼다: 위에 시간·exit 아이콘, 가운데 큰 앱 아이콘, 아래 배경 선택 줄. 앱은 탭하면 전체 화면으로 열린다(MobileApp).
// 열린 앱은 여기 로컬 상태로만 둔다. 데스크톱 창 store(useModalStore)를 건드리지 않아 넓은 화면으로 돌아가도 창 상태가 섞이지 않는다.
// 노치·홈 바는 env(safe-area-inset-*)로 피한다 (index.html의 viewport-fit=cover가 있어야 값이 생긴다).

const APPS: { name: MobileAppName; label: string }[] = [
  { name: "about_me", label: "about_me" },
  { name: "projects", label: "projects" },
];

export default function MobileHome() {
  const path = useBgImageStore((s) => s.path);
  const changeBackground = useBgImageStore((s) => s.changeBackground);
  const time = useClock();
  const { back } = useCameraAnim();
  const [app, setApp] = useState<MobileAppName | null>(null);

  // 휴대폰에서는 작은 화면 모드에 머물지 않고 들어오기 전 화면(홈·탐험)으로 돌아간다
  const exit = () => {
    exitDive();
    back();
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-black text-white select-none">
      <img
        src={path}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-60"
        alt=""
      />

      {/* 상단 바: 시간 · exit */}
      <header className="relative z-10 flex items-center justify-between bg-black/30 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <span className="py-3 font-roboto text-sm">{formatClock(time)}</span>
        <button
          className="-mr-2.5 flex size-11 cursor-pointer items-center justify-center rounded-full active:bg-white/15"
          onClick={exit}
          aria-label="Exit dive"
        >
          {/* 아이콘만 둔다. 터치 영역은 44px 그대로, 읽기는 aria-label로 */}
          <img src={PUBLIC_IMAGES.DIVE_EXIT} className="size-6" alt="" />
        </button>
      </header>

      {/* 앱 아이콘 격자 */}
      <main className="relative z-10 grid flex-1 auto-rows-min grid-cols-3 content-start gap-x-4 gap-y-6 px-6 pt-8">
        {APPS.map((a) => (
          <button
            key={a.name}
            className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl py-2 touch-manipulation active:bg-white/10"
            onClick={() => setApp(a.name)}
          >
            <img src={PUBLIC_IMAGES.FOLDER} className="pointer-events-none size-16" alt="" />
            <span className="text-[13px] leading-tight">{a.label}</span>
          </button>
        ))}
      </main>

      {/* 배경 선택 줄 (데스크톱 dock의 배경 썸네일) */}
      <footer className="relative z-10 flex justify-center gap-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        {WALLPAPERS.map((w) => (
          <button
            key={w.id}
            className={cn(
              "size-12 cursor-pointer rounded-xl bg-cover bg-center ring-2 ring-offset-2 ring-offset-black/40 transition-[box-shadow] touch-manipulation",
              w.image === path ? "ring-white" : "ring-transparent",
            )}
            style={{ backgroundImage: `url(${w.thumbnail})` }}
            onClick={() => changeBackground(w.image)}
            aria-label={`Wallpaper ${w.id}`}
            aria-pressed={w.image === path}
          />
        ))}
      </footer>

      {app && <MobileApp name={app} onClose={() => setApp(null)} />}
    </div>
  );
}
