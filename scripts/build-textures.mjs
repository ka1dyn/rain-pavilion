// Poly Haven 원본(art/textures, git 제외)을 장면 재질용 KTX2로 바꿔 public/textures/scene/에 쓴다.
// - 색: ETC1S(sRGB) 1024px. GPU에서 압축된 채로(ASTC/BC) 쓰여 메모리와 대역폭이 작다.
// - 노멀: UASTC + zstd 512px (선형). 밤 장면이라 512면 충분하고, ETC1S는 노멀에 블록 자국이 생긴다.
// toktx(KTX-Software 4.x)가 필요하다. 실행: npm run textures:build
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "art/textures");
const dst = join(root, "public/textures/scene");

// id: [색 파일 접미사 | null(노멀만), ...]
const SETS = {
  flamed_black_veneer: "diff",
  teak_veneer: "diff",
  oak_veneer_05: "diff",
  white_oak_veneer: "diff",
  walnut_veneer_02: "diff",
  mossy_rock: "diff",
  rock_surface: "diff",
  brushed_concrete: "diff",
  brown_leather: "albedo",
  rough_linen: "diff",
  pine_bark: "diff",
  hessian_230: null,
  stretch_poplin: null,
  blue_metal_plate: null,
  book_pattern: null,
};

mkdirSync(dst, { recursive: true });
const run = (args) => execFileSync("toktx", args, { stdio: ["ignore", "ignore", "inherit"] });
let total = 0;
for (const [id, col] of Object.entries(SETS)) {
  const jobs = [];
  if (col) jobs.push(["col", `${id}_${col}_2k.jpg`, ["--encode", "etc1s", "--clevel", "4", "--qlevel", "200", "--resize", "1024x1024", "--assign_oetf", "srgb"]]);
  jobs.push(["nor", `${id}_nor_gl_2k.jpg`, ["--encode", "uastc", "--uastc_quality", "2", "--zcmp", "19", "--resize", "512x512", "--assign_oetf", "linear", "--assign_primaries", "none"]]);
  for (const [kind, file, opts] of jobs) {
    const input = join(src, id, file);
    if (!existsSync(input)) throw new Error(`없음: ${input} (python3 art/scripts/fetch_textures.py)`);
    const out = join(dst, `${id}_${kind}.ktx2`);
    run(["--t2", "--genmipmap", "--target_type", "RGB", ...opts, out, input]);
    total += statSync(out).size;
    console.log(`${id}_${kind}.ktx2 ${(statSync(out).size / 1e3).toFixed(0)} KB`);
  }
}
console.log(`합계 ${(total / 1e6).toFixed(2)} MB`);
