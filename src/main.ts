import { Notice, Plugin, TAbstractFile, debounce, normalizePath } from "obsidian";
import { getDeviceId, isSharedRecordKey, readSharedRecord, writeSharedRecord } from "./device-storage";
import { ToolbarRecord, isRecord, newest, sameCommands, sameRecord } from "./record";
import { DEFAULT_SETTINGS, Settings, SettingsTab } from "./settings";
import { readVaultNote, writeVaultNote } from "./vault-note";

const CONFIG_KEY = "mobileToolbarCommands";

// Stored per vault and per device by app.saveLocalStorage; never synced.
const LAST_APPLIED_KEY = "mobile-toolbar-sync:last-applied";

const POLL_MS = 15_000;

type Outcome = "unchanged" | "applied" | "published" | "unavailable" | "error";

const OUTCOME_MESSAGES: Record<Outcome, string> = {
	unchanged:
		"Toolbar is already up to date. Changes from other devices arrive once your vault sync delivers them.",
	applied: "Toolbar updated from another vault or device.",
	published: "Toolbar change shared with your other vaults.",
	unavailable: "Couldn't access the toolbar setting in this version of Obsidian.",
	error: "Toolbar sync failed. See the developer console for details.",
};

interface PluginData {
	settings: Settings;
	record: ToolbarRecord | null;
}

// Undocumented vault API backing app.json.
interface VaultConfigApi {
	getConfig?(key: string): unknown;
	setConfig?(key: string, value: unknown): void;
}

interface StoredCopies {
	pluginData: ToolbarRecord | null;
	vaultNote: ToolbarRecord | null;
	device: ToolbarRecord | null;
}

export default class MobileToolbarSync extends Plugin {
	data: PluginData = { settings: { ...DEFAULT_SETTINGS }, record: null };
	deviceId = "";

	private inFlight: Promise<Outcome> | null = null;
	private rerun = false;
	private applying = false;
	private restoreSetConfig: (() => void) | null = null;

	requestReconcile = debounce(() => void this.reconcile(), 300, true);

	async onload(): Promise<void> {
		await this.loadPluginData();
		this.deviceId = getDeviceId();

		this.addSettingTab(new SettingsTab(this.app, this));
		this.addCommand({
			id: "sync-now",
			name: "Sync toolbar now",
			callback: () => void this.syncNow(),
		});

		this.patchSetConfig();
		this.registerTriggers();
		void navigator.storage?.persist?.().catch(() => undefined);

		this.app.workspace.onLayoutReady(() => this.requestReconcile());
	}

	onunload(): void {
		this.restoreSetConfig?.();
	}

	// Called by Obsidian when data.json changes on disk, e.g. delivered by Obsidian Sync.
	async onExternalSettingsChange(): Promise<void> {
		await this.loadPluginData();
		this.requestReconcile();
	}

	async loadPluginData(): Promise<void> {
		const raw = ((await this.loadData()) ?? {}) as Partial<PluginData>;
		this.data = {
			settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
			record: isRecord(raw.record) ? raw.record : null,
		};
	}

	async savePluginData(): Promise<void> {
		await this.saveData(this.data);
	}

	async syncNow(): Promise<void> {
		const outcome = await this.reconcile();
		new Notice(OUTCOME_MESSAGES[outcome]);
	}

	private registerTriggers(): void {
		const vault = this.app.vault;

		this.registerDomEvent(window, "storage", (e: StorageEvent) => {
			if (isSharedRecordKey(e.key)) this.requestReconcile();
		});
		this.registerDomEvent(window, "focus", () => this.requestReconcile());
		this.registerDomEvent(document, "visibilitychange", () => {
			if (document.visibilityState === "visible") this.requestReconcile();
		});

		this.registerEvent(vault.on("modify", (f) => this.onVaultFileEvent(f)));
		this.registerEvent(vault.on("create", (f) => this.onVaultFileEvent(f)));

		this.registerInterval(window.setInterval(() => this.requestReconcile(), POLL_MS));
	}

	// Serialised: a call arriving mid-run schedules one more pass and waits for it,
	// so a manual sync never returns before the work it asked for is done.
	reconcile(): Promise<Outcome> {
		if (this.inFlight) {
			this.rerun = true;
			return this.inFlight;
		}
		this.inFlight = this.runPasses();
		return this.inFlight;
	}

	private async runPasses(): Promise<Outcome> {
		let outcome: Outcome = "unchanged";
		try {
			do {
				this.rerun = false;
				const result = await this.reconcileOnce();
				if (result !== "unchanged") outcome = result;
			} while (this.rerun);
		} catch (err) {
			console.error("[mobile-toolbar-sync]", err);
			outcome = "error";
		} finally {
			this.inFlight = null;
		}
		return outcome;
	}

	private async reconcileOnce(): Promise<Outcome> {
		const config = this.configApi();
		if (!config) {
			console.warn("[mobile-toolbar-sync] vault config API unavailable; nothing to do.");
			return "unavailable";
		}

		const current = config.getConfig(CONFIG_KEY);
		const copies = await this.readCopies();
		const known = [copies.pluginData, copies.vaultNote, copies.device];

		const localEdit = await this.detectLocalEdit(current, known);
		const winner = localEdit ?? newest(known);
		if (!winner) return "unchanged";

		const applied = this.applyToVault(config, current, winner);
		await this.writeCopies(copies, winner);

		if (applied) return "applied";
		return localEdit ? "published" : "unchanged";
	}

	private configApi(): Required<VaultConfigApi> | null {
		const vault = this.app.vault as unknown as VaultConfigApi;
		if (typeof vault.getConfig !== "function" || typeof vault.setConfig !== "function") return null;
		return vault as Required<VaultConfigApi>;
	}

	private async readCopies(): Promise<StoredCopies> {
		return {
			pluginData: this.data.record,
			vaultNote: this.usesVaultNote() ? await readVaultNote(this.app.vault.adapter, this.vaultNotePath()) : null,
			device: readSharedRecord(),
		};
	}

	// A local edit is detected by comparing app.json with what was last applied in this
	// vault on this device, so a record arriving from elsewhere is never mistaken for one.
	private async detectLocalEdit(current: unknown, known: (ToolbarRecord | null)[]): Promise<ToolbarRecord | null> {
		if (!Array.isArray(current)) return null;

		const latest = newest(known);
		const lastApplied = this.app.loadLocalStorage(LAST_APPLIED_KEY) as string | null;

		if (lastApplied === null) {
			// First run in this vault: adopt the shared toolbar, or seed it if there is none.
			return latest ? null : this.newRecord(current, await this.appJsonMtime());
		}

		const changedHere = JSON.stringify(current) !== lastApplied;
		const alreadyKnown = known.some((r) => r && sameCommands(r.commands, current));
		if (!changedHere || alreadyKnown) return null;

		// Stamp after every known record so clock skew can't make a fresh edit look older.
		return this.newRecord(current, Math.max(Date.now(), (latest?.updatedAt ?? 0) + 1));
	}

	private newRecord(commands: unknown[], updatedAt: number): ToolbarRecord {
		return { commands, updatedAt, deviceId: this.deviceId };
	}

	private applyToVault(config: Required<VaultConfigApi>, current: unknown, winner: ToolbarRecord): boolean {
		const changed = !sameCommands(current, winner.commands);
		if (changed) {
			this.applying = true;
			try {
				config.setConfig(CONFIG_KEY, winner.commands);
			} finally {
				this.applying = false;
			}
		}
		this.app.saveLocalStorage(LAST_APPLIED_KEY, JSON.stringify(winner.commands));
		return changed;
	}

	private async writeCopies(copies: StoredCopies, winner: ToolbarRecord): Promise<void> {
		if (!sameRecord(this.data.record, winner)) {
			this.data.record = winner;
			await this.savePluginData();
		}
		if (this.usesVaultNote() && !sameRecord(copies.vaultNote, winner)) {
			await writeVaultNote(this.app.vault.adapter, this.vaultNotePath(), winner);
		}
		if (!sameRecord(copies.device, winner)) {
			writeSharedRecord(winner);
		}
	}

	// Wrap setConfig so toolbar edits made in Settings are picked up immediately.
	private patchSetConfig(): void {
		const vault = this.app.vault as unknown as VaultConfigApi;
		const original = vault.setConfig;
		if (typeof original !== "function") return;

		const patched = (key: string, value: unknown) => {
			const result = original.call(vault, key, value);
			if (key === CONFIG_KEY && !this.applying) this.requestReconcile();
			return result;
		};
		vault.setConfig = patched;
		this.restoreSetConfig = () => {
			if (vault.setConfig === patched) vault.setConfig = original;
		};
	}

	private async appJsonMtime(): Promise<number> {
		try {
			const stat = await this.app.vault.adapter.stat(normalizePath(`${this.app.vault.configDir}/app.json`));
			if (stat?.mtime) return stat.mtime;
		} catch {
			// Fall back to now.
		}
		return Date.now();
	}

	private usesVaultNote(): boolean {
		return this.data.settings.mode === "vault-file";
	}

	private vaultNotePath(): string {
		return normalizePath(this.data.settings.vaultFilePath || DEFAULT_SETTINGS.vaultFilePath);
	}

	private onVaultFileEvent(file: TAbstractFile): void {
		if (this.usesVaultNote() && file.path === this.vaultNotePath()) {
			this.requestReconcile();
		}
	}
}
