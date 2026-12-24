import type { ConnectionStoreInterface } from "../connection/connection.svelte.ts";
import type { SheetStoreInterface } from "../shared/sheet/sheet.svelte.ts";
import Menu from "./Menu.svelte";

export function openMenu({ sheets, connection }: { sheets: SheetStoreInterface; connection: ConnectionStoreInterface }): void {
	sheets.open(Menu, {}, {
		title: "pi mobile",
		subtitle: () => `Connected to ${connection.several ? `${connection.machines.length} computers` : connection.device?.host || "your computer"}`,
	});
}
