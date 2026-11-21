/**
 * @jest-environment jsdom
 */
import {
  classifyAgendaFile,
  extractDroppedFilePaths,
  isExternalFileDrag
} from '../../../src/renderer/src/utils/fileIngestion'

describe('fileIngestion utilities (CLN-19)', () => {
  afterEach(() => {
    delete (window as unknown as { api?: unknown }).api
  })

  it('classifies media, document, and unsupported file paths case-insensitively', () => {
    expect(classifyAgendaFile('C:\\Media\\sermon-intro.MP4')).toBe('media')
    expect(classifyAgendaFile('/audio/worship.m4a')).toBe('media')
    expect(classifyAgendaFile('/images/slide-bg.PNG')).toBe('media')
    expect(classifyAgendaFile('/docs/announcements.PPTX')).toBe('document')
    expect(classifyAgendaFile('/docs/bulletin.pdf')).toBe('document')
    expect(classifyAgendaFile('/lyrics/amazing-grace.chordpro')).toBe('document')
    expect(classifyAgendaFile('/tmp/setup.exe')).toBe('unsupported')
    expect(classifyAgendaFile('/tmp/archive.zip')).toBe('unsupported')
    expect(classifyAgendaFile('/tmp/noextension')).toBe('unsupported')
  })

  it('detects external OS file drags without triggering on internal/empty drags', () => {
    expect(isExternalFileDrag(null)).toBe(false)
    expect(
      isExternalFileDrag({
        types: ['text/plain'],
        files: [] as unknown as FileList
      } as unknown as DataTransfer)
    ).toBe(false)
    expect(
      isExternalFileDrag({
        types: ['Files'],
        files: [] as unknown as FileList
      } as unknown as DataTransfer)
    ).toBe(true)
  })

  it('extracts paths via window.api.fs.getPathForFile and counts unresolved entries', () => {
    const f1 = new File(['a'], 'clip.mp4')
    const f2 = new File(['b'], 'missing.pdf')
    ;(window as unknown as { api: unknown }).api = {
      fs: {
        getPathForFile: (f: File) => (f.name === 'clip.mp4' ? '/media/clip.mp4' : '')
      }
    }

    const res = extractDroppedFilePaths({
      types: ['Files'],
      files: [f1, f2] as unknown as FileList
    } as unknown as DataTransfer)

    expect(res).toEqual({
      hasFiles: true,
      filePaths: ['/media/clip.mp4'],
      unresolvedCount: 1
    })
  })
})
