import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isNewer, newerApk, REPO } from "../src/about/release.ts";

test("versions compare as numbers, not text", () => {
  assert.ok(isNewer("v1.0.13", "1.0.12"));
  assert.ok(isNewer("1.0.10", "1.0.9"));
  assert.ok(isNewer("2.0.0", "1.9.9"));
  assert.ok(!isNewer("1.0.12", "1.0.12"));
  assert.ok(!isNewer("1.0.9", "1.0.10"));
  assert.ok(!isNewer("1.9.9", "2.0.0"));
});

const release = (...names: string[]) => ({ tag_name: "v1.0.13", assets: names.map((name) => ({ name })) });

test("a newer release offers its APK from Gallery's own repository", () => {
  assert.deepEqual(newerApk(release("latest.json", "Gallery-v1.0.13-arm64.apk"), "1.0.12"), {
    version: "1.0.13",
    url: "https://github.com/Roj2/gallery/releases/download/v1.0.13/Gallery-v1.0.13-arm64.apk",
  });
});

test("nothing is offered when up to date, or before the APK is uploaded", () => {
  assert.equal(newerApk(release("Gallery-v1.0.13-arm64.apk"), "1.0.13"), null);
  assert.equal(newerApk(release("latest.json"), "1.0.12"), null);
});

test("every link in About is one the app may open", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const allowed = JSON.parse(read("src-tauri/capabilities/default.json")).permissions
    .find((p: { identifier?: string }) => p.identifier === "opener:allow-open-url")
    .allow.map((a: { url: string }) => a.url);
  const links = [...read("src/about/About.tsx").matchAll(/url: ([^ ]+) \}/g)].map(([, url]) =>
    url === "REPO" ? REPO : url.slice(1, -1).replace("${REPO}", REPO)
  );
  assert.equal(links.length, 4);
  for (const url of links) assert.ok(allowed.includes(url), url);
});
