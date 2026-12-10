import {
  HostedTranscriptionEngine,
  type OpenHostedTranscriptionStream
} from '../../../src/main/transcription/hostedTranscriptionEngine'
import { getVadPipeline } from '../../../src/main/audio/vadPipeline'
import { TranscriptionHost } from '../../../src/main/transcription/transcriptionHost'
import { TranscriptStabilizer } from '../../../src/main/transcription/transcriptStabilizer'
import {
  defaultTranscriptionConfig,
  type TranscriptionHypothesis
} from '../../../src/shared/transcription'

it('accepts timed PCM without a local model and keeps committed text on disconnect', async () => {
  const close = jest.fn()
  const sendAudio = jest.fn()
  const onDisconnect = jest.fn()
  let session!: Parameters<OpenHostedTranscriptionStream>[0]
  const host = new TranscriptionHost({
    createEngine: (reportFailure) =>
      new HostedTranscriptionEngine(
        'mock-hosted',
        { languages: ['en'], contextPrompt: false },
        async (input) => {
          session = input
          return { sendAudio, close }
        },
        (message) => {
          onDisconnect(message)
          reportFailure(message)
        }
      )
  })
  const transcript = new TranscriptStabilizer({ policyId: 'streaming-direct' })
  host.onHypothesis((event) => transcript.ingest(event))
  await host.start(defaultTranscriptionConfig())
  const audio = new Int16Array(320)
  getVadPipeline().consumeFrame(audio, 1520)
  expect(sendAudio).toHaveBeenCalledWith(new Float32Array(320), {
    audioStartMs: 0,
    capturedStartMs: 1500
  })
  const final: TranscriptionHypothesis = {
    utteranceId: 'u1',
    revision: 1,
    text: 'John chapter three',
    kind: 'final',
    audioTimeMs: 900,
    wallTimeMs: 1000,
    backendId: 'server',
    profileId: 'test',
    hypothesisContract: 'streaming-incremental',
    windowStartMs: 200,
    windowEndMs: 900,
    hopMs: 20
  }
  session.onHypothesis(final)
  session.onHypothesis(final)
  session.onDisconnect('offline')
  session.onHypothesis({ ...final, utteranceId: 'stale', text: 'Late event' })
  getVadPipeline().consumeFrame(audio, 1540)
  expect(host.getStatus()).toMatchObject({ phase: 'error', error: 'offline' })
  expect(transcript.getSnapshot().retrieval.committedText).toBe('John chapter three')
  expect(onDisconnect).toHaveBeenCalledWith('offline')
  expect(close).toHaveBeenCalledTimes(1)
  expect(sendAudio).toHaveBeenCalledTimes(1)
  expect(session.signal.aborted).toBe(true)
  await host.stop()
})
