import { useDive } from "@/shared/stores";
import { useBgImageStore } from "../stores";
import ArrowDown from "../icons/arrow_down.svg?react";
import Dock from "./Dock";
import { useEffect, useState } from "react";
import { cn } from "@/shared/utils";
import Folder from "./Folder";
import ModalContainer from "./ModalContainer";
import DiveIcon from "./DiveIcon";
import { PUBLIC_IMAGES } from "@/shared/constants/images";
import useBlurredStrip from "../hooks/useBlurredStrip";
import { useLab } from "@/features/lab/store";
import { SCREEN_PX } from "../constants";

const BAR_HEIGHT = 64; // 상단 바 높이 (h-16)
const BAR_TINT = "color-mix(in oklab, var(--color-gray-500) 60%, transparent)"; // bg-gray-500/60

export default function Home() {
  const path = useBgImageStore((state) => state.path);
  const [dockActive, setDockActive] = useState<boolean>(true);
  const dive = useDive((state) => state.dive);
  // 3D 화면에서는 실제 backdrop-blur 대신 미리 흐려 둔 배경 조각을 상단 바에 깐다 (index.css의 .screen-noblur 참고)
  const realBlur = useLab((state) => state.screen.backdrop) || dive;
  const strip = useBlurredStrip(realBlur ? null : path, {
    width: SCREEN_PX.w,
    height: SCREEN_PX.h,
    stripHeight: BAR_HEIGHT,
    blur: 40, // backdrop-blur-2xl
    opacity: 0.6, // 배경 이미지의 opacity-60 (검은 바탕 위)
  });

  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (date: Date) => {
    const dayList = ["일", "월", "화", "수", "목", "금", "토"];
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const week = dayList[date.getDay()];
    const ampm = date.getHours() >= 12 ? "오후" : "오전";
    const hours = date.getHours() % 12 || 12;
    const minutes = String(date.getMinutes()).padStart(2, "0");

    return `${month}월 ${day}일 (${week}) ${ampm} ${hours}:${minutes}`;
  };

  return (
    // <div className="w-full h-full relative bg-[url(/images/man_rain_crop.jpg)] bg-position-[50%_80%] bg-no-repeat bg-cover opacity-50">
    <div className="w-full h-full flex flex-col relative overflow-hidden bg-black select-none">
      <img
        src={path}
        className="absolute w-full h-full object-cover object-[50%_50%] opacity-60 pointer-events-none"
      />
      <div
        className="flex pl-4 pr-4 items-center justify-between w-full h-16 relative overflow-hidden
                bg-gray-500/60 backdrop-blur-2xl
                border-b border-black/20
                shadow-md"
        style={
          strip
            ? {
                // 흐린 배경 조각 위에 바의 반투명 회색(gray-500/60)을 한 겹 덮는다
                backgroundImage: `linear-gradient(${BAR_TINT}, ${BAR_TINT}), url(${strip})`,
                backgroundSize: "100% 100%",
                backgroundColor: "transparent",
              }
            : undefined
        }
      >
        <img src={PUBLIC_IMAGES.LOGO} className="h-full" />
        {/* 11-28: exit은 오른쪽 아래 Dive 아이콘으로 옮겼다 (DiveIcon.tsx). 바에는 시간만 남긴다 */}
        {dive && (
          <div className="text-sm font-roboto text-white">{formatTime(time)}</div>
        )}
      </div>

      <div className="flex flex-col w-40 gap-5 absolute right-5 top-25 scale-[clamp(0.6,calc(100cqh/1080px),1.5)] origin-top-right z-5">
        <Folder
          id="folder-about_me"
          name="about_me"
          initModalX={160}
          initModalY={120}
        />
        <Folder
          id="folder-projects"
          name="projects"
          initModalX={200}
          initModalY={150}
        />
      </div>

      {/* Dive / exit: 폴더와 같은 배율로 오른쪽 아래 */}
      <div className="absolute right-5 bottom-8 w-40 flex justify-center scale-[clamp(0.6,calc(100cqh/1080px),1.5)] origin-bottom-right z-5">
        <DiveIcon />
      </div>

      <ModalContainer className="absolute top-0 left-0 w-full h-full z-10" />

      <div
        className={cn(
          "absolute bottom-0 left-1/2 -translate-x-1/2 scale-[clamp(0.7,calc(100cqh/1080px),1.6)] origin-bottom transition-all ease-out duration-300 z-15",
          !dockActive && "translate-y-[calc(100%*calc(100cqh/1080px)-15px)]",
        )}
      >
        <div
          className="flex flex-col items-center absolute left-1/2 -translate-x-1/2 -translate-y-1/4 w-10 h-20 bg-gray-500/50 backdrop-blur-sm rounded-t-full cursor-pointer"
          onClick={() => setDockActive(!dockActive)}
        >
          <ArrowDown
            className={cn(
              "w-7 h-7 text-white -translate-y-0.5 transition-all duration-300 ease-out",
              !dockActive && "rotate-180",
            )}
          />
        </div>
        <Dock className="z-10" />
      </div>
    </div>
  );
}
