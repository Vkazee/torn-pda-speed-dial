# Changelog

The release version is the first line of `core.js`. Only the loader needs pasting into PDA again, and only when its version changes (0.6.0 is the latest). History before 0.15.0 was not recorded here (see the Git history).

## 0.17.0

### Fixed
- **Refresh buttons that seemed to do nothing** (Price Checker, Targets, Travel Helper, Item Dock and the shared status check). Two causes, both fixed in the core:
  - Torn answers two identical requests within 30 seconds with the very same data, and the phone's browser could keep a copy as well. Every request now asks for fresh data.
  - A request that stalled (bad connection) kept the window "busy" until you closed it. Requests now give up after 15 seconds and you can try again.
- Price Checker: the refresh button inside an item can be used every 5 seconds (it was 30), and says "Still loading..." instead of staying silent while a refresh runs. Targets says the same.

### Added
- **Travel Helper 0.8.0: live item market prices in Stocks.** Profit used Torn's market value, which moves slowly. For the best items of the list (up to 15, in stock, best profit first) it now uses the cheapest listing on the item market. A row says `market $X` when that price is live and `value $X` when it is still Torn's market value. The trip plan uses the same prices. The Stocks refresh button asks for them again; otherwise a live price is reused for 2 minutes.
- Price Checker: when Torn built its answer more than 20 seconds before we asked, a yellow note says how old it is. A refresh cannot make such data newer; it is the likely reason for a listing that is already gone on the market page.

## 0.16.2

### Fixed
- About > Modules: the description of a tool no longer squeezes into a narrow column on the right and overlaps the rows below when you tap a row.

## 0.16.1

### Added
- Travel Helper: the card under a country now shows when you would **arrive** (and the one-way flight time) above the round trip and the time you are back.

### Changed
- Travel Helper: the country list and its card are taller (46% of the screen instead of 30%), so the trip plan fits without scrolling. The Stocks box is unchanged.

## 0.16.0

### Added
- **Settings > About** (the last page of the Settings menu). Three tabs:
  - **Modules**: every tool and page feature with a one-line explanation (tap a row), built from what is installed, so new tools appear by themselves.
  - **What's new**: this changelog. It opens first when a new version has not been looked at yet; a dot on the menu button and the About row shows that.
  - **Info**: version, API key and storage status, the hosts Speed Dial talks to, credits.
- `build.sh` now creates `changelog.js` from `CHANGELOG.md`, so the changelog is written once.
- Travel Helper: the country picker shows when you would arrive (for example `arrive 01:46 PM`) next to the flight time.

### Changed
- Travel Helper: Carry and Cash are no longer in the Stocks box. They are set from the trip plan under a country (**Carry ... Edit**).

## 0.15.3

### Added
- **Travel Helper 0.7.0: trip planning.**
  - New sort **Per hour** in the Stocks box (profit x carry / round trip time, stay included). It ignores shop stock, so an empty shelf keeps its place.
  - New settings **Carry** (items you can carry) and **Cash** (e.g. `20m`, `500k`; empty = no limit) in the Stocks box. Per hour and the trip plan use them.
  - Tapping a country now shows a trip plan: **Bring** (what to carry in cash, ticket not included), **Profit**, **Per hour**, which items to buy, and whether stock or cash is the limit. The plan fills your carry with the most profitable in-stock items.

### Changed
- Out-of-stock items are no longer moved to the bottom of the Stocks list; they stay where they rank, dimmed.
- The country picker and the sort picker are now pop-ups in the same style as the Targets sort pop-up (replaces the plain white drop-down and the two Profit/Value buttons). The country list also shows each flight time.

## 0.15.2

### Changed
- The idle circle now slides a **quarter** (not half) past the screen edge. The share is `IDLE_HIDE` at the top of `core.js`.

### Fixed
- The idle look no longer starts over on every new page. The time of the last touch is kept for the tab (sessionStorage), so a new page continues the countdown, or starts already idle (without animating) when the circle was idle on the previous page.

## 0.15.1

### Added
- **Idle look for the main circle.** After a few seconds without a touch it turns see-through and slides partly off the screen edge; a touch on Speed Dial brings it back. It stays visible while the tool circles are fanned out. Tune or disable it with `IDLE_MS` at the top of `core.js`.

## 0.15.0 (loader 0.6.0)

> **Action needed: paste the new `speed-dial.loader.user.js` into PDA once.** Everything else arrives by itself. Before your next push, run `./build.sh` (see [docs/developing.md](docs/developing.md)).

### Changed
- **The loader downloads only what changed.** `manifest.json` now has a version per file. A saved manifest younger than two minutes is trusted without any request, files whose version is unchanged are never requested again, and a changed file is fetched from a URL that carries its version (with a size check against stale copies from GitHub's cache). A normal page load goes from about 15 downloads to none.
- **One broken file no longer stops everything.** Only `store.js` and `core.js` are required. A module or feature that fails to download, has a syntax error or throws while loading is skipped; a red box (tap to dismiss) and a Terminal line say which, and the rest starts. If GitHub is unreachable the saved copies are used, and the manifest is retried after 30 seconds.
- `build.sh` rewrites the `v` list in `manifest.json`, keeps `SD.ver` in step with `core.js`, and has a `--check` mode that changes nothing and fails when the manifest or the bundle is out of date.
- The loader writes its own lines to the Terminal (`loader`): files downloaded or reused, skipped files, manifest problems.
- The loader's saved copies now include the manifest and a version list under `speedDial.src.@...`; the old copy of the manifest and copies of files that left the manifest are removed automatically. None of it is in the Backup.

### Fixed
- `SD.ver` said 0.14.1 while the file header said 0.14.2. The version shown in the Terminal and written into backups now always comes from the first line of `core.js`.

### Docs
- The README is now short; usage and development are split into [docs/using.md](docs/using.md) and [docs/developing.md](docs/developing.md).
- Newly written down: dragging the main circle, Item Dock, Gym Guide (and its GymIQ credit), the hosts Speed Dial talks to and what is sent to each, the release steps and versioning, and a reference for the shared helpers (`SD.data`, `SD.dur`, `SD.spin`, ...).
