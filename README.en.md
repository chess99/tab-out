# Cearl Tab Out

[简体中文](README.md) · [Interactive demo](https://cearl.cc/tab-out/en/) · [Install from the Chrome Web Store](https://chromewebstore.google.com/detail/ljlnbkkghklkaeiialfimfijlamafoph) · [Changelog (Chinese)](CHANGELOG.md)

**Close three tabs without moving your mouse.**

Cearl Tab Out replaces Chrome’s New Tab page with a tab manager. Click the same × to work through a column, or close a whole Chrome tab group or the tabs from one site in a single click.

Cearl Tab Out follows Chrome’s interface language and supports English and Simplified Chinese. [Download the latest build](https://github.com/chess99/tab-out/releases/latest).

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/en/close-tabs.png">
  <img src="docs/screenshots/en/close-tabs.gif" alt="Three clicks in one spot close three Kyoto tabs. One click closes the last two, then Reopen brings all five back.">
</picture>

*Watch the Kyoto trip group at the top left. Three clicks close three tabs. **Close 2** closes the remaining two. One click on **Reopen** brings back all five.*

[Try the demo with sample tabs](https://cearl.cc/tab-out/en/#demo)

## Keep the next close button within reach

- **One at a time.** Click × or middle-click anywhere on a row. The next tab in that column moves up. When the column runs out, a tab from the next column won’t immediately slide under your pointer.
- **A whole group.** The number on the close button counts only the tabs eligible for bulk closing. Even a collapsed group takes one click. A checkmark briefly holds its place while you move to the next group. Cards slide together when you pause, and wait if you’re hovering over another close button.
- **A few scattered tabs.** Search by title, URL or group name to close matching tabs. For a hand-picked set, click **Select**. Click the same spot again to cancel.

Closing a tab comes with a short swoosh and a burst of confetti. Use the speaker button to mute the sound. The system’s reduced motion setting turns off the animations and keeps the same click targets.

## When is a duplicate worth keeping?

Suppose the same map is open in your client visits group and your Kyoto trip group. **Both copies stay.** Open the same map twice within the Kyoto group and you can pick which copy to keep.

**Duplicates** matches the full URL within the same window and Chrome tab group. Ungrouped tabs are compared within their own window. Different query strings and URL fragments count as different pages.

| To do this | Look for |
| --- | --- |
| Jump to an open tab | Search and click its title. Tab Out switches to the original tab, even in a different window or a collapsed group. |
| Close tabs by domain | Switch to **Sites**. Click **Close N** to close the eligible tabs from that site. **Pinned** stays at the top in both views. |
| Organize a project | In **Groups**, drag a tab into another group in the same window or select several to create a group. Changes to names, colors and membership appear in Chrome’s tab strip. |
| Pick up a project tomorrow | Save a group to **Read later**. Tab Out saves it locally before closing eligible tabs. Reopen the group together, preserving its color and order where possible. |
| Reopen a batch | Click **Reopen** within 12 seconds. Successive closes up to 1.8 seconds apart can be reopened together. |

[Tab groups](docs/screenshots/en/groups.png) · [Sites](docs/screenshots/en/sites.png) · [Choose a duplicate to keep](docs/screenshots/en/duplicates.png) · [Move tabs](docs/screenshots/en/move.png)

### What stays open?

Bulk actions skip pinned tabs, tabs playing audio, the active tab in each window and the last tab in a window. Tabs in the middle of navigation are temporarily protected. **Clicking × or middle-clicking a specific row can close a protected tab.** You’ll be asked to confirm if this also closes the window.

Reopening loads the URLs again. It cannot recover unsaved form entries, scroll positions or playback progress.

## Install

[Get Cearl Tab Out from the Chrome Web Store](https://chromewebstore.google.com/detail/ljlnbkkghklkaeiialfimfijlamafoph) and open a new tab. Clicking the toolbar icon takes you back to an existing dashboard in the current window when available.

<details>
<summary>Install or update from source</summary>

Use Chrome 102 or later. Clone the repository or download and extract the source ZIP.

```bash
git clone https://github.com/chess99/tab-out.git
```

Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the repository’s `extension/` folder. No build step is needed. For a packaged release, select the extracted directory containing `manifest.json`.

To update an unpacked copy, keep the same directory and click **Reload**. Store and unpacked installations usually have different extension IDs and separate storage. Keep the original installation if you need its Read later list.

</details>

<details>
<summary>Keyboard shortcuts</summary>

| Action | Shortcut |
| --- | --- |
| Search when the page has focus | `/` |
| Browse and open results | `↑`, `↓`, `Enter` |
| Toggle a selection | `Ctrl` or `⌘` + click |
| Select a range | `Shift` + click |
| Select all results in selection mode | `Ctrl` or `⌘` + `A` |
| Cancel selection, clear search or go back | `Esc` |

</details>

[Close tabs by site](https://cearl.cc/tab-out/en/close-tabs-by-domain/) · [Remove duplicates](https://cearl.cc/tab-out/en/duplicate-tabs/) · [Reopen a batch](https://cearl.cc/tab-out/en/reopen-tabs/)

## [Privacy and permissions](https://cearl.cc/tab-out/en/privacy/)

No account required. Tab Out manages your tabs in your browser and does not upload browsing data. Site icons come from Chrome’s local cache. Chrome’s own tab group sync follows your browser settings.

The extension contains no analytics code. The [product website](https://cearl.cc/tab-out/en/privacy/#analytics) measures visits, demo actions and clicks to the store or download page only after you opt in. You can change your choice in the footer.

| Permission | Purpose |
| --- | --- |
| `tabs` | Read titles, URLs and window positions, then switch, move, open or close tabs |
| `tabGroups` | Read and edit Chrome’s native tab groups |
| `storage` | Keep saved pages, archives, preferences and session identifiers locally |
| `favicon` | Read the site icons cached by Chrome |

<details>
<summary>Development, testing and custom grouping</summary>

The extension has no third-party runtime dependencies. Tests, packaging and screenshots use Node.js 20+, pnpm and Chromium.

```bash
pnpm install --frozen-lockfile
pnpm exec playwright-core install chromium
pnpm verify
pnpm screenshots
```

`pnpm verify` runs unit tests, Chromium extension tests, accessibility and website checks, then builds `dist-pack/tab-out-<version>.zip`. Run `pnpm pack:extension` to build the ZIP alone. The screenshot script loads the packaged extension with mock pages in an isolated browser profile.

For an unpacked copy, define `LOCAL_LANDING_PAGE_PATTERNS` and `LOCAL_CUSTOM_GROUPS` in `extension/config.local.js`. Only use trusted code. This script is excluded from Git and the release ZIP by default.

[Design and architecture (Chinese)](docs/DESIGN.md)

</details>

## Credits

[Cearl](https://github.com/chess99) maintains this independent fork of [Zara Zhang’s Tab Out](https://github.com/zarazhangrui/tab-out). The original brought domain grouping, the swoosh and confetti to the New Tab page. This fork redesigns the dashboard around native Chrome tab groups, repeated clicks in one column and reopening a batch of tabs.

[MIT license](LICENSE)
