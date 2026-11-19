import { PUBLIC_IMAGES } from "@/shared/constants/images";
import { useReady } from "@/shared/stores";
import { useEffect, useState } from "react";

export default function Booting() {
  // 인트로를 보는 동안 부팅을 끝내 둔다: start를 기다리지 않고 장면의 첫 프레임이 그려지면 시작한다
  const frameReady = useReady((state) => state.frameReady);
  const [booting, setBooting] = useState<boolean>(false);
  const [fill, setFill] = useState<boolean>(false);
  const [done, setDone] = useState<boolean>(false);
  const setScreenReady = useReady((state) => state.setScreenReady);

  const bootingStart = () => {
    setBooting(true);
  };

  const fillStart = () => {
    setFill(true);
  };

  const fillEnd = () => {
    setDone(true);
  };

  const loadHome = () => {
    setTimeout(() => setScreenReady(true), 1500);
  };

  useEffect(() => {
    if (!booting) return;

    setTimeout(fillStart, 500);
  }, [booting]);

  useEffect(() => {
    if (!frameReady) return;

    setTimeout(bootingStart, 1000);
  }, [frameReady]);

  return (
    <div className="w-full h-full bg-black flex justify-center items-center">
      {booting && (
        <div
          className={`text-white flex flex-col items-center transition-all transition-discrete ${done ? "opacity-0" : "block"}`}
          onTransitionEnd={loadHome}
        >
          <img className="w-96" src={PUBLIC_IMAGES.LOGO} />
          <div className="w-100 h-1 rounded-2xl bg-[#434343] mt-2 overflow-hidden">
            <div
              className={`h-full bg-white transition-all duration-2000 ease-linear ${fill ? "w-full" : "w-0"}`}
              onTransitionEnd={fillEnd}
            />
          </div>
        </div>
      )}
    </div>
  );
}
