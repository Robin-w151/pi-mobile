// The logic in src/lib as the globals the scripts here read.
import * as PiFleet from "../lib/connection/fleet.ts";
import * as PiVoiceCore from "../lib/voice/core.ts";

Object.assign(window, { PiFleet, PiVoiceCore });
