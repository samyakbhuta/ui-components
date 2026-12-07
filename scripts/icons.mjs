// Makes the site's PNG and ICO icons from public/favicon.svg, which stays the one source:
//
//   node scripts/icons.mjs
//
// Browsers that read SVG use favicon.svg itself, which follows dark mode. Google Search, iOS and
// Android need bitmaps, so this draws it in light mode, at each size, with Playwright's Chromium.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const out = resolve(import.meta.dirname, "../public");
const svg = readFileSync(resolve(out, "favicon.svg"), "utf8");
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {});
const page = await browser.newPage({ colorScheme: "light" });

/** The icon as a PNG, `size` pixels square. `square` fills the corners, for iOS, which rounds them itself. */
async function draw(size, { square = false } = {}) {
  const icon = square ? svg.replace(/ rx="\d+"/, "") : svg;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${icon}`,
  );
  return page.screenshot({ omitBackground: true });
}

/** An ICO file holding PNGs, which every browser since IE Vista reads. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + 16 * index;
    header.writeUInt8(size >= 256 ? 0 : size, entry);
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

const icoSizes = [16, 32, 48];
const icoImages = [];
for (const size of icoSizes) icoImages.push({ size, png: await draw(size) });
writeFileSync(resolve(out, "favicon.ico"), ico(icoImages));
writeFileSync(resolve(out, "favicon-32x32.png"), icoImages[1].png);
writeFileSync(resolve(out, "apple-touch-icon.png"), await draw(180, { square: true }));
writeFileSync(resolve(out, "icon-192.png"), await draw(192));
writeFileSync(resolve(out, "icon-512.png"), await draw(512));
await browser.close();
