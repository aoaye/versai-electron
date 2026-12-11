import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  OnlinePunctuationService,
  resolveOnlinePunctuationModelDir
} from '../../../src/main/transcription/onlinePunctuation'

describe('OnlinePunctuationService', () => {
  it('resolves the bundled punctuation model directory from workspace resources', () => {
    const dir = resolveOnlinePunctuationModelDir(process.cwd())
    expect(dir).not.toBeNull()
    expect(dir).toContain('sherpa-onnx-online-punct-en-2024-08-06')
  })

  it('degrades gracefully to pass-through when modelDir is null or missing', () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'versai-punct-empty-'))
    try {
      const fromNull = new OnlinePunctuationService(null)
      expect(fromNull.isAvailable()).toBe(false)
      expect(fromNull.punctuate('  hello world  ')).toBe('hello world')
      expect(fromNull.punctuate('   ')).toBe('')

      const fromMissing = new OnlinePunctuationService(emptyDir)
      expect(fromMissing.isAvailable()).toBe(false)
      expect(fromMissing.punctuate('good morning church')).toBe('good morning church')
    } finally {
      rmSync(emptyDir, { recursive: true, force: true })
    }
  })

  it('adds punctuation and capitalization using the real sherpa-onnx OnlinePunctuation model', () => {
    const dir = resolveOnlinePunctuationModelDir(process.cwd())
    const service = new OnlinePunctuationService(dir)
    expect(service.isAvailable()).toBe(true)

    const punctuated = service.punctuate('open your bible to john chapter three verse sixteen')
    const formatted = 'Where are we going? We are going home.'
    expect(service.punctuate(formatted)).toBe(formatted)
    expect(punctuated).toMatch(/^[A-Z]/)
    expect(punctuated).toMatch(/[,.!?]/)
  })
})
