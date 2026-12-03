import { create } from "zustand";
import { PUBLIC_IMAGES } from "@/shared/constants/images";
import { useLab } from "@/features/lab/store";
import { PROJECTS } from "@/features/screen/projects";
import { prepareImpostorImages } from "@/features/screen/utils/ScreenImpostor";
import { TITLE_TEXTURE } from "./constants";

// 인트로 로딩 동안 미리 받아 두는 이미지·글꼴. 3D 모델·텍스처·소리는 three의 로딩 매니저(useProgress)가 따로 센다.
// 이미지는 받기만 하지 않고 디코딩까지 끝내 둔다(img.decode). 그래야 맥북 화면 배경(3000 ~ 3840px)을
// 처음 그리거나 바꿀 때 메인 스레드에서 디코딩하느라 프레임이 끊기지 않는다.
// projects 창 카드 썸네일도 여기서 받는다. 프로젝트 글(public/content/projects)의 이미지·GIF(약 29MB)는 글을 열 때 받는다.

// 제목 돌 질감은 기본으로 쓸 때만 미리 받는다 (11-25부터 기본은 질감 없음. 실험실에서 켜면 그때 받는다)
const IMAGES = [
  ...new Set<string>([
    ...Object.values(PUBLIC_IMAGES),
    ...PROJECTS.map((p) => p.thumbnail).filter(Boolean),
    ...(useLab.getState().titleTexture ? [TITLE_TEXTURE] : []),
  ]),
];
// 화면에 쓰는 글꼴 굵기들. @font-face는 처음 쓰일 때 받으므로 여기서 미리 부른다
const FONTS = [
  '400 16px "Pretendard"',
  '500 16px "Pretendard"',
  '700 16px "Pretendard"',
  'italic 400 16px "Instrument Serif"',
  '400 16px "Bebas Neue"', // 오프닝 제목
  '400 16px "Roboto Mono"',
];

export const useIntroAssets = create(() => ({
  done: 0,
  total: IMAGES.length + FONTS.length + 1, // + 맥북 화면 대체 그림의 비트맵 준비
}));

// 디코딩한 이미지를 잡아 둬서 브라우저가 버리지 않게 한다
const keep: HTMLImageElement[] = [];

function loadImage(src: string) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  keep.push(img);
  // decode를 지원하지 않거나 실패하면 load·error만 기다린다 (없는 파일 하나 때문에 Enter가 영영 안 뜨지 않게)
  return img.decode().catch(
    () =>
      new Promise<void>((resolve) => {
        if (img.complete) return resolve();
        img.onload = img.onerror = () => resolve();
      }),
  );
}

let started = false;
export function startIntroAssets() {
  if (started) return;
  started = true;
  const tick = () => useIntroAssets.setState((s) => ({ done: s.done + 1 }));
  for (const src of IMAGES) loadImage(src).finally(tick);
  for (const font of FONTS) document.fonts.load(font).catch(() => {}).finally(tick);
  // 맥북 화면 대체 그림(ScreenImpostor)이 캔버스에 그릴 비트맵. Enter 직후 첫 프레임에서 배경을 디코딩하느라 끊기지 않게 한다
  prepareImpostorImages().catch(() => {}).finally(tick);
}
