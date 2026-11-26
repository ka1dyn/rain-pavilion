// 합성한 라이트맵(art/bake/<묶음>/lightmap.png, art/scripts/55_compose.py)을 KTX2로 바꿔 public/textures/bake/<묶음>.ktx2에 쓴다.
// - ETC1S(qlevel 255), 선형(값을 그대로), 밉맵. desk 2048 기준 UASTC+zstd 2.7MB, RDO를 줘도 2.0MB인데 ETC1S는 0.48MB다.
//   되돌린 조도 오차는 중간값 4%이고, 나뭇결 텍스처와 그레인에 묻혀 눈에 띄지 않는다 (11-26 비교).
// - PNG 값은 (조도 / scale)^(1/gamma)다. scale·gamma는 src/features/scene/models/bake.json에 있다 (앱이 셰이더에서 되돌린다).
// toktx(KTX-Software 4.x)가 필요하다. 실행: npm run lightmaps:build
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "art/bake");
const dst = join(root, "public/textures/bake");

mkdirSync(dst, { recursive: true });
const groups = readdirSync(src).filter((g) => existsSync(join(src, g, "lightmap.png")));
if (groups.length === 0) {
  console.error(`${src}/<묶음>/lightmap.png가 없습니다. Blender에서 50_bake.py와 55_compose.py를 먼저 실행하세요.`);
  process.exit(1);
}
let total = 0;
for (const g of groups) {
  const out = join(dst, `${g}.ktx2`);
  execFileSync(
    "toktx",
    ["--t2", "--genmipmap", "--target_type", "RGB", "--encode", "etc1s", "--clevel", "4", "--qlevel", "255",
      "--assign_oetf", "linear", "--assign_primaries", "none", out, join(src, g, "lightmap.png")],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  total += statSync(out).size;
  console.log(`${g}.ktx2 ${(statSync(out).size / 1e3).toFixed(0)} KB`);
}
console.log(`합계 ${(total / 1e6).toFixed(2)} MB`);
