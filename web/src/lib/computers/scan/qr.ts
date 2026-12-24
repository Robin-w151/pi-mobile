// Reading a QR code from the camera: with BarcodeDetector where it exists, else the vendored decoder `qr.js` (jsQR),
// loaded on first use.

/** The text of the code in a video's current frame, or null. */
export type QrReader = (video: HTMLVideoElement) => Promise<string | null>;

/** This browser can open a camera at all: not without HTTPS, for example. */
export const canScan = (): boolean => !!navigator.mediaDevices?.getUserMedia;

export async function qrReader(): Promise<QrReader> {
	const { BarcodeDetector } = window as any;
	if (BarcodeDetector) {
		try {
			if ((await BarcodeDetector.getSupportedFormats()).includes("qr_code")) {
				const detector = new BarcodeDetector({ formats: ["qr_code"] });
				return async (video) => (await detector.detect(video))[0]?.rawValue || null;
			}
		} catch {}
	}
	await loadJsQr();
	const { jsQR } = window as any;
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
	return async (video) => {
		const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
		const w = Math.round(video.videoWidth * scale);
		const h = Math.round(video.videoHeight * scale);
		if (!w || !h) return null;
		canvas.width = w;
		canvas.height = h;
		ctx.drawImage(video, 0, 0, w, h);
		return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data || null;
	};
}

function loadJsQr(): Promise<void> {
	return new Promise((resolve, reject) => {
		if ((window as any).jsQR) return resolve();
		const script = document.createElement("script");
		script.src = "qr.js";
		script.onload = () => resolve();
		script.onerror = reject;
		document.head.appendChild(script);
	});
}
