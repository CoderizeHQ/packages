/**
 * - `not-applicable`: Play says sharing isn't mandatory for this player, so nothing was requested and nothing shown.
 * - `already-requested`: requested on an earlier launch of this installed version; `ageLower` is what was shared then.
 * - `shared`: requested now, and the player or parent shared an age range.
 * - `not-shared`: requested now, and no age range was shared.
 * - `verification-required`: requested now; the player must verify their age in the Play Store first.
 * - `error`: Play didn't answer (no Play Store, offline, an API error). The next launch asks again.
 * - `unavailable`: not running on Android, so nothing was called.
 */
export type AgeSignalStatus =
  'not-applicable' | 'already-requested' | 'shared' | 'not-shared' | 'verification-required' | 'error' | 'unavailable'

export interface AgeSignal {
  status: AgeSignalStatus
  /**
   * The lower bound of the shared age range (0, 13, 16 or 18 with Play's default ranges), or `null` when none was
   * shared. Only for age-appropriate experiences and legal compliance: never send it anywhere, log it, or use it for
   * analytics, ads or profiling.
   */
  ageLower: number | null
}

/** The native side, as `registerPlugin('AgeSignals')` returns it. Pass your own only in tests. */
export interface AgeSignalsPlugin {
  request(): Promise<{ status: string; ageLower: number | null }>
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
