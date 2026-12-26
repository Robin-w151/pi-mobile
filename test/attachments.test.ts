// What fits in a message (web/src/lib/shared/attachments/files.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { ATTACHED_FILE_MAX, ATTACHED_TOTAL_MAX } from "../src/protocol.ts";
import { type Attachment, attachedBytes, FILE_MAX, FILES_TOTAL_MAX, fileSize, type ImageAttachment, readFiles, takePastedFiles } from "../web/src/lib/shared/attachments/files.ts";

const MB = 1024 * 1024;
const file = (name: string, size: number, type = "application/pdf") => ({ name, size, type }) as File;
const image = (bytes: number): ImageAttachment => ({ kind: "image", mimeType: "image/jpeg", data: "A".repeat((bytes / 3) * 4), preview: "" });

/** Reads `files` as the app does, next to what is attached. */
async function attach(files: File[], attached: Attachment[] = [], io = {}) {
	const list = [...attached];
	const refused: string[] = [];
	const read = { downscale: async () => image(300), base64: async () => "AAAA", ...io };
	await readFiles(files, { list: () => list, add: (a) => list.push(a), refuse: (why) => refused.push(why) }, read);
	return { list, refused, names: list.map((a) => (a.kind === "file" ? a.name : a.kind)) };
}

test("the limits are pi's", () => {
	assert.equal(FILE_MAX, ATTACHED_FILE_MAX);
	assert.equal(FILES_TOTAL_MAX, ATTACHED_TOTAL_MAX);
});

test("a file over 10 MB is refused by name, the others are attached", async () => {
	const { names, refused } = await attach([file("a.pdf", 10 * MB), file("huge.bin", 10 * MB + 1), file("b.txt", 5)]);
	assert.deepEqual(names, ["a.pdf", "b.txt"]);
	assert.deepEqual(refused, ["huge.bin is larger than 10 MB"]);
});

test("20 MB together, images included: the one that doesn't fit is named", async () => {
	const { names, refused } = await attach([file("a.pdf", 10 * MB), file("shot.png", 9 * MB, "image/png"), file("b.pdf", 10 * MB), file("c.pdf", 9 * MB)]);
	assert.deepEqual(names, ["a.pdf", "image", "c.pdf"]);
	assert.deepEqual(refused, ["b.pdf doesn't fit: attachments can be 20 MB together"]);
	const full = await attach([file("shot.png", 1, "image/png")], [{ kind: "file", name: "a", mimeType: "", data: "", size: 20 * MB }]);
	assert.deepEqual([full.names, full.refused], [["a"], ["shot.png doesn't fit: attachments can be 20 MB together"]]);
});

test("what came in while a file was read counts", async () => {
	const list: Attachment[] = [];
	const refused: string[] = [];
	const base64 = async (f: File) => {
		if (f.name === "slow.bin") list.push({ kind: "file", name: "meanwhile", mimeType: "", data: "", size: 15 * MB });
		return "AAAA";
	};
	await readFiles([file("slow.bin", 6 * MB)], { list: () => list, add: (a) => list.push(a), refuse: (why) => refused.push(why) }, { downscale: async () => image(300), base64 });
	assert.deepEqual([list.length, refused], [1, ["slow.bin doesn't fit: attachments can be 20 MB together"]]);
});

test("a message's own attachments don't count: they are on pi's computer already", async () => {
	const own: Attachment[] = [{ kind: "file", orig: 0, name: "report.pdf" }, { kind: "image", orig: 0, load: Promise.resolve("") }];
	assert.equal(attachedBytes([...own, image(3000), { kind: "file", name: "a", mimeType: "", data: "", size: 7 }]), 3007);
});

test("an image the browser can't draw goes as a file; one that can't be read is named", async () => {
	const { list, refused } = await attach([file("photo.heic", 9, "image/heic"), file("gone.txt", 3), file("", 3, "")], [], {
		downscale: () => Promise.reject(new Error("unsupported image")),
		base64: (f: File) => (f.name === "gone.txt" ? Promise.reject(new Error("no permission")) : Promise.resolve("QQ==")),
	});
	assert.deepEqual(list, [
		{ kind: "file", name: "photo.heic", mimeType: "image/heic", size: 9, data: "QQ==" },
		{ kind: "file", name: "file", mimeType: "application/octet-stream", size: 3, data: "QQ==" },
	]);
	assert.deepEqual(refused, ["Could not read gone.txt: no permission"]);
});

test("sizes in words", () => assert.deepEqual([0, 1023, 1024, 1.5 * MB].map(fileSize), ["0 B", "1023 B", "1 KB", "1.5 MB"]));

test("a paste: files are taken, unless there is text with them", () => {
	const png = file("image.png", 1, "image/png");
	const paste = (text: string, files: File[]) => {
		let taken = false;
		const clipboardData = { files, getData: () => text } as unknown as DataTransfer;
		return [takePastedFiles({ clipboardData, preventDefault: () => (taken = true) }).length, taken];
	};
	assert.deepEqual(paste("", [png]), [1, true]);
	assert.deepEqual(paste("https://example.com/cat.png\n", [png]), [1, true], "a copied image with its address");
	assert.deepEqual(paste("my report.pdf\nb.txt", [file("my report.pdf", 1), file("b.txt", 1)]), [2, true], "copied files with their names");
	assert.deepEqual(paste("Total\t42", [png]), [0, false], "cells with their picture");
	assert.deepEqual(paste("words", []), [0, false]);
	assert.deepEqual(paste("https://example.com", []), [0, false]);
	assert.equal(takePastedFiles({ clipboardData: null, preventDefault: () => assert.fail() }).length, 0);
});
