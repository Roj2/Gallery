// Lists the Rust and Android code inside the app for its open-source licenses page.
// Run `npm run licenses` after changing a Rust dependency. With --check it only compares.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Entry = { name: string; version: string; license: string; text: string | null };
export type Package = { name: string; version: string; license: string; text: number | null };
export type LicenseFile = { texts: string[]; packages: Package[] };
type Metadata = {
  packages: { id: string; name: string; version: string; license: string | null; manifest_path: string; targets: { kind: string[] }[] }[];
  resolve: { root: string; nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[] };
};

const root = join(import.meta.dirname, "..");
const out = join(root, "licenses/app.json");
const targets = ["x86_64-pc-windows-msvc", "aarch64-linux-android"];

export function pickCrates({ packages, resolve }: Metadata) {
  const nodes = new Map(resolve.nodes.map((n) => [n.id, n]));
  const macros = new Set(packages.filter((p) => p.targets.some((t) => t.kind.includes("proc-macro"))).map((p) => p.id));
  const seen = new Set<string>();
  const walk = (id: string) => {
    for (const d of nodes.get(id)?.deps ?? []) {
      // Build scripts, tests and macros run on the build machine; their code never ships.
      if (seen.has(d.pkg) || macros.has(d.pkg) || !d.dep_kinds.some((k) => k.kind === null)) continue;
      seen.add(d.pkg);
      walk(d.pkg);
    }
  };
  walk(resolve.root);
  return packages
    .filter((p) => seen.has(p.id))
    .map((p) => ({ name: p.name, version: p.version, license: p.license ?? "See text", dir: dirname(p.manifest_path) }));
}

export function readLicenseText(dir: string) {
  const files = readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && /^(licen[cs]e|copying|notice)/i.test(f.name))
    .map((f) => f.name)
    .sort();
  return files.length ? files.map((f) => readFileSync(join(dir, f), "utf8")).join("\n\n") : null;
}

export function pack(entries: Entry[], texts: string[] = []): LicenseFile {
  const known = new Map(texts.map((t, i) => [t, i]));
  const packages = [...entries]
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
    .map((e) => {
      if (e.text === null) return { ...e, text: null };
      const clean = e.text.replace(/\r\n?/g, "\n").trim();
      if (!known.has(clean)) known.set(clean, known.size);
      return { ...e, text: known.get(clean)! };
    });
  return { texts: [...known.keys()], packages };
}

function build() {
  const crates = new Map<string, ReturnType<typeof pickCrates>[number]>();
  for (const target of targets) {
    const metadata = execFileSync(
      "cargo",
      ["metadata", "--format-version", "1", "--locked", "--filter-platform", target, "--manifest-path", join(root, "src-tauri/Cargo.toml")],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] },
    );
    for (const c of pickCrates(JSON.parse(metadata))) crates.set(`${c.name}@${c.version}`, c);
  }
  const stored = (file: string) => readFileSync(join(root, "scripts/licenses", file), "utf8");
  const apache = stored("Apache-2.0.txt");
  // Crates published without their license file. These are the texts from their own projects.
  const missing: Record<string, string> = {
    "alloc-stdlib": "alloc-stdlib.txt",
    selectors: "MPL-2.0.txt",
    "webview2-com": "webview2-com.txt",
    "webview2-com-sys": "webview2-com.txt",
  };
  const android: Omit<Entry, "text">[] = JSON.parse(stored("android.json"));
  const list = pack([
    ...[...crates.values()].map(({ dir, ...c }) => ({
      ...c,
      // A crate that offers a choice of licenses may be used under Apache alone.
      text:
        readLicenseText(dir) ??
        (missing[c.name] ? stored(missing[c.name]) : /\bApache-2\.0\b/.test(c.license) ? apache : null),
    })),
    ...android.map((p) => ({ ...p, text: apache })),
    { name: "Rust standard library", version: "", license: "MIT OR Apache-2.0", text: apache },
  ]);
  const gaps = list.packages.filter((p) => p.text === null).map((p) => `${p.name} (${p.license})`);
  if (gaps.length) throw new Error(`no license text for ${gaps.join(", ")}: add it to scripts/licenses`);
  return list;
}

if (import.meta.main) {
  const list = build();
  const json = JSON.stringify(list, null, 1) + "\n";
  if (process.argv.includes("--check")) {
    if (readFileSync(out, "utf8").replace(/\r\n/g, "\n") !== json) {
      console.error("licenses/app.json is out of date: run npm run licenses");
      process.exit(1);
    }
  } else {
    writeFileSync(out, json);
    console.log(`Wrote ${list.packages.length} packages to licenses/app.json`);
  }
}
