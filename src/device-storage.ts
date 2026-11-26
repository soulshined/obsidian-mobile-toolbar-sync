import { ToolbarRecord, parseRecord } from "./record";

// Raw window.localStorage is shared by every vault on this device (same WebView origin).
const SHARED_KEY = "mobile-toolbar-sync:record";
const DEVICE_KEY = "mobile-toolbar-sync:device-id";

export function isSharedRecordKey(key: string | null): boolean {
	return key === SHARED_KEY;
}

export function readSharedRecord(): ToolbarRecord | null {
	try {
		return parseRecord(window.localStorage.getItem(SHARED_KEY));
	} catch {
		return null;
	}
}

export function writeSharedRecord(record: ToolbarRecord): void {
	try {
		window.localStorage.setItem(SHARED_KEY, JSON.stringify(record));
	} catch (err) {
		console.warn("[mobile-toolbar-sync] could not write shared storage", err);
	}
}

export function getDeviceId(): string {
	try {
		const existing = window.localStorage.getItem(DEVICE_KEY);
		if (existing) return existing;

		const id = randomId();
		window.localStorage.setItem(DEVICE_KEY, id);
		return id;
	} catch {
		// Storage unavailable: a per-session id still gives deterministic tie-breaks.
		return `ephemeral-${Math.random().toString(36).slice(2)}`;
	}
}

function randomId(): string {
	if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
		return crypto.randomUUID();
	}
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
