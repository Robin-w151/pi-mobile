// Starts the app's scripts. They share window.Pi* globals and read each other's as they load, so the
// order matters.
import "./nacl.js";
import "./fleet.js";
import "./cite.js";
import "./md.js";
import "./app.js";
import "./voice-core.js";
import "./draft.js";
import "./voice.js";
