// Blender에서 내보낸 장면 GLB(art/export/*.glb)를 재질별로 합치고 압축해서 public/models/scene/에 쓴다.
// 1. 재질 합치기 (라이트맵을 구운 메시 = TEXCOORD_1이 있는 프리미티브만). 재질 표는 src/features/scene/models/materialSpecs.ts.
//    라이트맵 재질(MeshBasic)은 조명 계산이 없어서 재질마다 다르던 것(Lambert·Phong, 정반사, 노멀맵)이 사라진다.
//    남는 차이를 꼭짓점과 UV로 옮기면 재질이 크게 준다:
//    - 색 텍스처(tex): T_<tex> 하나. tile·rot는 TEXCOORD_0에 곱하고(앱 placed()와 같은 변환), color·gain은 COLOR_0에 넣는다
//    - 그림(print): P_<print> 하나. UV는 그대로, color는 COLOR_0에
//    - 그 밖(단색, 노멀만 쓰던 것): M_flat 하나. color는 COLOR_0에, TEXCOORD_0은 지운다
//    - gloss(윤나는 것): 합치지 않고 G_<이름>. 앱이 라이트맵 확산광에 실시간 정반사를 더한다 (shininess·specular가 재질마다 다르다)
//    COLOR_0이 1을 넘으면 재질마다 가장 큰 값으로 나누고 그 값을 재질 extras.colorScale에 적는다 (앱이 재질 색에 곱한다).
//    발광(E_*), 꼭짓점에 구운 잎·덩굴은 그대로 둔다.
// 2. 같은 재질 메시를 하나로 합친다 (join). 이름이 있는 노드는 따로 둔다: KEEP (앱이 이름으로 찾는 것)
// 3. meshopt high (EXT_meshopt_compression + 양자화 + 법선·UV 필터). 해독기는 three-stdlib에 들어 있다 (useSceneGLTF.ts).
//    꼭짓점 색은 16bit (잎·덩굴에 구운 조명은 밝기 폭이 넓다), UV는 14bit (2048 라이트맵에서 12bit는 반 텍셀 오차).
// 실행: npm run models:optimize
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, join, prune } from "@gltf-transform/functions";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { SPECS } from "../src/features/scene/models/materialSpecs.ts";

const root = pathJoin(dirname(fileURLToPath(import.meta.url)), "..");
const src = pathJoin(root, "art/export");
const dst = pathJoin(root, "public/models/scene");
const bin = pathJoin(root, "node_modules/.bin/gltf-transform");
const mb = (p) => (statSync(p).size / 1e6).toFixed(2);
const KEEP = new Set(["PAV_roof"]); // 물튀김(Splashes)이 이름으로 찾는다

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function linear(hex, gain = 1) {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => srgbToLinear(parseInt(h.slice(i, i + 2), 16) / 255) * gain);
}

function target(name) {
  const spec = SPECS[name];
  if (!spec) throw new Error(`materialSpecs.ts에 없는 재질: ${name}`);
  if (spec.gloss) return { key: `G_${name}`, spec, uv: "drop" };
  if (spec.print) return { key: `P_${spec.print}`, spec, uv: "keep" };
  if (spec.tex) return { key: `T_${spec.tex}`, spec, uv: "tile" };
  return { key: "M_flat", spec, uv: "drop" };
}

// 앱 placed(): repeat k = 1/tile, rotation r (center 0) -> u' = k(cos r·u + sin r·v), v' = k(-sin r·u + cos r·v)
function tileUV(prim, spec) {
  const uv = prim.getAttribute("TEXCOORD_0");
  const k = 1 / (spec.tile ?? 1);
  const r = spec.rot ? Math.PI / 2 : 0;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const a = uv.getArray().slice();
  for (let i = 0; i < a.length; i += 2) {
    const u = a[i];
    const v = a[i + 1];
    a[i] = k * (c * u + s * v);
    a[i + 1] = k * (-s * u + c * v);
  }
  // 같은 접근자를 다른 프리미티브가 같이 쓸 수 있으니 새로 만든다
  prim.setAttribute("TEXCOORD_0", uv.clone().setArray(a));
}

function mergeMaterials(doc) {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0];
  const groups = new Map(); // key -> [{prim, rgb}]
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      if (!mat || !prim.getAttribute("TEXCOORD_1") || mat.getName().startsWith("E_")) continue;
      const t = target(mat.getName());
      if (t.uv === "tile") tileUV(prim, t.spec);
      if (t.uv === "drop") prim.setAttribute("TEXCOORD_0", null);
      const rgb = linear(t.spec.color, t.spec.gain);
      if (!groups.has(t.key)) groups.set(t.key, []);
      groups.get(t.key).push({ prim, rgb });
    }
  }
  for (const [key, items] of groups) {
    const scale = Math.max(1, ...items.flatMap(({ rgb }) => rgb));
    const mat = doc.createMaterial(key).setDoubleSided(false);
    if (scale > 1) mat.setExtras({ colorScale: scale });
    for (const { prim, rgb } of items) {
      const n = prim.getAttribute("POSITION").getCount();
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set(rgb.map((x) => x / scale), i * 3);
      prim.setAttribute("COLOR_0", doc.createAccessor().setType("VEC3").setArray(a).setBuffer(buffer));
      prim.setMaterial(mat);
    }
  }
  return [...groups.keys()];
}

// join({keepNamed: true})는 이름 있는 노드·메시를 합치지 않는다. KEEP 말고는 이름을 지운다
function clearNames(doc) {
  for (const node of doc.getRoot().listNodes()) {
    if (KEEP.has(node.getName())) continue;
    node.setName("");
    node.getMesh()?.setName("");
  }
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
mkdirSync(dst, { recursive: true });
const files = readdirSync(src).filter((f) => f.endsWith(".glb"));
if (files.length === 0) {
  console.error(`${src}에 GLB가 없습니다. Blender에서 art/scripts/60_export.py를 먼저 실행하세요.`);
  process.exit(1);
}
const tmp = mkdtempSync(pathJoin(tmpdir(), "models-"));
let total = 0;
for (const f of files) {
  const a = pathJoin(src, f);
  const b = pathJoin(dst, f);
  const doc = await io.read(a);
  const draws = () => doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().length, 0);
  const before = draws();
  const merged = mergeMaterials(doc);
  if (merged.length) {
    clearNames(doc);
    // 재질은 앱이 이름으로 만들므로 GLB 안에서는 모두 빈 재질이다: dedup이 이름이 다른 재질을 합치지 않게 하고,
    // prune이 텍스처에 안 쓰이는 UV(앱 텍스처·라이트맵용)를 지우지 않게 한다
    await doc.transform(join({ keepNamed: true }), dedup({ keepUniqueNames: true }), prune({ keepAttributes: true }));
  }
  const mid = pathJoin(tmp, f);
  await io.write(mid, doc);
  execFileSync(bin, ["meshopt", mid, b, "--level", "high", "--quantize-color", "16", "--quantize-texcoord", "14"], { stdio: ["ignore", "ignore", "inherit"] });
  total += statSync(b).size;
  console.log(`${f}: ${mb(a)} MB -> ${mb(b)} MB, 드로우콜 ${before} -> ${draws()}`);
}
rmSync(tmp, { recursive: true, force: true });
console.log(`합계 ${(total / 1e6).toFixed(2)} MB`);
