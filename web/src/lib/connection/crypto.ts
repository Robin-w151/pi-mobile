// The phone's half of the end-to-end envelope (the computer's is src/crypto.ts): NaCl secretbox under a
// per-device key, as base64url(nonce || box).

import nacl from "tweetnacl";

export function b64u(bytes: Uint8Array): string {
	let s = "";
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
	return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64u(text: string): Uint8Array<ArrayBuffer> {
	const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
	return out;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function seal(key: Uint8Array, value: unknown): string {
	const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
	const box = nacl.secretbox(enc.encode(JSON.stringify(value)), nonce, key);
	const out = new Uint8Array(nonce.length + box.length);
	out.set(nonce);
	out.set(box, nonce.length);
	return b64u(out);
}

/** The sealed value; throws when it was sealed with another key or changed on the way. */
export function open(key: Uint8Array, sealed: string): any {
	const raw = unb64u(sealed);
	const n = nacl.secretbox.nonceLength;
	const plain = nacl.secretbox.open(raw.subarray(n), raw.subarray(0, n), key);
	if (!plain) throw new Error("could not decrypt (wrong key?)");
	return JSON.parse(dec.decode(plain));
}
