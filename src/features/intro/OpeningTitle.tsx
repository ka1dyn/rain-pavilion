import type { CSSProperties, Ref } from "react";
import { HOME_COPY } from "@/features/overlay/content";
import { useLab } from "@/features/lab/store";
import { TITLE_FONTS, TITLE_TEXTURE } from "./constants";

// 오프닝 제목: 보이지 않는 선(overflow: hidden) 아래에서 한 줄이 솟고 다시 잠긴다.
// 움직이는 것은 ref를 받는 줄(yPercent)이고, 시네마틱(Cinematic.tsx)과 실험실 미리보기(LabTitlePreview.tsx)가 같이 쓴다.
// 크기·세로 비율·색·질감·퇴장 방향은 실험실 store(?lab 패널 "오프닝 제목")에서 바꿔 본다.

const LINE_HEIGHT = 1.1;
const DESCENT_PAD = 0.12; // g·y 같은 아래로 내려가는 획이 선에 잘리지 않게 둔 여유 (em)

// 질감 이미지(TITLE_TEXTURE)는 scripts/build-title-texture.mjs가 만든 "검은색 + 반투명" 무늬라, 색 위에 겹치면 곱하기와 같다
// (CSS 곱하기 background-blend-mode는 background-clip: text와 함께 쓰면 Chrome이 무시한다).
// 겹치면 평균 63% 밝기가 되므로 질감을 켤 때는 색을 그만큼 밝게 잡는다.
function titleFill(color: string, texture: boolean): CSSProperties {
  if (!texture) return { color };
  return {
    color: "transparent",
    backgroundColor: color,
    // 위는 조금 밝고 아래는 조금 어둡게 해서 무게를 아래에 둔다
    backgroundImage: `linear-gradient(180deg, rgba(255,255,255,0.1), rgba(0,0,0,0.25)), url(${TITLE_TEXTURE})`,
    backgroundSize: "100% 100%, 3.2em 3.2em",
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
  };
}

// 대문자 모드: 글자 상자를 대문자 꼭대기(cap)부터 글자 바닥(alphabetic baseline)까지로 잘라 낸다 (text-box-trim).
// 그래야 보이지 않는 선이 정확히 글자 바닥에 붙고, 세로로 늘려도 위아래 빈자리가 같이 늘지 않는다.
// 지원하지 않는 브라우저(지금은 Firefox)에서는 자르지 않고 기존 줄 높이로 둔다.
const CAN_TRIM = typeof CSS !== "undefined" && CSS.supports("text-box", "trim-both cap alphabetic");
const OVERSHOOT = 0.03; // O·S처럼 둥근 글자가 대문자 높이·바닥을 살짝 넘는 만큼 (em). 선에 잘리지 않게 둔다

export default function OpeningTitle({ ref }: { ref: Ref<HTMLDivElement> }) {
  const color = useLab((s) => s.titleColor);
  const texture = useLab((s) => s.titleTexture);
  const size = useLab((s) => s.titleSize);
  const stretch = useLab((s) => s.titleStretch);
  const upper = useLab((s) => s.titleUpper);
  const font = TITLE_FONTS[useLab((s) => s.titleFont)];
  const trim = upper && CAN_TRIM;

  return (
    <div
      className="overflow-hidden px-[0.5em]"
      style={{
        fontSize: `calc(min(16vh, 11vw) * ${size})`,
        // 글꼴은 여기서 정해 아래 줄의 cap 단위(대문자 높이)도 같은 글꼴 기준이 되게 한다
        fontFamily: font.family,
        fontWeight: font.weight,
        fontStyle: font.style,
        letterSpacing: font.tracking,
        padding: trim
          ? `${OVERSHOOT * stretch}em 0.5em`
          : `0 0.5em ${DESCENT_PAD * stretch}em`,
      }}
    >
      {/* gsap이 움직이는 줄. 세로로 늘린 글자는 레이아웃 높이가 그대로라 높이를 직접 준다 (그래야 yPercent가 늘린 높이 기준) */}
      <div
        ref={ref}
        // 글자 속을 비우면 text-shadow가 글자 안으로 비치므로, 그림자는 filter로 글자 바깥에만 둔다
        style={{
          height: trim ? `calc(1cap * ${stretch})` : `${LINE_HEIGHT * stretch}em`,
          filter: "drop-shadow(0 3px 14px rgba(0,0,0,0.55))",
        }}
      >
        {/* 세로 길이: 글자를 위에서부터 아래로 늘린다 (scaleY). 가로 폭과 글자 간격은 그대로다 */}
        <div
          className="whitespace-nowrap"
          style={{
            ...titleFill(color, texture),
            lineHeight: LINE_HEIGHT,
            textTransform: upper ? "uppercase" : undefined,
            // React의 CSS 타입에 아직 text-box가 없다
            ...(trim ? ({ textBox: "trim-both cap alphabetic" } as CSSProperties) : null),
            transform: stretch === 1 ? undefined : `scaleY(${stretch})`,
            transformOrigin: "top",
          }}
        >
          {HOME_COPY.title.serif} {HOME_COPY.title.sans}
        </div>
      </div>
    </div>
  );
}
