import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const RELEASE = join(ROOT, "release");
const OUT = join(ROOT, "itch");
const HTML_ZIP = join(OUT, "the-earth-html5.zip");
const WIN_ZIP = join(OUT, "the-earth-windows.zip");
const WIN_STAGE = join(OUT, "windows");

const HTML_LIMITS = {
  maxFiles: 1000,
  maxTotalBytes: 500 * 1024 * 1024,
  maxFileBytes: 200 * 1024 * 1024,
  maxPathChars: 240,
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

function walkFiles(dir) {
  /** @type {string[]} */
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(path));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

function zipDirectory(sourceDir, zipPath) {
  if (existsSync(zipPath)) {
    rmSync(zipPath);
  }
  const result = spawnSync("tar", ["-a", "-c", "-f", zipPath, "-C", sourceDir, "."], {
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) {
    fail(`ZIP を作れませんでした: ${result.error.message}`);
  }
  if (result.status !== 0) {
    fail(`ZIP 作成に失敗しました (tar exit ${result.status})`);
  }
}

function listZipEntries(zipPath) {
  const result = spawnSync("tar", ["-t", "-f", zipPath], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    fail(`ZIP の中身を確認できませんでした: ${zipPath}`);
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^\.\//, ""))
    .filter(Boolean);
}

function assertHtmlBuild() {
  if (!existsSync(join(DIST, "index.html"))) {
    fail("dist/index.html がありません。先に npm run build を実行してください。");
  }

  const files = walkFiles(DIST);
  if (files.length === 0) {
    fail("dist が空です。");
  }
  if (files.length > HTML_LIMITS.maxFiles) {
    fail(`HTML5 のファイル数が itch.io の上限 ${HTML_LIMITS.maxFiles} を超えています: ${files.length}`);
  }

  let total = 0;
  for (const file of files) {
    const rel = relative(DIST, file).replaceAll("\\", "/");
    const size = statSync(file).size;
    total += size;
    if (rel.length > HTML_LIMITS.maxPathChars) {
      fail(`パスが長すぎます (${rel.length}): ${rel}`);
    }
    if (size > HTML_LIMITS.maxFileBytes) {
      fail(`単一ファイルが 200MB を超えています: ${rel}`);
    }
  }
  if (total > HTML_LIMITS.maxTotalBytes) {
    fail(`展開後サイズが 500MB を超えています: ${total} bytes`);
  }
  return { files: files.length, total };
}

function packHtml() {
  const stats = assertHtmlBuild();
  mkdirSync(OUT, { recursive: true });
  zipDirectory(DIST, HTML_ZIP);

  const entries = listZipEntries(HTML_ZIP);
  const hasRootIndex = entries.some((entry) => entry === "index.html" || entry === "./index.html");
  const nestedIndex = entries.some((entry) => /(^|\/)dist\/index\.html$/.test(entry));
  if (!hasRootIndex || nestedIndex) {
    fail("HTML5 ZIP のルートに index.html がありません。itch.io はこの形を受け付けません。");
  }

  const zipSize = statSync(HTML_ZIP).size;
  console.log(`HTML5: ${HTML_ZIP}`);
  console.log(`  files: ${stats.files}, unpacked: ${(stats.total / (1024 * 1024)).toFixed(1)} MB, zip: ${(zipSize / (1024 * 1024)).toFixed(1)} MB`);
}

function findWindowsExe() {
  if (!existsSync(RELEASE)) {
    return null;
  }
  const exes = readdirSync(RELEASE)
    .filter((name) => name.toLowerCase().endsWith(".exe") && !name.toLowerCase().includes("unpacked"))
    .map((name) => join(RELEASE, name))
    .filter((path) => statSync(path).isFile())
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return exes[0] ?? null;
}

function packWindows() {
  const exe = findWindowsExe();
  if (!exe) {
    fail("release に Windows の exe がありません。先に npm run desktop:build を実行してください。");
  }

  mkdirSync(OUT, { recursive: true });
  rmSync(WIN_STAGE, { recursive: true, force: true });
  mkdirSync(WIN_STAGE, { recursive: true });
  copyFileSync(exe, join(WIN_STAGE, "THE EARTH.exe"));
  writeFileSync(
    join(WIN_STAGE, "はじめにお読みください.txt"),
    [
      "THE EARTH (Windows)",
      "",
      "THE EARTH.exe をダブルクリックすると起動します。インストールは不要です。",
      "壁紙モードは Windows 専用です。やめるときはトレイアイコン、または Ctrl+Shift+E です。",
      "",
    ].join("\r\n"),
    "utf8",
  );
  zipDirectory(WIN_STAGE, WIN_ZIP);
  rmSync(WIN_STAGE, { recursive: true, force: true });

  const zipSize = statSync(WIN_ZIP).size;
  console.log(`Windows: ${WIN_ZIP}`);
  console.log(`  source: ${exe}`);
  console.log(`  zip: ${(zipSize / (1024 * 1024)).toFixed(1)} MB`);
}

const mode = process.argv[2] ?? "html";
if (mode === "html") {
  packHtml();
} else if (mode === "win") {
  packWindows();
} else if (mode === "all") {
  packHtml();
  packWindows();
} else {
  fail("使い方: node scripts/pack-itch.mjs [html|win|all]");
}
