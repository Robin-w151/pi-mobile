// What to say about trusting a folder when a session starts there: the values of `src/trust.ts`. The app is built without
// the hub's code, so it only takes the type from there.

import type { Trust as HubTrust } from "../../../../../src/trust.ts";

export const Trust = { Ask: "ask", Always: "always", Once: "once", No: "no" } as const satisfies { [K in keyof typeof HubTrust]: (typeof HubTrust)[K] };
export type Trust = HubTrust;
