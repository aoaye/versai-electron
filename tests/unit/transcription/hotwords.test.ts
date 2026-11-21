import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildHotwordsContent,
  hashHotwordsContent,
  normalizeHotwordPhrase,
  writeHotwordsFile
} from '../../../src/main/transcription/hotwords'

describe('hotwords builder', () => {
  it('normalizes Bible book prefixes and punctuation to uppercase phrases', () => {
    expect(normalizeHotwordPhrase('1 Corinthians')).toBe('FIRST CORINTHIANS')
    expect(normalizeHotwordPhrase('2 Timothy!')).toBe('SECOND TIMOTHY')
    expect(normalizeHotwordPhrase('Habakkuk')).toBe('HABAKKUK')
    expect(normalizeHotwordPhrase('   ')).toBe('')
  })

  it('merges book names and context vocabulary with boost scores', () => {
    const content = buildHotwordsContent(
      {
        vocabulary: ['Habakkuk', 'Maranatha'],
        phrases: ['1 John']
      },
      ['Habakkuk', 'Philemon']
    )

    expect(content).toContain('HABAKKUK :3.0')
    expect(content).toContain('PHILEMON :3.0')
    expect(content).toContain('MARANATHA :2.5')
    expect(content).toContain('FIRST JOHN :2.5')
    expect(hashHotwordsContent(content)).toMatch(/^[a-f0-9]{64}$/)
  })

  it('writes hotwords.txt cleanly to disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'versai-hotwords-'))
    try {
      const path = writeHotwordsFile('HABAKKUK :3.0\n', dir)
      expect(readFileSync(path, 'utf8')).toBe('HABAKKUK :3.0\n')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
