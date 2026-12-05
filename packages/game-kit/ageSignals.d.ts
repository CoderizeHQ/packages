/**
 * - `not-applicable`: Play says sharing isn't mandatory for this player, so nothing was requested and nothing shown.
 * - `already-requested`: requested on an earlier launch of this installed version (or, after `verification-required`,
 *   within the last day).
 * - `shared`: requested now; Play granted access and `checkAgeSignals()` completed. It says nothing about the
 *   player's age or whether an age range exists: Google can answer a successful check with no age bounds, even for a
 *   verified adult, and the plugin reads none.
 * - `not-shared`: requested now; Play answered the access request with `NOT_SHARED`, so no check was made.
 * - `verification-required`: requested now; the player must verify their age in the Play Store first. Asked again a
 *   day later.
 * - `error`: Play didn't answer (no Play Store, offline, an API error). The next launch asks again.
 * - `unavailable`: not running on Android, so nothing was called.
 */
export type AgeSignalStatus =
  'not-applicable' | 'already-requested' | 'shared' | 'not-shared' | 'verification-required' | 'error' | 'unavailable'

/**
 * What the request did. It never carries an age: Capacitor logs plugin responses in debug builds, and no game changes
 * anything by age.
 */
export interface AgeSignal {
  status: AgeSignalStatus
}

/** The native side, as `registerPlugin('AgeSignals')` returns it. Pass your own only in tests. */
export interface AgeSignalsPlugin {
  request(): Promise<{ status: string }>
}

export interface RequestAgeSignalOptions {
  /** Replaces the native `AgeSignals` plugin, for tests. */
  plugin?: AgeSignalsPlugin
}

/**
 * Requests the Google Play age signal where Play says sharing is mandatory (California's AB 1043, Brazil), once per
 * installed version. Call it once at startup without awaiting it before play: Play may show its own prompt. It never
 * rejects, and a second call in the same run gets the first call's answer.
 */
export declare function requestAgeSignal(options?: RequestAgeSignalOptions): Promise<AgeSignal>
