// Reading a QR code from the camera or a picture: with BarcodeDetector where it exists, else the vendored decoder `qr.js`
// (jsQR), loaded on first use.

/** The text of the code in a video's current frame, or null. */
export type QrReader = (video: HTMLVideoElement) => Promise<string | null>;

/** The vendored decoder didn't load. */
export class NoDecoder extends Error {}

/** This browser can open a camera at all: not without HTTPS, for example. */
export const canScan = (): boolean => !!navigator.mediaDevices?.getUserMedia;

export async function qrReader(): Promise<QrReader> {
	const detect = await detector();
	if (detect) return async (video) => (await detect(video))[0] || null;
	const decode = await decoder();
	return async (video) => decode(video, video.videoWidth, video.videoHeight, 720);
}

/** The longest side a picture is read at, in turn: a code may be a small part of it, and shrinking closes the gaps between a terminal's lines. */
const PICTURE_SIDES = [1000, 1600, 600, 400, 2400];

/** The texts of the codes in a picture: none if there is no code. Throws when it isn't a picture this browser can open. */
export async function readPicture(file: Blob): Promise<string[]> {
	const picture = await createImageBitmap(file);
	try {
		const found = await (await detector())?.(picture).catch(() => []);
		if (found?.length) return found;
		const decode = await decoder();
		const own = Math.max(picture.width, picture.height);
		for (const side of new Set(PICTURE_SIDES.map((s) => Math.min(s, own)))) {
			// A terminal may show the code light on dark.
			const text = decode(picture, picture.width, picture.height, side, "attemptBoth");
			if (text) return [text];
			await new Promise((r) => setTimeout(r)); // each look takes a while: the page moves on in between
		}
		return [];
	} finally {
		picture.close();
	}
}

/** The browser's own reader, if it has one for QR codes. */
async function detector(): Promise<((source: HTMLVideoElement | ImageBitmap) => Promise<string[]>) | undefined> {
	const { BarcodeDetector } = window as any;
	if (!BarcodeDetector) return;
	try {
		if (!(await BarcodeDetector.getSupportedFormats()).includes("qr_code")) return;
		const own = new BarcodeDetector({ formats: ["qr_code"] });
		return async (source) => (await own.detect(source)).map((code: { rawValue: string }) => code.rawValue).filter(Boolean);
	} catch {}
}

/** The vendored one, which reads a source shrunk to `side` pixels at most. */
async function decoder() {
	await loadJsQr();
	const { jsQR } = window as any;
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
	return (source: HTMLVideoElement | ImageBitmap, width: number, height: number, side: number, inversionAttempts = "dontInvert"): string | null => {
		const scale = Math.min(1, side / Math.max(width, height));
		const w = Math.round(width * scale);
		const h = Math.round(height * scale);
		if (!w || !h) return null;
		canvas.width = w;
		canvas.height = h;
		ctx.drawImage(source, 0, 0, w, h);
		return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts })?.data || null;
	};
}

function loadJsQr(): Promise<void> {
	return new Promise((resolve, reject) => {
		if ((window as any).jsQR) return resolve();
		const script = document.createElement("script");
		script.src = "qr.js";
		script.onload = () => resolve();
		script.onerror = () => {
			script.remove();
			reject(new NoDecoder("qr.js didn't load"));
		};
		document.head.appendChild(script);
	});
}
