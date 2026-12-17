import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pack, pickCrates } from "../scripts/licenses.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string, base = root) => readFileSync(join(base, path), "utf8");
const crateVersion = (lock: string, name: string) =>
  lock.match(new RegExp(`name = "${name}"\\r?\\nversion = "([^"]+)"`))?.[1];

// `tauri build` refuses a mismatch, but `tauri dev` says nothing, so it only shows at release.
test("Tauri's npm and Rust packages are on the same minor version", () => {
  const npm = JSON.parse(read("package-lock.json")).packages;
  const cargo = read("src-tauri/Cargo.lock");
  const minor = (v?: string) => v?.split(".").slice(0, 2).join(".");
  for (const [pkg, crate] of [
    ["api", "tauri"],
    ["plugin-dialog", "tauri-plugin-dialog"],
    ["plugin-opener", "tauri-plugin-opener"],
    ["plugin-updater", "tauri-plugin-updater"],
  ]) {
    const js = npm[`node_modules/@tauri-apps/${pkg}`]?.version;
    const rust = crateVersion(cargo, crate);
    assert.ok(js && rust, `${pkg} is missing from a lockfile`);
    assert.equal(minor(js), minor(rust), `@tauri-apps/${pkg} ${js} and ${crate} ${rust}`);
  }
});

test("every place that lists image types agrees", () => {
  const list = (text: string, pattern: RegExp) =>
    [...(text.match(pattern)?.[1] ?? "").matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
  const rust = list(read("src-tauri/src/files.rs"), /IMAGE_EXTS[^=]*= &\[([^\]]*)\]/);
  const picker = list(read("src/platform/api.ts"), /IMAGE_EXT_FILTER = \[([^\]]*)\]/);
  const installer = JSON.parse(read("src-tauri/tauri.conf.json")).bundle.fileAssociations[0].ext.sort();
  assert.ok(rust.length > 5);
  assert.deepEqual(picker, rust);
  assert.deepEqual(installer, rust);
});

function copyForBump(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "gallery-bump-"));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const f of ["package.json", "package-lock.json", "CHANGELOG.md", "scripts/bump.mjs", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock"])
    cpSync(join(root, f), join(dir, f));
  return dir;
}

test("bump sets the version in every file", (t) => {
  const dir = copyForBump(t);
  execFileSync(process.execPath, [join(dir, "scripts/bump.mjs"), "999.0.0"]);
  const lock = JSON.parse(read("package-lock.json", dir));
  assert.equal(JSON.parse(read("package.json", dir)).version, "999.0.0");
  assert.equal(lock.version, "999.0.0");
  assert.equal(lock.packages[""].version, "999.0.0");
  assert.match(read("src-tauri/Cargo.toml", dir), /^version = "999\.0\.0"/m);
  assert.equal(crateVersion(read("src-tauri/Cargo.lock", dir), "gallery"), "999.0.0");
  assert.match(read("CHANGELOG.md", dir), /## \[Unreleased\]\r?\n\r?\n## \[999\.0\.0\]/);
});

test("bump refuses to go backwards and changes nothing", (t) => {
  const dir = copyForBump(t);
  const before = read("package.json", dir);
  const { status } = spawnSync(process.execPath, [join(dir, "scripts/bump.mjs"), "0.0.1"]);
  assert.equal(status, 1);
  assert.equal(read("package.json", dir), before);
});

test("release notes come from the right changelog section", () => {
  const notes = (v: string) =>
    spawnSync(process.execPath, [join(root, "scripts/changelog-section.mjs"), v], { encoding: "utf8" });
  const found = notes("v1.0.11");
  assert.equal(found.status, 0);
  assert.match(found.stdout, /TIFF and APNG/);
  assert.doesNotMatch(found.stdout, /^## /m);
  assert.equal(notes("v0.0.0").status, 1);
});

test("the licenses list keeps shipped crates only, and stores each text once", () => {
  const crate = (name: string, kind = "lib") => ({
    id: name, name, version: "1.0.0", license: "MIT", manifest_path: `/${name}/Cargo.toml`, targets: [{ kind: [kind] }],
  });
  const dep = (pkg: string, kind: string | null = null) => ({ pkg, dep_kinds: [{ kind }] });
  const picked = pickCrates({
    packages: [crate("app"), crate("used"), crate("nested"), crate("builder"), crate("derive", "proc-macro")],
    resolve: {
      root: "app",
      nodes: [
        { id: "app", deps: [dep("used"), dep("builder", "build"), dep("derive")] },
        { id: "used", deps: [dep("nested")] },
      ],
    },
  });
  assert.deepEqual(picked.map((c) => c.name), ["used", "nested"]);

  const list = pack([
    { name: "b", version: "1", license: "MIT", text: "same\r\ntext\n" },
    { name: "a", version: "1", license: "MIT", text: "same\ntext" },
  ]);
  assert.deepEqual(list.texts, ["same\ntext"]);
  assert.deepEqual(list.packages.map((p) => [p.name, p.text]), [["a", 0], ["b", 0]]);
});
