// The one audio context: iOS allows few, and dictation and voice mode never record at the same time.

let context: AudioContext | null = null;

/** The page's audio context, running. iOS starts it only in a tap, or while the microphone is on. */
export function audioContext(): AudioContext {
	context ||= new (window.AudioContext || (window as any).webkitAudioContext)();
	if (context.state === "suspended") context.resume().catch(() => {});
	return context;
}
