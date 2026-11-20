import { useEffect, useRef } from "react";
import { FRAG, VERT } from "./shader";
import { introBackdrop } from "./backdrop";
import { useLab } from "@/features/lab/store";

// 인트로 화면 전체를 덮는 젖은 유리 (WebGL2 캔버스 하나).
// 유리 너머에는 3D 장면 한 장(backdrop.ts)과 제목이 있다. 제목은 2D 캔버스에 그려 텍스처로 넣어서
// 방울이 글자도 굴절시킨다. reveal이 주어지면 그곳부터 유리가 걷히고, 다 걷히면 onRevealDone을 부른다.

export interface TitleLayout {
  bottom: number; // 제목 아래 끝 (CSS px). DOM 문구를 그 아래에 둔다
}

interface RainGlassProps {
  title: { serif: string; sans: string };
  textIn: boolean; // 제목을 떠오르게 한다
  reveal: { x: number; y: number } | null; // 누른 곳 (CSS px)
  revealSeconds: number;
  onRevealDone: () => void;
  onLayout: (layout: TitleLayout) => void;
}

const MAX_DPR = 1.25;
const TEXT_IN_SECONDS = 1.8;
const TEXT_DELAY_SECONDS = 0.5;
const BG_FADE_SECONDS = 1.0;
const SERIF = '"Instrument Serif", "Times New Roman", serif';
const SANS = '"Pretendard", system-ui, sans-serif';

const easeInOut = (x: number) =>
  x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

// 제목: 세리프 이탤릭 한 줄 + 산세리프 한 줄 (홈 화면 제목과 같은 짝)
function drawTitle(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number,
  title: RainGlassProps["title"],
): TitleLayout & { size: number } {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cssW = w / dpr;
  const cssH = h / dpr;
  const size1 = Math.min(cssH * 0.17, cssW * 0.15);
  const size2 = size1 * 0.84;
  const base1 = cssH * 0.42;
  const base2 = base1 + size2 * 1.02;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `italic 400 ${size1}px ${SERIF}`;
  ctx.fillText(title.serif, cssW / 2, base1);
  ctx.font = `500 ${size2}px ${SANS}`;
  ctx.letterSpacing = `${-size2 * 0.02}px`;
  ctx.fillText(title.sans, cssW / 2, base2);
  return { bottom: base2 + size2 * 0.28, size: size1 * dpr };
}

// 김 너머로 보일 흐린 사본. 반 크기로 줄여 흐리게 그린다 (셰이더는 한 번만 읽으면 된다).
// filter를 모르는 브라우저에서는 줄인 것만으로 조금 흐려진다.
// edge: 불투명한 장면용. blur는 화면 밖을 투명으로 보고 섞어서 가장자리가 비치는데(흐림이 클수록 넓게),
// 그러면 아래 원본이 보여 가장자리만 김이 없어 보인다. 그래서 가장자리 픽셀을 바깥으로 늘여 둘러싼 뒤 흐리고 가운데만 잘라 쓴다
let padCanvas: HTMLCanvasElement | null = null;
function softCopy(
  src: HTMLCanvasElement,
  out: HTMLCanvasElement,
  blurPx: number,
  edge: boolean,
) {
  const w = Math.max(1, Math.round(src.width / 2));
  const h = Math.max(1, Math.round(src.height / 2));
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  if (!edge || blurPx <= 0) {
    ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : "none";
    ctx.drawImage(src, 0, 0, w, h);
    ctx.filter = "none";
    return out;
  }
  // 반 크기 원본을 가운데에 두고, 가장자리 한 줄을 바깥으로 늘여 채운다 (blur 반경의 약 3배까지 섞이므로 그만큼)
  const pad = Math.ceil(blurPx * 3);
  padCanvas ??= document.createElement("canvas");
  const pc = padCanvas;
  pc.width = w + pad * 2;
  pc.height = h + pad * 2;
  const p = pc.getContext("2d")!;
  p.drawImage(src, pad, pad, w, h);
  p.drawImage(pc, pad, pad, w, 1, pad, 0, w, pad);                    // 위
  p.drawImage(pc, pad, pad + h - 1, w, 1, pad, pad + h, w, pad);      // 아래
  p.drawImage(pc, pad, 0, 1, h + pad * 2, 0, 0, pad, h + pad * 2);     // 왼쪽 (모서리 포함)
  p.drawImage(pc, pad + w - 1, 0, 1, h + pad * 2, pad + w, 0, pad, h + pad * 2); // 오른쪽
  ctx.filter = `blur(${blurPx}px)`;
  ctx.drawImage(pc, -pad, -pad);
  ctx.filter = "none";
  return out;
}

function makeTexture(gl: WebGL2RenderingContext) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return tex;
}

function upload(
  gl: WebGL2RenderingContext,
  unit: number,
  tex: WebGLTexture,
  source: HTMLCanvasElement,
) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); // 셰이더는 아래가 0
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
}

export default function RainGlass(props: RainGlassProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null!);
  // rAF 루프는 한 번만 만들고 최신 props는 ref로 읽는다
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });
  const failed = useRef(false);
  useEffect(() => {
    if (failed.current && props.reveal) props.onRevealDone();
  }, [props.reveal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false });
    if (!gl) {
      // WebGL2가 없으면 유리 없이 넘어간다 (Loading이 단색 배경을 깔고, 누르면 바로 끝낸다)
      failed.current = true;
      return;
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        console.error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      failed.current = true;
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const u = (n: string) => gl.getUniformLocation(prog, n);
    const U = {
      res: u("uRes"), t: u("uT"), bgMix: u("uBgMix"), textIn: u("uTextIn"),
      reveal: u("uReveal"), revealT: u("uRevealT"), origin: u("uOrigin"), fade: u("uFade"),
      runT: u("uRunT"), cols: u("uCols"), size: u("uSize"), slide: u("uSlide"), speedVar: u("uSpeedVar"),
      stick: u("uStick"), stickJit: u("uStickJit"), stutter: u("uStutter"), wiggle: u("uWiggle"),
      staticAmt: u("uStaticAmt"), staticSize: u("uStaticSize"), refract: u("uRefract"),
      fog: u("uFog"), trailClear: u("uTrailClear"), trailLen: u("uTrailLen"),
      edgeDark: u("uEdgeDark"), spec: u("uSpec"), dropBright: u("uDropBright"),
      launch: u("uLaunch"), ease: u("uEase"), tail: u("uTail"),
    };
    // 실험실 값(기본값 = 실제 사이트)을 uniform으로 옮긴다. 값이 바뀐 프레임에만 다시 보낸다
    let lastLab: ReturnType<typeof useLab.getState>["intro"] | null = null;
    const applyLab = () => {
      const L = useLab.getState().intro;
      if (L === lastLab) return;
      const blurChanged = lastLab && (L.bgBlur !== lastLab.bgBlur || L.textBlur !== lastLab.textBlur);
      lastLab = L;
      gl.uniform2f(U.cols, L.bigCols, L.smallCols);
      gl.uniform1f(U.slide, Math.max(L.slide, 0.1));
      gl.uniform2f(U.size, L.bigSize, L.smallSize);
      gl.uniform1f(U.speedVar, L.speedVar);
      gl.uniform1f(U.stick, L.stick);
      gl.uniform1f(U.stickJit, L.stickJitter);
      gl.uniform1f(U.stutter, L.stutter);
      gl.uniform1f(U.wiggle, L.wiggle);
      gl.uniform1f(U.staticAmt, L.staticAmount);
      gl.uniform1f(U.staticSize, L.staticSize);
      gl.uniform1f(U.refract, L.refract * 1e-4);
      gl.uniform1f(U.fog, L.fog);
      gl.uniform1f(U.trailClear, L.trailClear);
      gl.uniform1f(U.trailLen, Math.max(L.trailLength, 0.01));
      gl.uniform1f(U.edgeDark, L.edgeDark);
      gl.uniform1f(U.spec, L.spec);
      gl.uniform1f(U.dropBright, L.dropBright);
      gl.uniform1f(U.launch, Math.max(L.launch, 1));
      gl.uniform1f(U.ease, Math.max(L.ease, 1));
      gl.uniform1f(U.tail, L.tail);
      if (blurChanged) {
        if (fontsReady) resize();
        if (bgVersion) bgVersion = -1; // 다음 프레임에 흐린 장면을 다시 만든다
      }
    };
    // 텍스처 자리: 0 장면, 1 제목, 2 흐린 장면, 3 흐린 제목
    const names = ["uBg", "uText", "uBgSoft", "uTextSoft"];
    const tex = names.map((name, i) => {
      gl.uniform1i(u(name), i);
      gl.activeTexture(gl.TEXTURE0 + i);
      return makeTexture(gl);
    });
    const [bgTex, textTex, bgSoftTex, textSoftTex] = tex;
    const textCanvas = document.createElement("canvas");
    const textSoft = document.createElement("canvas");
    const bgSoft = document.createElement("canvas");

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dpr = 1;
    let fontsReady = false;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const w = Math.round(window.innerWidth * dpr);
      const h = Math.round(window.innerHeight * dpr);
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(U.res, w, h);
      const layout = drawTitle(textCanvas, w, h, dpr, live.current.title);
      if (fontsReady) {
        const textBlur = useLab.getState().intro.textBlur;
        upload(gl, 1, textTex, textCanvas);
        upload(gl, 3, textSoftTex, softCopy(textCanvas, textSoft, layout.size * textBlur, false));
      }
      live.current.onLayout(layout);
    };
    resize();
    window.addEventListener("resize", resize);

    // 제목 글꼴이 준비되면 그린다 (늦으면 1.5초 뒤 대체 글꼴로)
    Promise.race([
      Promise.all([
        document.fonts.load(`italic 400 100px ${SERIF}`),
        document.fonts.load(`500 100px ${SANS}`),
      ]),
      new Promise((r) => setTimeout(r, 1500)),
    ]).then(() => {
      fontsReady = true;
      resize();
    });

    let raf = 0;
    let last = performance.now();
    let t = 6; // 시작부터 방울이 흩어져 있게
    let runT = 6; // 흘러내리는 방울 시간. 속도 배율을 곱해 쌓아서, 속도를 바꿔도 방울이 튀지 않는다
    let bgVersion = 0;
    let bgMix = 0;
    let textIn = -TEXT_DELAY_SECONDS / TEXT_IN_SECONDS; // 0이 될 때까지 기다렸다가 떠오른다
    let revealStart = 0;
    let done = false;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const p = live.current;

      // 장면이 새로 복사됐으면 다시 올린다
      if (introBackdrop.canvas && introBackdrop.version !== bgVersion) {
        bgVersion = introBackdrop.version;
        upload(gl, 0, bgTex, introBackdrop.canvas);
        upload(gl, 2, bgSoftTex, softCopy(introBackdrop.canvas, bgSoft, useLab.getState().intro.bgBlur, true));
      }
      if (bgVersion) bgMix = Math.min(1, bgMix + dt / BG_FADE_SECONDS);
      if (p.textIn && fontsReady) textIn = Math.min(1, textIn + dt / TEXT_IN_SECONDS);

      let reveal = 0;
      let revealT = 0;
      if (p.reveal) {
        if (!revealStart) {
          revealStart = now;
          gl.uniform2f(U.origin, p.reveal.x * dpr, (window.innerHeight - p.reveal.y) * dpr);
        }
        revealT = (now - revealStart) / 1000;
        reveal = Math.min(revealT / p.revealSeconds, 1);
      }

      // 움직임 줄이기: 방울을 멈추고, 걷기 대신 전체를 흐리게 지운다
      const speed = reduced ? 0 : 1 + 3 * reveal; // 걷는 동안 방울이 빨리 흘러내린다
      t += dt * speed;
      runT += dt * speed * useLab.getState().intro.speed;

      applyLab();
      gl.uniform1f(U.t, t);
      gl.uniform1f(U.runT, runT);
      gl.uniform1f(U.bgMix, bgMix);
      gl.uniform1f(U.textIn, easeOut(Math.max(textIn, 0)));
      gl.uniform1f(U.reveal, reduced ? 0 : easeInOut(reveal));
      gl.uniform1f(U.revealT, revealT);
      gl.uniform1f(U.fade, reduced ? 1 - reveal : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (p.reveal && reveal >= 1) {
        if (!done) {
          done = true;
          p.onRevealDone();
        }
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />;
}
