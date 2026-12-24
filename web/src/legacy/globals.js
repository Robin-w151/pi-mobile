// The logic in src/lib as the globals the scripts here read.
import * as PiCite from "../lib/transcript/cite/cite.ts";
import * as PiFleet from "../lib/connection/fleet.ts";
import * as PiMd from "../lib/shared/markdown/md.ts";
import * as PiVoiceCore from "../lib/voice/core.ts";

Object.assign(window, { PiCite, PiFleet, PiMd, PiVoiceCore });
