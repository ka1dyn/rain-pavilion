import { cn } from "@/shared/utils";
import LocalClock from "./LocalClock";
import SoundControl from "./sound/SoundControl";
import FireflyToggle from "./FireflyToggle";

// 화면 왼쪽 아래 상태 줄: 시간 · 소리 아이콘 (+ 탐험에서는 마우스 반딧불이 토글). 홈과 탐험이 같은 모양으로 쓴다.
// 글자는 하단 줄 글씨체(Roboto Mono 13px 대문자)로, 색은 #c4c4c4 (11-26: 잔디 위에서 묻혀서 #a3a3a3에서 올렸다).

// 시간·소리 아이콘·반딧불이 토글. 좁은 화면(휴대폰)에서는 시간을 숨긴다.
// 마우스 반딧불이는 탐험 화면에서만 나오므로 토글도 탐험에서만 띄운다 (fireflies)
export function StatusItems({ fireflies = false }: { fireflies?: boolean }) {
  return (
    <>
      <span className="hidden sm:inline">
        <LocalClock />
      </span>
      <SoundControl />
      {fireflies && <FireflyToggle />}
    </>
  );
}

// 시간·소리 아이콘 뒤를 둥글게 가라앉히는 그늘. 밝은 잔디 잎 위에서 글자가 묻히지 않게 한다 (넓은 화면).
// 휴대폰은 화면 아래 어둠이 이미 진해서 띄우지 않는다
export function CornerShade({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "absolute bottom-0 left-0 hidden h-56 w-[30rem] bg-[radial-gradient(ellipse_at_bottom_left,rgba(4,5,9,0.72)_0%,rgba(4,5,9,0.45)_38%,rgba(4,5,9,0)_70%)] md:block",
        className,
      )}
    />
  );
}

// 상태 줄 글자 스타일 (홈 하단 줄과 같다)
export const STATUS_TEXT =
  "font-roboto text-[13px] uppercase tracking-[0.22em] text-[#c4c4c4]";
