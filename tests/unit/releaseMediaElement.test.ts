import { releaseMediaElement } from '../../src/renderer/src/utils/releaseMediaElement'

describe('releaseMediaElement', () => {
  function makeMediaEl(): HTMLMediaElement {
    const children: Node[] = []
    const el = {
      pause: jest.fn(),
      load: jest.fn(),
      removeAttribute: jest.fn(),
      getAttribute: jest.fn(() => 'https://example.com/clip.mp4'),
      get firstChild() {
        return children[0] ?? null
      },
      removeChild: jest.fn((child: Node) => {
        const idx = children.indexOf(child)
        if (idx >= 0) children.splice(idx, 1)
        return child
      }),
      _children: children
    } as unknown as HTMLMediaElement & { _children: Node[] }

    children.push({} as Node)
    return el
  }

  it('pauses, clears src, removes source children, and calls load', () => {
    const el = makeMediaEl() as HTMLMediaElement & { _children: Node[] }
    expect(el._children.length).toBe(1)

    releaseMediaElement(el)

    expect(el.pause).toHaveBeenCalled()
    expect(el.removeAttribute).toHaveBeenCalledWith('src')
    expect(el._children.length).toBe(0)
    expect(el.load).toHaveBeenCalled()
  })

  it('is a no-op for null/undefined', () => {
    expect(() => releaseMediaElement(null)).not.toThrow()
    expect(() => releaseMediaElement(undefined)).not.toThrow()
  })
})
