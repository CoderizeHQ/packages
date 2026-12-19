# Changelog

Moved here from CoderizeDEV/coderize-platform (`packages/game-kit` at c60309c) and renamed `@coderizehq/game-kit`. The entries from 0.1.2 down are `@coderize/game-kit`'s, released from that repo with Changesets; its git history stays there.

## [2.0.0](https://github.com/CoderizeHQ/packages/compare/game-kit-v1.0.0...game-kit-v2.0.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **game-kit:** game-kit's peers are @capacitor/core ^9 and @capacitor/haptics ^9, and its Android module needs compileSdk 37, minSdk 26, AGP 9.4.1+ and JDK 21. A game still on Capacitor 8 stays on game-kit 1.x.

### Features

* **game-kit:** capacitor 9 peers and android sdk 37 fallbacks ([#60](https://github.com/CoderizeHQ/packages/issues/60)) ([daa8960](https://github.com/CoderizeHQ/packages/commit/daa89606d7d6431116af30890c29fc3cfb03d217))

## 1.0.0 (2026-11-24)


### Features

* move the [@coderize](https://github.com/coderize) packages here as @coderizehq/* ([#16](https://github.com/CoderizeHQ/packages/issues/16)) ([a4011d4](https://github.com/CoderizeHQ/packages/commit/a4011d4cf268b0262aa9c3b23c93503290b0c088))

## 0.1.2

### Patch Changes

- The Android plugin now builds: it declares `androidx.appcompat`, which Capacitor's `getActivity()` needs at compile time. 0.1.0 and 0.1.1 fail `bundleRelease` with "cannot access AppCompatActivity".

## 0.1.1

### Patch Changes

- Released through the release workflow from now on (0.1.0 was published by hand). No code changes.

## 0.1.0

### Minor Changes

- First release, for Sandy Streets, Train Track Puzzle and Railyard Out. `@coderize/game-kit/cloud-save`: `createCloudSave({ describe, merge })` keeps progress in a Google Play Games saved game with the games' rules (no write until a load has answered, a fresh read and the game's merge before every write, no write when that read fails or the player is signed out, one write at a time), plus the `CloudSave` Capacitor plugin for Android that `cap sync` registers, with the plugin name, the `progress` slot and the most-recently-modified conflict policy unchanged so existing saves carry over. `@coderize/game-kit/haptics`: `buzz()`. TypeScript types included.
