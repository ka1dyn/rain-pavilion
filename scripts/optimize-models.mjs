// Blender에서 내보낸 장면 GLB(art/export/*.glb)를 압축해서 public/models/scene/에 쓴다.
// - 메시: meshopt high (EXT_meshopt_compression + 양자화 + 법선·UV 필터). 해독기는 three-stdlib에 들어 있다 (useSceneGLTF.ts).
//   medium보다 덩굴이 4.85 -> 3.6MB (gzip 2.7 -> 1.6MB)로 작다.
// - 텍스처 KTX2(ETC1S/UASTC)는 재질 단계에서 더한다.
// 실행: npm run models:optimize
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "art/export");
const dst = join(root, "public/models/scene");
const bin = join(root, "node_modules/.bin/gltf-transform");
const mb = (p) => (statSync(p).size / 1e6).toFixed(2);

mkdirSync(dst, { recursive: true });
const files = readdirSync(src).filter((f) => f.endsWith(".glb"));
if (files.length === 0) {
  console.error(`${src}에 GLB가 없습니다. Blender에서 art/scripts/60_export.py를 먼저 실행하세요.`);
  process.exit(1);
}
let total = 0;
for (const f of files) {
  const a = join(src, f);
  const b = join(dst, f);
  execFileSync(bin, ["meshopt", a, b, "--level", "high"], { stdio: ["ignore", "ignore", "inherit"] });
  total += statSync(b).size;
  console.log(`${f}: ${mb(a)} MB -> ${mb(b)} MB`);
}
console.log(`합계 ${(total / 1e6).toFixed(2)} MB`);
