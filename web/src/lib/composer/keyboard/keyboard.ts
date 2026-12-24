// The on-screen keyboard.
//
// iOS doesn't shrink the layout viewport for the keyboard and keeps env(safe-area-inset-bottom) at 34 px
// while it is up, so the composer's bottom padding left a gap above the keyboard (its accessory bar) and
// the page scrolled the header away. While the keyboard is open the app takes the visible height and the
// composer drops the inset (`html.kb`, `--kb`). The height comes from visualViewport.
function keyboard(height: number): void {
	const open = height > 80;
	const root = document.documentElement;
	if (open === root.classList.contains("kb") && (!open || root.style.getPropertyValue("--kb") === `${Math.round(height)}px`)) return;
	root.style.setProperty("--kb", `${open ? Math.round(height) : 0}px`);
	root.classList.toggle("kb", open);
	// iOS scrolled the page to show the field; the app now fits above the keyboard, so put it back.
	if (open) {
		requestAnimationFrame(() => window.scrollTo(0, 0));
		// WebKit may reveal the field again once the keyboard has settled.
		setTimeout(() => document.documentElement.classList.contains("kb") && window.scrollTo(0, 0), 60);
	}
}

/** Once, for as long as the app is open. */
export function watchKeyboard(): void {
	// Putting the keyboard away without the accessory bar's Done: a swipe down on the transcript, as in
	// Messages. The page fits above the keyboard and doesn't scroll as a whole, so the
	// web view's own swipe-to-dismiss never fires; the transcript's scroller does it instead.
	let startY: number | null = null;
	const scroller = document.getElementById("scroller")!;
	scroller.addEventListener("touchstart", (e) => (startY = e.touches.length === 1 ? e.touches[0].clientY : null), { passive: true });
	scroller.addEventListener(
		"touchmove",
		(e) => {
			if (startY === null || !document.documentElement.classList.contains("kb")) return;
			if (e.touches[0].clientY - startY > 24) {
				startY = null;
				(document.activeElement as HTMLElement | null)?.blur?.();
			}
		},
		{ passive: true },
	);
	const vv = window.visualViewport;
	if (!vv) return;
	const editing = () => document.activeElement?.matches?.("input, textarea, [contenteditable]") ?? false;
	const update = () => {
		// Pinch zoom also shrinks the visual viewport: only a keyboard over a field counts.
		const covered = vv.scale > 1.01 || !editing() ? 0 : window.innerHeight - vv.height;
		keyboard(covered);
	};
	vv.addEventListener("resize", update);
	document.addEventListener("focusout", () => setTimeout(update, 50));
}
