import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const next = process.argv[2];

if (!/^\d+\.\d+\.\d+$/.test(next ?? "")) {
  console.error("usage: npm run bump <major.minor.patch>   e.g. npm run bump 1.1.0");
  process.exit(1);
}

const read = (p) => readFileSync(join(root, p), "utf8");
const die = (msg) => {
  console.error(msg);
  process.exit(1);
};

const pkg = JSON.parse(read("package.json"));
const current = pkg.version;

const cmp = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

// MSI and NSIS refuse to install over a newer build, so a non-increasing bump ships a dead update.
if (cmp(next, current) <= 0) {
  die(`refusing to bump ${current} -> ${next}: the new version must be higher`);
}

const swap = (path, pattern, replacement = `$1${next}$2`) => {
  const before = read(path);
  const after = before.replace(pattern, replacement);
  if (after === before) die(`could not find the version line in ${path}`);
  return after;
};

const changelog = read("CHANGELOG.md");
if (!changelog.includes("## [Unreleased]")) {
  die("CHANGELOG.md has no ## [Unreleased] section to release");
}

// en-CA formats as YYYY-MM-DD in local time; toISOString dates the entry a day early east of UTC.
const today = new Date().toLocaleDateString("en-CA");

// Nothing is written until every file has been resolved, so a bad match can't half-bump the repo.
const edits = {
  "package.json": JSON.stringify({ ...pkg, version: next }, null, 2) + "\n",
  // Anchored to [package] so the dependency `version =` lines further down are left alone.
  "src-tauri/Cargo.toml": swap("src-tauri/Cargo.toml", /(\[package\][\s\S]*?\r?\nversion = ")[^"]+(")/),
  // \r? because core.autocrlf hands these files to a fresh clone with CRLF endings.
  "src-tauri/Cargo.lock": swap("src-tauri/Cargo.lock", /(name = "gallery"\r?\nversion = ")[^"]+(")/),
  // npm keeps the version twice: at the top and in the root package entry.
  "package-lock.json": swap(
    "package-lock.json",
    /^(\{\s*"name": "gallery",\s*"version": ")[^"]+("[\s\S]*?"": \{\s*"name": "gallery",\s*"version": ")[^"]+(")/,
    `$1${next}$2${next}$3`
  ),
  // Whatever sits under Unreleased falls beneath the new heading and becomes this release.
  "CHANGELOG.md": changelog.replace("## [Unreleased]", `## [Unreleased]\n\n## [${next}] - ${today}`),
};

for (const [path, contents] of Object.entries(edits)) {
  writeFileSync(join(root, path), contents);
}

console.log(`bumped ${current} -> ${next}`);
if (!changelog.split("## [Unreleased]")[1]?.split(/\r?\n## /)[0]?.trim()) {
  console.log(`note: Unreleased was empty, so the ${next} section needs writing before you tag`);
}
console.log("next: fill in the CHANGELOG section, build, test, then commit and tag");
