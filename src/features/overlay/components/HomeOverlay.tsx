import { useEffect, useState } from "react";
import { cn } from "@/shared/utils";
import { homeMotion, resetHomeMotion } from "@/shared/utils/homeMotion";
import { ABOUT_COPY, HOME_COPY } from "../content";
import RightNav from "./RightNav";
import PopupMenu from "./PopupMenu";
import LocalClock from "./LocalClock";

// 홈(첫 화면): 왼쪽에 소개와 버튼, 오른쪽에는 3D 맥북(카메라 시야 이동으로 오른쪽에 둔다).
// 늘 마운트해 두고 data-home으로 등장·퇴장만 바꾼다 (index.css의 .home-root). 그래서 떠날 때도 애니메이션이 보인다.
//   pre: 인트로 중 (아래에서 올라올 준비) · in: 보임 · out: 다른 화면으로 떠남 (왼쪽으로 빠짐)

interface HomeOverlayProps {
  phase: "pre" | "in" | "out";
  onProjects: () => void;
  onExplore: () => void;
}

// 등장 순서 (--i)
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

export default function HomeOverlay({
  phase,
  onProjects,
  onExplore,
}: HomeOverlayProps) {
  const [about, setAbout] = useState(false);
  const [sound, setSound] = useState(false);
  const visible = phase === "in";

  // 화면을 떠나면 열려 있던 About·소리 패널을 닫는다 (다시 오면 처음 모습)
  const leave = (go: () => void) => () => {
    resetHomeMotion();
    setAbout(false);
    setSound(false);
    go();
  };

  useEffect(() => {
    if (!about) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAbout(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [about]);

  const hover = (key: "focus" | "open") => ({
    onPointerEnter: () => (homeMotion[key] = 1),
    onPointerLeave: () => (homeMotion[key] = 0),
    onFocus: () => (homeMotion[key] = 1),
    onBlur: () => (homeMotion[key] = 0),
  });

  return (
    <div
      className="home-root absolute inset-0 pointer-events-none text-[#ececec] font-pretendard"
      data-home={phase}
      aria-hidden={!visible}
    >
      {/* 가독성: 왼쪽(모바일은 아래)에서 옅어지는 어둠. backdrop-filter는 쓰지 않는다 */}
      <div className="home-scrim absolute inset-0 bg-[linear-gradient(0deg,rgba(4,5,9,0.85)_0%,rgba(4,5,9,0.55)_38%,rgba(4,5,9,0)_62%)] md:bg-[linear-gradient(90deg,rgba(4,5,9,0.78)_0%,rgba(4,5,9,0.5)_30%,rgba(4,5,9,0)_58%)]" />
      <div className="home-scrim absolute inset-x-0 bottom-0 h-40 bg-[linear-gradient(0deg,rgba(4,5,9,0.6),rgba(4,5,9,0))]" />

      {/* 상단 네비 */}
      <header className="absolute inset-x-0 top-0 flex items-center justify-between px-6 pt-7 md:px-10">
        <div className="home-reveal flex items-baseline gap-1.5" style={order(0)}>
          {/* 세리프에서는 "1"이 "l"처럼 보여서 이름은 산세리프로 쓴다 */}
          <span className="text-[19px] font-semibold leading-none tracking-tight">
            {HOME_COPY.brand.name}
          </span>
          <span className="font-serif text-[22px] italic leading-none text-[#b5b5b5]">
            {HOME_COPY.brand.word}
          </span>
        </div>

        <div className="flex items-center gap-8 md:gap-12">
          <nav
            className="home-reveal hidden items-center gap-8 text-[15px] text-[#c9c9c9] sm:flex"
            style={order(1)}
          >
            <button
              className="home-link pointer-events-auto cursor-pointer hover:text-white"
              onClick={leave(onProjects)}
              {...hover("focus")}
            >
              Projects
            </button>
            <button
              className="home-link pointer-events-auto cursor-pointer hover:text-white"
              aria-current={about}
              onClick={() => setAbout((v) => !v)}
            >
              About
            </button>
            <button
              className="home-link pointer-events-auto cursor-pointer hover:text-white"
              onClick={leave(onExplore)}
              {...hover("open")}
            >
              Explore
            </button>
          </nav>
          <div className="home-reveal" style={order(2)}>
            <RightNav className="static" />
          </div>
        </div>
      </header>

      {/* 소개 (About을 열면 같은 자리에서 바뀐다) */}
      <section
        className="absolute inset-x-6 bottom-20 md:inset-x-auto md:bottom-auto md:left-[7vw] md:top-1/2 md:w-[min(560px,40vw)] md:-translate-y-1/2"
        data-home={about ? "out" : "in"}
      >
        <p
          className="home-reveal mb-4 md:mb-6 flex items-center gap-3 font-roboto text-[11px] uppercase tracking-[0.32em] text-[#a3a3a3]"
          style={order(2)}
        >
          <span className="h-px w-8 bg-[#a3a3a3]" />
          {HOME_COPY.eyebrow}
        </p>
        <h1 className="mb-5 md:mb-7 leading-[0.92] tracking-tight">
          <span
            className="home-reveal block font-serif text-[clamp(64px,8.5vw,136px)] italic"
            style={order(3)}
          >
            {HOME_COPY.title.serif}
          </span>
          <span
            className="home-reveal block text-[clamp(52px,7vw,112px)] font-medium"
            style={order(4)}
          >
            {HOME_COPY.title.sans}
          </span>
        </h1>
        <p
          className="home-reveal mb-7 md:mb-10 max-w-[420px] text-[15px] md:text-[16px] leading-relaxed text-[#cfcfcf] [text-shadow:0_1px_12px_rgba(0,0,0,0.5)]"
          style={order(5)}
        >
          {HOME_COPY.description}
        </p>
        <div
          className="home-reveal flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-8"
          style={order(6)}
        >
          <button
            className="pointer-events-auto cursor-pointer rounded-full bg-[#f2f0ec] px-7 py-3.5 text-[15px] font-medium text-[#111] transition-[background-color,transform] duration-300 hover:-translate-y-0.5 hover:bg-white"
            onClick={leave(onProjects)}
            {...hover("focus")}
          >
            {HOME_COPY.primary} <span aria-hidden>↘</span>
          </button>
          <button
            className="home-link pointer-events-auto cursor-pointer text-[15px] text-[#d4d4d4] hover:text-white"
            onClick={leave(onExplore)}
            {...hover("open")}
          >
            {HOME_COPY.secondary} <span aria-hidden>→</span>
          </button>
        </div>
      </section>

      {/* About 패널 */}
      <section
        className="absolute inset-x-6 bottom-28 md:inset-x-auto md:bottom-auto md:left-[7vw] md:top-1/2 md:w-[min(520px,40vw)] md:-translate-y-1/2"
        data-home={about && visible ? "in" : "pre"}
      >
        <h2 className="mb-8 leading-none">
          <span className="home-reveal font-serif text-[clamp(48px,5.5vw,88px)] italic" style={order(0)}>
            {ABOUT_COPY.title.serif}{" "}
          </span>
          <span className="home-reveal text-[clamp(40px,4.6vw,72px)] font-medium" style={order(0)}>
            {ABOUT_COPY.title.sans}
          </span>
        </h2>
        <p className="home-reveal mb-7 text-[17px] leading-relaxed text-[#dcdcdc]" style={order(1)}>
          {ABOUT_COPY.lead}
        </p>
        <ul className="home-reveal mb-9 flex flex-col gap-2.5 text-[15px] text-[#bdbdbd]" style={order(2)}>
          {ABOUT_COPY.points.map((p) => (
            <li key={p} className="flex gap-3">
              <span className="mt-[11px] h-px w-4 shrink-0 bg-[#8a8a8a]" />
              {p}
            </li>
          ))}
        </ul>
        <div className="home-reveal flex flex-wrap items-center gap-7 text-[15px]" style={order(3)}>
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
      </section>

      {/* 하단 줄 */}
      <footer className="absolute inset-x-0 bottom-0 flex items-center justify-between px-6 pb-7 font-roboto text-[11px] uppercase tracking-[0.24em] text-[#8f8f8f] md:px-10">
        <div className="home-reveal relative flex items-center gap-6" style={order(7)}>
          <button
            className={cn(
              "home-link pointer-events-auto cursor-pointer uppercase hover:text-white",
              sound && "text-white",
            )}
            aria-current={sound}
            onClick={() => setSound((v) => !v)}
          >
            sound
          </button>
          {sound && (
            <PopupMenu className="top-0 bottom-auto -translate-y-[calc(100%+16px)] normal-case tracking-normal" />
          )}
          {/* 좁은 화면에서는 위 네비 대신 여기서 About을 연다 */}
          <button
            className="home-link pointer-events-auto cursor-pointer uppercase hover:text-white sm:hidden"
            aria-current={about}
            onClick={() => setAbout((v) => !v)}
          >
            about
          </button>
          <span className="hidden sm:inline">
            <LocalClock /> · {HOME_COPY.weather}
          </span>
        </div>
        <span className="home-reveal" style={order(7)}>
          {HOME_COPY.copyright}
        </span>
      </footer>
    </div>
  );
}
