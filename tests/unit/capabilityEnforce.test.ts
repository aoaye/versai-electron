import {
  CAPABILITY_DENIED_IPC_CODE,
  CORE_FREE_CAPABILITY_KEYS,
  CapabilityDeniedError,
  buildCapabilityCatalogue,
  evaluateCapability,
  explainCapabilityDecision,
  formatCapabilityLockMessage,
  isCapabilityDecisionAllowed,
  requireCapability,
  toIpcCapabilityError
} from '../../src/shared/capabilities'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../src/shared/stageProfiles'
import { AUDIO_ROUTING_MULTICHANNEL_CAPABILITY } from '../../src/shared/audioRouting'

describe('requireCapability / explanations (VRS-187)', () => {
  const catalogue = buildCapabilityCatalogue()

  it('always allows Core Free keys even without a decision', () => {
    for (const key of CORE_FREE_CAPABILITY_KEYS) {
      const d = requireCapability(key, null)
      expect(d.outcome).toBe('ALLOWED')
      expect(d.reason).toBe('core_baseline')
    }
  })

  it('throws CapabilityDeniedError with IPC-serializable payload for premium denies', () => {
    const denied = evaluateCapability({
      catalogue,
      grants: [],
      key: NDI_INTEGRATION_CAPABILITY,
      context: {
        scope: 'user',
        subjectId: null,
        clientVersion: '1.0.0',
        nowMs: 1
      }
    })
    expect(() => requireCapability(NDI_INTEGRATION_CAPABILITY, denied)).toThrow(
      CapabilityDeniedError
    )
    try {
      requireCapability(NDI_INTEGRATION_CAPABILITY, denied)
    } catch (err) {
      expect(err).toBeInstanceOf(CapabilityDeniedError)
      const ipc = toIpcCapabilityError((err as CapabilityDeniedError).explanation)
      expect(ipc.code).toBe(CAPABILITY_DENIED_IPC_CODE)
      expect(ipc.capability.key).toBe(NDI_INTEGRATION_CAPABILITY)
      expect(ipc.capability.available).toBe(false)
      expect(ipc.capability.upgradeUrl).toBeNull()
    }
  })

  it('does not present UNKNOWN/offline as a purchase CTA', () => {
    const unknown = explainCapabilityDecision({
      outcome: 'UNKNOWN',
      reason: 'unknown_key',
      key: 'future.widget',
      limit: null,
      remaining: null,
      detail: 'missing'
    })
    expect(unknown.requiresConnectivity).toBe(true)
    expect(unknown.upgradeUrl).toBeNull()
    expect(formatCapabilityLockMessage(unknown)).not.toMatch(/purchase|upgrade|buy/i)

    const offline = explainCapabilityDecision({
      outcome: 'DENIED',
      reason: 'offline_lease',
      key: NDI_INTEGRATION_CAPABILITY,
      limit: null,
      remaining: null,
      detail: 'offline'
    })
    expect(formatCapabilityLockMessage(offline)).toMatch(/connectivity|refresh/i)
    expect(offline.upgradeUrl).toBeNull()
  })

  it('registers Epic 33 soft keys against the catalogue', () => {
    const keys = catalogue.capabilities.map((c) => c.key)
    expect(keys).toContain(NDI_INTEGRATION_CAPABILITY)
    expect(keys).toContain(STAGE_MULTI_PROFILE_CAPABILITY)
    expect(keys).toContain(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY)
  })

  it('isCapabilityDecisionAllowed is true only for ALLOWED', () => {
    expect(
      isCapabilityDecisionAllowed({
        outcome: 'ALLOWED',
        reason: 'allowed',
        key: 'x',
        limit: null,
        remaining: null,
        detail: ''
      })
    ).toBe(true)
    expect(
      isCapabilityDecisionAllowed({
        outcome: 'DENIED',
        reason: 'not_entitled',
        key: 'x',
        limit: null,
        remaining: null,
        detail: ''
      })
    ).toBe(false)
    expect(isCapabilityDecisionAllowed(null)).toBe(false)
  })
})

describe('Core Free invariant (VRS-187)', () => {
  it('Core authoring and emergency Live keys evaluate ALLOWED without grants', () => {
    const catalogue = buildCapabilityCatalogue()
    for (const key of [
      'core.authoring.slides',
      'core.authoring.songs',
      'core.authoring.templates',
      'core.local.playback',
      'core.local.export',
      'core.local.recovery',
      'core.live.clear',
      'core.live.blackout',
      'core.live.logo',
      'core.live.manual_navigation'
    ]) {
      const d = evaluateCapability({
        catalogue,
        grants: [],
        key,
        context: {
          scope: 'user',
          subjectId: null,
          clientVersion: '1.0.0',
          nowMs: 1
        }
      })
      expect(d.outcome).toBe('ALLOWED')
      expect(() => requireCapability(key, d)).not.toThrow()
    }
  })
})
