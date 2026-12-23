// The app's PNG icons, rendered from web/static/icon.svg. iOS ignores an SVG apple-touch-icon and draws a
// letter tile instead, and Android wants PNGs in the manifest. Run after changing icon.svg:
//
//   npm run icons
//
// The PNGs are full-bleed squares with no transparency: iOS and Android round the corners themselves,
// and iOS fills transparent corners with black. The 512 also serves as the maskable icon; the glyph
// stays inside its 40% safe zone. Needs Chrome or Chromium: CHROME=/path/to/chrome when it isn't in
// the usual place.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../../web/static");
const SIZES = { "apple-touch-icon.png": 180, "icon-192.png": 192, "icon-512.png": 512 };

const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");

// The tile without its rounded corners.
const svg = readFileSync(join(WEB, "icon.svg"), "utf8").replace(/ rx="[^"]*"/, "");
// Chrome refuses to start as root (containers, CI) unless its sandbox is off.
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
try {
	const page = await browser.newPage();
	for (const [name, size] of Object.entries(SIZES)) {
		await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
		await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
		await page.screenshot({ path: join(WEB, name), omitBackground: false });
		console.log(`web/static/${name} ${size}×${size}`);
	}
} finally {
	await browser.close();
}
