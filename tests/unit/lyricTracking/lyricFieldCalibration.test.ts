import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  evaluateLyricFieldCalibration,
  evaluateLyricAutoSelectGates,
  isLyricCapabilityCalibratedPass,
  listApprovedLyricAutomationCapabilities,
  LYRIC_AUTOMATION_CALIBRATION,
  lyricCapabilityCalibration,
  validateLyricFieldCorpusManifest
} from '../../../src/shared/lyricTracking/automation'
import { LYRIC_WORSHIP_CONDITIONS } from '../../../src/shared/lyricTracking/replay/worshipConditions'
import { isAutomationEnabled } from '../../../src/shared/liveSuggestions/automation'

const policyPath = join(
  __dirname,
  '../../../scripts/lyric-field-benchmark/capability-policy.v1.json'
)
const gatesPath = join(__dirname, '../../../scripts/lyric-field-benchmark/field-gates.v1.json')
const autoSelectGatesPath = join(
  __dirname,
  '../../../scripts/lyric-field-benchmark/auto-select-gates.v1.json'
)

describe('lyric field calibration (VRS-318)', () => {
  it('keeps Suggestions Only available without calibrated PASS', () => {
    expect(lyricCapabilityCalibration('suggestions_only').status).toBe('available_unvalidated')
    expect(isLyricCapabilityCalibratedPass('suggestions_only')).toBe(false)
    expect(isAutomationEnabled('suggestions_only', 'suggestions')).toBe(true)
  })

  it('blocks auto-select and auto-display and exports no approved capabilities', () => {
    expect(lyricCapabilityCalibration('auto_select_slides').status).toBe('blocked')
    expect(lyricCapabilityCalibration('auto_display_lyrics').status).toBe('blocked')
    expect(LYRIC_AUTOMATION_CALIBRATION.evidenceDesignation).toBe('synthetic-regression-only')
    expect(LYRIC_AUTOMATION_CALIBRATION.sourceTicket).toBe('VRS-318')
    expect(listApprovedLyricAutomationCapabilities()).toEqual([])
    expect(isAutomationEnabled('auto_select_slides', 'auto_select_slides')).toBe(false)
    expect(isAutomationEnabled('auto_display_lyrics', 'auto_display_lyrics')).toBe(false)
  })

  it('keeps the capability policy fixture fail-closed for VRS-320/321', () => {
    const policy = JSON.parse(readFileSync(policyPath, 'utf8')) as {
      evidenceDesignation: string
      capabilities: Record<string, { status: string }>
      exportDefaults: {
        includeRawTranscript: boolean
        includeRawAudio: boolean
        includeCopyrightedLyrics: boolean
      }
      vrs320: {
        approvedCapabilities: string[]
        canaryAllowed?: boolean
        shadowSubscriberAllowed?: boolean
        status?: string
      }
      vrs321: { approvedCapabilities: string[] }
    }
    expect(policy.evidenceDesignation).toBe('synthetic-regression-only')
    expect(policy.capabilities.auto_select_slides.status).toBe('blocked')
    expect(policy.capabilities.auto_display_lyrics.status).toBe('blocked')
    expect(policy.exportDefaults.includeRawTranscript).toBe(false)
    expect(policy.exportDefaults.includeRawAudio).toBe(false)
    expect(policy.exportDefaults.includeCopyrightedLyrics).toBe(false)
    expect(policy.vrs320.approvedCapabilities).toEqual([])
    expect(policy.vrs320.canaryAllowed).toBe(false)
    expect(policy.vrs320.shadowSubscriberAllowed).toBe(false)
    expect(policy.vrs320.status).toBe('blocked')
    expect(policy.vrs321.approvedCapabilities).toEqual([])
  })

  it('freezes auto-select gates without canary or shadow mutation', () => {
    const gates = JSON.parse(readFileSync(autoSelectGatesPath, 'utf8')) as {
      sourceTicket: string
      evidenceDesignation: string
      canaryAllowed: boolean
      shadowSubscriberAllowed: boolean
      previewMutationAllowed: boolean
      autoDisplayUnaffected: boolean
      approvedCapabilities: string[]
      minimums: { shadow: { minServices: number; minTransitions: number } }
      packagedProfiles: unknown[]
      rollback: { killSwitchRequired: boolean; sessionScopedRollbackRequired: boolean }
    }
    expect(gates.sourceTicket).toBe('VRS-320')
    expect(gates.evidenceDesignation).toBe('shadow-corpus-unavailable')
    expect(gates.canaryAllowed).toBe(false)
    expect(gates.shadowSubscriberAllowed).toBe(false)
    expect(gates.previewMutationAllowed).toBe(false)
    expect(gates.autoDisplayUnaffected).toBe(true)
    expect(gates.approvedCapabilities).toEqual([])
    expect(gates.minimums.shadow.minServices).toBe(0)
    expect(gates.minimums.shadow.minTransitions).toBe(0)
    expect(gates.packagedProfiles).toEqual([])
    expect(gates.rollback.killSwitchRequired).toBe(true)
    expect(gates.rollback.sessionScopedRollbackRequired).toBe(true)
    expect(LYRIC_AUTOMATION_CALIBRATION.consumes.autoSelectGates).toBe('auto-select-gates.v1.json')
  })

  it('evaluates empty shadow coverage without Auto-select PASS or canary', () => {
    const evaluation = evaluateLyricAutoSelectGates({
      shadowServiceCount: 0,
      shadowTransitionCount: 0,
      heldOutServiceCount: 0,
      packagedProfileCount: 0,
      canaryAllowedByGates: false
    })
    expect(evaluation.thresholdAuthority).toBe('vrs-320')
    expect(evaluation.status).toBe('blocked')
    expect(evaluation.canaryEnabled).toBe(false)
    expect(evaluation.approvedCapabilities).toEqual([])
    expect(evaluation.metrics.shadowMinimumsMet).toBe(false)
  })

  it('freezes field gates with empty held-out and packaged profiles', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      thresholdAuthority: string
      automation: {
        allowAutoSelect: boolean
        allowAutoDisplayLyrics: boolean
        capabilityPassAllowed: boolean
      }
      worshipConditions: string[]
      minimums: { development: { minCaseCount: number }; heldOut: { minCaseCount: number } }
      packagedProfiles: unknown[]
      uncertainty: { method: string }
    }
    expect(gates.thresholdAuthority).toBe('vrs-318')
    expect(gates.automation.allowAutoSelect).toBe(false)
    expect(gates.automation.allowAutoDisplayLyrics).toBe(false)
    expect(gates.automation.capabilityPassAllowed).toBe(false)
    expect(gates.minimums.heldOut.minCaseCount).toBe(0)
    expect(gates.packagedProfiles).toEqual([])
    expect(gates.uncertainty.method).toBe('wilson_one_sided_95')
    for (const condition of LYRIC_WORSHIP_CONDITIONS) {
      expect(gates.worshipConditions).toContain(condition)
    }
  })

  it('evaluates empty field coverage without automation PASS', () => {
    const evaluation = evaluateLyricFieldCalibration({
      syntheticCaseCount: 10,
      worshipConditionsCovered: [],
      heldOutCaseCount: 0
    })
    expect(evaluation.thresholdAuthority).toBe('vrs-318')
    expect(evaluation.metrics.fieldMinimumsMet).toBe(false)
    expect(
      evaluation.decisions.find((row) => row.capability === 'auto_select_slides')?.status
    ).toBe('blocked')
    expect(
      evaluation.decisions.find((row) => row.capability === 'auto_display_lyrics')?.status
    ).toBe('blocked')
  })

  it('rejects manifests missing privacy basis or in-repo media paths', () => {
    expect(() =>
      validateLyricFieldCorpusManifest({
        schemaVersion: 1,
        items: [
          {
            id: 'bad',
            split: 'development',
            worshipConditions: ['choir_vocals'],
            contentHash: 'abcd1234',
            cohort: 'dev',
            mediaPresent: false,
            localFixturePath: 'local/clip.wav',
            acquisition: { granted: true, basis: 'x', sourceTerms: 'y' },
            audioUse: { granted: true, basis: 'x', sourceTerms: 'y' },
            evaluationTranscription: { granted: true, basis: 'x', sourceTerms: 'y' },
            lyricUse: { granted: true, basis: 'x', sourceTerms: 'y' },
            annotation: { granted: true, basis: 'x', sourceTerms: 'y' },
            performerSpeakerRelease: { granted: true, basis: 'x', sourceTerms: 'y' },
            privacyProcessing: {
              basis: '',
              permittedUses: ['eval'],
              accessRestrictions: 'local',
              withdrawalDeletion: 'delete'
            },
            capture: 'board',
            hardware: 'mid',
            songVersion: 'v1'
          }
        ]
      })
    ).toThrow(/media|privacyProcessing\.basis/i)
  })

  it('accepts a rights-complete empty-media development item', () => {
    const validated = validateLyricFieldCorpusManifest({
      schemaVersion: 1,
      items: [
        {
          id: 'dev_placeholder_rights',
          split: 'development',
          worshipConditions: ['choir_vocals'],
          contentHash: 'deadbeef01',
          cohort: 'development-v1',
          mediaPresent: false,
          localFixturePath: 'local/dev_placeholder_rights.json',
          acquisition: {
            granted: true,
            basis: 'public-domain recording',
            sourceTerms: 'CC0'
          },
          audioUse: { granted: true, basis: 'public-domain', sourceTerms: 'CC0' },
          evaluationTranscription: {
            granted: true,
            basis: 'public-domain',
            sourceTerms: 'CC0'
          },
          lyricUse: { granted: true, basis: 'public-domain lyrics', sourceTerms: 'CC0' },
          annotation: { granted: true, basis: 'internal annotation', sourceTerms: 'internal' },
          performerSpeakerRelease: {
            granted: true,
            basis: 'no identifiable performers',
            sourceTerms: 'n/a'
          },
          privacyProcessing: {
            basis: 'no personal data present',
            permittedUses: ['local-evaluation'],
            accessRestrictions: 'authorized developers only',
            withdrawalDeletion: 'delete local copies on request',
            encryptionAtRest: true,
            retentionDays: 90
          },
          capture: 'line-in board mix',
          hardware: 'mid',
          songVersion: 'public-domain-v1'
        }
      ]
    })
    expect(validated.itemCount).toBe(1)
    expect(validated.worshipConditions).toEqual(['choir_vocals'])
  })
})
