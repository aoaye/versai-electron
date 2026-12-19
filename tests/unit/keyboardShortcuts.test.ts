import {
  DEFAULT_SHORTCUTS,
  findConflicts,
  isReservedShortcut,
  jumpSlideIndex,
  matchShortcut,
  mergeWithDefaults,
  normalizeChord,
  resolveJumpSlideIndex
} from '../../src/shared/keyboardShortcuts'

describe('normalizeChord', () => {
  it('orders modifiers and uppercases single keys', () => {
    expect(normalizeChord('shift+ctrl+a')).toBe('Ctrl+Shift+A')
    expect(normalizeChord('1')).toBe('1')
    expect(normalizeChord('Space')).toBe('Space')
    expect(normalizeChord(' ')).toBe('Space')
  })

  it('normalizes arrow keys', () => {
    expect(normalizeChord('Shift+arrowright')).toBe('Shift+ArrowRight')
    expect(normalizeChord('ArrowLeft')).toBe('ArrowLeft')
  })
})

describe('mergeWithDefaults', () => {
  it('fills missing keys from defaults', () => {
    const merged = mergeWithDefaults({ goLive: 'Enter' })
    expect(merged.goLive).toBe('Enter')
    expect(merged.jumpSlide1).toBe('1')
    expect(merged.previewNextSlide).toBe(DEFAULT_SHORTCUTS.previewNextSlide)
  })

  it('returns full defaults for empty input', () => {
    expect(mergeWithDefaults(null)).toEqual(DEFAULT_SHORTCUTS)
    expect(mergeWithDefaults(undefined)).toEqual(DEFAULT_SHORTCUTS)
  })
})

describe('findConflicts / reserved', () => {
  it('detects conflicting bindings', () => {
    const shortcuts = mergeWithDefaults({ blackout: 'Ctrl+L' })
    const conflicts = findConflicts(shortcuts, 'logo', 'Ctrl+L')
    expect(conflicts.map((c) => c.actionId)).toContain('blackout')
  })

  it('ignores the same action', () => {
    const shortcuts = mergeWithDefaults()
    expect(findConflicts(shortcuts, 'logo', 'Ctrl+L')).toEqual([])
  })

  it('flags reserved chords', () => {
    expect(isReservedShortcut('Ctrl+Z')).toBe(true)
    expect(isReservedShortcut('ctrl+k')).toBe(true)
    expect(isReservedShortcut('Ctrl+B')).toBe(false)
  })
})

describe('jump helpers', () => {
  it('parses jumpSlideN', () => {
    expect(jumpSlideIndex('jumpSlide3')).toBe(3)
    expect(jumpSlideIndex('goLive')).toBeNull()
  })

  it('resolves 1-based index within deck length', () => {
    expect(resolveJumpSlideIndex(1, 5)).toBe(0)
    expect(resolveJumpSlideIndex(5, 5)).toBe(4)
    expect(resolveJumpSlideIndex(6, 5)).toBeNull()
    expect(resolveJumpSlideIndex(1, 0)).toBeNull()
  })
})

describe('matchShortcut', () => {
  const base = {
    key: 'b',
    code: 'KeyB',
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false
  }

  it('round-trips the plus key without dropping it as a chord separator', () => {
    expect(normalizeChord('+')).toBe('Plus')
    const binding = normalizeChord('Ctrl+Shift++')
    expect(binding).toBe('Ctrl+Shift+Plus')
    expect(matchShortcut({ ...base, key: '+', code: 'Equal', shiftKey: true }, binding)).toBe(true)
    expect(
      matchShortcut({ ...base, key: 'Shift', code: 'ShiftLeft', shiftKey: true }, binding)
    ).toBe(false)
  })

  it('matches Ctrl+B', () => {
    expect(matchShortcut(base, 'Ctrl+B')).toBe(true)
    expect(matchShortcut({ ...base, ctrlKey: false }, 'Ctrl+B')).toBe(false)
  })

  it('matches digit bindings via DigitN code', () => {
    expect(
      matchShortcut(
        {
          key: '1',
          code: 'Digit1',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false
        },
        '1'
      )
    ).toBe(true)
  })

  it('matches Shift+ArrowRight', () => {
    expect(
      matchShortcut(
        {
          key: 'ArrowRight',
          code: 'ArrowRight',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: true
        },
        'Shift+ArrowRight'
      )
    ).toBe(true)
  })
})
