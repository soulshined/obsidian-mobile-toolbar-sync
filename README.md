# Mobile Toolbar Sync

Set up your mobile toolbar once and have it show up in every vault, on every device.

Normally each Obsidian vault keeps its own toolbar settings. If you have five vaults, you have to set up the toolbar five times, and again on every phone or tablet. This plugin keeps them all the same for you. Change the toolbar in one vault and the others follow.

## Getting started

1. Install the plugin in each vault you want to keep in sync.
2. Change your mobile toolbar in any of those vaults like you normally would.
3. That's it. Your other vaults pick up the change the next time you open them.

When you add the plugin to a new vault, that vault switches to your shared toolbar right away.

## Syncing between devices

The plugin doesn't upload anything to the internet. To get your toolbar from your phone to your tablet (or computer), it uses whatever you already use to sync your vaults.

You only need one vault synced between your devices. Once the toolbar reaches that vault, the plugin passes it along to every other vault on the device.

Here's what to check for the most common sync tools:

| Sync tool | What to do |
|---|---|
| Obsidian Sync | In Sync settings, turn on syncing for installed community plugins and their settings. Do this on every device. |
| Syncthing or Möbius Sync | Nothing. It works out of the box. |
| Git | Make sure your `.gitignore` doesn't skip `.obsidian/plugins/mobile-toolbar-sync/data.json`. |
| Remotely Save | Turn on the option to sync the config folder. |
| Something else | If your tool skips the `.obsidian` folder, see "Using a vault note" below. |

If you don't sync your vaults at all, the plugin still keeps all the vaults on the same device in sync with each other.

### Using a vault note

Some sync tools ignore the `.obsidian` folder, which is where the plugin keeps its data by default. If yours does, open the plugin settings and change **Sync file location** to **Vault note**. The plugin will then save the toolbar in a regular note called `_mobile-toolbar-sync.md`, which any sync tool will pick up. You can rename it in the settings if you like. Just don't start the name with a dot, because some sync tools skip those files.

Please don't edit that note yourself. The plugin manages it for you.

## The Sync now button

The plugin syncs on its own, so you usually won't need this. If you want to check, open the plugin settings and tap **Sync now**, or run the **Sync toolbar now** command. You'll see a message telling you what happened.

If you just changed the toolbar on another device and Sync now says everything is up to date, your sync tool probably hasn't delivered the change yet. Give it a moment and try again.

## Good to know

- **The newest change wins.** If you change the toolbar in two places, the most recent change is the one that sticks.
- **Missing commands are kept.** If your toolbar has a button from a plugin that one of your vaults doesn't have, the button stays in the list. It just won't do anything in that vault until you install that plugin.
- **Nothing gets lost if your phone clears its storage.** Every vault keeps its own copy of the toolbar, so the plugin can always recover.
- **It relies on a part of Obsidian that isn't officially documented.** If a future Obsidian update changes it, the plugin will stop syncing and leave your settings alone rather than risk breaking them.

## How it works

The toolbar lives in three places:

- **Each vault's settings** (`app.json`). This is what Obsidian reads to draw the toolbar.
- **The plugin's own data file** in each vault. Your sync tool carries this between devices.
- **Your device's local storage.** Every vault on the same device can read it, so this is how vaults on one device share changes with each other.

Whenever something changes, the plugin compares these copies, keeps the newest one, and updates the rest.

## For developers

```
npm install
npm run dev     # rebuild automatically when files change
npm run build   # check types and build for release
```

To try it out, copy `main.js` and `manifest.json` into `<your vault>/.obsidian/plugins/mobile-toolbar-sync/`.
