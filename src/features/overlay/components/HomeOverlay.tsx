import { useEffect, useState } from "react";
import { cn } from "@/shared/utils";
import { homeMotion, resetHomeMotion } from "@/shared/utils/homeMotion";
import { useLab } from "@/features/lab/store";
import { ABOUT_COPY, HOME_COPY } from "../content";
import { CornerShade, StatusItems } from "./StatusCorner";
import { replayIntro } from "@/features/intro/replay";

// 홈(첫 화면): 3D 책상이 화면 아래쪽 가운데에 한 덩어리로 놓이고(카메라 store.scene.home*),
// 소개·제목·버튼은 그 위 하늘·숲 띠에 가운데로 둔다. 책상과 글 사이에 여백이 생겨 장면과 글이 섞이지 않는다 (11-25).
// 제목은 오프닝 시네마틱과 같은 Bebas Neue 대문자라, 오프닝 제목이 잠긴 뒤 같은 글꼴로 위에 다시 놓인다.
// 늘 마운트해 두고 data-home으로 등장·퇴장만 바꾼다 (index.css의 .home-root). 그래서 떠날 때도 애니메이션이 보인다.
//   pre: 인트로 중 (아래에서 올라올 준비) · in: 보임 · out: 다른 화면으로 떠남 (위로 빠짐)

interface HomeOverlayProps {
  phase: "pre" | "in" | "out";
  onProjects: () => void;
  onExplore: () => void;
}

// 제목 글꼴: serif = Instrument Serif 이탤릭 (11-26 테스트), display = 오프닝과 같은 Bebas Neue 대문자.
// 실험실(?lab) "오프닝 제목 > 홈 제목 글꼴"에서 바꿔 본다 (기본값은 lab/store.ts의 homeTitleFont). 홈 제목(h1)과 About 제목(h2)이 같이 바뀐다.
const TITLE_FONTS = {
  serif: {
    h1: "font-serif italic text-[clamp(64px,7.4vw,140px)] leading-[0.95] tracking-[-0.01em]",
    h2: "font-serif italic text-[clamp(54px,5.4vw,104px)] leading-[0.95] tracking-[-0.01em]",
  },
  display: {
    h1: "font-display uppercase text-[clamp(56px,6.2vw,118px)] leading-[0.92] tracking-[0.01em]",
    h2: "font-display uppercase text-[clamp(48px,4.6vw,88px)] leading-[0.92] tracking-[0.01em]",
  },
};

// 글자를 한 자씩 나눠 굴리는 글씨 (.home-cta-char). 보이는 글자는 장식이라 읽기는 버튼의 aria-label로 한다
function RollText({ text }: { text: string }) {
  return (
    <span className="home-cta-roll" aria-hidden>
      {[...text].map((ch, i) => {
        const c = ch === " " ? "\u00a0" : ch;
        return (
          <span key={i} className="home-cta-char" data-ch={c} style={{ "--c": i } as React.CSSProperties}>
            {c}
          </span>
        );
      })}
    </span>
  );
}

// 등장 순서 (--i)
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

export default function HomeOverlay({
  phase,
  onProjects,
  onExplore,
}: HomeOverlayProps) {
  const titleFont = TITLE_FONTS[useLab((s) => s.homeTitleFont)];
  const [about, setAbout] = useState(false);
  const visible = phase === "in";

  // 화면을 떠나면 열려 있던 About·소리 패널을 닫는다 (다시 오면 처음 모습)
  const leave = (go: () => void) => () => {
    resetHomeMotion();
    setAbout(false);
    go();
  };

  useEffect(() => {
    if (!about) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAbout(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [about]);

  // Projects·View projects에 올리면 카메라가 맥북 쪽으로 조금 다가간다 (homeMotion.focus).
  // 11-26: Explore에 올리면 시야가 넓어지던 움직임(open)은 뺐다. 카메라 반응은 Projects에만 둔다
  // 12-03: 터치 탭에도 pointerenter·focus가 오므로 마우스(펜)로 올렸을 때와 키보드 포커스(:focus-visible)일 때만 다가간다
  const hover = () => ({
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType !== "touch") homeMotion.focus = 1;
    },
    onPointerLeave: () => (homeMotion.focus = 0),
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(":focus-visible")) homeMotion.focus = 1;
    },
    onBlur: () => (homeMotion.focus = 0),
  });

  return (
    <div
      className="home-root absolute inset-0 pointer-events-none text-[#ececec] font-pretendard"
      data-home={phase}
      aria-hidden={!visible}
    >
      {/* 가독성: 위(글 자리)에서 아래로 옅어지는 어둠. 책상까지는 내려오지 않는다. backdrop-filter는 쓰지 않는다 */}
      <div className="home-scrim absolute inset-x-0 top-0 h-[52%] bg-[linear-gradient(180deg,rgba(4,5,9,0.72)_0%,rgba(4,5,9,0.42)_45%,rgba(4,5,9,0)_100%)]" />
      {/* 아래: 하단 줄 뒤. 휴대폰에서는 설명·버튼도 아래에 있어서 더 높고 진하게 */}
      <div className="home-scrim absolute inset-x-0 bottom-0 h-[44%] bg-[linear-gradient(0deg,rgba(4,5,9,0.88)_0%,rgba(4,5,9,0.6)_45%,rgba(4,5,9,0)_100%)] md:h-40 md:bg-[linear-gradient(0deg,rgba(4,5,9,0.6),rgba(4,5,9,0))]" />
      {/* 하단 왼쪽(시간·소리 아이콘) 뒤 그늘 (StatusCorner.tsx, 탐험 화면과 같다) */}
      <CornerShade className="home-scrim" />

      {/* 상단 네비 */}
      <header className="absolute inset-x-0 top-0 flex items-center justify-between px-6 pt-7 md:px-10">
        {/* 로고: 누르면 홈(제목 화면)으로. About이 열려 있으면 닫는다 */}
        <button
          className="home-reveal pointer-events-auto flex cursor-pointer items-baseline gap-1.5"
          style={order(0)}
          aria-label="Home"
          onClick={() => setAbout(false)}
        >
          {/* 이름과 단어는 같은 Pretendard로 맞춘다 (세리프에서는 "1"이 "l"처럼 보인다). 굵기와 색으로만 나눈다 */}
          <span className="text-[19px] font-semibold leading-none tracking-tight">
            {HOME_COPY.brand.name}
          </span>
          <span className="text-[19px] leading-none tracking-tight text-[#b5b5b5]">
            {HOME_COPY.brand.word}
          </span>
        </button>

        {/* 11-26 순서: Home · About · Projects · Explore · Intro.
            Home·About은 이 화면 안에서 제목 ↔ 소개를 바꾸고, Projects·Explore는 다른 화면으로, Intro는 오프닝 연출을 다시 본다 */}
        <nav
          className="home-reveal hidden items-center gap-8 text-[15px] text-[#c9c9c9] sm:flex"
          style={order(1)}
        >
          <button
            className="home-link pointer-events-auto cursor-pointer hover:text-white"
            aria-current={!about}
            onClick={() => setAbout(false)}
          >
            Home
          </button>
          <button
            className="home-link pointer-events-auto cursor-pointer hover:text-white"
            aria-current={about}
            onClick={() => setAbout(true)}
          >
            About
          </button>
          <button
            className="home-link pointer-events-auto cursor-pointer hover:text-white"
            onClick={leave(onProjects)}
            {...hover()}
          >
            Projects
          </button>
          <button
            className="home-link pointer-events-auto cursor-pointer hover:text-white"
            onClick={leave(onExplore)}
          >
            Explore
          </button>
          <button
            className="home-link pointer-events-auto cursor-pointer hover:text-white"
            onClick={leave(replayIntro)}
          >
            Intro
          </button>
        </nav>
      </header>

      {/* 소개: 위쪽 가운데 (About을 열면 같은 자리에서 바뀐다).
          좁은 화면(휴대폰)에서는 제목만 위에 두고 설명·버튼은 아래로 내린다 (가운데는 책상, 버튼은 엄지 닿는 곳) */}
      <section
        className="absolute inset-x-0 top-[max(92px,10.5vh)] bottom-[88px] mx-auto flex max-w-[760px] flex-col items-center justify-between px-6 text-center md:bottom-auto md:justify-start"
        data-home={about ? "out" : "in"}
      >
        <div className="flex flex-col items-center">
          <p
            className="home-reveal mb-3 md:mb-4 flex items-center gap-3 font-roboto text-[11px] uppercase tracking-[0.32em] text-[#a3a3a3]"
            style={order(2)}
          >
            {/* <span className="h-px w-8 bg-[#a3a3a3]" /> */}
            {HOME_COPY.eyebrow}
            {/* <span className="h-px w-8 bg-[#a3a3a3]" /> */}
          </p>
          <h1
            className={cn(
              "home-reveal mb-4 md:mb-5 text-[#f2f0ec]",
              titleFont.h1,
            )}
            style={order(3)}
          >
            {HOME_COPY.title.serif} {HOME_COPY.title.sans}
          </h1>
        </div>
        <div className="flex flex-col items-center">
          {/* 휴대폰(md 미만)에서는 설명을 띄우지 않는다 (11-26). 제목 아래에 버튼만 둔다 */}
          <p
            className="home-reveal mb-7 hidden max-w-[560px] text-[16px] leading-relaxed md:block text-[#cfcfcf] [text-shadow:0_1px_12px_rgba(0,0,0,0.6)] whitespace-pre-line"
            style={order(4)}
          >
            {HOME_COPY.description}
          </p>
          <div
            className="home-reveal flex flex-col items-center gap-5 sm:flex-row sm:gap-8"
            style={order(5)}
          >
            {/* 11-28: 호버하면 배경(::before)·글자 색이 뒤집히고, 글자가 한 자씩 위로 굴러 같은 글자로 바뀐다 (index.css의 .home-cta) */}
            <button
              className="home-cta pointer-events-auto cursor-pointer rounded-full border border-[#f2f0ec] bg-[#f2f0ec] px-7 py-3.5 text-[15px] font-medium text-[#111] hover:text-[#f2f0ec] focus-visible:text-[#f2f0ec]"
              onClick={leave(onProjects)}
              aria-label={HOME_COPY.primary}
              {...hover()}
            >
              <RollText text={HOME_COPY.primary} />
            </button>
            <button
              className="home-link pointer-events-auto cursor-pointer text-[15px] text-[#d4d4d4] hover:text-white"
              onClick={leave(onExplore)}
            >
              {HOME_COPY.secondary} <span aria-hidden>→</span>
            </button>
          </div>
        </div>
      </section>

      {/* About 패널: 같은 위쪽 띠에 두 칸 (왼쪽 제목·소개, 오른쪽 항목·링크). 세로로 쌓으면 책상을 덮어서 옆으로 펼친다.
          휴대폰에서는 소개 화면처럼 제목만 위에 두고 나머지는 아래로 내린다 (md:contents로 넓은 화면에서는 두 칸 격자에 들어간다) */}
      <section
        className="absolute inset-x-0 top-[max(92px,10.5vh)] bottom-[88px] mx-auto flex max-w-[980px] flex-col justify-between px-6 md:bottom-auto md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:content-start md:gap-x-14"
        data-home={about && visible ? "in" : "pre"}
      >
        <h2
          className={cn(
            "home-reveal mb-4 md:col-start-1 md:row-start-1 md:mb-5 text-[#f2f0ec]",
            titleFont.h2,
          )}
          style={order(0)}
        >
          {ABOUT_COPY.title.serif} {ABOUT_COPY.title.sans}
        </h2>
        <div className="flex flex-col gap-6 md:contents">
          <p
            className="home-reveal md:col-start-1 md:row-start-2 text-[16px] md:text-[17px] leading-relaxed text-[#dcdcdc] [text-shadow:0_1px_12px_rgba(0,0,0,0.6)]"
            style={order(1)}
          >
            {ABOUT_COPY.lead}
          </p>
          <div className="md:col-start-2 md:row-span-2 md:row-start-1 md:pt-3">
            <ul
              className="home-reveal mb-7 flex flex-col gap-2.5 text-[15px] text-[#bdbdbd]"
              style={order(2)}
            >
              {ABOUT_COPY.points.map((p) => (
                <li key={p} className="flex gap-3">
                  <span className="mt-[11px] h-px w-4 shrink-0 bg-[#8a8a8a]" />
                  {p}
                </li>
              ))}
            </ul>
            <div
              className="home-reveal flex flex-wrap items-center gap-7 text-[15px]"
              style={order(3)}
            >
              {ABOUT_COPY.links.map((l) => (
                <a
                  key={l.label}
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="home-link pointer-events-auto text-[#d4d4d4] hover:text-white"
                >
                  {l.label} <span aria-hidden>↗</span>
                </a>
              ))}
              <button
                className="pointer-events-auto cursor-pointer font-roboto text-[12px] uppercase tracking-[0.2em] text-[#8a8a8a] hover:text-white"
                onClick={() => setAbout(false)}
              >
                close
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 하단 줄 */}
      <footer className="absolute inset-x-0 bottom-0 flex items-center justify-between px-6 pb-7 font-roboto text-[13px] uppercase tracking-[0.22em] text-[#c4c4c4] md:px-10">
        <div
          className="home-reveal relative flex items-center gap-7"
          style={order(6)}
        >
          {/* 시간 · 소리 아이콘 (누르면 음소거, 올리면 빗소리·음악 음량). 탐험 화면과 같다 (StatusCorner.tsx) */}
          <StatusItems />
        </div>
        <span className="home-reveal" style={order(6)}>
          {HOME_COPY.copyright}
        </span>
      </footer>
    </div>
  );
}
