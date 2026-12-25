// The app's icons: web/static/icon.svg, drawn by icon.mjs, and the PNGs rendered from it. iOS ignores an SVG
// apple-touch-icon and draws a letter tile instead, and Android wants PNGs in the manifest. Run after
// changing icon.mjs:
//
//   npm run icons
//
// The PNGs are full-bleed squares with no transparency: iOS and Android round the corners themselves,
// and iOS fills transparent corners with black. The 512 also serves as the maskable icon; the glyph
// stays inside its 40% safe zone. Needs Chrome or Chromium: CHROME=/path/to/chrome when it isn't in
// the usual place.

import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import puppeteer from "puppeteer-core";
import { iconSvg } from "./icon.mjs";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../../web/static");
const SIZES = { "apple-touch-icon.png": 180, "icon-192.png": 192, "icon-512.png": 512 };

const CHROME =
	process.env.CHROME ||
	["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("no Chrome found: set CHROME=/path/to/chrome");

/** A PNG chunk: length, type, data and checksum. */
function chunk(type, data) {
	const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
}

/**
 * An opaque PNG of RGBA pixels. Chrome's own is almost three times as large for a gradient, and every phone
 * downloads the icons with the app. Each row takes the filter whose bytes are smallest in sum.
 */
function encode(rgba, size) {
	const stride = size * 3;
	const rows = [];
	let above = Buffer.alloc(stride);
	for (let y = 0; y < size; y++) {
		const row = Buffer.alloc(stride);
		for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) row[x * 3 + c] = rgba[(y * size + x) * 4 + c];
		let best;
		for (let filter = 0; filter < 5; filter++) {
			const line = Buffer.alloc(stride + 1);
			line[0] = filter;
			let sum = 0;
			for (let i = 0; i < stride; i++) {
				const a = i < 3 ? 0 : row[i - 3];
				const b = above[i];
				const c = i < 3 ? 0 : above[i - 3];
				const p = a + b - c;
				const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
				const value = (row[i] - [0, a, b, (a + b) >> 1, paeth][filter]) & 255;
				line[i + 1] = value;
				sum += value < 128 ? value : 256 - value;
			}
			if (!best || sum < best.sum) best = { sum, line };
		}
		rows.push(best.line);
		above = row;
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header.set([8, 2], 8); // 8 bits a channel, RGB
	const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.concat(rows), { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const icon = iconSvg();
writeFileSync(join(WEB, "icon.svg"), icon);
console.log("web/static/icon.svg");
// The tile without its rounded corners.
const svg = icon.replace(/ rx="[^"]*"/, "");
// Chrome refuses to start as root (containers, CI) unless its sandbox is off.
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
try {
	const page = await browser.newPage();
	for (const [name, size] of Object.entries(SIZES)) {
		await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
		await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
		const shot = await page.screenshot({ encoding: "base64" });
		const pixels = await page.evaluate(async (png) => {
			const image = new Image();
			image.src = `data:image/png;base64,${png}`;
			await image.decode();
			const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
			context.drawImage(image, 0, 0);
			return Array.from(context.getImageData(0, 0, image.width, image.height).data);
		}, shot);
		writeFileSync(join(WEB, name), encode(pixels, size));
		console.log(`web/static/${name} ${size}×${size}`);
	}
} finally {
	await browser.close();
}
