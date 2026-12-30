/** What the bar over a document says while the chat is hidden (Waiting.svelte). Of several, the first in this order. */
export const Waits = {
	/** pi asks something in this session. */
	Question: "question",
	/** Other sessions need you. */
	Elsewhere: "elsewhere",
	/** The session's computer can't be reached. */
	Connection: "connection",
	/** A computer refused this phone. */
	Refused: "refused",
} as const;
export type Waits = (typeof Waits)[keyof typeof Waits];
