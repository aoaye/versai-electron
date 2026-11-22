import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  MIN_SECOND_PASS_SAMPLES,
  WhisperSecondPassFinalizer,
  reconcileDualPassText,
  resolveWhisperSecondPassModelDir
} from '../../../src/main/transcription/whisperSecondPassFinalizer'

describe('WhisperSecondPassFinalizer', () => {
  it('resolves the bundled whisper-tiny.en model directory when present', () => {
    const dir = resolveWhisperSecondPassModelDir(process.cwd())
    expect(dir).not.toBeNull()
    expect(dir).toContain('sherpa-onnx-whisper-tiny.en')
  })

  it('degrades gracefully to unavailable when modelDir is null or missing', () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'versai-whisper2-empty-'))
    try {
      const fromNull = new WhisperSecondPassFinalizer(null)
      expect(fromNull.isAvailable()).toBe(false)
      expect(fromNull.transcribe(new Float32Array(16000))).toBe('')

      const fromMissing = new WhisperSecondPassFinalizer(emptyDir)
      expect(fromMissing.isAvailable()).toBe(false)
      expect(fromMissing.transcribe(new Float32Array(16000))).toBe('')
    } finally {
      rmSync(emptyDir, { recursive: true, force: true })
    }
  })

  it('skips audio shorter than MIN_SECOND_PASS_SAMPLES and catches decode errors', () => {
    const dir = resolveWhisperSecondPassModelDir(process.cwd())!
    const fakeStream = { acceptWaveform: jest.fn() }
    const fakeRecognizer = {
      createStream: jest.fn(() => fakeStream),
      decode: jest.fn(() => {
        throw new Error('decode boom')
      }),
      getResult: jest.fn(() => ({ text: 'ignored' }))
    }
    const fakeSherpa = {
      OfflineRecognizer: jest.fn(() => fakeRecognizer)
    }

    const finalizer = new WhisperSecondPassFinalizer(dir, fakeSherpa)
    expect(finalizer.isAvailable()).toBe(true)
    expect(finalizer.transcribe(new Float32Array(MIN_SECOND_PASS_SAMPLES - 1))).toBe('')
    expect(fakeRecognizer.createStream).not.toHaveBeenCalled()

    expect(finalizer.transcribe(new Float32Array(MIN_SECOND_PASS_SAMPLES))).toBe('')
    expect(fakeRecognizer.decode).toHaveBeenCalledTimes(1)
  })

  it('strips non-speech bracketed tags and reconciles Pass 1 protected Bible books', () => {
    const dir = resolveWhisperSecondPassModelDir(process.cwd())!
    const fakeStream = { acceptWaveform: jest.fn() }
    const fakeRecognizer = {
      createStream: jest.fn(() => fakeStream),
      decode: jest.fn(),
      getResult: jest.fn(() => ({
        text: '(laughs) [MUSIC] (birds chirping) Genesis 15 verse 21. (buzzer) (BLA'
      }))
    }
    const finalizer = new WhisperSecondPassFinalizer(dir, {
      OfflineRecognizer: jest.fn(() => fakeRecognizer)
    })
    expect(finalizer.transcribe(new Float32Array(MIN_SECOND_PASS_SAMPLES))).toBe(
      'Genesis 15 verse 21.'
    )

    const protectedTerms = new Set(['habakkuk', 'thessalonians', 'romans'])
    // Short utterance (< 3.5s) where Pass 2 dropped "habakkuk" -> preserve Pass 1
    expect(
      reconcileDualPassText(
        'open to habakkuk chapter 3',
        'open to file from book 3.',
        protectedTerms,
        { durationMs: 2100 }
      )
    ).toEqual({ text: 'open to habakkuk chapter 3', fromSecondPass: false })

    // Long utterance (>= 3.5s) where Pass 2 dropped "habakkuk" -> keep Whisper paragraph and splice Pass 1 book
    expect(
      reconcileDualPassText(
        'when we talk about grace open to habakkuk chapter 3 verse 2 today',
        'When we talk about grace, open to file from book chapter 3, verse 2 today.',
        protectedTerms,
        { durationMs: 6500 }
      )
    ).toEqual({
      text: 'When we talk about grace, open to Habakkuk chapter 3, verse 2 today.',
      fromSecondPass: true
    })

    // Pass 2 kept "habakkuk" -> keep punctuated Pass 2
    expect(
      reconcileDualPassText(
        'open to habakkuk chapter three',
        'Open to Habakkuk chapter 3.',
        protectedTerms,
        { durationMs: 2400 }
      )
    ).toEqual({ text: 'Open to Habakkuk chapter 3.', fromSecondPass: true })
  })

  it('transcribes jfk.wav accurately faster than real time when fixture and model are present', () => {
    const wavPath = join(
      process.cwd(),
      'scripts',
      'transcribe-spike',
      'fixtures',
      'speech',
      'jfk.wav'
    )
    const dir = resolveWhisperSecondPassModelDir(process.cwd())
    if (!existsSync(wavPath) || !dir) return

    const wav = readFileSync(wavPath)
    const pcm16 = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.byteLength - 44) / 2)
    const f32 = Float32Array.from(pcm16, (v) => v / 32768)

    const finalizer = new WhisperSecondPassFinalizer(dir)
    expect(finalizer.isAvailable()).toBe(true)

    const t0 = performance.now()
    const text = finalizer.transcribe(f32, 16000)
    const decodeMs = performance.now() - t0
    const audioMs = (f32.length / 16000) * 1000
    expect(decodeMs / audioMs).toBeLessThan(0.5)
    expect(text).toContain('Americans')
    expect(text).toMatch(/[.!?]$/)
  })
})
