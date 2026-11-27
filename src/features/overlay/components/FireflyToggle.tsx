import { useCursorFireflies } from "@/shared/stores";
import { cn } from "@/shared/utils";

// 왼쪽 아래 상태 줄의 마우스 반딧불이 토글 (소리 아이콘 옆).
// 아이콘: 빛 번짐이 있는 반딧불이 하나와 뒤따르는 작은 점 셋. 끄면 번짐과 꼬리가 사라지고 테두리만 남는다.
// 색은 글자색을 따른다 (hover:text-white가 그대로 먹는다).
export default function FireflyToggle({ className }: { className?: string }) {
  const on = useCursorFireflies((s) => s.cursorFireflies);
  const setOn = useCursorFireflies((s) => s.setCursorFireflies);

  return (
    <button
      className={cn(
        "pointer-events-auto flex cursor-pointer items-center py-2 text-[#c4c4c4] transition-colors duration-300 hover:text-white",
        className,
      )}
      aria-label={on ? "마우스 반딧불이 끄기" : "마우스 반딧불이 켜기"}
      aria-pressed={on}
      title={on ? "Fireflies on" : "Fireflies off"}
      onClick={() => setOn(!on)}
    >
      <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden>
        {/* 빛 번짐 */}
        <circle
          cx="16"
          cy="7"
          r="5.5"
          fill="currentColor"
          className={cn("transition-opacity duration-300", on ? "opacity-25" : "opacity-0")}
        />
        {/* 몸 (끄면 속이 빈 테두리) */}
        <circle
          cx="16"
          cy="7"
          r="2.5"
          fill={on ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.2"
        />
        {/* 뒤따르는 작은 반딧불이들 */}
        <g className={cn("transition-opacity duration-300", on ? "opacity-100" : "opacity-0")} fill="currentColor">
          <circle cx="9.5" cy="8.5" r="1.3" />
          <circle cx="5.5" cy="6.2" r="1" />
          <circle cx="2" cy="8" r="0.8" />
        </g>
      </svg>
    </button>
  );
}
