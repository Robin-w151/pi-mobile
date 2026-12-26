// Reading what you attach: what it weighs, what is too large, images made smaller. No runes, so tests can import it.

/** An image, sent as a small JPEG. */
export interface ImageAttachment {
	kind: "image";
	mimeType: string;
	/** Base64. */
	data: string;
	/** What to show, a data URL. */
	preview: string;
}
/** Any other file, sent as it is: pi's computer saves it and pi reads it from there. */
export interface FileAttachment {
	kind: "file";
	name: string;
	mimeType: string;
	data: string;
	size: number;
}
/** What is new in a message. */
export type NewAttachment = ImageAttachment | FileAttachment;
/** What a message had when you edit it, the `orig`th of its kind: it is on pi's computer already. */
export type OwnAttachment = { kind: "file"; orig: number; name: string } | { kind: "image"; orig: number; load: Promise<string> };
export type Attachment = NewAttachment | OwnAttachment;

export const isNew = (a: Attachment): a is NewAttachment => !("orig" in a);

// Up to these sizes (bytes). Keep them in step with ATTACHED_FILE_MAX / ATTACHED_TOTAL_MAX in src/protocol.ts: the
// total, images included, is what fits the hub's request limit once base64'd and sealed (×16/9).
export const FILE_MAX = 10 * 1024 * 1024;
export const FILES_TOTAL_MAX = 20 * 1024 * 1024;

const decoded = (base64: string): number => Math.ceil((base64.length * 3) / 4);

/** What travels with the message. */
export function attachedBytes(list: readonly Attachment[]): number {
	return list.reduce((n, a) => n + (!isNew(a) ? 0 : a.kind === "file" ? a.size : decoded(a.data)), 0);
}

export function fileSize(n: number): string {
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
	return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Takes the files out of a paste, an image say, so the text field doesn't get them. Text wins: Word and Excel put a
 * picture of the text beside it. But an address is where a copied image is from, and a copied file brings its name.
 */
export function takePastedFiles(e: Pick<ClipboardEvent, "clipboardData" | "preventDefault">): File[] {
	const files = [...(e.clipboardData?.files ?? [])];
	const lines = (e.clipboardData?.getData("text/plain") ?? "").split(/[\r\n]+/).filter((l) => l.trim());
	if (!files.length || lines.some((l) => !/^\s*[a-z][a-z\d+.-]*:\S+\s*$/i.test(l) && !files.some((f) => f.name === l.trim()))) return [];
	e.preventDefault();
	return files;
}

/** Where what was read goes. */
export interface Destination {
	/** What is attached by now. */
	list: () => readonly Attachment[];
	add: (a: NewAttachment) => void;
	/** One doesn't fit or can't be read: says which, and why. */
	refuse: (why: string) => void;
}

/** Reads picked or pasted files, one after the other. `io` is for tests. */
export async function readFiles(files: readonly File[], { list, add, refuse }: Destination, io = { downscale, base64 }): Promise<void> {
	const tooMuch = (f: File, size: number): boolean => {
		if (attachedBytes(list()) + size <= FILES_TOTAL_MAX) return false;
		refuse(`${f.name} doesn't fit: attachments can be 20 MB together`);
		return true;
	};
	for (const f of files) {
		if (f.type.startsWith("image/")) {
			try {
				const img = await io.downscale(f);
				// Checked after the await, against what is attached by then (another pick may have added some).
				if (!tooMuch(f, decoded(img.data))) add(img);
				continue;
			} catch {
				// An image this browser can't draw (HEIC, say) goes as a file; pi's computer may read it.
			}
		}
		if (f.size > FILE_MAX) {
			refuse(`${f.name} is larger than 10 MB`);
			continue;
		}
		if (tooMuch(f, f.size)) continue;
		try {
			const data = await io.base64(f);
			if (!tooMuch(f, f.size)) add({ kind: "file", name: f.name || "file", mimeType: f.type || "application/octet-stream", size: f.size, data });
		} catch (e: any) {
			refuse(`Could not read ${f.name}: ${e.message}`);
		}
	}
}

function base64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader();
		r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
		r.onerror = () => reject(r.error || new Error("unreadable file"));
		r.readAsDataURL(file);
	});
}

function downscale(file: File, max = 1600): Promise<ImageAttachment> {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			const scale = Math.min(1, max / Math.max(img.width, img.height));
			const c = document.createElement("canvas");
			c.width = Math.round(img.width * scale);
			c.height = Math.round(img.height * scale);
			c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
			URL.revokeObjectURL(url);
			const dataUrl = c.toDataURL("image/jpeg", 0.85);
			resolve({ kind: "image", preview: dataUrl, data: dataUrl.split(",")[1], mimeType: "image/jpeg" });
		};
		img.onerror = () => reject(new Error("unsupported image"));
		img.src = url;
	});
}
