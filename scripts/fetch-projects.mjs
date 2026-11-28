// GitHub 저장소의 README(또는 지정한 파일)를 받아 노트북 화면 projects 창에서 쓸 수 있게 로컬에 저장한다.
// 결과는 git에 커밋한다: GitHub에 닿지 않아도 빌드가 되고, README가 바뀐 내용이 diff로 보인다.
//
// 설정: scripts/projects.config.json
//   repo (필수)   "owner/name" 또는 GitHub 주소
//   name          화면에 보일 이름. 없으면 저장소 이름
//   path          받아올 파일. 없으면 저장소의 기본 README
//   ref           브랜치·태그·커밋. 없으면 기본 브랜치
//   description   카드 설명. 없으면 저장소 설명
//   thumbnail     카드 썸네일 경로(public 기준). 없으면 GitHub이 만든 소셜 미리보기를 받아 쓴다
//   members       "n인 개발". 없으면 기여자 수
//   icon          왼쪽 목록 아이콘 이름 (src/features/screen/projects.ts의 ICONS)
//   category      묶을 분류 (src/features/screen/projects.ts의 CATEGORIES). 없으면 "web"
//
// 결과:
//   public/content/projects/{저장소 이름}/README.md   문서 (이미지는 로컬 경로로 바꾼다)
//   public/content/projects/{저장소 이름}/assets/     문서 이미지와 기본 썸네일
//   src/features/screen/projects.generated.json      화면이 읽는 목록
//
// 받아오기에 실패한 저장소는 이전에 받아 둔 결과를 그대로 쓴다. 받아 둔 결과도 없으면 실패로 끝낸다.
// GITHUB_TOKEN이 있으면 같이 보낸다 (비공개 저장소, 호출 제한 완화). 공개 저장소는 없어도 된다.
// 받은 이미지(GIF·JPG·PNG)는 WebP로 바꿔 저장한다. 움직이는 GIF는 움직이는 WebP가 된다.
// 가로가 MAX_WIDTH보다 크면 줄인다. 바꾼 결과가 원본보다 크거나, 바꾸지 못하면 원본을 그대로 둔다.
// SVG(배지 등)와 APNG(sharp가 첫 장만 읽는다)는 바꾸지 않는다.
// 실행: npm run projects:fetch (npm run build 전에 prebuild로 자동 실행)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = join(root, "scripts/projects.config.json");
const outDir = join(root, "public/content/projects");
const manifestPath = join(root, "src/features/screen/projects.generated.json");
const PUBLIC_BASE = "/content/projects";

const token = process.env.GITHUB_TOKEN;
const apiHeaders = {
  Accept: "application/vnd.github+json",
  "User-Agent": "projects-fetch-script",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

const EXT_BY_TYPE = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/apng": ".png",
  "image/avif": ".avif",
};

function parseRepo(input) {
  const m = input
    .trim()
    .replace(/\.git$/, "")
    .match(/(?:github\.com[/:])?([\w.-]+)\/([\w.-]+)\/?$/);
  if (!m) throw new Error(`저장소를 알아볼 수 없다: ${input}`);
  return { owner: m[1], name: m[2], full: `${m[1]}/${m[2]}` };
}

async function api(path, accept) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: accept ? { ...apiHeaders, Accept: accept } : apiHeaders,
  });
  if (!res.ok) {
    const left = res.headers.get("x-ratelimit-remaining");
    throw new Error(`${path} → ${res.status} ${res.statusText}${left === "0" ? " (호출 제한, GITHUB_TOKEN을 넣어 보자)" : ""}`);
  }
  return res;
}

// WebP 변환 설정. 값을 바꾸면 CONVERT_VERSION도 올린다 (파일 이름이 바뀌어 다음 실행 때 모두 다시 변환된다)
const CONVERT_VERSION = "webp-1";
const MAX_WIDTH = 1600; // 노트북 화면 글 폭(약 1200px)보다 조금 넉넉하게
const WEBP = { quality: 75, effort: 5 };

function isApng(buf) {
  // PNG 안에 애니메이션 조각(acTL)이 있으면 APNG
  return buf.subarray(0, 8).toString("latin1") === "\x89PNG\r\n\x1a\n" && buf.includes("acTL");
}

async function toWebp(buf, ext) {
  if (![".gif", ".jpg", ".jpeg", ".png"].includes(ext) || (ext === ".png" && isApng(buf))) return null;
  const animated = ext === ".gif";
  const img = sharp(buf, { animated, limitInputPixels: false });
  const { width } = await img.metadata();
  const out = await img
    .resize({ width: Math.min(width, MAX_WIDTH), withoutEnlargement: true })
    .webp(WEBP)
    .toBuffer();
  return out.length < buf.length ? out : null;
}

// 같은 주소는 같은 파일 이름이 되게 해서, 다시 받아도 git diff가 생기지 않게 한다
async function download(url, dir, label) {
  const hash = createHash("sha1").update(`${url}|${CONVERT_VERSION}`).digest("hex").slice(0, 12);
  const existing = existsSync(dir) && readdirSync(dir).find((f) => f.startsWith(hash + "."));
  if (existing) return existing;
  const res = await fetch(url, { headers: { "User-Agent": apiHeaders["User-Agent"] }, redirect: "follow" });
  if (!res.ok) throw new Error(`${label} ${url} → ${res.status}`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  const ext = EXT_BY_TYPE[type] ?? (posix.extname(new URL(url).pathname).toLowerCase() || ".bin");
  let buf = Buffer.from(await res.arrayBuffer());
  let outExt = ext;
  try {
    const webp = await toWebp(buf, ext);
    if (webp) {
      console.log(`  · ${hash}${ext} ${(buf.length / 1e6).toFixed(2)}MB → .webp ${(webp.length / 1e6).toFixed(2)}MB`);
      buf = webp;
      outExt = ".webp";
    }
  } catch (e) {
    console.warn(`  ! WebP로 바꾸지 못해 원본을 둔다: ${url} (${e.message})`);
  }
  const file = hash + outExt;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), buf);
  return file;
}

// 문서 안 이미지·링크 주소를 바꾼다. 코드 블록(```, ~~~, `...`) 안은 건드리지 않는다
async function rewrite(md, { repo, ref, filePath, assetsDir, assetsUrl, used }) {
  const baseDir = posix.dirname(filePath);
  const rawBase = `https://raw.githubusercontent.com/${repo.full}/${ref}/`;
  const blobBase = `https://github.com/${repo.full}/blob/${ref}/`;

  const resolve = (url, base) => {
    if (/^(https?:|mailto:|data:|#)/i.test(url) || url.startsWith("//")) return url;
    const rel = url.startsWith("/") ? url.slice(1) : posix.join(baseDir, url);
    return base + posix.normalize(rel);
  };

  const image = async (url) => {
    const abs = resolve(url, rawBase);
    if (!/^https?:/i.test(abs)) return url;
    try {
      const file = await download(abs, assetsDir, repo.name);
      used.add(file);
      return `${assetsUrl}/${file}`;
    } catch (e) {
      console.warn(`  ! 이미지를 받지 못해 원래 주소로 둔다: ${e.message}`);
      return abs;
    }
  };

  const replaceAsync = async (text, re, fn) => {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(re)) {
      parts.push(text.slice(last, m.index), await fn(...m));
      last = m.index + m[0].length;
    }
    parts.push(text.slice(last));
    return parts.join("");
  };

  const chunks = md.split(/(^(?:```|~~~)[\s\S]*?^(?:```|~~~)[^\n]*$|`[^`\n]+`)/m);
  for (let i = 0; i < chunks.length; i += 2) {
    let c = chunks[i];
    // ![alt](url "title")
    c = await replaceAsync(c, /(!\[[^\]]*\]\()\s*<?([^)\s>]+)>?((?:\s+"[^"]*")?\s*\))/g, async (_, a, url, b) => a + (await image(url)) + b);
    // <img src="..."> / <source srcset="...">
    c = await replaceAsync(c, /(<(?:img|source)\b[^>]*?\s(?:src|srcset)\s*=\s*["'])([^"']+)(["'])/gi, async (_, a, url, b) => a + (await image(url.trim().split(/\s+/)[0])) + b);
    // [text](상대 경로) → 저장소 파일 페이지
    c = c.replace(/((?<!!)\[[^\]]*\]\()\s*([^)\s]+)((?:\s+"[^"]*")?\s*\))/g, (_, a, url, b) => a + resolve(url, blobBase) + b);
    // <a href="상대 경로">
    c = c.replace(/(<a\b[^>]*?\shref\s*=\s*["'])([^"']+)(["'])/gi, (_, a, url, b) => a + resolve(url, blobBase) + b);
    chunks[i] = c;
  }
  return chunks.join("");
}

async function fetchProject(entry, previous) {
  const repo = parseRepo(entry.repo);
  const dir = join(outDir, repo.name);
  const assetsDir = join(dir, "assets");
  const assetsUrl = `${PUBLIC_BASE}/${repo.name}/assets`;

  const info = await (await api(`/repos/${repo.full}`)).json();
  const ref = entry.ref ?? info.default_branch;

  let filePath = entry.path;
  let md;
  if (filePath) {
    md = await (await api(`/repos/${repo.full}/contents/${encodeURI(filePath)}?ref=${encodeURIComponent(ref)}`, "application/vnd.github.raw")).text();
  } else {
    const meta = await (await api(`/repos/${repo.full}/readme?ref=${encodeURIComponent(ref)}`)).json();
    filePath = meta.path;
    md = Buffer.from(meta.content, "base64").toString("utf8");
  }

  const used = new Set();
  md = await rewrite(md, { repo, ref, filePath, assetsDir, assetsUrl, used });

  let thumbnail = entry.thumbnail;
  if (!thumbnail) {
    try {
      const file = await download(`https://opengraph.githubassets.com/1/${repo.full}`, assetsDir, "썸네일");
      used.add(file);
      thumbnail = `${assetsUrl}/${file}`;
    } catch (e) {
      console.warn(`  ! 썸네일을 받지 못했다: ${e.message}`);
      thumbnail = previous?.thumbnail ?? "";
    }
  }

  let members = entry.members;
  if (members == null) {
    try {
      const list = await (await api(`/repos/${repo.full}/contributors?per_page=100`)).json();
      members = Math.max(1, list.filter((c) => c.type === "User").length);
    } catch (e) {
      console.warn(`  ! 기여자 수를 받지 못했다: ${e.message}`);
      members = previous?.members ?? 1;
    }
  }

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "README.md"), md);
  // 더 이상 쓰지 않는 이미지는 지운다
  if (existsSync(assetsDir)) {
    for (const f of readdirSync(assetsDir)) if (!used.has(f)) rmSync(join(assetsDir, f));
  }

  return {
    id: repo.name,
    name: entry.name ?? repo.name,
    description: entry.description ?? info.description ?? "",
    thumbnail,
    members,
    icon: entry.icon ?? null,
    category: entry.category ?? "web",
    repo: info.html_url,
    content: `${PUBLIC_BASE}/${repo.name}/README.md`,
    source: { path: filePath, ref },
  };
}

const config = JSON.parse(readFileSync(configPath, "utf8"));
const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : [];
const results = [];
let failed = false;

for (const entry of config.projects) {
  const id = parseRepo(entry.repo).name;
  const prev = previous.find((p) => p.id === id);
  console.log(`- ${id}`);
  try {
    results.push(await fetchProject(entry, prev));
  } catch (e) {
    const hasLocal = prev && existsSync(join(outDir, id, "README.md"));
    if (hasLocal) {
      console.warn(`  ! 받지 못해 이전 결과를 쓴다: ${e.message}`);
      results.push({
        ...prev,
        name: entry.name ?? id,
        category: entry.category ?? "web",
        icon: entry.icon ?? null,
        ...(entry.description != null && { description: entry.description }),
        ...(entry.thumbnail != null && { thumbnail: entry.thumbnail }),
        ...(entry.members != null && { members: entry.members }),
      });
    } else {
      console.error(`  ✗ 받지 못했고 이전 결과도 없다: ${e.message}`);
      failed = true;
    }
  }
}

if (failed) process.exit(1);

// 설정에서 빠진 프로젝트의 폴더는 지운다
const ids = new Set(results.map((r) => r.id));
if (existsSync(outDir)) {
  for (const d of readdirSync(outDir)) if (!ids.has(d)) rmSync(join(outDir, d), { recursive: true });
}

writeFileSync(manifestPath, JSON.stringify(results, null, 2) + "\n");
console.log(`${results.length}개 프로젝트 → ${posix.relative(root, manifestPath)}`);
