// Generates the NSIS installer wizard images from the app icon, so the Gallery
// setup looks branded like VS Code / VSCodium (a logo sidebar on the welcome and
// finish pages, plus a small header logo on the inner pages) — but with our icon.
//
// Outputs 24-bit BMPs (the format MUI2 wants) next to this script:
//   - sidebar.bmp  164x314  welcome/finish panel  (dark, OLED-black theme)
//   - header.bmp   150x57   inner-page header strip (light)
//
// Run with:  node src-tauri/nsis/gen-images.mjs
// Pure JS (pngjs only) so it needs no native image tooling.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PNG } from "pngjs";

const here = dirname(fileURLToPath(import.meta.url));
const iconPath = join(here, "..", "icons", "128x128@2x.png"); // 256x256 source

const logo = PNG.sync.read(readFileSync(iconPath));

// Box-filter downscale of an RGBA PNG to w x h. Averages the source region that
// maps to each destination pixel — far cleaner than nearest-neighbour for icons.
function resize(src, w, h) {
  const out = Buffer.alloc(w * h * 4);
  const sx = src.width / w;
  const sy = src.height / h;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      const y0 = Math.floor(y * sy);
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * src.width + xx) * 4;
          r += src.data[i];
          g += src.data[i + 1];
          b += src.data[i + 2];
          a += src.data[i + 3];
          n++;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = a / n;
    }
  }
  return { width: w, height: h, data: out };
}

// A solid-colour RGB canvas (no alpha) we composite the logo onto.
function canvas(w, h, [r, g, b]) {
  const data = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    data[i * 3] = r;
    data[i * 3 + 1] = g;
    data[i * 3 + 2] = b;
  }
  return { width: w, height: h, data };
}

// Alpha-composite an RGBA logo onto an RGB canvas at (dx, dy).
function paste(dst, logo, dx, dy) {
  for (let y = 0; y < logo.height; y++) {
    for (let x = 0; x < logo.width; x++) {
      const px = dx + x;
      const py = dy + y;
      if (px < 0 || py < 0 || px >= dst.width || py >= dst.height) continue;
      const s = (y * logo.width + x) * 4;
      const a = logo.data[s + 3] / 255;
      if (a === 0) continue;
      const d = (py * dst.width + px) * 3;
      dst.data[d] = logo.data[s] * a + dst.data[d] * (1 - a);
      dst.data[d + 1] = logo.data[s + 1] * a + dst.data[d + 1] * (1 - a);
      dst.data[d + 2] = logo.data[s + 2] * a + dst.data[d + 2] * (1 - a);
    }
  }
}

// Encode an RGB canvas as a 24-bit (BGR, bottom-up, 4-byte-padded rows) BMP.
function toBmp(c) {
  const rowSize = Math.ceil((c.width * 3) / 4) * 4;
  const pixels = rowSize * c.height;
  const buf = Buffer.alloc(54 + pixels);
  buf.write("BM", 0);
  buf.writeUInt32LE(54 + pixels, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(c.width, 18);
  buf.writeInt32LE(c.height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(pixels, 34);
  for (let y = 0; y < c.height; y++) {
    const row = 54 + (c.height - 1 - y) * rowSize; // bottom-up
    for (let x = 0; x < c.width; x++) {
      const s = (y * c.width + x) * 3;
      const o = row + x * 3;
      buf[o] = c.data[s + 2]; // B
      buf[o + 1] = c.data[s + 1]; // G
      buf[o + 2] = c.data[s]; // R
    }
  }
  return buf;
}

// Sidebar (welcome/finish): OLED-black panel, logo centred near the top third.
const sidebar = canvas(164, 314, [13, 13, 13]);
const sLogo = resize(logo, 120, 120);
paste(sidebar, sLogo, Math.round((164 - 120) / 2), 52);
writeFileSync(join(here, "sidebar.bmp"), toBmp(sidebar));

// Header (inner pages): light strip with a small logo at the left.
const header = canvas(150, 57, [255, 255, 255]);
const hLogo = resize(logo, 44, 44);
paste(header, hLogo, 12, Math.round((57 - 44) / 2));
writeFileSync(join(here, "header.bmp"), toBmp(header));

console.log("Wrote sidebar.bmp (164x314) and header.bmp (150x57)");
