# Workmant Publisher

A private Chrome and Vivaldi extension for preparing and publishing Arabic and Hebrew posts to selected Facebook groups. This repository contains the **v3.1.0** extension source with sample configuration, its test suite and the December 2026 reliability audit.

> **Use supervised runs.** The review reproduced duplicate submission risks, false confirmations and interrupted queue recovery issues. This snapshot preserves the original behavior so the failures can be reproduced. Publish from one device at a time and verify uncertain results on Facebook before starting another run.

## Build a private local copy

The source checkout uses sample groups and a placeholder Page ID for offline testing. The configured destination list and launch reference stay outside the tracked files. Keep your original v3.1.0 ZIP.

1. Extract your original **Workmant-Publisher-v3.1.0.zip** outside this repository.
2. From the repository root, run the command below with Node.js 24. Replace the quoted path with the folder that contains the original manifest.

```sh
node tools/build-local.cjs "/path/to/original/Workmant-AR01"
```

The command checks five release files against their SHA-256 digests and combines them with the remaining source in `.local-build/Workmant-AR01/`. This directory is ignored by Git. The command refuses to replace an existing build. It never reads browser storage.

For a fresh installation, enable Developer mode in Chrome or Vivaldi and use **Load unpacked** on the configured output. For an existing installation, first back up the posting history through **Sync devices → Export sync file**. Keep the same browser profile and original extension folder path. Follow the installation and recovery guide in the configured output.

## Project files

| Path | Purpose |
| --- | --- |
| [Workmant-AR01/](Workmant-AR01/) | Extension source, browser assets and sample groups |
| [Workmant-AR01/tests/](Workmant-AR01/tests/) | Six bundled offline test suites |
| [docs/Workmant-Publisher-v3.1.0-Review.html](docs/Workmant-Publisher-v3.1.0-Review.html) | Review, source locations and proposed fixes. Open the local HTML file in a browser. |
| [audit/](audit/) | Reproduction script, recorded baseline, offline browser exercise and test evidence |

## Verify locally

Use Node.js 24. The tests use simulated profiles and Facebook controls. No extra packages or Facebook login are required.

Run all bundled suites from the repository root.

```sh
node --test Workmant-AR01/tests/*.cjs
```

Reproduce the 65 additional scenarios.

```sh
node audit/Workmant-Publisher-v3.1.0-Audit.cjs ./Workmant-AR01
```

A successful reproduction includes 16 known failure scenarios, 10 limitations and 39 expected safeguards. The optional `--gate` flag returns exit code 2 when the baseline defects are present. Open [audit/Offline-DOM.html](audit/Offline-DOM.html) locally for ten additional checks of the same behaviors on HTML controls. See [the audit instructions](audit/READ-ME.txt) for details.

## Data handling

Keep this repository private. Only the local build should contain the configured group directory, Page ID and historical pilot reference. Store campaign files, local browser profiles, posting logs and device sync exports outside this checkout.
