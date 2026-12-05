import { beforeEach, describe, expect, it, vi } from 'vitest'

// The native plugin, as `registerPlugin('AgeSignals')` hands it to the module.
const plugin = vi.hoisted(() => ({ request: vi.fn() }))
// One spy for every test: the mock factory runs again after each vi.resetModules().
const capacitor = vi.hoisted(() => ({ platform: 'android', registerPlugin: vi.fn() }))

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => capacitor.platform },
  registerPlugin: (...args) => capacitor.registerPlugin(...args),
}))

// A fresh module for each test: it keeps one request per run.
const load = async () => {
  vi.resetModules()
  return import('@coderizehq/game-kit/age-signals')
}

describe('age signal', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    capacitor.registerPlugin.mockImplementation(() => plugin)
    capacitor.platform = 'android'
  })

  describe('off Android', () => {
    it.each(['web', 'ios'])('answers unavailable on %s without touching anything native', async (platform) => {
      capacitor.platform = platform
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'unavailable', ageLower: null })
      expect(capacitor.registerPlugin).not.toHaveBeenCalled()
      expect(plugin.request).not.toHaveBeenCalled()
    })
  })

  describe('on Android', () => {
    it('registers the native plugin by name on first use, not on import', async () => {
      plugin.request.mockResolvedValue({ status: 'not-applicable', ageLower: null })
      const { requestAgeSignal } = await load()
      expect(capacitor.registerPlugin).not.toHaveBeenCalled()
      await requestAgeSignal()
      expect(capacitor.registerPlugin).toHaveBeenCalledExactlyOnceWith('AgeSignals')
    })

    it.each([
      ['not-applicable', null],
      ['already-requested', 13],
      ['already-requested', null],
      ['shared', 18],
      ['shared', 0],
      ['not-shared', null],
      ['verification-required', null],
      ['error', null],
    ])('passes on %s with ageLower %s', async (status, ageLower) => {
      plugin.request.mockResolvedValue({ status, ageLower })
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status, ageLower })
    })

    it('asks the plugin once per run, and every call gets that answer', async () => {
      plugin.request.mockResolvedValue({ status: 'shared', ageLower: 16 })
      const { requestAgeSignal } = await load()
      const answers = await Promise.all([requestAgeSignal(), requestAgeSignal()])
      expect(await requestAgeSignal()).toEqual({ status: 'shared', ageLower: 16 })
      expect(answers).toEqual([
        { status: 'shared', ageLower: 16 },
        { status: 'shared', ageLower: 16 },
      ])
      expect(plugin.request).toHaveBeenCalledTimes(1)
    })

    it('uses a plugin passed in instead of the native one', async () => {
      const fake = { request: vi.fn().mockResolvedValue({ status: 'not-shared', ageLower: null }) }
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal({ plugin: fake })).toEqual({ status: 'not-shared', ageLower: null })
      expect(capacitor.registerPlugin).not.toHaveBeenCalled()
    })
  })

  // A failure must never stop the game: every way the native side can go wrong ends in `error`.
  describe('never rejects', () => {
    it('when the plugin rejects', async () => {
      plugin.request.mockRejectedValue(new Error('Play Store not found'))
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'error', ageLower: null })
    })

    it('when the plugin throws as it is called', async () => {
      plugin.request.mockImplementation(() => {
        throw new Error('"AgeSignals" plugin is not implemented on android')
      })
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'error', ageLower: null })
    })

    it('when registering the plugin throws', async () => {
      capacitor.registerPlugin.mockImplementation(() => {
        throw new Error('no bridge')
      })
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'error', ageLower: null })
    })

    it.each([[undefined], [null], [{}], [{ status: 'granted', ageLower: 13 }]])(
      'when the plugin answers %j',
      async (answer) => {
        plugin.request.mockResolvedValue(answer)
        const { requestAgeSignal } = await load()
        expect(await requestAgeSignal()).toEqual({ status: 'error', ageLower: null })
      },
    )

    it.each([['13'], [-1], [12.5], [Number.NaN]])('drops an age bound that is not a whole number: %j', async (age) => {
      plugin.request.mockResolvedValue({ status: 'shared', ageLower: age })
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'shared', ageLower: null })
    })
  })

  // The answer stays on the device: the module has nothing that could send or keep it.
  it('has no network, storage or console calls', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = await readFile(new URL('../ageSignals.js', import.meta.url), 'utf8')
    expect(source).not.toMatch(
      /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|console)\b/,
    )
  })
})
