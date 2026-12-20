import {
  HotwordCorrector,
  applyHypothesisHotwordCorrection
} from '../../../src/main/transcription/hotwordCorrector'
import { parseCustomHotwords } from '../../../src/shared/transcription/customHotwords'

const BIBLE_BOOK_NAMES = [
  'Genesis',
  'Exodus',
  'Leviticus',
  'Numbers',
  'Deuteronomy',
  'Joshua',
  'Judges',
  'Ruth',
  '1 Samuel',
  '2 Samuel',
  '1 Kings',
  '2 Kings',
  '1 Chronicles',
  '2 Chronicles',
  'Ezra',
  'Nehemiah',
  'Esther',
  'Job',
  'Psalms',
  'Proverbs',
  'Ecclesiastes',
  'Song of Solomon',
  'Isaiah',
  'Jeremiah',
  'Lamentations',
  'Ezekiel',
  'Daniel',
  'Hosea',
  'Joel',
  'Amos',
  'Obadiah',
  'Jonah',
  'Micah',
  'Nahum',
  'Habakkuk',
  'Zephaniah',
  'Haggai',
  'Zechariah',
  'Malachi',
  'Matthew',
  'Mark',
  'Luke',
  'John',
  'Acts',
  'Romans',
  '1 Corinthians',
  '2 Corinthians',
  'Galatians',
  'Ephesians',
  'Philippians',
  'Colossians',
  '1 Thessalonians',
  '2 Thessalonians',
  '1 Timothy',
  '2 Timothy',
  'Titus',
  'Philemon',
  'Hebrews',
  'James',
  '1 Peter',
  '2 Peter',
  '1 John',
  '2 John',
  '3 John',
  'Jude',
  'Revelation'
]

describe('HotwordCorrector', () => {
  it('corrects explicit aliases longest-first without chained rewrites or breaking punctuation', () => {
    const { entries } = parseCustomHotwords(`
      Livingstone = living stone
      Livingstone Church = living stone church
      St. John's (North) = saint johns north
    `)
    const corrector = new HotwordCorrector(entries)

    expect(corrector.correct('Welcome to living stone church, everyone!')).toBe(
      'Welcome to Livingstone Church, everyone!'
    )
    expect(corrector.correct("Let's pray for living stone's mission.")).toBe(
      "Let's pray for Livingstone's mission."
    )
    expect(corrector.correct('LIVE AT LIVING STONE CHURCH')).toBe('LIVE AT LIVINGSTONE CHURCH')
    expect(corrector.correct('Greetings from saint johns north.')).toBe(
      "Greetings from St. John's (North)."
    )
    // Curly apostrophe in hypothesis matches straight-apostrophe alias
    const aposCorrector = new HotwordCorrector(
      parseCustomHotwords("Pastor's Corner = pastor's korner").entries
    )
    expect(aposCorrector.correct('Welcome to pastor’s korner today.')).toBe(
      "Welcome to Pastor's Corner today."
    )
  })

  it('handles 2-word splits and phonetic/edit-distance typos across simulated ASR backends', () => {
    const { entries } = parseCustomHotwords(`
      Livingstone
      Adeyemi
      Christ Embassy
      Maranatha
    `)
    const corrector = new HotwordCorrector(entries)

    // Zipformer / Nemotron split
    expect(corrector.correct('Welcome to living stone this morning.')).toBe(
      'Welcome to Livingstone this morning.'
    )
    // Parakeet / Whisper single-word near-phonetic
    expect(corrector.correct('Pastor Adeyemii is sharing the word.')).toBe(
      'Pastor Adeyemi is sharing the word.'
    )
    // Qwen / Moonshine multi-word near-phonetic
    expect(corrector.correct('We are glad to host Marantha tonight.')).toBe(
      'We are glad to host Maranatha tonight.'
    )
    // Curly apostrophe preserved cleanly
    expect(corrector.correct('Living stone’s worship team is ready.')).toBe(
      'Livingstone’s worship team is ready.'
    )
    // Multi-word possessive preserved cleanly & ALL-CAPS base preserved with lowercase possessive
    const multiCorrector = new HotwordCorrector(parseCustomHotwords('Livingstone Church').entries)
    expect(multiCorrector.correct("Welcome to Livingston Church's gathering.")).toBe(
      "Welcome to Livingstone Church's gathering."
    )
    expect(corrector.correct("ADEYEMII's message")).toBe("ADEYEMI's message")
    expect(corrector.correct("LIVING STONE's mission")).toBe("LIVINGSTONE's mission")
    // Exact multi-word match skips span cleanly
    expect(multiCorrector.correct('Livingstone Church is open.')).toBe(
      'Livingstone Church is open.'
    )
    // Unicode accented terms preserved
    const unicodeCorrector = new HotwordCorrector(
      parseCustomHotwords('Église Grace = eglise grace').entries
    )
    expect(unicodeCorrector.correct('Welcome to eglise grace.')).toBe('Welcome to Église Grace.')
  })

  it('merges custom protectedWords and never rewrites all-protected multi-word spans', () => {
    const corrector = new HotwordCorrector(
      parseCustomHotwords('CustomWord\nLiving Grace').entries,
      { protectedWords: new Set(['kustomword']) }
    )
    expect(corrector.correct('We heard kustomword today.')).toBe('We heard kustomword today.')
    expect(corrector.correct('Living Grace')).toBe('Living Grace')
  })

  it('produces zero false rewrites on Bible books and common English words', () => {
    const { entries } = parseCustomHotwords(`
      Marko
      Romani
      Lukaz
      Judea
      Habakukus
      Livingstone
      Graceland
      Faithful
      Praises
    `)
    const corrector = new HotwordCorrector(entries)

    for (const book of BIBLE_BOOK_NAMES) {
      expect(corrector.correct(`Please open to ${book} chapter 3.`)).toBe(
        `Please open to ${book} chapter 3.`
      )
    }

    const commonSentences = [
      'We live in faith, grace, hope, and love every single day.',
      'Mark, Luke, John, Acts, and Ruth are all in the Bible.',
      'Thank you for coming to service this Sunday morning.',
      'Let us stand together and praise the living God in spirit and truth.'
    ]
    for (const sentence of commonSentences) {
      expect(corrector.correct(sentence)).toBe(sentence)
    }
  })

  it('fast-paths empty entries and clears live via setEntries([])', () => {
    const corrector = new HotwordCorrector()
    expect(corrector.correct('living stone church')).toBe('living stone church')

    corrector.setEntriesFromSetting('Livingstone Church = living stone church')
    expect(corrector.correct('living stone church')).toBe('Livingstone Church')

    corrector.setEntries([])
    expect(corrector.correct('living stone church')).toBe('living stone church')
  })

  it('adds < 1 ms per hypothesis on a 100-entry vocabulary list (with aliases)', () => {
    const lines = Array.from({ length: 100 }, (_, i) => {
      const aliases = Array.from({ length: 10 }, (_, j) => `ministry alias ${i} v${j}`).join(', ')
      return i === 0
        ? 'Livingstone Church = living stone church, livingston church'
        : `MinistryName${i} = ${aliases}`
    })
    const corrector = new HotwordCorrector(parseCustomHotwords(lines.join('\n')).entries)

    const sample =
      'Welcome to living stone church this Sunday morning as we open the scriptures and pray together for our city and families.'
    // Warmup
    corrector.correct(sample)

    const iterations = 100
    const start = performance.now()
    for (let i = 0; i < iterations; i += 1) {
      corrector.correct(sample)
    }
    const avgMs = (performance.now() - start) / iterations
    expect(avgMs).toBeLessThan(1.0)
  })

  it('applies correction in sermon mode and bypasses it in song mode', () => {
    const corrector = new HotwordCorrector(
      parseCustomHotwords('Livingstone Church = living stone church').entries
    )
    const raw = {
      id: 'h1',
      text: 'Welcome to living stone church',
      isFinal: true,
      backendId: 'nemotron-en' as const,
      windowStartMs: 0,
      windowEndMs: 1000,
      emittedAtMs: 1000,
      latencyMs: 50
    }
    expect(applyHypothesisHotwordCorrection(raw, false, corrector).text).toBe(
      'Welcome to Livingstone Church'
    )
    expect(applyHypothesisHotwordCorrection(raw, true, corrector)).toBe(raw)
  })
})
