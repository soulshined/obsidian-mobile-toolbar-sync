/**
 * The synced unit: one toolbar configuration plus who/when produced it.
 * Conflict rule: newest `updatedAt` wins; `deviceId` breaks ties.
 */
export interface ToolbarRecord {
	/** Exact value of `mobileToolbarCommands` from app.json (kept verbatim, never filtered). */
	commands: unknown[];
	updatedAt: number;
	deviceId: string;
}

export function isRecord(value: unknown): value is ToolbarRecord {
	if (!value || typeof value !== "object") return false;
	const r = value as Record<string, unknown>;
	return (
		Array.isArray(r.commands) &&
		typeof r.updatedAt === "number" &&
		Number.isFinite(r.updatedAt) &&
		typeof r.deviceId === "string"
	);
}

export function parseRecord(text: string | null | undefined): ToolbarRecord | null {
	if (!text) return null;
	try {
		const parsed: unknown = JSON.parse(text);
		return isRecord(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

/** True if `a` should win over `b`. */
export function isNewer(a: ToolbarRecord, b: ToolbarRecord | null): boolean {
	if (!b) return true;
	if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
	return a.deviceId > b.deviceId;
}

export function newest(records: (ToolbarRecord | null)[]): ToolbarRecord | null {
	let best: ToolbarRecord | null = null;
	for (const r of records) {
		if (r && isNewer(r, best)) best = r;
	}
	return best;
}

export function sameCommands(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

export function sameRecord(a: ToolbarRecord | null, b: ToolbarRecord | null): boolean {
	if (!a || !b) return a === b;
	return a.updatedAt === b.updatedAt && a.deviceId === b.deviceId && sameCommands(a.commands, b.commands);
}
