import { act } from 'react'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'

// Reset store state before each test
beforeEach(() => {
  act(() => {
    useOutputStore.setState({
      outputMode: 'live',
      liveOutputText: '',
      isNdiConnected: true
    })
  })
})

describe('outputStore — OutputMode', () => {
  it('defaults to live mode', () => {
    const { outputMode } = useOutputStore.getState()
    expect(outputMode).toBe('live')
  })

  describe('derived boolean getters', () => {
    it('isBlackout is true only when outputMode is blackout', () => {
      act(() => useOutputStore.getState().setBlackout(true))
      expect(useOutputStore.getState().isBlackout).toBe(true)
      expect(useOutputStore.getState().isLogoOnly).toBe(false)
      expect(useOutputStore.getState().isClear).toBe(false)
    })

    it('isLogoOnly is true only when outputMode is logo', () => {
      act(() => useOutputStore.getState().setLogoOnly(true))
      expect(useOutputStore.getState().isLogoOnly).toBe(true)
      expect(useOutputStore.getState().isBlackout).toBe(false)
      expect(useOutputStore.getState().isClear).toBe(false)
    })

    it('isClear is true only when outputMode is clear', () => {
      act(() => useOutputStore.getState().setClear())
      expect(useOutputStore.getState().isClear).toBe(true)
      expect(useOutputStore.getState().isBlackout).toBe(false)
      expect(useOutputStore.getState().isLogoOnly).toBe(false)
    })
  })

  describe('mutual exclusivity', () => {
    it('setting blackout clears logo mode', () => {
      act(() => useOutputStore.getState().setLogoOnly(true))
      act(() => useOutputStore.getState().setBlackout(true))
      expect(useOutputStore.getState().isBlackout).toBe(true)
      expect(useOutputStore.getState().isLogoOnly).toBe(false)
    })

    it('setting logo clears blackout mode', () => {
      act(() => useOutputStore.getState().setBlackout(true))
      act(() => useOutputStore.getState().setLogoOnly(true))
      expect(useOutputStore.getState().isLogoOnly).toBe(true)
      expect(useOutputStore.getState().isBlackout).toBe(false)
    })

    it('setting clear clears blackout and logo modes', () => {
      act(() => useOutputStore.getState().setBlackout(true))
      act(() => useOutputStore.getState().setClear())
      expect(useOutputStore.getState().isClear).toBe(true)
      expect(useOutputStore.getState().isBlackout).toBe(false)
    })
  })

  describe('toggle behaviour', () => {
    it('calling setBlackout(false) returns to live', () => {
      act(() => useOutputStore.getState().setBlackout(true))
      act(() => useOutputStore.getState().setBlackout(false))
      expect(useOutputStore.getState().outputMode).toBe('live')
    })

    it('calling setLogoOnly(false) returns to live', () => {
      act(() => useOutputStore.getState().setLogoOnly(true))
      act(() => useOutputStore.getState().setLogoOnly(false))
      expect(useOutputStore.getState().outputMode).toBe('live')
    })

    it('setOutputMode can return to live directly', () => {
      act(() => useOutputStore.getState().setBlackout(true))
      act(() => useOutputStore.getState().setOutputMode('live'))
      expect(useOutputStore.getState().outputMode).toBe('live')
    })
  })

  describe('setClear', () => {
    it('wipes liveOutputText when clearing', () => {
      act(() => {
        useOutputStore.setState({ liveOutputText: 'Amazing Grace' })
        useOutputStore.getState().setClear()
      })
      expect(useOutputStore.getState().liveOutputText).toBe('')
      expect(useOutputStore.getState().isClear).toBe(true)
    })
  })

  describe('setLiveOutputText', () => {
    it('stays in live mode when pushing text from live mode', () => {
      act(() => useOutputStore.getState().setLiveOutputText('Verse 1'))
      expect(useOutputStore.getState().outputMode).toBe('live')
      expect(useOutputStore.getState().liveOutputText).toBe('Verse 1')
    })

    it('returns to live mode from clear when new text is pushed', () => {
      act(() => useOutputStore.getState().setClear())
      act(() => useOutputStore.getState().setLiveOutputText('New slide text'))
      expect(useOutputStore.getState().outputMode).toBe('live')
    })

    it('does not override blackout mode when text is pushed', () => {
      act(() => useOutputStore.getState().setBlackout(true))
      act(() => useOutputStore.getState().setLiveOutputText('Hidden text'))
      // Blackout stays — text is buffered but mode unchanged
      expect(useOutputStore.getState().isBlackout).toBe(true)
    })
  })
})
