// 망원경 모델(art/import/telescope_1k.glb)의 기본색 텍스처를 꺼내 KTX2로 바꿔 public/textures/scene/telescope.ktx2에 쓴다.
// 모델: "Telescope" by Francesco Coldesina (Sketchfab, CC BY 4.0). 사이트에서 받은 1k 판을 art/import/에 둔다 (git 제외).
// 앱 재질 M_telescope(materials.ts)이 이 텍스처를 UV 그대로 쓴다. 금속·거칠기 맵은 쓰지 않는다 (PBR을 쓰지 않는다).
// 다른 색 텍스처와 같게 ETC1S 1024 sRGB (scripts/build-textures.mjs). toktx(KTX-Software 4.x)가 필요하다.
// 실행: node scripts/build-telescope-texture.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "art/import/telescope_1k.glb");
const out = join(root, "public/textures/scene/telescope.ktx2");

const glb = readFileSync(src);
const jsonLen = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
const binStart = 20 + jsonLen + 8; // BIN 청크 머리(길이 4 + 형식 4) 다음
const mat = json.materials[0];
const tex = json.textures[mat.pbrMetallicRoughness.baseColorTexture.index];
const img = json.images[tex.source];
const view = json.bufferViews[img.bufferView];
const ext = img.mimeType === "image/png" ? "png" : "jpg";

const dir = mkdtempSync(join(tmpdir(), "telescope-"));
const file = join(dir, `basecolor.${ext}`);
writeFileSync(file, glb.subarray(binStart + (view.byteOffset ?? 0), binStart + (view.byteOffset ?? 0) + view.byteLength));
execFileSync(
  "toktx",
  ["--t2", "--genmipmap", "--target_type", "RGB", "--encode", "etc1s", "--clevel", "4", "--qlevel", "200",
    "--resize", "1024x1024", "--assign_oetf", "srgb", out, file],
  { stdio: ["ignore", "ignore", "inherit"] },
);
rmSync(dir, { recursive: true, force: true });
console.log(`${out.replace(root + "/", "")}: ${(statSync(out).size / 1024).toFixed(0)} KB`);
