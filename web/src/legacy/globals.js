// The logic in src/lib as the globals voice.js reads.
import * as PiFleet from "../lib/connection/fleet.ts";
import { audioContext } from "../lib/voice/audio/context.ts";
import { earcon } from "../lib/voice/audio/earcons.ts";
import { analyserFor, levelOf } from "../lib/voice/audio/levels.ts";
import { MIC, micError } from "../lib/voice/audio/microphone.ts";
import { blobToBase64, wav } from "../lib/voice/audio/wav.ts";
import * as PiVoiceCore from "../lib/voice/core.ts";

/** The microphone and the sound of dictation: voice mode uses the same ones. */
const PiVoiceAudio = { audioContext, analyserFor, levelOf, earcon, wav, blobToBase64, MIC, micError };

Object.assign(window, { PiFleet, PiVoiceCore, PiVoiceAudio });
