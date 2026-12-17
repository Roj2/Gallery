import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { pack, readLicenseText, type LicenseFile } from "./licenses";

const root = join(import.meta.dirname, "..");
const FILE = "licenses.json";

export function packageRoots(ids: Iterable<string>) {
  const roots = new Set<string>();
  for (const id of ids) {
    const m = id.replaceAll("\\", "/").match(/^([^\0].*\/node_modules\/(?:@[^/]+\/)?[^/?]+)/);
    if (m) roots.add(m[1]);
  }
  return [...roots];
}

function collect(roots: string[]) {
  const app: LicenseFile = JSON.parse(readFileSync(join(root, "licenses/app.json"), "utf8"));
  const entries = roots.map((dir) => {
    const { name, version, license } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const text = readLicenseText(dir);
    if (text === null) throw new Error(`${name} has no license file: its text is missing from the licenses page`);
    return { name, version, license: license ?? "See text", text };
  });
  const { texts, packages } = pack(entries, app.texts);
  return JSON.stringify({ texts, packages: [...packages, ...app.packages] });
}

export function licenses(): Plugin {
  // Tailwind's base styles ship in the CSS, which never shows up as a module.
  const tailwind = join(root, "node_modules/tailwindcss");
  return {
    name: "gallery-licenses",
    generateBundle() {
      const source = collect([...packageRoots(this.getModuleIds()), tailwind]);
      this.emitFile({ type: "asset", fileName: FILE, source });
    },
    // Nothing is bundled in dev, so this lists the direct dependencies instead.
    configureServer(server) {
      server.middlewares.use(`/${FILE}`, (_req, res) => {
        const { dependencies } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
        const direct = Object.keys(dependencies).map((name) => join(root, "node_modules", name));
        res.setHeader("Content-Type", "application/json");
        res.end(collect([...direct, tailwind]));
      });
    },
  };
}
