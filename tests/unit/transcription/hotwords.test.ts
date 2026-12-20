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

  it('merges two-tier Bible book scores, homograph bigrams, and context vocabulary', () => {
    const content = buildHotwordsContent(
      {
        vocabulary: ['Habakkuk', 'Maranatha'],
        phrases: ['1 John']
      },
      ['Habakkuk', 'Philemon', 'Acts', 'John', '1 John']
    )

    expect(content).toContain('HABAKKUK :3.0')
    expect(content).toContain('PHILEMON :3.0')
    expect(content).toContain('FIRST JOHN :3.0')
    expect(content).toContain('ACTS :1.5')
    expect(content).toContain('ACTS CHAPTER :2.8')
    expect(content).toContain('BOOK OF ACTS :2.8')
    expect(content).toContain('JOHN :1.5')
    expect(content).toContain('JOHN CHAPTER :2.8')
    expect(content).toContain('BOOK OF JOHN :2.8')
    expect(content).toContain('CHAPTER :2.2')
    expect(content).toContain('VERSE :2.2')
    expect(content).toContain('MARANATHA :1.8')
    expect(hashHotwordsContent(content)).toMatch(/^[a-f0-9]{64}$/)
  })

  it('boosts customVocabulary at 2.6 while capping single-word homograph books at 1.5', () => {
    const content = buildHotwordsContent(
      {
        customVocabulary: ['Livingstone Church', 'Pastor Mark', 'Mark']
      },
      []
    )
    expect(content).toContain('LIVINGSTONE CHURCH :2.6')
    expect(content).toContain('PASTOR MARK :2.6')
    expect(content).toContain('MARK :1.5')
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
