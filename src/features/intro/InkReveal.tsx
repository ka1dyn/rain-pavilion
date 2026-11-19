import { useEffect, useRef } from "react";

// 인트로 → 홈 전환: 인트로 배경색이 물감 번지듯 걷히며 뒤의 3D 장면이 드러난다.
// 누른 곳에서 시작한 번짐과, 조금 늦게 시작하는 번짐 두 개가 노이즈 가장자리로 퍼진다.
// 가장자리 바로 안쪽은 조금 진하게 칠해 물감이 마르며 테두리에 모이는 느낌을 낸다.
// 작은 WebGL 캔버스 하나로 그리고(DPR 1), 끝나면 onDone을 부른다.

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision mediump float;
uniform vec2 uRes;
uniform vec2 uOrigin;   // 누른 곳 (px, 아래가 0)
uniform float uP;       // 진행 0 → 1
uniform float uT;       // 초
uniform vec3 uColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes.y;
  vec2 o1 = uOrigin / uRes.y;
  vec2 o2 = vec2(uRes.x / uRes.y * 0.82, 0.28);   // 맥북 쪽에서 늦게 시작하는 번짐
  float maxD = length(uRes / uRes.y) + 0.5;

  float lobes = (fbm(uv * 2.2 + uT * 0.12) - 0.5) * 0.6;   // 큰 물결
  float fringe = (fbm(uv * 11.0 - uT * 0.25) - 0.5) * 0.1;  // 잔 번짐
  float f1 = length(uv - o1) - lobes - fringe - uP * maxD;
  float f2 = length(uv - o2) - lobes * 0.8 - fringe - max(uP - 0.18, 0.0) * maxD * 0.9;
  float field = min(f1, f2);   // < 0 이면 드러난 곳

  float cover = smoothstep(-0.02, 0.06, field);
  float rim = smoothstep(0.0, 0.025, field) * (1.0 - smoothstep(0.025, 0.11, field));
  vec3 col = uColor * (1.0 - 0.45 * rim);
  gl_FragColor = vec4(col * cover, cover);   // 미리 곱한 알파
}
`;

interface InkRevealProps {
  origin: { x: number; y: number }; // 누른 곳 (CSS px, 위가 0)
  color: [number, number, number]; // 0~1
  duration: number; // 초
  onDone: () => void;
}

const ease = (x: number) =>
  x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

export default function InkReveal({
  origin,
  color,
  duration,
  onDone,
}: InkRevealProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null!);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true });
    if (!gl) {
      doneRef.current();
      return;
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      doneRef.current();
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const u = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform2f(u("uRes"), w, h);
    gl.uniform2f(u("uOrigin"), origin.x, h - origin.y);
    gl.uniform3f(u("uColor"), color[0], color[1], color[2]);
    const uP = u("uP");
    const uT = u("uT");

    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      const p = Math.min(t / duration, 1);
      gl.uniform1f(uP, ease(p));
      gl.uniform1f(uT, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (p < 1) raf = requestAnimationFrame(frame);
      else doneRef.current();
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
    // 한 번만 재생한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
  );
}
