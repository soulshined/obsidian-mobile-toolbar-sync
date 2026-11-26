import { App, PluginSettingTab, Setting } from "obsidian";
import type MobileToolbarSync from "./main";
import { ToolbarRecord } from "./record";

export type SyncFileMode = "plugin-data" | "vault-file";

export interface Settings {
	// plugin-data: only .obsidian/plugins/mobile-toolbar-sync/data.json
	// vault-file: also a normal note, for sync tools that skip .obsidian/
	mode: SyncFileMode;
	vaultFilePath: string;
}

export const DEFAULT_SETTINGS: Settings = {
	mode: "plugin-data",
	vaultFilePath: "_mobile-toolbar-sync.md",
};

export class SettingsTab extends PluginSettingTab {
	constructor(app: App, private plugin: MobileToolbarSync) {
		super(app, plugin);
	}

	display(): void {
		this.containerEl.empty();
		this.addModeSetting();
		if (this.plugin.data.settings.mode === "vault-file") this.addVaultNotePathSetting();
		this.addStatusSetting();
	}

	private addModeSetting(): void {
		const settings = this.plugin.data.settings;
		new Setting(this.containerEl)
			.setName("Sync file location")
			.setDesc(
				"Where the toolbar is stored so your vault sync can carry it to other devices. " +
					"Use “Vault note” if your sync tool doesn't sync the .obsidian folder.",
			)
			.addDropdown((dropdown) =>
				dropdown
					.addOption("plugin-data", "Plugin data (.obsidian)")
					.addOption("vault-file", "Vault note")
					.setValue(settings.mode)
					.onChange(async (value) => {
						settings.mode = value as SyncFileMode;
						await this.plugin.savePluginData();
						this.plugin.requestReconcile();
						this.display();
					}),
			);
	}

	private addVaultNotePathSetting(): void {
		const settings = this.plugin.data.settings;
		new Setting(this.containerEl)
			.setName("Vault note path")
			.setDesc("Must not start with a dot (hidden files are skipped by some sync tools).")
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.vaultFilePath)
					.setValue(settings.vaultFilePath)
					.onChange(async (value) => {
						settings.vaultFilePath = value.trim() || DEFAULT_SETTINGS.vaultFilePath;
						await this.plugin.savePluginData();
					}),
			);
	}

	private addStatusSetting(): void {
		new Setting(this.containerEl)
			.setName("Current toolbar")
			.setDesc(this.describe(this.plugin.data.record))
			.addButton((button) =>
				button.setButtonText("Sync now").onClick(async () => {
					button.setDisabled(true).setButtonText("Syncing…");
					await this.plugin.syncNow();
					this.display();
				}),
			);
	}

	private describe(record: ToolbarRecord | null): string {
		if (!record) return "Nothing synced yet. Edit the mobile toolbar in any vault to start.";

		const when = new Date(record.updatedAt).toLocaleString();
		const where = record.deviceId === this.plugin.deviceId ? "this device" : "another device";
		return `${record.commands.length} items · last changed ${when} on ${where}`;
	}
}
