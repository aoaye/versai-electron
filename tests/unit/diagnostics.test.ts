jest.mock('electron', () => ({
  app: {
    getPath: jest.fn(() => '/tmp/versai-test'),
    getVersion: jest.fn(() => '1.0.0')
  },
  screen: {
    getAllDisplays: jest.fn(() => [])
  }
}))

jest.mock('../../src/db', () => ({
  getSqlite: jest.fn(() => ({
    pragma: jest.fn()
  }))
}))

jest.mock('../../src/media/ffmpegService', () => ({
  getFfmpegBinaryPaths: jest.fn(() => ({
    ffmpeg: '/bin/ffmpeg',
    ffprobe: '/bin/ffprobe'
  }))
}))

import {
  formatLogLine,
  mapPanelErrorAreaToLogArea,
  parseLogLine,
  parseVersaiLogDate,
  versaiLogFileName,
  type LogEntry
} from '../../src/shared/diagnostics'
import {
  summarizeBinaryPath,
  summarizeDatabase,
  summarizeDisplays,
  summarizeWritable
} from '../../src/main/diagnostics/status'

describe('diagnostics JSONL format', () => {
  it('serializes entries as a single JSON line with trailing newline', () => {
    const entry: LogEntry = {
      ts: '2026-08-06T21:00:00.000Z',
      level: 'error',
      area: 'media',
      message: 'Import failed',
      meta: { code: 'EIO' }
    }
    const line = formatLogLine(entry)
    expect(line.endsWith('\n')).toBe(true)
    expect(line.split('\n').filter(Boolean)).toHaveLength(1)
    expect(JSON.parse(line)).toEqual(entry)
  })

  it('round-trips parseLogLine for valid JSONL', () => {
    const entry: LogEntry = {
      ts: '2026-08-06T21:00:00.000Z',
      level: 'warn',
      area: 'system',
      message: 'Disk almost full'
    }
    expect(parseLogLine(formatLogLine(entry))).toEqual(entry)
  })

  it('returns null for invalid lines', () => {
    expect(parseLogLine('')).toBeNull()
    expect(parseLogLine('not-json')).toBeNull()
    expect(parseLogLine(JSON.stringify({ ts: 1 }))).toBeNull()
  })

  it('builds versai-YYYY-MM-DD.log names and parses dates', () => {
    const local = new Date(2026, 7, 6) // Aug 6 local
    expect(versaiLogFileName(local)).toBe('versai-2026-08-06.log')
    expect(parseVersaiLogDate('versai-2026-08-06.log')).toBe('2026-08-06')
    expect(parseVersaiLogDate('other.log')).toBeNull()
  })
})

describe('PanelErrorArea → LogArea mapping', () => {
  it('maps every panel area to a diagnostics log area', () => {
    expect(mapPanelErrorAreaToLogArea('media')).toBe('media')
    expect(mapPanelErrorAreaToLogArea('displays')).toBe('outputs')
    expect(mapPanelErrorAreaToLogArea('database')).toBe('database')
    expect(mapPanelErrorAreaToLogArea('import')).toBe('files')
    expect(mapPanelErrorAreaToLogArea('service')).toBe('presentation')
    expect(mapPanelErrorAreaToLogArea('scripture')).toBe('presentation')
    expect(mapPanelErrorAreaToLogArea('editors')).toBe('presentation')
    expect(mapPanelErrorAreaToLogArea('transcription')).toBe('transcription')
  })
})

describe('diagnostic status helpers', () => {
  it('summarizes display counts as ok / warn / fail', () => {
    expect(summarizeDisplays(0).level).toBe('fail')
    expect(summarizeDisplays(1).level).toBe('warn')
    expect(summarizeDisplays(2).level).toBe('ok')
  })

  it('summarizes binary paths', () => {
    expect(summarizeBinaryPath('ffmpeg', 'FFmpeg', null, false).level).toBe('fail')
    expect(summarizeBinaryPath('ffmpeg', 'FFmpeg', '/bin/ffmpeg', false).level).toBe('fail')
    expect(summarizeBinaryPath('ffmpeg', 'FFmpeg', '/bin/ffmpeg', true).level).toBe('ok')
  })

  it('summarizes writable folders', () => {
    expect(summarizeWritable('logs', 'Logs', false, '/tmp/logs').level).toBe('fail')
    expect(summarizeWritable('logs', 'Logs', true, '/tmp/logs').level).toBe('ok')
  })

  it('summarizes database readiness', () => {
    expect(summarizeDatabase('/db.sqlite', false, false).level).toBe('fail')
    expect(summarizeDatabase('/db.sqlite', false, true).level).toBe('fail')
    expect(summarizeDatabase('/db.sqlite', true, false).level).toBe('warn')
    expect(summarizeDatabase('/db.sqlite', true, true).level).toBe('ok')
  })
})
