import {
  __resetLeakGuardForTests,
  installLeakGuard,
  leakGuardReasons,
  leakGuardTripped,
  reportExfilAttempt
} from '../../../scripts/diarization-benchmark/src/privacy/leakGuard'

describe('privacy leakGuard (VRS-275)', () => {
  afterEach(() => {
    __resetLeakGuardForTests()
  })

  it('starts untripped and trips when fetch is called after install', async () => {
    __resetLeakGuardForTests()
    installLeakGuard()
    expect(leakGuardTripped()).toBe(false)
    await expect(
      (globalThis as unknown as { fetch: typeof fetch }).fetch('https://example.com')
    ).rejects.toThrow(/fetch attempted/)
    expect(leakGuardTripped()).toBe(true)
    expect(leakGuardReasons().some((r) => r.includes('fetch'))).toBe(true)
  })

  it('reportExfilAttempt trips the guard with the given detail', () => {
    __resetLeakGuardForTests()
    installLeakGuard()
    reportExfilAttempt('adapter attempted to write embedding to /tmp')
    expect(leakGuardTripped()).toBe(true)
    expect(leakGuardReasons().join('|')).toMatch(/exfiltration/)
  })

  it('is idempotent: reinstalling does not overwrite the wrapped fetch', () => {
    __resetLeakGuardForTests()
    installLeakGuard()
    const firstFetch = (globalThis as unknown as { fetch: typeof fetch }).fetch
    installLeakGuard()
    expect((globalThis as unknown as { fetch: typeof fetch }).fetch).toBe(firstFetch)
  })
})
