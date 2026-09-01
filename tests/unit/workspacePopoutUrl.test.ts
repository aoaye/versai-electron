import {
  buildWorkspacePopoutUrl,
  isAllowlistedWorkspacePopoutUrl,
  parseWorkspacePopoutFrameName
} from '../../src/shared/workspacePopoutUrl'

describe('workspacePopoutUrl (VRS-195)', () => {
  const origin = 'http://127.0.0.1:39281'

  it('allows same-origin popout.html only', () => {
    expect(isAllowlistedWorkspacePopoutUrl(`${origin}/popout.html`, origin)).toBe(true)
    expect(isAllowlistedWorkspacePopoutUrl(`${origin}/index.html`, origin)).toBe(false)
    expect(isAllowlistedWorkspacePopoutUrl('https://evil.example/popout.html', origin)).toBe(false)
    expect(isAllowlistedWorkspacePopoutUrl('javascript:alert(1)', origin)).toBe(false)
  })

  it('builds popout URL from origin', () => {
    expect(buildWorkspacePopoutUrl(origin)).toBe(`${origin}/popout.html`)
  })

  it('parses dockview frame names into group ids', () => {
    expect(parseWorkspacePopoutFrameName('1-5')).toEqual({ dockviewId: '1', groupId: '5' })
    expect(parseWorkspacePopoutFrameName('bad')).toBeNull()
  })
})
