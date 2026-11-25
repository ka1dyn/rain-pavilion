import { useLab, type TitleFont } from "@/features/lab/store";

// 오프닝(Cinematic.tsx)과 제목(OpeningTitle.tsx), 실험실 미리보기(LabTitlePreview.tsx)가 같이 쓰는 값

// 시각(s)은 하드컷 기준. 여기만 고치면 된다
// 전체(도착 6.6s + 홈 오버레이 등장 약 1.2s)가 10초 안에 끝나게 맞췄다
export const INTRO_TIMING = {
  titleIn: 2.2, // 장면만 보여준 뒤 제목이 솟는다
  titleInDuration: 0.9,
  hold: 1.1, // 제목이 다 올라온 뒤 카메라가 멈춰 있는 시간
  move: 4.1, // 홈까지 걸리는 시간. power3로 출발·도착은 부드럽게, 가운데는 빠르게 (속도감)
  titleOutAfter: 1.0, // 카메라가 출발하고 이만큼 뒤에 제목이 잠긴다
  titleOutDuration: 0.6,
  skipIn: 0.5, // 하드컷 순간은 장면만 보이게, Skip은 조금 뒤에
};

// 제목: 장면 디딤돌과 같은 돌 질감(rock_surface)을 색 위에 곱해 글자 속을 채운다. 번지는 빛(glow) 없이 둔탁하게.
// 인트로 로딩 동안 미리 받는다 (assets.ts)
export const TITLE_TEXTURE = "/textures/title/rock_surface.webp";

// 제목 줄이 숨는 자리 (yPercent). 자기 높이의 115%만큼 선 아래(또는 위)로 가면 완전히 가려진다
export const TITLE_HIDDEN = 115;
// 퇴장 방향: "down"은 들어온 선 아래로 다시 잠기고, "up"은 계속 올라가 위로 빠진다
export const titleExitY = () => (useLab.getState().titleExit === "up" ? -TITLE_HIDDEN : TITLE_HIDDEN);

// 제목 글꼴. 기본(11-25 결정)인 Bebas Neue는 직접 제공하고(public/fonts/BebasNeue, font.css) 인트로 로딩 때 미리 불러 둔다 (assets.ts).
// 나머지는 실험실에서 비교만 하므로 실험실을 열 때 받는다 (LabPanel.tsx의 loadTitleFonts. 실제 사이트 로딩에는 끼지 않는다).
// 굵기는 글꼴이 가진 굵기만 쓴다 (없는 굵기를 주면 브라우저가 가짜 굵게를 그린다). 모두 SIL Open Font License.
export const TITLE_FONTS: Record<
  TitleFont,
  { label: string; family: string; weight: number; tracking: string; style?: "italic"; google?: string }
> = {
  pretendard: { label: "Pretendard Bold (이전)", family: '"Pretendard", sans-serif', weight: 700, tracking: "-0.03em" },
  leagueGothic: { label: "League Gothic", family: '"League Gothic", sans-serif', weight: 400, tracking: "0.01em", google: "League+Gothic" },
  antonio: { label: "Antonio Bold", family: '"Antonio", sans-serif', weight: 700, tracking: "0", google: "Antonio:wght@700" },
  bebas: { label: "Bebas Neue (기본)", family: '"Bebas Neue", sans-serif', weight: 400, tracking: "0.01em" },
  sixCaps: { label: "Six Caps", family: '"Six Caps", sans-serif', weight: 400, tracking: "0.02em", google: "Six+Caps" },
  anton: { label: "Anton", family: '"Anton", sans-serif', weight: 400, tracking: "0", google: "Anton" },
  // 홈 제목에 쓰는 세리프 (index.html에서 이미 받는다). 대문자를 끄고 세로 길이 1로 볼 때 원래 모양이다
  instrumentSerif: { label: "Instrument Serif Italic (홈 제목)", family: '"Instrument Serif", serif', weight: 400, tracking: "-0.01em", style: "italic" },
};
