import {
  createMedia,
  getMediaById,
  updateMedia
} from '../../../src/db/repositories/mediaRepository'
import { topologyFieldsFromProbe } from '../../../src/db/repositories/mediaTopology'
import {
  createAudioTopology,
  serializeAudioTopology,
  updateChannelRole
} from '../../../src/shared/audioTopology'
import type { MediaMetadata } from '../../../src/media/ffmpegService'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'

function probeMeta(
  topology: ReturnType<typeof createAudioTopology> | null,
  fingerprint: string | null
): MediaMetadata {
  return {
    duration: 1,
    width: null,
    height: null,
    audioTopology: topology,
    audioProbeError: null,
    contentFingerprint: fingerprint
  }
}

describe('media topology fingerprint invalidation', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('persists topology + fingerprint on create and marks remap when fingerprint changes', async () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'FILE',
      idPrefix: 'media-1',
      sampleRate: 48_000
    })
    const labeled = updateChannelRole(topology, topology.channels[0].id, 'CLICK')
    const fields = topologyFieldsFromProbe(probeMeta(labeled, 'fp-a'), null, null)

    await createMedia({
      id: 'media-1',
      title: 'Backing',
      filePath: '/tmp/backing.wav',
      mediaType: 'audio',
      folderId: null,
      audioTopologyJson: fields.audioTopologyJson,
      contentFingerprint: fields.contentFingerprint,
      createdAt: new Date(),
      updatedAt: new Date()
    })

    const stored = await getMediaById('media-1')
    expect(stored?.contentFingerprint).toBe('fp-a')
    expect(stored?.audioTopologyJson).toContain('CLICK')

    const replaced = createAudioTopology({
      channelCount: 2,
      provenance: 'FILE',
      idPrefix: 'media-1',
      sampleRate: 48_000
    })
    const next = topologyFieldsFromProbe(
      probeMeta(replaced, 'fp-b'),
      stored?.audioTopologyJson,
      stored?.contentFingerprint
    )
    expect(next.contentFingerprint).toBe('fp-b')
    expect(next.audioTopologyJson).toContain('"remapNeeded":true')
    expect(next.audioTopologyJson).not.toContain('CLICK')

    await updateMedia('media-1', {
      audioTopologyJson: next.audioTopologyJson,
      contentFingerprint: next.contentFingerprint,
      updatedAt: new Date()
    })
    const after = await getMediaById('media-1')
    expect(after?.contentFingerprint).toBe('fp-b')
    expect(after?.audioTopologyJson).toContain('remapNeeded')
  })

  it('clears topology json when probe finds no audio', () => {
    const previous = serializeAudioTopology(
      createAudioTopology({ channelCount: 2, provenance: 'FILE', idPrefix: 'x' })
    )
    const fields = topologyFieldsFromProbe(probeMeta(null, 'fp-z'), previous, 'fp-y')
    expect(fields.audioTopologyJson).toBeNull()
    expect(fields.contentFingerprint).toBe('fp-z')
  })
})
