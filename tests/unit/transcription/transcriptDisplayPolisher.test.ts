import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTranscriptDisplayPolishInput } from '../../../src/shared/structuredGeneration/tasks/transcriptDisplayPolish'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'
import { SherpaZipformerEngine } from '../../../src/main/transcription/sherpaZipformerEngine'
import { TranscriptDisplayPolisher } from '../../../src/main/transcription/transcriptDisplayPolisher'
import { TranscriptStabilizer } from '../../../src/main/transcription/transcriptStabilizer'
import type { WhisperSecondPassFinalizer } from '../../../src/main/transcription/whisperSecondPassFinalizer'

jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({ performanceMode: 'standard' })
}))

jest.mock('../../../src/main/structuredGeneration/driver', () => ({
  listStructuredGenerationModels: jest.fn(),
  runStructuredGenerationTask: jest.fn()
}))

describe('Unified System Performance Mode & TranscriptDisplayPolisher (AI-14)', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'versai-ai14-test-'))
    await writeFile(join(tempDir, 'tokens.txt'), 'a 0\n', 'utf8')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('skips WhisperSecondPassFinalizer when disableSecondPass is true and runs it in Basic/Standard modes', async () => {
    const transcribeSpy = jest.fn(() => 'John chapter 3 verse 16')
    const fakeSecondPass = {
      isAvailable: () => true,
      transcribe: transcribeSpy
    } as unknown as WhisperSecondPassFinalizer

    const createEngine = (): SherpaZipformerEngine =>
      new SherpaZipformerEngine({
        modelDir: tempDir,
        hotwordsDir: tempDir,
        secondPass: fakeSecondPass,
        sherpaModule: {
          OnlineRecognizer: class {
            createStream(): { acceptWaveform: () => void; inputFinished: () => void } {
              return { acceptWaveform: () => {}, inputFinished: () => {} }
            }
            isReady(): boolean {
              return false
            }
            decode = jest.fn()
            isEndpoint(): boolean {
              return true
            }
            reset = jest.fn()
            getResult(): { text: string } {
              return { text: 'john chapter 3 verse 16' }
            }
          }
        }
      })

    const pass1OnlyEngine = createEngine()
    await pass1OnlyEngine.start(
      defaultTranscriptionConfig({ performanceMode: 'basic', disableSecondPass: true })
    )
    pass1OnlyEngine.pushAudio(new Float32Array(8000))
    expect(transcribeSpy).not.toHaveBeenCalled()

    const basicEngine = createEngine()
    await basicEngine.start(defaultTranscriptionConfig({ performanceMode: 'basic' }))
    basicEngine.pushAudio(new Float32Array(8000))
    await basicEngine.flushPending()
    expect(transcribeSpy).toHaveBeenCalledTimes(1)
  })

  it('gates SLM display polish to explicit preference with active GGUF SLM and preserves raw retrieval text', async () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    const snap1 = stabilizer.ingest({
      text: 'turn to matthew chapter 5 verse 3',
      kind: 'final',
      audioTimeMs: 1000,
      wallTimeMs: 1000,
      backendId: 'zipformer-en-sherpa',
      profileId: 'zipformer-streaming-en',
      hypothesisContract: 'streaming-incremental',
      windowStartMs: 0,
      windowEndMs: 1000,
      hopMs: 500
    })!

    const runTask = jest.fn()
    const listModels = jest.fn().mockResolvedValue({
      activeModelId: 'qwen3-0.6b',
      models: [
        {
          modelId: 'qwen3-0.6b',
          runtime: 'llama-cpp-gguf',
          phase: 'active',
          installed: true,
          isActive: true
        }
      ]
    })

    // 1. Disabled polish must not invoke SLM polish
    const standardPolisher = new TranscriptDisplayPolisher({
      isEnabled: () => false,
      listModels,
      runTask,
      stabilizer
    })
    expect(await standardPolisher.polishRevision(snap1)).toBeNull()
    expect(runTask).not.toHaveBeenCalled()

    // 2. Enabled polish changes display.committedText ONLY, preserving retrieval.committedText
    const expectedInput = createTranscriptDisplayPolishInput('Turn to matthew chapter 5 verse 3')
    runTask.mockResolvedValueOnce({
      ok: true,
      output: {
        schemaVersion: 1,
        sourceHash: expectedInput.document.hash,
        taskVersion: '1.1.0',
        polishedText: 'Turn to Matthew chapter 5, verse 3.'
      },
      provenance: {} as never,
      errors: []
    })

    const broadcasted: string[] = []
    const qualityPolisher = new TranscriptDisplayPolisher({
      isEnabled: () => true,
      listModels,
      runTask,
      stabilizer,
      onPolishedSnapshot: (s) => broadcasted.push(s.display.committedText)
    })

    const polishedSnap = await qualityPolisher.polishRevision(snap1)
    expect(runTask).toHaveBeenCalledWith(
      'transcript-display-polish',
      expectedInput,
      'live-advisory'
    )
    expect(polishedSnap).not.toBeNull()
    expect(polishedSnap?.display.committedText).toBe('Turn to Matthew chapter 5, verse 3.')
    expect(polishedSnap?.retrieval.committedText).toBe('Turn to matthew chapter 5 verse 3')
    expect(polishedSnap?.revision).toBeNull()
    expect(broadcasted).toEqual(['Turn to Matthew chapter 5, verse 3.'])

    // 3. Subsequent partial hypothesis keeps earlier polished display text while retrieval stays raw
    const snap2 = stabilizer.ingest({
      text: 'blessed are',
      kind: 'partial',
      audioTimeMs: 1500,
      wallTimeMs: 1500,
      backendId: 'zipformer-en-sherpa',
      profileId: 'zipformer-streaming-en',
      hypothesisContract: 'streaming-incremental',
      windowStartMs: 1000,
      windowEndMs: 1500,
      hopMs: 500
    })!
    expect(snap2.display.committedText).toBe('Turn to Matthew chapter 5, verse 3.')
    expect(snap2.retrieval.committedText).toBe('Turn to matthew chapter 5 verse 3')
    expect(snap2.revision).toBeNull()
  })

  it('rejects hallucinated or number-altering SLM rewrites when enabled', async () => {
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    const snap = stabilizer.ingest({
      text: 'open to john chapter 3 verse 16',
      kind: 'final',
      audioTimeMs: 1000,
      wallTimeMs: 1000,
      backendId: 'zipformer-en-sherpa',
      profileId: 'zipformer-streaming-en',
      hypothesisContract: 'streaming-incremental',
      windowStartMs: 0,
      windowEndMs: 1000,
      hopMs: 500
    })!

    const polisher = new TranscriptDisplayPolisher({
      isEnabled: () => true,
      listModels: jest.fn().mockResolvedValue({
        activeModelId: 'qwen3-0.6b',
        models: [
          {
            modelId: 'qwen3-0.6b',
            runtime: 'llama-cpp-gguf',
            phase: 'active',
            installed: true,
            isActive: true
          }
        ]
      }),
      runTask: jest.fn().mockResolvedValue({
        ok: true,
        output: {
          schemaVersion: 1,
          sourceHash: 'h',
          taskVersion: '1.1.0',
          polishedText: 'Open to John chapter 3, verse 17.'
        },
        provenance: {} as never,
        errors: []
      }),
      stabilizer
    })

    expect(await polisher.polishRevision(snap)).toBeNull()
    expect(stabilizer.getSnapshot().display.committedText).toBe('Open to john chapter 3 verse 16')
    expect(stabilizer.getSnapshot().retrieval.committedText).toBe('Open to john chapter 3 verse 16')
  })
})
