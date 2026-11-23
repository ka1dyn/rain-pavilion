// 오프닝 제목(intro/Cinematic.tsx) 글자 속을 채울 돌 질감. 장면 디딤돌과 같은 Poly Haven rock_surface에서 만든다.
// 흑백으로 바꾸고 명암을 늘린 뒤 밝기 g를 LOW ~ 1로 모으고, "검은색 + 불투명도 1 - g" 그림으로 저장한다.
// 색 위에 그대로 겹치면 색 × g, 곧 곱하기(multiply)와 같다. CSS 곱하기(background-blend-mode)는
// background-clip: text와 함께 쓰면 Chrome이 무시해서 이렇게 미리 굽는다.
// 작게(512px, 수십 KB) 만들어 인트로 로딩에 부담이 없게 한다.
// 원본(art/textures)은 git에서 빠져 있다. 실행: node scripts/build-title-texture.mjs
import sharp from "sharp";
import { mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "art/textures/rock_surface/rock_surface_diff_2k.jpg");
const out = join(root, "public/textures/title/rock_surface.webp");

const LOW = 0.55; // 가장 어두운 무늬의 밝기 (낮을수록 질감이 진하다)

mkdirSync(dirname(out), { recursive: true });
// sharp는 한 파이프라인 안의 작업 순서를 스스로 정한다(linear가 normalise보다 먼저). 그래서 두 번에 나눈다
const stretched = await sharp(src)
  .resize(512, 512)
  .greyscale()
  .normalise({ lower: 2, upper: 98 })
  .raw()
  .toBuffer({ resolveWithObject: true });
const alpha = await sharp(stretched.data, { raw: stretched.info })
  .linear(1 - LOW, LOW * 255)
  .negate()
  .raw()
  .toBuffer({ resolveWithObject: true });
const { width, height } = alpha.info;
await sharp({ create: { width, height, channels: 3, background: "#000" } })
  .joinChannel(alpha.data, { raw: alpha.info })
  .webp({ quality: 50, alphaQuality: 55, effort: 6 })
  .toFile(out);

console.log(`${out} (${(statSync(out).size / 1024).toFixed(0)} KB)`);
