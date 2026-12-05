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
      expect(await requestAgeSignal()).toEqual({ status: 'unavailable' })
      expect(capacitor.registerPlugin).not.toHaveBeenCalled()
      expect(plugin.request).not.toHaveBeenCalled()
    })
  })

  describe('on Android', () => {
    it('registers the native plugin by name on first use, not on import', async () => {
      plugin.request.mockResolvedValue({ status: 'not-applicable' })
      const { requestAgeSignal } = await load()
      expect(capacitor.registerPlugin).not.toHaveBeenCalled()
      await requestAgeSignal()
      expect(capacitor.registerPlugin).toHaveBeenCalledExactlyOnceWith('AgeSignals')
    })

    it.each(['not-applicable', 'already-requested', 'shared', 'not-shared', 'verification-required', 'error'])(
      'passes on %s',
      async (status) => {
        plugin.request.mockResolvedValue({ status })
        const { requestAgeSignal } = await load()
        expect(await requestAgeSignal()).toEqual({ status })
      },
    )

    // Capacitor logs plugin responses in debug builds, so the plugin never sends an age. Should one ever arrive,
    // it goes no further than here.
    it.each([
      [{ status: 'shared', ageLower: 13 }],
      [{ status: 'already-requested', ageLower: 0, ageUpper: 12 }],
      [{ status: 'shared', installId: 'abc' }],
    ])('passes on nothing but the status from %j', async (answer) => {
      plugin.request.mockResolvedValue(answer)
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toStrictEqual({ status: answer.status })
    })

    it('asks the plugin once per run, and every call gets that answer', async () => {
      plugin.request.mockResolvedValue({ status: 'shared' })
      const { requestAgeSignal } = await load()
      const answers = await Promise.all([requestAgeSignal(), requestAgeSignal()])
      expect(await requestAgeSignal()).toEqual({ status: 'shared' })
      expect(answers).toEqual([{ status: 'shared' }, { status: 'shared' }])
      expect(plugin.request).toHaveBeenCalledTimes(1)
    })

    it('uses a plugin passed in instead of the native one', async () => {
      const fake = { request: vi.fn().mockResolvedValue({ status: 'not-shared' }) }
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal({ plugin: fake })).toEqual({ status: 'not-shared' })
      expect(capacitor.registerPlugin).not.toHaveBeenCalled()
    })
  })

  // A failure must never stop the game: every way the native side can go wrong ends in `error`.
  describe('never rejects', () => {
    it('when the plugin rejects', async () => {
      plugin.request.mockRejectedValue(new Error('Play Store not found'))
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'error' })
    })

    it('when the plugin throws as it is called', async () => {
      plugin.request.mockImplementation(() => {
        throw new Error('"AgeSignals" plugin is not implemented on android')
      })
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'error' })
    })

    it('when registering the plugin throws', async () => {
      capacitor.registerPlugin.mockImplementation(() => {
        throw new Error('no bridge')
      })
      const { requestAgeSignal } = await load()
      expect(await requestAgeSignal()).toEqual({ status: 'error' })
    })

    it.each([[undefined], [null], [{}], [{ status: 'granted' }], [{ status: 'SHARED' }]])(
      'when the plugin answers %j',
      async (answer) => {
        plugin.request.mockResolvedValue(answer)
        const { requestAgeSignal } = await load()
        expect(await requestAgeSignal()).toEqual({ status: 'error' })
      },
    )
  })

  // Nothing about the player stays or leaves: the module has nothing that could send or keep it, and no age field.
  it('has no network, storage or console calls, and no age field', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = await readFile(new URL('../ageSignals.js', import.meta.url), 'utf8')
    expect(source).not.toMatch(
      /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|console)\b/,
    )
    expect(source).not.toMatch(/ageLower|ageUpper|installId/)
  })
})
