// The microphone, as dictation and voice mode ask for it.

export const MIC = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } as const satisfies MediaTrackConstraints;

/** Why there is no microphone, for the user. */
export function micError(e: any): string {
	if (e?.name === "NotAllowedError") return "Microphone access is blocked for this page. Allow it in the browser's site settings.";
	if (e?.name === "NotFoundError") return "No microphone found.";
	return `Microphone: ${e?.message || e}`;
}

/** Turns the microphone off. */
export const release = (stream: MediaStream): void => stream.getTracks().forEach((t) => t.stop());
