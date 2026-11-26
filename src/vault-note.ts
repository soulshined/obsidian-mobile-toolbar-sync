import { DataAdapter } from "obsidian";
import { ToolbarRecord, parseRecord } from "./record";

// A Markdown note rather than .json, because every sync tool carries notes.
const HEADER = "<!-- Managed by the Mobile Toolbar Sync plugin. Don't edit by hand. -->";
const JSON_BLOCK = /```json\s*\n([\s\S]*?)\n```/;

export async function readVaultNote(adapter: DataAdapter, path: string): Promise<ToolbarRecord | null> {
	try {
		if (!(await adapter.exists(path))) return null;
		const text = await adapter.read(path);
		return parseRecord(text.match(JSON_BLOCK)?.[1]);
	} catch {
		return null;
	}
}

export async function writeVaultNote(adapter: DataAdapter, path: string, record: ToolbarRecord): Promise<void> {
	const json = JSON.stringify(record, null, 2);
	await adapter.write(path, `${HEADER}\n\n\`\`\`json\n${json}\n\`\`\`\n`);
}
