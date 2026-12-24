// What a dictation goes through, and what a press on the mic means in it. Hold the mic and talk, let go to finish; or
// tap once to start and again to finish.

export const Phase = {
	Idle: "idle",
	/** The phone was asked for the microphone; the first time it asks you. */
	Starting: "starting",
	Recording: "recording",
	/** The recorder hands over what it has. */
	Stopping: "stopping",
	/** The computer finds out what you meant. */
	Understanding: "understanding",
} as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

export const Step = {
	Start: "start",
	/** The microphone is on. */
	Ready: "ready",
	/** You ended it, or the time is up. */
	Finish: "finish",
	Understand: "understand",
	/** Nothing is left to do: it worked, was thrown away, or failed. */
	End: "end",
} as const;
export type Step = (typeof Step)[keyof typeof Step];

const NEXT: Record<Phase, Partial<Record<Step, Phase>>> = {
	idle: { start: Phase.Starting },
	starting: { ready: Phase.Recording, end: Phase.Idle },
	// Never straight to idle: what was recorded has to be dealt with.
	recording: { finish: Phase.Stopping },
	stopping: { understand: Phase.Understanding, end: Phase.Idle },
	understanding: { end: Phase.Idle },
};

/** The phase after this step; null when the step isn't possible now. */
export const next = (phase: Phase, step: Step): Phase | null => NEXT[phase][step] ?? null;

/** A press at least this long is a hold. */
export const HOLD_MS = 350;

/** What the finger on the mic does. */
export const Gesture = {
	Start: "start",
	Finish: "finish",
	/** The recording goes on without the finger, until the next tap. */
	LetGo: "let-go",
	Nothing: "nothing",
} as const;
export type Gesture = (typeof Gesture)[keyof typeof Gesture];

/** The finger goes down (or the mic is used from the keyboard). */
export function press(phase: Phase): Gesture {
	if (phase === Phase.Idle) return Gesture.Start;
	return phase === Phase.Recording ? Gesture.Finish : Gesture.Nothing;
}

/**
 * The finger comes up after `heldMs`. Before the microphone is on, nothing was said yet, however long you held it
 * (often you had to let go to allow the microphone): the recording then starts as if you had tapped.
 */
export function lift(phase: Phase, heldMs: number): Gesture {
	if (phase === Phase.Recording) return heldMs >= HOLD_MS ? Gesture.Finish : Gesture.LetGo;
	return phase === Phase.Starting ? Gesture.LetGo : Gesture.Nothing;
}
