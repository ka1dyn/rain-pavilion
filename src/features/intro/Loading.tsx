import { useEffect, useRef, useState } from "react";
import { scramble, TextScramble } from "./textScramble";
import { useReady, useStart } from "@/shared/stores";
import usePreloadImage from "@/shared/hooks/usePreloadImage";
import { PUBLIC_IMAGES } from "@/shared/constants/images";
import useCameraAnim from "@/shared/hooks/useCameraAnim";
import InkReveal from "./InkReveal";

// 인트로 배경색 #212121
const INTRO_BG: [number, number, number] = [0x21 / 255, 0x21 / 255, 0x21 / 255];
const REVEAL_SECONDS = 1.8;
// 번짐이 이만큼 진행됐을 때 홈 오버레이를 띄운다 (오버레이가 번짐과 함께 올라온다)
const HOME_AT = 0.55;

export default function Loading() {
  const textRef1 = useRef<HTMLDivElement>(null!);
  const textRef2 = useRef<HTMLDivElement>(null!);
  const textRef3 = useRef<HTMLDivElement>(null!);
  const textRef4 = useRef<HTMLDivElement>(null!);
  const [ready, setReady] = useState<boolean>(false);
  const setStart = useStart((state) => state.setStart);
  const setIntroDone = useStart((state) => state.setIntroDone);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const frameReady = useReady((state) => state.frameReady);
  const { isReady: preloadReady } = usePreloadImage([
    PUBLIC_IMAGES.LOGO,
    PUBLIC_IMAGES.DOG,
    PUBLIC_IMAGES.DOG_THUMBNAIL,
    PUBLIC_IMAGES.BIKE_THUMBNAIL,
    PUBLIC_IMAGES.CITY_THUMBNAIL,
    PUBLIC_IMAGES.FOLDER,
  ]);

  const { enterHome } = useCameraAnim();

  // 카메라는 이미 홈 자세에 있다. 누르면 3D 루프를 켜고, 인트로 배경이 누른 곳부터 물감처럼 걷힌다
  const btnClick = (e: React.MouseEvent) => {
    if (origin) return;
    setOrigin({ x: e.clientX, y: e.clientY });
    setStart(true);
    setTimeout(enterHome, REVEAL_SECONDS * HOME_AT * 1000);
  };

  useEffect(() => {
    if (!textRef1.current || !textRef2.current || !textRef3.current) return;

    const textAnimation = async () => {
      const phrases = [
        "Hello,",
        "welcome to Ka1dyn's workspace",
        "sound recommended for the full experience.",
        "click below to start",
      ];

      const fx1 = new TextScramble(textRef1.current);
      const fx2 = new TextScramble(textRef2.current);
      const fx3 = new TextScramble(textRef3.current);
      const fx4 = new TextScramble(textRef4.current);

      await scramble(fx1, phrases[0]);
      await scramble(fx2, phrases[1]);
      await scramble(fx3, phrases[2]);
      await scramble(fx4, phrases[3]);

      setReady(true);
    };

    textAnimation();
  }, []);

  return (
    <div
      className={`w-screen h-screen absolute top-0 flex justify-center items-center z-10000001 ${origin ? "pointer-events-none" : "bg-[#212121]"}`}
    >
      {origin && (
        <InkReveal
          origin={origin}
          color={INTRO_BG}
          duration={REVEAL_SECONDS}
          onDone={() => setIntroDone(true)}
        />
      )}
      <div
        className={`relative w-1/2 flex flex-col font-roboto transition-all duration-500 ease-out ${origin ? "opacity-0 blur-sm -translate-y-2" : ""}`}
      >
        <div className="text-[#fafafa] text-xl font-thin" ref={textRef1}></div>
        <div className="text-[#fafafa] text-xl font-thin" ref={textRef2}></div>
        <div className="text-[#fafafa] text-xl font-thin" ref={textRef3}></div>
        <div className="text-[#fafafa] text-xl font-thin" ref={textRef4}></div>
        <div className="h-16 text-white text-[18px] font-medium pt-16">
          {/* <span>loading...</span> */}

          {ready &&
            (frameReady && preloadReady ? (
              <button
                className="
                relative
                after:content-[''] after:absolute after:bottom-0 after:left-0 after:w-full after:h-px after:bg-transparent
                hover:after:bg-white hover:cursor-pointer"
                onClick={btnClick}
              >
                start
              </button>
            ) : (
              <div>loading...</div>
            ))}
        </div>
      </div>
    </div>
  );
}
