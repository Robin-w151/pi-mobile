// The app's icon as an SVG: one line that draws a π, with its colour running along it. SVG has no gradient
// along a path, so the line is cut into pieces, each with its own gradient. `npm run icons` (icons.mjs)
// writes it to web/static/icon.svg: change the icon here, not there.

/** The line's colours from the left foot to the right one, evenly spaced. */
const COLOURS = ["#36e0d0", "#4aa8ff", "#7c6bff", "#d65cff", "#ff6f9c"];
/** The tile, from its top left to its bottom right corner. */
const TILE = ["#363b7d", "#14143a"];
const SHADOW = "#0a0820";
const WIDTH = 38;

const QUARTER = Math.PI / 2;
/** In drawing order. `d` starts 1 px before the piece does, so that no gap shows between two pieces. */
const PIECES = [
	{ id: "a", from: [200, 382], to: [200, 164], length: 218, d: "M200 382V164" },
	{ id: "b", from: [200, 164], to: [150, 114], length: 50 * QUARTER, d: "M200 165V164A50 50 0 0 0 150 114" },
	{ id: "c", from: [150, 114], to: [100, 164], length: 50 * QUARTER, d: "M151 114H150A50 50 0 0 0 100 164" },
	{ id: "d", from: [100, 164], to: [150, 214], length: 50 * QUARTER, d: "M100 163V164A50 50 0 0 0 150 214" },
	{ id: "e", from: [150, 214], to: [350, 214], length: 200, d: "M149 214H350" },
	{ id: "f", from: [350, 214], to: [388, 176], length: 38 * QUARTER, d: "M349 214H350A38 38 0 0 0 388 176" },
	{ id: "g", from: [388, 176], to: [350, 138], length: 38 * QUARTER, d: "M388 177V176A38 38 0 0 0 350 138" },
	{ id: "h", from: [350, 138], to: [312, 176], length: 38 * QUARTER, d: "M351 138H350A38 38 0 0 0 312 176" },
	{ id: "i", from: [312, 176], to: [312, 326], length: 150, d: "M312 175V326" },
	{ id: "j", from: [312, 326], to: [362, 380], length: 80, d: "M312 325V326C312 362 330 380 362 380" },
];
const TOTAL = PIECES.reduce((sum, piece) => sum + piece.length, 0);

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The line's colour at `t`, from 0 (left foot) to 1 (right foot). */
function colourAt(t) {
	const x = Math.min(1, t) * (COLOURS.length - 1);
	const i = Math.min(COLOURS.length - 2, Math.floor(x));
	const next = channels(COLOURS[i + 1]);
	return `#${channels(COLOURS[i]).map((v, k) => Math.round(v + (next[k] - v) * (x - i)).toString(16).padStart(2, "0")).join("")}`;
}

/** The colour halfway along the pieces `first` to `last`. */
function middle(first, last) {
	const start = (id) => PIECES.slice(0, PIECES.findIndex((p) => p.id === id)).reduce((sum, p) => sum + p.length, 0);
	return colourAt((start(first) + start(last) + PIECES.find((p) => p.id === last).length) / 2 / TOTAL);
}

function gradients() {
	let walked = 0;
	return PIECES.map(({ id, from, to, length }) => {
		const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => `<stop offset="${t}" stop-color="${colourAt((walked + length * t) / TOTAL)}"/>`);
		walked += length;
		return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}">${stops.join("")}</linearGradient>`;
	});
}

const shadow = (id, direction) =>
	`<linearGradient id="${id}" ${direction}>${[[0, 0], [0.3, 0.6], [0.7, 0.6], [1, 0]].map(([at, opacity]) => `<stop offset="${at}" stop-color="${SHADOW}" stop-opacity="${opacity}"/>`).join("")}</linearGradient>`;

const pieces = (ids) =>
	PIECES.filter((p) => ids.includes(p.id)).map((p) => `<path d="${p.d}" stroke="url(#${p.id})"${p.id === "a" ? ' stroke-linecap="round"' : ""}/>`);

/** A plain line under a loop: the tile would shine through where two of its pieces meet. */
const under = (d, colour) => `<path d="${d}" stroke="${colour}" stroke-width="${WIDTH - 1}"/>`;

export function iconSvg() {
	const defs = [
		`<linearGradient id="z" x2="1" y2="1"><stop stop-color="${TILE[0]}"/><stop offset="1" stop-color="${TILE[1]}"/></linearGradient>`,
		...gradients(),
		shadow("s", 'x2="0" y2="1"'),
		shadow("t", 'x2="1" y2="0"'),
	];
	const line = [
		under("M200 170V164A50 50 0 1 0 150 214H156", middle("b", "d")),
		...pieces("abcd"),
		// The roof's shadow on the left leg, then the roof over both.
		'<path d="M181 172H219V256H181Z" fill="url(#s)" stroke="none"/>',
		under("M344 214H350A38 38 0 1 0 312 176V182", middle("f", "h")),
		...pieces("efgh"),
		// The right leg's shadow on the roof, then the leg over both.
		'<path d="M270 195H354V233H270Z" fill="url(#t)" stroke="none"/>',
		...pieces("ij"),
		`<circle cx="362" cy="380" r="${WIDTH / 2}" fill="${COLOURS.at(-1)}" stroke="none"/>`,
	];
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
	<!-- Drawn by test/ui/icon.mjs: change it there, then run "npm run icons". -->
	<defs>
		${defs.join("\n\t\t")}
	</defs>
	<rect width="512" height="512" rx="112" fill="url(#z)"/>
	<g transform="translate(12 8)" fill="none" stroke-width="${WIDTH}">
		${line.join("\n\t\t")}
	</g>
</svg>
`;
}
