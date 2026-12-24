// What this phone remembers: JSON values in localStorage. Storage can be full, blocked or hold something broken;
// the app then works without it.

export const store = {
	/** The stored value, or null: nothing stored, not JSON, or no storage. */
	get(key: string): any {
		try {
			return JSON.parse(localStorage.getItem(key) || "null");
		} catch {
			return null;
		}
	},
	/** Stores a value; null or undefined removes it. */
	set(key: string, value: unknown): void {
		try {
			if (value === null || value === undefined) localStorage.removeItem(key);
			else localStorage.setItem(key, JSON.stringify(value));
		} catch {}
	},
};
