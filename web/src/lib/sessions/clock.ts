// One tick a second for every elapsed time on screen, so two that show the same run change together.

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

/** Calls `listener` every second. Returns how to stop. */
export function everySecond(listener: () => void): () => void {
	listeners.add(listener);
	timer ??= setInterval(() => {
		for (const l of [...listeners]) l();
	}, 1000);
	return () => {
		listeners.delete(listener);
		if (listeners.size) return;
		clearInterval(timer);
		timer = undefined;
	};
}
