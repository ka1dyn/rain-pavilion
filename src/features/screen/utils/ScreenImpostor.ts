import { PUBLIC_IMAGES } from "@/shared/constants/images";
import { SCREEN_PX } from "../constants";
import { useBgImageStore, useModalStore, useModalViewStore } from "../stores";
import * as THREE from "three";

// 맥북 화면의 대체 그림.
//
// 맥북 화면은 실제 DOM(2560×1700)을 drei Html로 3D에 겹친 것이라, DOM이 화면에 보이기만 해도
// 브라우저가 매 프레임 창 전체를 직접 합성해야 한다 (DOM이 없으면 캔버스를 그대로 화면에 올리는 빠른 경로를 쓴다).
// 측정: DOM을 숨기기만 해도 GPU 전력이 약 2.3W → 1.3W (blur가 켜져 있으면 4.8W → 1.3W).
// 3D 변환 안의 DOM은 카메라가 움직이거나 내용이 조금만 바뀌어도 다시 그려야 해서 더 비싸다
// (모달을 띄운 채 카메라가 움직이면 약 +1W, 8px 점 하나의 색만 바꿔도 +0.5W).
//
// 그래서 화면 모드(카메라가 화면 앞에 도착한 뒤)가 아니면 DOM을 숨기고, 같은 자리에 이 텍스처를 붙인 평면을 그린다.
// 배경·상단 바·폴더·독은 스토어 상태로 직접 그린다.
// 모달은 화면 모드를 나가는 순간(카메라가 아직 화면 정면에 있을 때) 실제 DOM을 한 번 훑어
// 배경·테두리·이미지·글자를 그림 목록으로 저장해 두고 그대로 그린다 (capture).
// 그 뒤 모달 상태가 바뀌어 목록이 맞지 않으면 모달 틀만 그린다.

const W = 1280; // 텍스처 크기 (화면 DOM의 1/2)
const H = Math.round((W * SCREEN_PX.h) / SCREEN_PX.w);
const S = W / SCREEN_PX.w; // DOM px → 텍스처 px

// Home.tsx의 clamp(…, 100cqh / 1080px, …) 배율. 3D 화면은 높이가 항상 1700이라 상수다.
const FOLDER_SCALE = Math.min(Math.max(SCREEN_PX.h / 1080, 0.6), 1.5);
const DOCK_SCALE = Math.min(Math.max(SCREEN_PX.h / 1080, 0.7), 1.6);
// InfoModal의 scale-[clamp(0.6, 100cqh / 1800px, 1)] (origin-top-left)
const MODAL_SCALE = Math.min(Math.max(SCREEN_PX.h / 1800, 0.6), 1);
const TOP_BAR = 64; // 상단 바 높이 (h-16)

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Item =
  | {
      k: "box";
      r: Rect;
      rad: number;
      fill: string;
      alpha: number;
      clip: Rect;
    }
  | {
      k: "img";
      r: Rect;
      rad: number;
      src: string;
      cover: boolean;
      alpha: number;
      clip: Rect;
    }
  | {
      k: "text";
      x: number;
      y: number;
      text: string;
      font: string;
      color: string;
      alpha: number;
      clip: Rect;
    };

// z: 모달 안에서의 쌓임 순서 (position + z-index). 같은 z끼리는 DOM 순서대로 그린다
type Placed = Item & { z: number };

interface ModalSnapshot {
  z: number;
  r: Rect;
  rad: number;
  items: Placed[];
}

interface Snapshot {
  sig: string;
  modals: ModalSnapshot[];
}

// 캔버스에 그리는 그림은 미리 디코딩한 비트맵(ImageBitmap)으로 둔다 (12-03).
// <img>를 그대로 drawImage하면 브라우저가 디코딩을 미뤄 두었다가 처음 그리는 순간 메인 스레드에서 푼다.
// 배경(3840px)은 그 디코딩·래스터가 CPU 4배 감속에서 약 230ms라, Enter 직후 첫 프레임이 끊겼다 (Playwright trace).
// createImageBitmap은 메인 스레드 밖에서 디코딩하고, 텍스처(W×H)보다 큰 그림은 이때 줄여 둔다 (메모리도 작다).
// 지원하지 않거나 실패하면(SVG 등) <img>를 그대로 쓴다.
type Drawable = ImageBitmap | HTMLImageElement;
interface Entry {
  ready: Drawable | null;
  promise: Promise<void>;
  waiting: Set<() => void>;
}
const images = new Map<string, Entry>();

async function toBitmap(img: HTMLImageElement): Promise<Drawable> {
  if (typeof createImageBitmap !== "function") return img;
  const { naturalWidth: nw, naturalHeight: nh } = img;
  // 캔버스 전체를 덮어도(cover) 1:1 이상이 되는 크기까지만 줄인다
  const k = Math.min(1, Math.max(W / nw, H / nh));
  try {
    if (k < 1)
      return await createImageBitmap(img, {
        resizeWidth: Math.round(nw * k),
        resizeHeight: Math.round(nh * k),
        resizeQuality: "high",
      });
    return await createImageBitmap(img);
  } catch {
    try {
      return await createImageBitmap(img); // 크기 옵션을 모르는 브라우저
    } catch {
      return img;
    }
  }
}

function entry(src: string) {
  let e = images.get(src);
  if (!e) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    const created: Entry = { ready: null, promise: Promise.resolve(), waiting: new Set() };
    created.promise = img
      .decode()
      .then(() => toBitmap(img))
      .catch(() => (img.complete && img.naturalWidth > 0 ? img : null))
      .then((d) => {
        created.ready = d;
        for (const cb of created.waiting) cb();
        created.waiting.clear();
      });
    images.set(src, created);
    e = created;
  }
  return e;
}

function image(src: string, onLoad: () => void) {
  const e = entry(src);
  if (!e.ready) e.waiting.add(onLoad);
  return e.ready;
}

const sizeOf = (d: Drawable) =>
  d instanceof HTMLImageElement ? [d.naturalWidth, d.naturalHeight] : [d.width, d.height];

/** 인트로 로딩에서 부른다: 처음 보이는 대체 그림의 그림들(지금 배경, 로고, 폴더, dive, 독 썸네일)을 비트맵으로 준비한다 */
export function prepareImpostorImages() {
  return Promise.all(
    [
      useBgImageStore.getState().path,
      PUBLIC_IMAGES.LOGO,
      PUBLIC_IMAGES.FOLDER,
      PUBLIC_IMAGES.DIVE,
      PUBLIC_IMAGES.DOG_THUMBNAIL,
      PUBLIC_IMAGES.BIKE_THUMBNAIL,
      PUBLIC_IMAGES.CITY_THUMBNAIL,
    ].map((src) => entry(src).promise),
  ).then(() => {});
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | [number, number, number, number],
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// object-fit: cover
function drawCover(
  ctx: CanvasRenderingContext2D,
  img: Drawable,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const [iw, ih] = sizeOf(img);
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(
    img,
    (iw - sw) / 2,
    (ih - sh) / 2,
    sw,
    sh,
    x,
    y,
    w,
    h,
  );
}

const intersect = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x),
    h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y),
  };
};

// "rgba(0, 0, 0, 0)" 같은 계산된 색의 알파
const colorAlpha = (c: string) => {
  if (!c || c === "transparent") return 0;
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return 1;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  return parts.length >= 4 ? parseFloat(parts[3]) : 1;
};

// 같은 출처 이미지만 그린다 (다른 출처 이미지를 그리면 캔버스가 오염되어 텍스처로 올릴 수 없다)
const sameOrigin = (src: string) => {
  try {
    return new URL(src, location.href).origin === location.origin;
  } catch {
    return false;
  }
};

// 그림 목록이 지금 모달 상태와 맞는지 확인하는 서명
function modalSignature() {
  const modals = useModalStore.getState().modals;
  const { rects, scrolls } = useModalViewStore.getState();
  return JSON.stringify(
    Object.values(modals)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((m) => {
        const r = rects[m.name];
        return [
          m.name,
          m.zIndex,
          m.isFull,
          m.isDown,
          m.isClosing,
          m.contentPath,
          r && [r.x, r.y, r.width, r.height].map(Math.round),
          Math.round(scrolls[m.name] ?? 0),
        ];
      }),
  );
}

export class ScreenImpostor {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;
  private dirty = true;
  private snapshot: Snapshot | null = null;
  private readonly unsubscribe: (() => void)[];

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    // 색 변환 없이 그대로 내보낸다 (DOM과 같은 sRGB 값이 화면에 나온다)
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.anisotropy = 4;

    const mark = () => (this.dirty = true);
    this.mark = mark;
    this.unsubscribe = [
      useBgImageStore.subscribe(mark),
      useModalStore.subscribe(mark),
      useModalViewStore.subscribe(mark),
    ];
  }

  private readonly mark: () => void;

  /** 상태가 바뀌었을 때만 다시 그린다. 대체 그림이 보일 때만 부르면 된다. */
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
    this.texture.needsUpdate = true;
  }

  /**
   * 화면 DOM의 모달을 훑어 그림 목록으로 저장한다.
   * 화면 정면에서 볼 때 불러야 한다 (화면에 보이는 위치를 DOM 좌표로 되돌리므로, 비스듬하면 어긋난다).
   * root는 2560×1700 화면 내용의 최상위 요소, DOM이 보이는 상태여야 한다.
   */
  capture(root: HTMLElement) {
    const rr = root.getBoundingClientRect();
    if (rr.width < 1 || rr.height < 1) return;
    const fx = SCREEN_PX.w / rr.width;
    const fy = SCREEN_PX.h / rr.height;
    const map = (r: DOMRectReadOnly): Rect => ({
      x: (r.left - rr.left) * fx,
      y: (r.top - rr.top) * fy,
      w: r.width * fx,
      h: r.height * fy,
    });
    // 글자를 줄 너비에 맞춰 나눌 때 쓰는 측정용 캔버스
    const measure = this.ctx;
    const range = document.createRange();

    const modals: ModalSnapshot[] = [];
    root
      .querySelectorAll<HTMLElement>("[data-impostor-modal]")
      .forEach((modalEl) => {
        const mcs = getComputedStyle(modalEl);
        const mr = map(modalEl.getBoundingClientRect());
        if (mr.w < 1 || mr.h < 1 || mcs.visibility === "hidden") return;
        const scale = mcs.scale === "none" ? 1 : parseFloat(mcs.scale) || 1;
        const items: Placed[] = [];
        let z = 0; // walk 중인 요소의 쌓임 순서

        const pushBorders = (cs: CSSStyleDeclaration, r: Rect, a: number, clip: Rect) => {
          const sides: [number, string, Rect][] = [
            [parseFloat(cs.borderTopWidth), cs.borderTopColor, { x: r.x, y: r.y, w: r.w, h: 0 }],
            [parseFloat(cs.borderBottomWidth), cs.borderBottomColor, { x: r.x, y: r.y + r.h, w: r.w, h: 0 }],
            [parseFloat(cs.borderLeftWidth), cs.borderLeftColor, { x: r.x, y: r.y, w: 0, h: r.h }],
            [parseFloat(cs.borderRightWidth), cs.borderRightColor, { x: r.x + r.w, y: r.y, w: 0, h: r.h }],
          ];
          for (const [bw, color, side] of sides) {
            if (!(bw > 0) || colorAlpha(color) <= 0) continue;
            const t = bw * scale;
            const box =
              side.w === 0
                ? { x: side.x === r.x ? r.x : r.x + r.w - t, y: r.y, w: t, h: r.h }
                : { x: r.x, y: side.y === r.y ? r.y : r.y + r.h - t, w: r.w, h: t };
            items.push({ k: "box", r: box, rad: 0, fill: color, alpha: a, clip, z });
          }
        };

        const walk = (el: Element, clip: Rect, alpha: number) => {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") return;
          // z-index가 있는 위치 지정 요소는 그 자손까지 그 순서로 그린다 (예: 신호등 버튼 z-15)
          const parentZ = z;
          if (cs.position !== "static" && cs.zIndex !== "auto") z = parseInt(cs.zIndex) || 0;
          walkInner(el, cs, clip, alpha);
          z = parentZ;
        };

        const walkInner = (el: Element, cs: CSSStyleDeclaration, clip: Rect, alpha: number) => {
          const a = alpha * (parseFloat(cs.opacity) || 0);
          if (a <= 0.01) return;
          // 아이콘(svg)은 크기가 작아 건너뛴다
          if (el instanceof SVGElement) return;
          const r = map(el.getBoundingClientRect());
          const rad = (parseFloat(cs.borderTopLeftRadius) || 0) * scale;

          if (colorAlpha(cs.backgroundColor) > 0)
            items.push({ k: "box", r, rad, fill: cs.backgroundColor, alpha: a, clip, z });
          if (el !== modalEl) pushBorders(cs, r, a, clip);

          if (el instanceof HTMLImageElement) {
            const src = el.currentSrc || el.src;
            if (src && sameOrigin(src))
              items.push({ k: "img", r, rad, src, cover: cs.objectFit === "cover", alpha: a, clip, z });
            return;
          }

          const inner =
            cs.overflowX !== "visible" || cs.overflowY !== "visible"
              ? intersect(clip, r)
              : clip;
          if (inner.w <= 0 || inner.h <= 0) return;

          el.childNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              walk(node as Element, inner, a);
              return;
            }
            if (node.nodeType !== Node.TEXT_NODE) return;
            const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
            if (!text) return;
            range.selectNodeContents(node);
            const lines = [...range.getClientRects()]
              .filter((lr) => lr.width > 0 && lr.height > 0)
              .map(map);
            if (!lines.length) return;
            const size = (parseFloat(cs.fontSize) || 16) * scale;
            const font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
            const push = (t: string, lr: Rect) =>
              items.push({ k: "text", x: lr.x, y: lr.y + lr.h / 2, text: t, font, color: cs.color, alpha: a, clip: inner, z });
            if (lines.length === 1) {
              push(text, lines[0]);
              return;
            }
            // 여러 줄: 단어를 줄 너비만큼 채워 나눈다 (브라우저 줄바꿈과 대체로 같다)
            measure.save();
            measure.setTransform(1, 0, 0, 1, 0, 0);
            measure.font = font;
            const words = text.split(" ");
            let wi = 0;
            lines.forEach((lr, li) => {
              let line = "";
              while (wi < words.length) {
                const next = line ? `${line} ${words[wi]}` : words[wi];
                if (line && li < lines.length - 1 && measure.measureText(next).width > lr.w * 1.02) break;
                line = next;
                wi++;
              }
              if (line) push(line, lr);
            });
            measure.restore();
          });
        };

        walk(modalEl, mr, 1);
        modals.push({
          z: parseInt(mcs.zIndex) || 0,
          r: mr,
          rad: (parseFloat(mcs.borderTopLeftRadius) || 0) * scale,
          // 쌓임 순서대로 (Array.sort는 안정 정렬이라 같은 z는 DOM 순서가 유지된다)
          items: items.sort((a, b) => a.z - b.z),
        });
      });

    this.snapshot = { sig: modalSignature(), modals };
    this.dirty = true;
  }

  private draw() {
    const { ctx, mark } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    // 모서리 밖은 화면 뒤 페이지 배경색 (App.tsx)
    ctx.fillStyle = "#010203";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    // 이후는 DOM px 좌표로 그린다
    ctx.scale(S, S);
    const w = SCREEN_PX.w;
    const h = SCREEN_PX.h;
    roundRect(ctx, 0, 0, w, h, 26); // rounded-4xl
    ctx.clip();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);

    // 배경 이미지 (opacity-60)
    const bg = image(useBgImageStore.getState().path, mark);
    if (bg) {
      ctx.globalAlpha = 0.6;
      drawCover(ctx, bg, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // 상단 바 (h-16, bg-gray-500/60)
    ctx.fillStyle = "rgba(106, 114, 130, 0.6)";
    ctx.fillRect(0, 0, w, TOP_BAR);
    const logo = image(PUBLIC_IMAGES.LOGO, mark);
    if (logo)
      ctx.drawImage(
        logo,
        16,
        0,
        (TOP_BAR * sizeOf(logo)[0]) / sizeOf(logo)[1],
        TOP_BAR,
      );

    // 폴더 두 개 (right-5 top-25 w-40, 오른쪽 위 기준 배율)
    const folder = image(PUBLIC_IMAGES.FOLDER, mark);
    ctx.save();
    ctx.translate(w - 20, 100);
    ctx.scale(FOLDER_SCALE, FOLDER_SCALE);
    ["about_me", "projects"].forEach((name, i) => {
      const top = i * 134; // 아이콘 칸 92 + 이름 + 간격 20
      if (folder) {
        const [fw, fhh] = sizeOf(folder);
        const fh = (80 * fhh) / fw;
        ctx.drawImage(folder, -120, top + (92 - fh) / 2, 80, fh);
      }
      ctx.fillStyle = "#fff";
      ctx.font = "18px Pretendard, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(name, -80, top + 112);
    });
    ctx.restore();

    // Dive 아이콘 (DiveIcon.tsx: right-5 bottom-8 w-40, 오른쪽 아래 기준 배율). 대체 그림은 dive 중에 쓰지 않으니 늘 dive 모양
    ctx.save();
    ctx.translate(w - 20, h - 32);
    ctx.scale(FOLDER_SCALE, FOLDER_SCALE);
    const dive = image(PUBLIC_IMAGES.DIVE, mark);
    if (dive) ctx.drawImage(dive, -117.5, -105.5, 75, 75); // 아이콘 칸 92 안 가운데 (size-[75px])
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.font = `${18 * FOLDER_SCALE}px Pretendard, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("dive", w - 20 - 80 * FOLDER_SCALE, h - 32 - 4 * FOLDER_SCALE);

    // 열린 창: 그림 목록이 지금 상태와 맞으면 그대로, 아니면 틀만
    const modals = Object.values(useModalStore.getState().modals);
    const snap = this.snapshot;
    if (snap && snap.sig === modalSignature()) this.drawSnapshot(snap);
    else this.drawModalFrames();

    // 독 (아래 가운데 기준 배율): 배경 3개 썸네일 + 열린 창 아이콘
    const dockW =
      16 * 2 + 64 * 3 + 24 * 2 + (modals.length ? 50 : 0) + modals.length * 88;
    ctx.save();
    ctx.translate(w / 2, h);
    ctx.scale(DOCK_SCALE, DOCK_SCALE);
    ctx.fillStyle = "rgba(106, 114, 130, 0.5)";
    roundRect(ctx, -20, -108, 40, 80, [20, 20, 0, 0]); // 접기 버튼
    ctx.fill();
    roundRect(ctx, -dockW / 2, -88, dockW, 88, [16, 16, 0, 0]);
    ctx.fill();
    [
      PUBLIC_IMAGES.DOG_THUMBNAIL,
      PUBLIC_IMAGES.BIKE_THUMBNAIL,
      PUBLIC_IMAGES.CITY_THUMBNAIL,
    ].forEach((src, i) => {
      const thumb = image(src, mark);
      const x = -dockW / 2 + 16 + i * 88;
      ctx.save();
      roundRect(ctx, x, -80, 64, 64, 12);
      ctx.clip();
      if (thumb) drawCover(ctx, thumb, x, -80, 64, 64);
      ctx.restore();
    });
    // 열린 창 아이콘 (ModalDockItem: size-16 rounded-xl bg-white, 가운데 이름 16px, 열려 있으면 아래 점)
    modals.forEach((m, i) => {
      const x = -dockW / 2 + 16 + 3 * 88 + 26 + i * 88;
      ctx.fillStyle = "#fff";
      roundRect(ctx, x, -80, 64, 64, 12);
      ctx.fill();
      ctx.fillStyle = "#000";
      ctx.font = "16px Pretendard, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const words = m.name.replace("_", " ").split(" ");
      const lines = ctx.measureText(words.join(" ")).width > 56 ? words : [words.join(" ")];
      lines.forEach((line, li) =>
        ctx.fillText(line, x + 32, -48 + (li - (lines.length - 1) / 2) * 20),
      );
      if (!m.isDown) {
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x + 32, -5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();

    ctx.restore();
  }

  // 저장해 둔 그림 목록으로 모달을 그린다
  private drawSnapshot(snap: Snapshot) {
    const { ctx, mark } = this;
    [...snap.modals]
      .sort((a, b) => a.z - b.z)
      .forEach((m) => {
        ctx.save();
        // 그림자 대신 얇은 어두운 테두리 (shadow-2xl을 흉내)
        ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
        roundRect(ctx, m.r.x - 2, m.r.y + 4, m.r.w + 4, m.r.h + 4, m.rad + 2);
        ctx.fill();
        roundRect(ctx, m.r.x, m.r.y, m.r.w, m.r.h, m.rad);
        ctx.clip();
        for (const it of m.items) {
          if (it.clip.w <= 0 || it.clip.h <= 0) continue;
          ctx.save();
          ctx.beginPath();
          ctx.rect(it.clip.x, it.clip.y, it.clip.w, it.clip.h);
          ctx.clip();
          ctx.globalAlpha = it.alpha;
          if (it.k === "box") {
            ctx.fillStyle = it.fill;
            if (it.rad > 0) {
              // rounded-full은 반지름이 매우 크게 계산되므로 크기의 절반으로 자른다
              roundRect(ctx, it.r.x, it.r.y, it.r.w, it.r.h, Math.min(it.rad, it.r.w / 2, it.r.h / 2));
              ctx.fill();
            } else ctx.fillRect(it.r.x, it.r.y, it.r.w, it.r.h);
          } else if (it.k === "img") {
            const img = image(it.src, mark);
            if (img) {
              if (it.rad > 0) {
                roundRect(ctx, it.r.x, it.r.y, it.r.w, it.r.h, Math.min(it.rad, it.r.w / 2, it.r.h / 2));
                ctx.clip();
              }
              if (it.cover) drawCover(ctx, img, it.r.x, it.r.y, it.r.w, it.r.h);
              else ctx.drawImage(img, it.r.x, it.r.y, it.r.w, it.r.h);
            }
          } else {
            ctx.font = it.font;
            ctx.fillStyle = it.color;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(it.text, it.x, it.y);
          }
          ctx.restore();
        }
        ctx.restore();
      });
  }

  // 그림 목록이 없을 때: InfoModal의 틀(제목 줄, 신호등, 사이드바, 머리 줄)과 옅은 본문 줄
  private drawModalFrames() {
    const { ctx } = this;
    const w = SCREEN_PX.w;
    const h = SCREEN_PX.h;
    const modals = Object.values(useModalStore.getState().modals);
    const rects = useModalViewStore.getState().rects;
    [...modals]
      .sort((a, b) => a.zIndex - b.zIndex)
      .forEach((m) => {
        if (m.isDown) return;
        const r = rects[m.name];
        const sc = m.isFull ? 1 : MODAL_SCALE;
        const x = m.isFull ? 0 : (r?.x ?? 0);
        const y = m.isFull ? TOP_BAR : (r?.y ?? 0);
        const mw = m.isFull ? w : (r?.width ?? 1000) * sc;
        const mh = m.isFull ? h - TOP_BAR : (r?.height ?? 600) * sc;
        const nav = m.name === "projects";
        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
        roundRect(ctx, x - 2, y + 4, mw + 4, mh + 4, 10);
        ctx.fill();
        roundRect(ctx, x, y, mw, mh, m.isFull ? 0 : 8 * sc);
        ctx.clip();
        ctx.translate(x, y);
        ctx.scale(sc, sc);
        const lw = mw / sc;
        const lh = mh / sc;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, lw, lh);
        // 사이드바 (projects): w-75, bg-[#d6d6d6]/80, 오른쪽 테두리
        const side = nav ? 300 : 0;
        if (nav) {
          ctx.fillStyle = "#dedede";
          ctx.fillRect(0, 0, side, lh);
          ctx.fillStyle = "#cecece";
          ctx.fillRect(side - 2, 0, 2, lh);
          ctx.fillStyle = "#b9b9b9";
          for (let i = 0; i < 4; i++) ctx.fillRect(40, 130 + i * 56, 180, 16);
        }
        // 머리 줄: h-23, bg-[#f0f0f0], 아래 테두리, 제목
        ctx.fillStyle = "#f0f0f0";
        ctx.fillRect(side, 0, lw - side, 92);
        ctx.fillStyle = "#e5e5e5";
        ctx.fillRect(side, 91, lw - side, 1);
        ctx.fillStyle = "#525252";
        ctx.font = "600 25.6px Pretendard, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(m.name, side + (nav ? 32 : 152), 46);
        // 신호등 버튼 (w-40 h-22 칸 가운데, size-5, gap-3)
        ["rgb(255,95,87)", "rgb(255,188,46)", "rgb(43,200,64)"].forEach(
          (c, i) => {
            ctx.fillStyle = c;
            ctx.beginPath();
            ctx.arc(48 + i * 32, 44, 10, 0, Math.PI * 2);
            ctx.fill();
          },
        );
        // 본문은 옅은 줄 몇 개로만 표시한다
        ctx.fillStyle = "#e3e3e3";
        const left = side + 60;
        for (let ly = 150; ly < lh - 60; ly += 56)
          ctx.fillRect(left, ly, (lw - left - 60) * (ly % 112 ? 0.85 : 0.6), 14);
        ctx.restore();
        // 바깥 테두리 (border-gray-300)
        ctx.save();
        ctx.strokeStyle = "#d1d5dc";
        ctx.lineWidth = 1;
        roundRect(ctx, x, y, mw, mh, m.isFull ? 0 : 8 * sc);
        ctx.stroke();
        ctx.restore();
      });
  }

  dispose() {
    this.unsubscribe.forEach((f) => f());
    this.texture.dispose();
  }
}
