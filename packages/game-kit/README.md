# @coderizehq/game-kit

The pieces Coderize's three Capacitor games (Sandy Streets, Train Track Puzzle and Railyard Out) each carried a copy
of:

- **`@coderizehq/game-kit/cloud-save`**: progress kept in a Google Play Games saved game, so it follows the player's
  Google account to a new phone or a reinstall. The JavaScript side and the Android plugin that goes with it.
- **`@coderizehq/game-kit/age-signals`**: `requestAgeSignal()`, the Google Play age signal California's AB 1043
  makes every app request from 2027-01-01. The JavaScript side and its Android plugin.
- **`@coderizehq/game-kit/haptics`**: `buzz()`, a short vibration on taps and big moments.

```bash
pnpm add @coderizehq/game-kit
```

Peer dependencies: `@capacitor/core` 8, and `@capacitor/haptics` 8 only for `/haptics`. Plain JavaScript (ESM) with
TypeScript types included. What a save holds, how two saves combine and what the game calls itself stay in each
game.

## Cloud save

```js
import { createCloudSave } from '@coderizehq/game-kit/cloud-save'

import { mergeProgress } from './game/progress.js'
import { LEVELS } from './game/levels.js'

// One per run, at module level.
const cloudSave = createCloudSave({
  describe: (save) => `Railyard Out: level ${save.unlocked}`,
  merge: (device, cloud) => mergeProgress(device, cloud, LEVELS.length),
})

const progress = mergeProgress(loadProgress(), await cloudSave.load(), LEVELS.length)

// After each win:
cloudSave.save(progress)
```

| Call                   | What it does                                                                                                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createCloudSave(...)` | `describe(save)` names the save in Play Games. `merge(device, cloud)` combines this device's progress with the slot's. Both are required. `plugin` replaces the native one, for tests. |
| `load(timeout)`        | What the slot holds, or `null`: empty or unreadable, signed out, failed, slower than `timeout` ms (4000), or not on Android.                                                           |
| `save(progress)`       | Queues a write and returns at once.                                                                                                                                                    |

### What it guarantees

These are the rules the games already had; the package keeps each one, and its tests check them.

- **Nothing is written until a load has answered.** Before the first `load`, after a load that failed or timed out
  (even if the answer turns up later), or when the player was signed out at the load, `save` does nothing. The
  device save may be missing progress from another phone, and a write would replace that for good. The progress
  stays on the device, and the game's merge carries it to the cloud from a later run.
- **Every write merges with a fresh read.** The slot is read again just before each write and the game's
  `merge(device, cloud)` is stored, so a phone that read the cloud an hour ago can't replace what a tablet saved since.
- **No fresh read, no write.** If that read fails, or the player has signed out since, nothing is written; the next
  `save` tries again.
- **An empty or unreadable slot gets the device copy,** unmerged.
- **One write at a time.** A save that arrives while a write is open waits; a newer save replaces one still waiting.
- **Off Android it does nothing.** On the web and iOS `load` returns `null` and `save` returns without a call.

### The Android plugin

The package is a Capacitor plugin as well as a JavaScript module: `capacitor.android.src` in its `package.json`
points at `android/`, so `pnpm cap sync android` adds it to the game's Gradle build and lists `CloudSavePlugin` in
`capacitor.plugins.json`, and the bridge registers it. The game no longer calls `registerPlugin` for it.

It keeps what every player's existing save is stored under, byte for byte from the games:

- the plugin name, `@CapacitorPlugin(name = "CloudSave")`;
- the slot, `"progress"`;
- the conflict policy, `SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED`.

Changing any of these loses every player's cloud progress. Only the Java package (`dev.coderize.cloudsave`) and the
fallback description, used only when none is sent, differ from the games' copies.

**Play Games SDK version.** The plugin declares `com.google.android.gms:play-services-games-v2` at
`playServicesGamesV2Version` from the game's `android/variables.gradle`, falling back to `22.1.0`, the version the
games use today. That is how Capacitor's own plugins take `compileSdkVersion` and the AndroidX versions. Gradle
resolves the plugin's and the game's declarations to one version either way; the variable keeps it a single number in
one place.

**`PlayGamesSdk.initialize` stays in the game's `MainActivity`.** It has to run before the bridge starts, and that
is the game's activity.

### Testing a game's merge with it

Pass a fake plugin and make the platform read as Android. Spy on the real `Capacitor` rather than
`vi.mock('@capacitor/core')`: Vitest doesn't run an installed package through the game's module mocks, so a mock
never reaches this package and every call quietly does nothing.

```js
import { Capacitor } from '@capacitor/core'

vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android')

let slot = ''
const plugin = {
  status: async () => ({ signedIn: true }),
  load: async () => ({ data: slot }),
  save: async ({ data }) => (slot = data),
}
const phone = createCloudSave({ describe, merge, plugin })
const tablet = createCloudSave({ describe, merge, plugin })
```

Two instances on one fake slot are two devices on one Play Games account. The package's own tests
(`test/cloudSave.test.js`) cover the queue and the guards; a game keeps only the tests of its own `mergeProgress`.

## Age signal

California's AB 1043 (Civ. Code §1798.501(d)(1)(A), as amended by AB 1856) makes every developer request an age
signal when the app is downloaded and launched, from 2027-01-01, whatever the app is: free, ad-free, account-free
and 13+ apps included. Installs from before 2027 must have been asked by 2027-07-01. Google Play provides the signal
through the [Play Age Signals API](https://developer.android.com/google/play/age-signals/overview), and makes
sharing it mandatory for players in California and Brazil from January 2027. Alabama's HB 161 has a similar duty;
Play sends no Alabama signal yet, and this code covers it when it does.

```js
import { requestAgeSignal } from '@coderizehq/game-kit/age-signals'

// Once, at startup. Don't await it before play starts: Play may show its own prompt.
requestAgeSignal()
```

That one call is all a game needs. On each launch the plugin asks Play which age features apply to the player
(`getApplicableAgeFeatures()`, which shows nothing). Only when Play answers `MANDATORY_SHARING` does it request access
(`requestAgeSignalsAccess()`, which may show Play's prompt) and then request the signal (`checkAgeSignals()`), once
per installed version: again after each app update, a day after Play asked the player to verify their age, and on the
next launch when an attempt failed. Every other player sees nothing; Google's opt-in prompt for the rest of the world
is never shown.

It resolves `{ status }` and never rejects:

| `status`                | Means                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `not-applicable`        | Sharing isn't mandatory for this player, so nothing was requested.                                  |
| `already-requested`     | Requested on an earlier launch of this version (after `verification-required`, within a day).       |
| `shared`                | Requested now: Play granted access and `checkAgeSignals()` completed. Not a sign of any age range.  |
| `not-shared`            | Requested now: Play answered the access request with `NOT_SHARED`, so no check was made.            |
| `verification-required` | Requested now; the player has to verify their age in the Play Store first. Asked again a day later. |
| `error`                 | Play didn't answer (no Play Store, offline, an API error). The next launch asks again.              |
| `unavailable`           | Not on Android: nothing was called.                                                                 |

`shared` reports only that the check completed after Play granted access. Google can answer a successful check with
both age bounds absent, even for a verified adult, and the plugin never looks, so a game can't treat `shared` as "an
age range was shared".

The answer never carries an age. Capacitor logs every plugin response in debug builds, and no game changes anything by
age, so the plugin reads nothing from the signal: the law asks that it be requested, and it is.

### Permitted use only

Google's [terms](https://developer.android.com/google/play/age-signals/overview#terms-service) allow the signal only
to provide age-appropriate content and experiences in compliance with laws, and never for advertising, marketing,
user profiling or analytics. Using it for anything else can end the app's API access and get it taken down. So:

- **Never send it anywhere, log it, or put it in analytics, crash reports or a save.** The package doesn't: the
  plugin reads no age range, install ID or other field from the signal, logs nothing and makes no network call; only
  the status crosses to JavaScript, which has no storage or network code (its tests check all of this).
- **Never put an age in a plugin response.** Capacitor logs responses in debug builds (`loggingBehavior` defaults to
  `debug`), so whatever crosses the bridge can end up in logcat.
- **What stays on the phone is the versionCode it asked for,** and when Play last asked for verification, in a file
  under the app's `getNoBackupFilesDir()`, which Android leaves out of Auto Backup to the cloud. No age is kept.
- **The games change nothing by age.** They are rated IARC Everyone, with no chat, ads, purchases or user content.
  For players the signal says are under 13, Play Games sign-in and cloud save stay as they are (decided
  2026-12-05): Google runs Play Games. A game that ever needs to change by age gets it on its own card: the decision
  is made in the plugin, and only the decision crosses to JavaScript, never the age.

**Data safety.** Google's guidance for the API: "No data is collected by the Play Age Signals client library", and
sharing, encryption and deletion are "Not applicable". With no age read or kept, and nothing sent, the Data safety
form needs no new entry for it.

### The Android plugin

`AgeSignalsPlugin` (`dev.coderize.agesignals`, plugin name `AgeSignals`) sits in the same Android module as
`CloudSavePlugin`, so `cap sync android` registers both. It declares `com.google.android.play:age-signals` at
`playAgeSignalsVersion` from the game's `android/variables.gradle`, falling back to `0.0.6` (November 2026). Its
`minSdk` is 24, as the games'.

### Adding it to a game

1. Move the game to a game-kit version with `/age-signals` (`pnpm add @coderizehq/game-kit@latest`).
2. In `src/main.js`, call `requestAgeSignal()` once at startup, beside the cloud save's `load()`, without awaiting it.
3. `pnpm build && pnpm cap sync android`. Check that `android/app/src/main/assets/capacitor.plugins.json` lists
   `dev.coderize.agesignals.AgeSignalsPlugin`. Bump `versionCode`.
4. On the internal track: the game starts and plays as before, with and without a network. Outside California and
   Brazil there is no prompt.

## Haptics

```js
import { buzz } from '@coderizehq/game-kit/haptics'

buzz() // light
buzz('medium')
buzz('heavy')
```

The native haptics engine (`@capacitor/haptics`) in the store apps, the vibration API (8, 16 or 30 ms) on the web
where there is one, and nothing otherwise. A native failure is swallowed. The game needs `@capacitor/haptics` in its
own dependencies, as it does today, so `cap sync` adds that plugin too.

## Moving a game onto it

One game at a time: move one, check it on the internal track (step 8), then the next. Use the package version that is
live on npm.

1. **Add the package:** `pnpm add @coderizehq/game-kit`.
2. **JavaScript.** In `src/main.js`, replace the import of `./lib/cloudSave.js` with one `createCloudSave` at module
   level, then `loadCloudProgress()` becomes `cloudSave.load()` and `saveCloudProgress(progress, merge)` becomes
   `cloudSave.save(progress)`:

   ```js
   const cloudSave = createCloudSave({
     describe: (save) => `Train Track Puzzle: level ${save.unlocked}`,
     merge: (local, saved) => mergeProgress(local, saved, LEVELS.length),
   })
   ```

   Sandy Streets passes `merge: mergeProgress` (its merge takes no level count). Keep the description text exactly
   as the game's `describe()` wrote it.

3. **Haptics** (Sandy Streets, Railyard Out): import `buzz` from `@coderizehq/game-kit/haptics` instead of
   `./lib/haptics.js`.
4. **Delete** what the package now holds:
   - `src/lib/cloudSave.js`;
   - `src/lib/haptics.js` (Sandy Streets, Railyard Out);
   - `test/cloudSave.test.js`. Move any test of the game's own merge (a start over, best result per level) into the
     game's progress tests if it isn't there already;
   - `android/app/src/main/java/dev/coderize/<game>/CloudSavePlugin.java`.
5. **`MainActivity.java`:** remove `registerPlugin(CloudSavePlugin.class);` and keep `PlayGamesSdk.initialize(this);`:

   ```java
   @Override
   public void onCreate(Bundle savedInstanceState) {
       // Play Games signs the player in by itself once the SDK is started.
       PlayGamesSdk.initialize(this);
       super.onCreate(savedInstanceState);
   }
   ```

   The bridge registers the package's plugin from `capacitor.plugins.json`, which `cap sync` writes.

6. **Gradle:** add `playServicesGamesV2Version = '22.1.0'` to `android/variables.gradle`, and in
   `android/app/build.gradle` change the Play Games line to
   `implementation "com.google.android.gms:play-services-games-v2:$playServicesGamesV2Version"`. The game still
   needs it there for `PlayGamesSdk` in `MainActivity`.
7. **Sync and build:** `pnpm build && pnpm cap sync android`. Check that `android/capacitor.settings.gradle` now
   includes `:coderize-game-kit` and that `android/app/src/main/assets/capacitor.plugins.json` lists
   `dev.coderize.cloudsave.CloudSavePlugin`. Bump `versionCode`.
8. **Test on the internal track, on a phone that already has a cloud save** from the current release:
   - install the signed internal-track build over the store version: the title shows the saved level, not level 1;
   - win a level, then check the save in Play Games (or clear the app's data and reopen it): the new level is there;
   - on a second device on the same account, open the game: it picks up that progress;
   - in a release with no Play Games account signed in, the game still starts and saves on the device.

   Only then promote it.

## What it doesn't do

- **The save's shape and the merge.** Each game's `progress.js` decides what a save holds and how two combine (a
  start over, the best result per level, coins). The package calls the merge; it never reads the save, except
  through `describe`.
- **The device save.** `localStorage` loading and saving stay in each game; their keys and shapes differ.
- **iOS.** There is no Game Center save, and no App Store age signal (Apple's Declared Age Range) yet; off Android
  every call does nothing.
- **Sign-in UI.** Play Games signs the player in by itself once `PlayGamesSdk.initialize` has run.
