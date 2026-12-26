// Saving text as a file on the phone.

/** How long the browser may take to fetch the file: iOS asks first. */
const KEEP_MS = 60_000;

/** Hands `text` to the browser as a file called `name`. The browser says itself how that goes. */
export function downloadText(text: string, name: string, type = "text/markdown"): void {
	const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), KEEP_MS);
}
