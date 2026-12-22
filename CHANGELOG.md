# Changelog

<!--
FORMAT RULES (for people and for AI assistants). Every new entry MUST look like 0.16.0 below:
- Heading: `## X.Y.Z` (add ` (loader X.Y.Z)` only when the loader changed). Newest first. Same X.Y.Z as the first line of core.js.
- Sections, in this order, only the ones needed: `### Added`, `### Changed`, `### Fixed`, `### Removed`, `### Docs`.
  Only Added, Changed, Fixed and Removed show in Settings > About > What's new, so write them for players, not developers.
- One bullet = one change: `- **Short title.** One or two plain sentences.` Bold title first, no long paragraphs.
- Details of a single change go in sub-bullets (two spaces + `- `), one fact per line. Max one level deep.
- Name the tool when it is not obvious (`Travel Helper:`, `Price Checker:`). Code, keys and file names in backticks.
- When the user must paste the loader again, start the entry with one `> **Action needed: ...**` line.
- Never edit changelog.js by hand: edit this file and run ./build.sh.
-->

The release version is the first line of `core.js`. Only the loader needs pasting into PDA again, and only when its version changes (0.6.0 is the latest). History before 0.15.0 was not recorded here (see the Git history).

## 0.19.2

### Fixed
- **D-pad: sliding to another direction kept walking the old way.** The pad now sends only what changed (it lets go of the old arrow, then presses the new one) and no longer repeats key presses while you hold.
- **D-pad: it bounced when you scrolled.** It is now fixed to the screen, in plain CSS, so scrolling never moves it. It only hides while there is no map on the page (a chest, a mini game).
- **D-pad: it showed on top of Speed Dial's own windows.** It now sits under them.
- **Christmas Town finds: the table was cramped and unreadable.** Each find is now a row with its picture, name, amount, price and total, and the totals are shown underneath.

### Changed
- **D-pad: diagonal walking.** Four small diagonal buttons in the corners, so you can walk in 8 directions. Sliding from one direction to a next one only changes the arrow that differs.
- **D-pad: new setting "Height on screen"** (CT Helper options > D-pad), next to Transparency.

## 0.19.1

### Fixed
- **Christmas Town Helper: the D-pad did not respond to touch.** It listened to touch events, which Speed Dial's touch guard hides on purpose for everything inside Speed Dial. It now uses pointer events, like the rest of Speed Dial. The Chest Decoder bar drags the same way.
- **Christmas Town Helper options: titles and rows overlapped.** The section titles now keep to their own space.

### Changed
- **D-pad: smaller, fixed spot.** It sits centred at the bottom of the map and stays there. It hides when no map is on screen (a chest, a mini game).
- **D-pad: smoother.** The glow glides from one button to the next while you slide, it does not flicker on diagonals, it keeps walking while you hold (like a held key) and gives a short buzz when you turn.
- **Christmas Town Helper: new look in the style of the Gym guide**, with its own icons instead of emoji: the CT Helper box, Chest Decoder, options, finds and mini game boxes.

## 0.19.0

### Changed
- **Christmas Town Helper: new D-pad instead of the joystick.** Four arrow buttons like in Guardian Tales. Hold one to walk, slide your finger to another one to change direction.
  - It sits in the middle of the screen, right above the dialog text, so it no longer covers it. It follows the text when the page scrolls.
  - Transparency: gear in the CT Helper box > D-pad > Transparency (20% to 100%).
- **Christmas Town Helper: new look.** The box, the Chest Decoder, the options and the mini game boxes now use the Speed Dial colours and buttons, in dark mode and light mode alike.
- **Chest Decoder: smarter advice.** The chest only gives 3 guesses, so the advice now counts the guesses you have left.
  - Last guess: it always suggests a code that can still be right, and shows your real chance.
  - Two guesses left: it picks the guess that tells the most codes apart, so the last guess has the best chance.
  - The header shows how many codes are possible and how many guesses are left. `PROBE` means a test guess that cannot win by itself, `TRY` means a possible code.

### Fixed
- **Christmas Town Helper: sliding left no longer moves the page.** Sliding on the D-pad (or dragging the Chest Decoder bar) used to pull Torn's sidebar along. Both now sit inside Speed Dial, which Torn's swipe handlers cannot see.
- **Chest Decoder: wrong "next code".** On the last guess it suggested a scan of new digits that could never open the chest.

## 0.18.0

### Added
- **Christmas Town Helper (new page feature).** Switch it on in Settings > Features (group Events); it runs on the Christmas Town page.
  - Highlights items, chests, keys, Santa and other NPCs on the map, and lists what is near you.
  - Mini game helpers: Word Fixer, Hangman, Typocalypse and Garland Assemble, and it hides the wrong prizes in Christmas Wreath, Snowball Shooter and Santa Claws.
  - Chest Decoder: type your guess, tap R / O / G like the game shows, and it suggests the next code.
  - Bigger map, fog and an on-screen joystick. These hide while a mini game is open.
  - Items Table: the items you found, with their value from the Torn API.
  - It only reads the page and never clicks for you. Its options are behind the gear in its box on the page.
  - Remove the standalone "Christmas Town Helper +" script from PDA first. The feature refuses to start while it is installed.

### Changed
- **Settings > About > Info: credits.** Each credit is now its own card (name, author, licence, where it is used) instead of one long line. The Christmas Town Helper credit is in there.

### Docs
- `README.md` and `docs/using.md` describe the new feature and credit its authors.

## 0.17.1

### Added
- **Red dot on the Settings gear.** The gear circle in the fan-out now shows the same dot, so you see that there is news before opening Settings.

### Changed
- **The "new" dot is red** (it was blue) on the gear, the menu button and the About row.
- **Smaller, same-size dots.** The dots on the gear, the menu button, the About row and Show More are now all the same small size.
- **The dot sits outside the box.** In Settings it now hangs on the outer corner of the menu button and the About row instead of inside them.

### Docs
- The changelog format is now written down (top of `CHANGELOG.md`, [docs/developing.md](docs/developing.md) and `AGENTS.md`), so every new entry follows the 0.16.0 layout.

## 0.17.0

### Added
- **Travel Helper 0.8.0: live market prices in Stocks.** Profit now uses the cheapest item market listing instead of Torn's slow market value.
  - Used for the best items of the list (up to 15, in stock, best profit first).
  - A row says `market $X` when the price is live and `value $X` when it is still Torn's market value.
  - The trip plan uses the same prices.
  - The Stocks refresh button asks again; otherwise a live price is reused for 2 minutes.
- **Price Checker: age note.** A yellow note says how old the data is when Torn built its answer more than 20 seconds before we asked. A refresh cannot make such data newer; it is the likely reason a listing is already gone on the market page.

### Changed
- Price Checker and Targets: the refresh button inside an item can be used every 5 seconds (it was 30) and says "Still loading..." while a refresh runs.

### Fixed
- **Refresh buttons that seemed to do nothing** (Price Checker, Targets, Travel Helper, Item Dock and the shared status check). Two causes, both fixed in the core:
  - Torn answers two identical requests within 30 seconds with the very same data, and the phone's browser could keep a copy too. Every request now asks for fresh data.
  - A request that stalled (bad connection) kept the window "busy" until you closed it. Requests now give up after 15 seconds and you can try again.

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
  - Tapping a country shows a trip plan: **Bring** (cash to carry, ticket not included), **Profit**, **Per hour**, which items to buy, and whether stock or cash is the limit.
  - The plan fills your carry with the most profitable in-stock items.

### Changed
- **Out-of-stock items keep their rank.** They are no longer moved to the bottom of the Stocks list; they stay where they rank, dimmed.
- **New pop-ups for the country and sort pickers.** Same style as the Targets sort pop-up; they replace the plain white drop-down and the two Profit/Value buttons. The country list also shows each flight time.

## 0.15.2

### Changed
- **Idle circle slides less.** It now slides a **quarter** (not half) past the screen edge. The share is `IDLE_HIDE` at the top of `core.js`.

### Fixed
- **The idle look no longer starts over on every new page.** The time of the last touch is kept for the tab (sessionStorage).
  - A new page continues the countdown.
  - A page that follows an idle one starts already idle, without animating.

## 0.15.1

### Added
- **Idle look for the main circle.** After a few seconds without a touch it turns see-through and slides partly off the screen edge.
  - A touch on Speed Dial brings it back.
  - It stays visible while the tool circles are fanned out.
  - Tune or disable it with `IDLE_MS` at the top of `core.js`.

## 0.15.0 (loader 0.6.0)

> **Action needed: paste the new `speed-dial.loader.user.js` into PDA once.** Everything else arrives by itself. Before your next push, run `./build.sh` (see [docs/developing.md](docs/developing.md)).

### Changed
- **The loader downloads only what changed.** `manifest.json` now has a version per file.
  - A saved manifest younger than two minutes is trusted without any request.
  - Files whose version is unchanged are never requested again.
  - A changed file is fetched from a URL that carries its version, with a size check against stale copies from GitHub's cache.
  - A normal page load goes from about 15 downloads to none.
- **One broken file no longer stops everything.** Only `store.js` and `core.js` are required.
  - A module or feature that fails to download, has a syntax error or throws while loading is skipped.
  - A red box (tap to dismiss) and a Terminal line say which; the rest starts.
  - If GitHub is unreachable the saved copies are used, and the manifest is retried after 30 seconds.
- **`build.sh` does more.** It rewrites the `v` list in `manifest.json`, keeps `SD.ver` in step with `core.js`, and has a `--check` mode that changes nothing and fails when the manifest or the bundle is out of date.
- **The loader writes to the Terminal** (`loader`): files downloaded or reused, skipped files, manifest problems.
- **The loader's saved copies** now include the manifest and a version list under `speedDial.src.@...`. The old manifest copy and copies of files that left the manifest are removed automatically. None of it is in the Backup.

### Fixed
- **Wrong version in the Terminal and backups.** `SD.ver` said 0.14.1 while the file header said 0.14.2. It now always comes from the first line of `core.js`.

### Docs
- The README is now short; usage and development are split into [docs/using.md](docs/using.md) and [docs/developing.md](docs/developing.md).
- Newly written down: dragging the main circle, Item Dock, Gym Guide (and its GymIQ credit), the hosts Speed Dial talks to and what is sent to each, the release steps and versioning, and a reference for the shared helpers (`SD.data`, `SD.dur`, `SD.spin`, ...).
