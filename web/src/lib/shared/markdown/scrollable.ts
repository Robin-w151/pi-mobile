/**
 * Code and tables scroll sideways in themselves, so they must be reachable by keyboard. `html` comes from md.ts, which
 * escapes everything: a `<pre` or `<table` in it is always a tag. Done in the HTML, because an attachment for each
 * text shows in the time to load a long session.
 */
export const scrollable = (html: string): string => html.replace(/<(?:pre|table)\b/g, '$& tabindex="0"');
