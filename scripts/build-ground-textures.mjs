// 돌 지형(ground/TestGround.tsx) 텍스처를 웹용으로 바꿔 public/textures/ground/에 쓴다.
// 원본은 art/terrain/aerial_rocks_01_1k/ (Poly Haven 1k, PNG·JPG 6.5MB)에 둔다.
// - 색·노멀·거칠기·AO: KTX2. GPU에서 압축된 채로 쓰여 받는 양과 VRAM(장당 약 5.6MB -> 1.4MB 이하)이 작다.
//   * 색은 지금 재질이 sRGB 변환 없이(선형으로) 쓰고 있어 선형으로 담는다. sRGB로 담으면 땅이 어두워진다.
//   * 지형은 TextureLoader 이미지(flipY)에 맞춘 평면 UV라서 --lower_left_maps_to_s0t0로 위아래를 뒤집어 담는다.
//     KTX2는 flipY를 하지 않으므로 이렇게 해야 PNG로 남는 변위맵과 무늬가 맞고, 노멀맵 초록(위쪽) 방향도 그대로다.
//   * 거칠기(G 채널을 읽음)·AO(R)는 흑백을 RGB로 넓혀 담는다.
// - 변위: 잔디·반딧불이가 CPU에서 canvas로 읽으므로(terrain.ts) 브라우저 이미지로 남긴다.
//   원본은 16bit 회색+알파(1.9MB)지만 canvas·WebGL 모두 8bit로 읽으므로 8bit 회색 PNG로 줄여도 결과가 같다.
// toktx(KTX-Software 4.x)와 sharp가 필요하다. 실행: npm run textures:ground
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "art/terrain/aerial_rocks_01_1k");
const dst = join(root, "public/textures/ground");
mkdirSync(dst, { recursive: true });

const linear = ["--assign_oetf", "linear", "--assign_primaries", "none"];
const etc1s = ["--encode", "etc1s", "--clevel", "4", "--qlevel", "200"];
const JOBS = [
  ["aerial_rocks_diff.ktx2", "aerial_rocks_01_diff_1k.jpg", etc1s],
  ["aerial_rocks_nor.ktx2", "aerial_rocks_01_nor_gl_1k.png", ["--encode", "uastc", "--uastc_quality", "2", "--zcmp", "19"]],
  ["aerial_rocks_rough.ktx2", "aerial_rocks_01_rough_1k.png", etc1s],
  ["aerial_rocks_ao.ktx2", "aerial_rocks_01_ao_1k.png", etc1s],
];

let total = 0;
const report = (file) => {
  const size = statSync(join(dst, file)).size;
  total += size;
  console.log(`${file} ${(size / 1e3).toFixed(0)} KB`);
};

for (const [out, input, opts] of JOBS) {
  execFileSync(
    "toktx",
    ["--t2", "--genmipmap", "--lower_left_maps_to_s0t0", "--target_type", "RGB", ...opts, ...linear, join(dst, out), join(src, input)],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  report(out);
}

await sharp(join(src, "aerial_rocks_01_disp_1k.png"))
  .removeAlpha()
  .toColourspace("b-w")
  .png({ compressionLevel: 9, palette: false })
  .toFile(join(dst, "aerial_rocks_disp.png"));
report("aerial_rocks_disp.png");

console.log(`합계 ${(total / 1e6).toFixed(2)} MB`);
