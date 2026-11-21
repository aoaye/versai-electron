import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  DEFAULT_LIVE_ASR_PROFILE_ID,
  getLiveAsrProfile,
  listLiveAsrProfiles,
  liveAsrProfileForBackend,
  transcriptionConfigFromProfile
} from '../../../src/shared/transcription/liveAsrProfiles'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'

const gatesPath = join(
  __dirname,
  '../../../scripts/live-transcription-benchmark/profile-gates.v1.json'
)

describe('liveAsrProfiles (VRS-314)', () => {
  it('resolves the production default profile for zipformer-en and fallback moonshine-base', () => {
    const profile = liveAsrProfileForBackend('zipformer-en')
    expect(profile.id).toBe(DEFAULT_LIVE_ASR_PROFILE_ID)
    expect(profile.windowMs).toBe(250)
    expect(profile.hypothesisContract).toBe('streaming-incremental')

    const moonshine = liveAsrProfileForBackend('moonshine-base')
    expect(moonshine.id).toBe('moonshine-base-unified-2000-v1')
    expect(moonshine.windowMs).toBe(2000)
    expect(moonshine.hypothesisContract).toBe('sliding-window-merged')
  })

  it('maps profiles into transcription config with provenance fields', () => {
    const profile = getLiveAsrProfile('moonshine-tiny-unified-500-v1')
    expect(profile).toBeDefined()
    const config = transcriptionConfigFromProfile(profile!)
    expect(config.profileId).toBe('moonshine-tiny-unified-500-v1')
    expect(config.windowMs).toBe(500)
    expect(config.hypothesisContract).toBe('sliding-window-merged')
  })

  it('keeps defaultTranscriptionConfig aligned with the default profile', () => {
    const config = defaultTranscriptionConfig()
    expect(config.profileId).toBe(DEFAULT_LIVE_ASR_PROFILE_ID)
    expect(config.windowMs).toBe(250)
    expect(config.hypothesisContract).toBe('streaming-incremental')
  })

  it('lists factorial benchmark profiles', () => {
    const ids = listLiveAsrProfiles().map((profile) => profile.id)
    expect(ids).toContain('moonshine-tiny-unified-500-v1')
    expect(ids).toContain('moonshine-base-retrieval-2000-v1')
  })
})

describe('profile-gates.v1.json (VRS-314)', () => {
  it('defines frozen gates for every registered profile', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      profiles: Record<string, unknown>
      minimumCohorts: { utterances: number; speakers: number; sessions: number }
    }
    for (const profile of listLiveAsrProfiles()) {
      expect(gates.profiles[profile.id]).toBeDefined()
    }
    expect(gates.minimumCohorts.utterances).toBeGreaterThanOrEqual(20)
  })
})
