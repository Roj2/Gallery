import type { Plugin } from "vite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Dev-server endpoints backing src/dev/browserPreview.ts, so the UI can be previewed in a
// plain browser with real folders. Read-only on purpose: nothing here writes to disk. Requests
// from anywhere but this PC are refused, because `tauri android dev` binds the dev server to
// the LAN.
const IMAGE_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".jfif", ".gif", ".webp", ".bmp", ".avif", ".svg", ".ico",
  ".apng", ".tif", ".tiff",
]);
const MIME: Record<string, string> = {
  ".png": "image/png", ".apng": "image/apng", ".tif": "image/tiff", ".tiff": "image/tiff", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".jfif": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp", ".avif": "image/avif",
  ".svg": "image/svg+xml", ".ico": "image/x-icon",
};

const prefsPath = () =>
  path.join(process.env.APPDATA ?? path.join(os.homedir(), ".config"), "com.roji.gallery", "prefs.json");

export function browserPreview(): Plugin {
  return {
    name: "gallery-browser-preview",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__preview", (req, res) => {
        const from = req.socket.remoteAddress ?? "";
        if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(from)) {
          res.statusCode = 403;
          return res.end();
        }
        const url = new URL(req.url ?? "/", "http://localhost");
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(body));
        };

        try {
          if (url.pathname === "/prefs") {
            return send(200, fs.existsSync(prefsPath()) ? fs.readFileSync(prefsPath(), "utf8") : null);
          }
          if (url.pathname === "/list") {
            const dir = (url.searchParams.get("dir") ?? "").replace(/[\\/]+$/, "");
            // Keep the caller's separator so paths compare equal to the ones the app holds.
            const sep = dir.includes("\\") ? "\\" : "/";
            const files = fs
              .readdirSync(dir, { withFileTypes: true })
              .filter((e) => e.isFile() && IMAGE_EXT.has(path.extname(e.name).toLowerCase()))
              .map((e) => {
                const p = dir + sep + e.name;
                const st = fs.statSync(p);
                return { path: p, name: e.name, modified_ms: Math.round(st.mtimeMs), size: st.size };
              });
            return send(200, files);
          }
          // The path rides in the URL path, not the query, because the app appends its own ?v=.
          if (url.pathname.startsWith("/file/")) {
            const p = decodeURIComponent(url.pathname.slice("/file/".length));
            const ext = path.extname(p).toLowerCase();
            if (!IMAGE_EXT.has(ext) || !fs.statSync(p).isFile()) return send(404, "not an image");
            res.setHeader("Content-Type", MIME[ext]);
            // An SVG opened directly would otherwise run its scripts on the dev origin.
            res.setHeader("Content-Security-Policy", "sandbox");
            res.setHeader("Cache-Control", "max-age=3600");
            return fs.createReadStream(p).pipe(res);
          }
          send(404, "unknown preview endpoint");
        } catch (e) {
          send(500, String(e));
        }
      });
    },
  };
}
