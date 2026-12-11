import {
  buildFtsMatchQuery,
  clampSongSearchLimit,
  sanitizeFtsToken,
  SONG_SEARCH_DEFAULT_LIMIT,
  SONG_SEARCH_MAX_LIMIT,
  SONG_SEARCH_MIN_LIMIT
} from '../../src/db/songFtsHelpers'

describe('songFtsHelpers', () => {
  describe('clampSongSearchLimit', () => {
    it('defaults to 150', () => {
      expect(clampSongSearchLimit()).toBe(SONG_SEARCH_DEFAULT_LIMIT)
      expect(clampSongSearchLimit(undefined)).toBe(150)
    })

    it('clamps below 100 up to min', () => {
      expect(clampSongSearchLimit(1)).toBe(SONG_SEARCH_MIN_LIMIT)
      expect(clampSongSearchLimit(50)).toBe(100)
    })

    it('clamps above 200 down to max', () => {
      expect(clampSongSearchLimit(500)).toBe(SONG_SEARCH_MAX_LIMIT)
      expect(clampSongSearchLimit(1000)).toBe(200)
    })

    it('accepts values in range', () => {
      expect(clampSongSearchLimit(100)).toBe(100)
      expect(clampSongSearchLimit(150)).toBe(150)
      expect(clampSongSearchLimit(200)).toBe(200)
    })
  })

  describe('sanitizeFtsToken', () => {
    it('strips FTS operator characters', () => {
      expect(sanitizeFtsToken('grace*')).toBe('grace')
      expect(sanitizeFtsToken('"quoted"')).toBe('quoted')
      expect(sanitizeFtsToken('a^b')).toBe('ab')
    })
  })

  describe('buildFtsMatchQuery', () => {
    it('returns null for blank input', () => {
      expect(buildFtsMatchQuery('')).toBeNull()
      expect(buildFtsMatchQuery('   ')).toBeNull()
    })

    it('builds prefix AND query for tokens', () => {
      expect(buildFtsMatchQuery('amazing grace')).toBe('"amazing"* AND "grace"*')
    })

    it('ignores tokens that sanitize to empty', () => {
      expect(buildFtsMatchQuery('***')).toBeNull()
      expect(buildFtsMatchQuery('grace ***')).toBe('"grace"*')
    })
  })
})
