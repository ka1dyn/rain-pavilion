// 인트로 유리 뒤에 비칠 장면 한 장.
// 3D 캔버스가 그린 프레임을 IntroCapture가 이 캔버스에 줄여 복사하고 version을 올린다. RainGlass가 version을 보고 텍스처를 다시 올린다.
// 카메라는 인트로부터 홈 자세라서, 유리가 걷히면 같은 장면이 선명해진다.
export const BACKDROP_WIDTH = 960;

export const introBackdrop = {
  canvas: null as HTMLCanvasElement | null,
  version: 0,
};

export function captureBackdrop(source: HTMLCanvasElement) {
  if (!source.width || !source.height) return;
  const w = Math.min(BACKDROP_WIDTH, source.width);
  const h = Math.round((w * source.height) / source.width);
  let c = introBackdrop.canvas;
  if (!c) c = introBackdrop.canvas = document.createElement("canvas");
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(source, 0, 0, w, h);
  introBackdrop.version++;
}
