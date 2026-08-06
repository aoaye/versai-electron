import { toLocalFileUrl, fromLocalFileUrl, isLocalFileUrl } from '../../../src/shared/utils'

describe('local-file URL helpers', () => {
  const winPath = 'C:\\Users\\aoaye\\AppData\\Roaming\\versai\\media\\uploads\\clip.mp4'
  const thumbPath = 'C:\\Users\\aoaye\\AppData\\Roaming\\versai\\media\\thumbnails\\id.png'

  it('detects local-file URIs', () => {
    expect(isLocalFileUrl('local-file://local/?path=abc')).toBe(true)
    expect(isLocalFileUrl(winPath)).toBe(false)
  })

  it('encodes Windows paths with a fixed host (avoids drive-as-hostname bug)', () => {
    const url = toLocalFileUrl(winPath)
    expect(url.startsWith('local-file://local/?path=')).toBe(true)
    expect(url).not.toContain('local-file:///C:')
    expect(url).toContain(encodeURIComponent(winPath))
  })

  it('round-trips absolute Windows paths', () => {
    const url = toLocalFileUrl(winPath)
    expect(fromLocalFileUrl(url)).toBe(winPath)
  })

  it('round-trips thumbnail paths', () => {
    const url = toLocalFileUrl(thumbPath)
    expect(fromLocalFileUrl(url)).toBe(thumbPath)
  })

  it('is idempotent when given an existing canonical URI', () => {
    const once = toLocalFileUrl(winPath)
    const twice = toLocalFileUrl(once)
    expect(twice).toBe(once)
    expect(fromLocalFileUrl(twice)).toBe(winPath)
  })

  it('returns plain paths unchanged', () => {
    expect(fromLocalFileUrl(winPath)).toBe(winPath)
  })

  it('parses legacy triple-slash Windows URIs', () => {
    const legacy = 'local-file:///C:/Users/aoaye/video.mp4'
    const resolved = fromLocalFileUrl(legacy)
    expect(resolved.replace(/\//g, '\\').toLowerCase()).toContain('c:\\users\\aoaye\\video.mp4')
  })

  it('parses Chromium host-as-drive legacy URIs', () => {
    // Chromium often rewrites local-file:///C:/Users/... → local-file://c/Users/...
    const mangled = 'local-file://c/Users/aoaye/video.mp4'
    const resolved = fromLocalFileUrl(mangled)
    expect(resolved.toLowerCase()).toContain('c:')
    expect(resolved.toLowerCase()).toContain('users')
  })

  it('returns empty string for empty input', () => {
    expect(toLocalFileUrl('')).toBe('')
    expect(fromLocalFileUrl('')).toBe('')
  })
})
