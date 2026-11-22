import {
  formatCountdownSeconds,
  formatDurationSeconds,
  formatElapsedMs,
  formatMediaDuration,
  formatServiceUs
} from '../../../src/shared/timeFormat'

describe('timeFormat utilities (CLN-21)', () => {
  describe('formatDurationSeconds', () => {
    it('formats non-negative seconds as m:ss by default and mm:ss when padMinutes is true', () => {
      expect(formatDurationSeconds(0)).toBe('0:00')
      expect(formatDurationSeconds(5)).toBe('0:05')
      expect(formatDurationSeconds(65.9)).toBe('1:05')
      expect(formatDurationSeconds(605)).toBe('10:05')

      expect(formatDurationSeconds(0, { padMinutes: true })).toBe('00:00')
      expect(formatDurationSeconds(65.9, { padMinutes: true })).toBe('01:05')
      expect(formatDurationSeconds(605, { padMinutes: true })).toBe('10:05')
    })

    it('clamps negative, NaN, and non-finite inputs to zero', () => {
      expect(formatDurationSeconds(-12)).toBe('0:00')
      expect(formatDurationSeconds(Number.NaN)).toBe('0:00')
      expect(formatDurationSeconds(Number.POSITIVE_INFINITY)).toBe('0:00')
      expect(formatDurationSeconds(-12, { padMinutes: true })).toBe('00:00')
    })
  })

  describe('formatMediaDuration', () => {
    it('returns emptyPlaceholder for null, undefined, zero, negative, or NaN values', () => {
      expect(formatMediaDuration(null)).toBe('')
      expect(formatMediaDuration(undefined)).toBe('')
      expect(formatMediaDuration(0)).toBe('')
      expect(formatMediaDuration(-5)).toBe('')
      expect(formatMediaDuration(Number.NaN)).toBe('')
      expect(formatMediaDuration(null, '—')).toBe('—')
    })

    it('formats positive media durations', () => {
      expect(formatMediaDuration(125)).toBe('2:05')
      expect(formatMediaDuration(125, '', { padMinutes: true })).toBe('02:05')
    })
  })

  describe('formatCountdownSeconds', () => {
    it('formats remaining countdown seconds and prefixes negative overtime values with +', () => {
      expect(formatCountdownSeconds(90)).toBe('1:30')
      expect(formatCountdownSeconds(90, { padMinutes: true })).toBe('01:30')
      expect(formatCountdownSeconds(0, { padMinutes: true })).toBe('00:00')
      expect(formatCountdownSeconds(-5)).toBe('+0:05')
      expect(formatCountdownSeconds(-75, { padMinutes: true })).toBe('+01:15')
      expect(formatCountdownSeconds(Number.NaN, { padMinutes: true })).toBe('00:00')
    })
  })

  describe('formatElapsedMs', () => {
    it('formats elapsed milliseconds below and above 1 hour', () => {
      expect(formatElapsedMs(0)).toBe('0:00')
      expect(formatElapsedMs(0, { padMinutes: true })).toBe('00:00')
      expect(formatElapsedMs(65_400)).toBe('1:05')
      expect(formatElapsedMs(65_400, { padMinutes: true })).toBe('01:05')
      expect(formatElapsedMs(3_665_000)).toBe('1:01:05')
      expect(formatElapsedMs(3_665_000, { padMinutes: true })).toBe('1:01:05')
      expect(formatElapsedMs(-1000, { padMinutes: true })).toBe('00:00')
    })
  })

  describe('formatServiceUs', () => {
    it('formats microsecond timestamps as m:ss and returns em-dash for missing values', () => {
      expect(formatServiceUs(null)).toBe('—')
      expect(formatServiceUs(undefined)).toBe('—')
      expect(formatServiceUs(Number.NaN)).toBe('—')
      expect(formatServiceUs(0)).toBe('0:00')
      expect(formatServiceUs(65_500_000)).toBe('1:05')
    })
  })
})
