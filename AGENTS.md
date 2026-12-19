# Notes for AI assistants working on this repo

Read [docs/developing.md](docs/developing.md) first. Two rules that are easy to forget:

1. **Release steps.** After any change to a file listed in `manifest.json`: bump the version on the first line of `core.js` (for a release), add a `CHANGELOG.md` entry, run `./build.sh`, and push everything it touched.
2. **Changelog format.** Every new `CHANGELOG.md` entry must look like **0.16.0**:
   - `## X.Y.Z`, newest first. Sections in this order, only those needed: `### Added`, `### Changed`, `### Fixed`, `### Removed`, `### Docs`.
   - One bullet per change: `- **Short title.** One or two plain sentences.`
   - Details of one change as sub-bullets (one fact per line, one level deep). No long paragraphs.
   - Written for players, not developers. Code and file names in backticks.
   - Loader changed: add `(loader X.Y.Z)` to the heading and a `> **Action needed: ...**` line first.
   - Never edit `changelog.js` by hand; `./build.sh` generates it.
