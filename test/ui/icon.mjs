// The app's icon as an SVG: a lark whose body and legs form a π, with one gradient from its tail to its beak
// that turns turquoise in the left foot and pink in the right one. `npm run icons` (icons.mjs) writes it to
// web/static/icon.svg: change the icon here, not there.

/** The tile, from its top left to its bottom right corner. The eye has the darker colour. */
const TILE = ["#363b7d", "#14143a"];
const TURQUOISE = "#36e0d0";
const PINK = "#ff6f9c";
/** Along the bird, from the tail (0) to the beak (1). Paler blues and violets look grey beside each other. */
const BODY = [[0, TURQUOISE], [0.24, "#2f9dff"], [0.48, "#6a55ff"], [0.76, "#d44dff"], [1, PINK]];
/** What each leg starts with, below the body, before it takes the colour of its foot. */
const LEFT_LEG = "#2bb4ff";
const RIGHT_LEG = "#d44dff";

/** Tail, back, crest, head, beak, breast, right leg, the arch between the legs, left leg, belly. */
const LARK =
	"M58 176C56 161 73 153 84 163C126 198 178 210 216 194C244 182 257 160 253 138C250 124 241 115 228 108C218 102 221 90 232 89" +
	"C258 87 282 94 299 108C307 105 316 104 325 104C360 104 386 127 393 158L420 173C429 178 427 189 418 191L393 199C388 235 361 264 322 274" +
	"V346C322 360 328 367 337 367A25 25 0 0 1 337 417C296 417 272 390 272 346V312Q272 275 238 275Q205 275 205 312V392A25 25 0 0 1 155 392V274" +
	"C98 267 63 228 58 176Z";
/** Moves the lark to the middle. At this size it stays inside the circle that Android's round icons show. */
const PLACE = "translate(13.2 13.1) scale(0.989)";

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encoded = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** A colour in OKLab, where the colours halfway between two others look as strong as they do. */
function toLab(hex) {
	const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
}

function toHex([L, a, b]) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const rgb = [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	];
	return `#${rgb.map((c) => Math.round(255 * Math.min(1, encoded(Math.max(0, c)))).toString(16).padStart(2, "0")).join("")}`;
}

/** The colour at `t` between two others. */
function mix(from, to, t) {
	const end = toLab(to);
	return toHex(toLab(from).map((v, i) => v + (end[i] - v) * t));
}

const stop = (at, colour, opacity = 1) => `<stop offset="${+at.toFixed(3)}" stop-color="${colour}"${opacity < 1 ? ` stop-opacity="${opacity}"` : ""}/>`;

/** An SVG gradient mixes in sRGB, so each step gets three colours in between. */
function bodyStops() {
	const stops = BODY.slice(1).flatMap(([end, to], i) => {
		const [start, from] = BODY[i];
		return [0, 0.25, 0.5, 0.75].map((t) => stop(start + (end - start) * t, mix(from, to, t)));
	});
	return [...stops, stop(...BODY.at(-1))].join("");
}

/** A foot's colour, which fades into the body around it, so that no edge shows. */
const foot = (id, x, y, r, leg, colour) =>
	`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}">${[stop(0.12, colour), stop(0.5, mix(leg, colour, 0.2)), stop(0.72, leg, 0.7), stop(1, leg, 0)].join("")}</radialGradient>`;

export function iconSvg() {
	const defs = [
		`<linearGradient id="z" x2="1" y2="1"><stop stop-color="${TILE[0]}"/><stop offset="1" stop-color="${TILE[1]}"/></linearGradient>`,
		`<linearGradient id="a" gradientUnits="userSpaceOnUse" x1="58" y1="190" x2="425" y2="170">${bodyStops()}</linearGradient>`,
		foot("b", 180, 405, 142, LEFT_LEG, TURQUOISE),
		foot("c", 325, 400, 152, RIGHT_LEG, PINK),
		`<clipPath id="l"><path d="${LARK}"/></clipPath>`,
	];
	const lark = [
		'<g clip-path="url(#l)">',
		'	<path d="M40 70H450V430H40Z" fill="url(#a)"/>',
		// The two feet's colours meet in the arch, where there is nothing to paint.
		'	<path d="M140 255H238V425H140Z" fill="url(#b)"/>',
		'	<path d="M238 240H378V425H238Z" fill="url(#c)"/>',
		"</g>",
		`<circle cx="338" cy="154" r="15" fill="${TILE[1]}"/>`,
	];
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
	<!-- Drawn by test/ui/icon.mjs: change it there, then run "npm run icons". -->
	<defs>
		${defs.join("\n\t\t")}
	</defs>
	<rect width="512" height="512" rx="112" fill="url(#z)"/>
	<g transform="${PLACE}">
		${lark.join("\n\t\t")}
	</g>
</svg>
`;
}
