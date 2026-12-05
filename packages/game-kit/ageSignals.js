import { Capacitor, registerPlugin } from '@capacitor/core'

// The Google Play age signal (android/.../AgeSignalsPlugin.java). California's AB 1043 makes every
// app request it on download and launch from 2027-01-01. The plugin asks Play on each launch
// whether sharing is mandatory for this player (California and Brazil now); only then does it
// request the signal, once per installed version. Everyone else sees nothing.
//
// Only the request's status reaches JavaScript, never an age: Capacitor logs plugin responses in
// debug builds, and Google allows the signal only for age-appropriate experiences and legal
// compliance, never logging, analytics, ads or profiling.
const PLUGIN_NAME = 'AgeSignals'

const STATUSES = new Set([
  'not-applicable',
  'already-requested',
  'shared',
  'not-shared',
  'verification-required',
  'error',
])
const unavailable = () => ({ status: 'unavailable' })

// Registered once, on first use, so importing the module touches nothing native.
let nativePlugin = null
const defaultPlugin = () => (nativePlugin ??= registerPlugin(PLUGIN_NAME))

// One request per run: a second call gets the first one's answer.
let request = null

// Only a known status is passed on; anything else the native side sends is dropped.
const normalise = (answer) => ({ status: STATUSES.has(answer?.status) ? answer.status : 'error' })

/**
 * Requests the age signal where Play says sharing is mandatory. Call it once at startup and don't
 * wait for it before play starts: Play may show its own prompt. It never rejects. Off Android it
 * answers `unavailable` without a call.
 */
export function requestAgeSignal({ plugin } = {}) {
  if (Capacitor.getPlatform() !== 'android') return Promise.resolve(unavailable())
  request ??= Promise.resolve()
    .then(() => (plugin ?? defaultPlugin()).request())
    .then(normalise, () => normalise(null))
  return request
}
